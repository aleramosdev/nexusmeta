import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { NotFoundError, UnauthorizedError, ValidationError } from '../../middlewares/http.middleware.js';
import {
  omnichannelRepository,
  type OmnichannelBridgeRow,
  type OmnichannelChannelRow,
} from '../../repositories/omnichannelRepository.js';
import { resilientFetch } from '../../shared/resilience/httpResilience.js';
import { logService } from '../audit/logService.js';
import { cryptoService } from '../security/cryptoService.js';
import { isSafePublicHttpUrl } from '../security/urlSafety.js';
import { botSafetyGuardService } from '../whatsapp/botSafetyGuardService.js';
import { sendQueue } from '../whatsapp/sendQueue.js';
import { sessionManager } from '../whatsapp/sessionManager.js';

export function formatOmnichannelChannelDto(row: OmnichannelChannelRow) {
  let meta: any = {};
  try {
    meta = JSON.parse(row.metadata_json || '{}') || {};
  } catch {}
  const base = String(env.publicAppUrl || `http://localhost:${env.port}`).replace(/\/+$/, '');
  return {
    id: row.id,
    platform: row.platform,
    name: row.name,
    status: row.status,
    defaultChatId: meta.defaultChatId || null,
    hasCredentials: Boolean(row.credentials_enc),
    telegramWebhookUrl:
      row.platform === 'telegram' ? `${base}/api/omnichannel/telegram-webhook/${row.id}` : null,
    webhookSecretPreview: row.webhook_secret ? `${row.webhook_secret.slice(0, 6)}••••` : null,
    createdAt: row.created_at,
  };
}

export function formatOmnichannelBridgeDto(row: OmnichannelBridgeRow) {
  return {
    id: row.id,
    name: row.name,
    waGroupJid: row.wa_group_jid,
    waGroupName: row.wa_group_name || row.wa_group_jid,
    remoteChannelId: row.remote_channel_id,
    remoteChatId: row.remote_chat_id,
    platform: row.platform || 'telegram',
    channelName: row.channel_name || '',
    direction: row.direction,
    bridgeMedia: Boolean(row.bridge_media),
    bridgeStaffAlerts: Boolean(row.bridge_staff_alerts),
    isActive: Boolean(row.is_active),
    forwardedCount: Number(row.forwarded_count || 0),
    lastForwardedAt: row.last_forwarded_at,
    createdAt: row.created_at,
  };
}

class OmnichannelService {
  public async createChannel(params: {
    tenantId: string;
    platform: 'telegram' | 'discord';
    name: string;
    botTokenOrWebhookUrl: string;
    defaultChatId?: string;
  }) {
    const cred = params.botTokenOrWebhookUrl.trim();
    if (params.platform === 'discord' && !isSafePublicHttpUrl(cred)) {
      throw new ValidationError('Informe uma URL válida de Webhook do Discord (https://discord.com/api/webhooks/...).');
    }
    const webhookSecret =
      params.platform === 'telegram' ? `tgsec_${crypto.randomBytes(16).toString('hex')}` : null;
    const encryptedCred = cryptoService.encrypt(cred);
    if (!encryptedCred) {
      throw new ValidationError('Credencial inválida ou vazia para criptografia.');
    }
    const id = await omnichannelRepository.createChannel({
      tenantId: params.tenantId,
      platform: params.platform,
      name: params.name.trim(),
      credentialsEnc: encryptedCred,
      webhookSecret,
      metadataJson: JSON.stringify({ defaultChatId: params.defaultChatId?.trim() || null }),
    });
    const row = await omnichannelRepository.findChannelById(id, params.tenantId);
    return {
      channel: formatOmnichannelChannelDto(row!),
      webhookSecret,
    };
  }

  public async sendToChannel(params: {
    tenantId: string;
    channelId: string;
    chatId?: string;
    text: string;
    embedTitle?: string;
    embedColor?: number;
  }): Promise<{ ok: boolean; platform: string }> {
    const channel = await omnichannelRepository.findChannelById(params.channelId, params.tenantId);
    if (!channel) throw new NotFoundError('Canal Omnichannel não encontrado.');

    const secret = cryptoService.decrypt(channel.credentials_enc);
    let meta: any = {};
    try {
      meta = JSON.parse(channel.metadata_json || '{}') || {};
    } catch {}

    if (channel.platform === 'telegram') {
      const targetChat = String(params.chatId || meta.defaultChatId || '').trim();
      if (!targetChat) throw new ValidationError('Informe o Chat ID / Canal do Telegram.');
      const res = await resilientFetch(
        'telegram-bot-api',
        `https://api.telegram.org/bot${encodeURIComponent(secret)}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: targetChat,
            text: params.embedTitle ? `${params.embedTitle}\n\n${params.text}` : params.text,
            disable_web_page_preview: false,
          }),
        },
        { timeoutMs: 12_000, retries: 1 }
      );
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new ValidationError(`Telegram API retornou HTTP ${res.status}: ${body.slice(0, 180)}`);
      }
      return { ok: true, platform: 'telegram' };
    }

    // Discord Webhook (Rich Embed ou texto)
    if (!isSafePublicHttpUrl(secret)) {
      throw new ValidationError('URL do Webhook Discord inválida ou bloqueada por política SSRF.');
    }
    const payload = params.embedTitle
      ? {
          username: 'NexusWA Bridge',
          embeds: [
            {
              title: params.embedTitle.slice(0, 240),
              description: params.text.slice(0, 3800),
              color: params.embedColor ?? 0x10b981,
              timestamp: new Date().toISOString(),
              footer: { text: 'NexusWA Omnichannel Bridge' },
            },
          ],
        }
      : {
          username: 'NexusWA Bridge',
          content: params.text.slice(0, 1950),
        };

    const res = await resilientFetch(
      'discord-webhook',
      secret,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      { timeoutMs: 10_000, retries: 1 }
    );
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new ValidationError(`Discord retornou HTTP ${res.status}: ${body.slice(0, 180)}`);
    }
    return { ok: true, platform: 'discord' };
  }

  public async bridgeWhatsAppToRemote(params: {
    tenantId: string;
    groupJid: string;
    groupName: string;
    senderName: string;
    text: string;
  }): Promise<number> {
    if (await botSafetyGuardService.isGloballyPaused(params.tenantId)) return 0;
    const clean = String(params.text || '').trim();
    if (!clean) return 0;
    const bridges = await omnichannelRepository
      .findActiveBridgesForWaGroup(params.tenantId, params.groupJid)
      .catch(() => []);
    if (bridges.length === 0) return 0;

    let sent = 0;
    for (const b of bridges) {
      try {
        await this.sendToChannel({
          tenantId: params.tenantId,
          channelId: b.remote_channel_id,
          chatId: b.remote_chat_id,
          embedTitle: b.platform === 'discord' ? `[WhatsApp · ${params.groupName}] ${params.senderName}` : undefined,
          text:
            b.platform === 'discord'
              ? clean
              : `[WA · ${params.groupName}] ${params.senderName}:\n${clean}`,
        });
        await omnichannelRepository.touchBridgeForwarded(b.id).catch(() => {});
        sent++;
      } catch {}
    }
    return sent;
  }

  public async dispatchStaffAlert(params: {
    tenantId: string;
    groupJid?: string | null;
    title: string;
    description: string;
    severity?: 'info' | 'warn' | 'critical';
  }): Promise<number> {
    const bridges = await omnichannelRepository
      .findActiveStaffAlertBridges(params.tenantId, params.groupJid)
      .catch(() => []);
    if (bridges.length === 0) return 0;

    const color = params.severity === 'critical' ? 0xf43f5e : params.severity === 'warn' ? 0xf59e0b : 0x10b981;
    let sent = 0;
    for (const b of bridges) {
      try {
        await this.sendToChannel({
          tenantId: params.tenantId,
          channelId: b.remote_channel_id,
          chatId: b.remote_chat_id,
          embedTitle: params.title,
          embedColor: color,
          text: params.description,
        });
        await omnichannelRepository.touchBridgeForwarded(b.id).catch(() => {});
        sent++;
      } catch {}
    }
    return sent;
  }

  public async handleTelegramInboundWebhook(params: {
    channelId: string;
    secretTokenHeader: string;
    update: Record<string, any>;
  }): Promise<{ forwarded: number }> {
    const channel = await omnichannelRepository.findChannelById(params.channelId);
    if (!channel || channel.platform !== 'telegram') {
      throw new NotFoundError('Canal Telegram não encontrado.');
    }
    if (
      !channel.webhook_secret ||
      !params.secretTokenHeader ||
      !cryptoService.timingSafeEqualHex(
        cryptoService.sha256(params.secretTokenHeader),
        cryptoService.sha256(channel.webhook_secret)
      )
    ) {
      throw new UnauthorizedError('X-Telegram-Bot-Api-Secret-Token inválido.');
    }

    const msg = params.update?.message || params.update?.channel_post;
    const chatId = msg?.chat?.id !== undefined ? String(msg.chat.id) : '';
    const text = String(msg?.text || msg?.caption || '').trim();
    const senderName =
      [msg?.from?.first_name, msg?.from?.last_name].filter(Boolean).join(' ') ||
      msg?.from?.username ||
      msg?.chat?.title ||
      'Telegram';

    if (!chatId || !text) return { forwarded: 0 };
    if (await botSafetyGuardService.isGloballyPaused(channel.tenant_id)) {
      return { forwarded: 0 };
    }

    const bridges = await omnichannelRepository.findActiveBridgesForRemoteChat(channel.id, chatId);
    let forwarded = 0;
    for (const b of bridges) {
      if (await botSafetyGuardService.isGloballyPaused(b.tenant_id)) continue;
      const conn = sessionManager.resolveSocketForGroup(b.tenant_id, b.wa_group_jid);
      if (!conn) continue;
      await sendQueue
        .sendHumanizedText(conn.instanceId, conn.sock, b.wa_group_jid, `*[Telegram · ${senderName}]*\n${text}`)
        .catch(() => {});
      await omnichannelRepository.touchBridgeForwarded(b.id).catch(() => {});
      forwarded++;
    }

    if (forwarded > 0) {
      await logService
        .record({
          tenantId: channel.tenant_id,
          category: 'webhook',
          severity: 'info',
          title: `Mensagem Telegram (${senderName}) espelhada para ${forwarded} grupo(s) WhatsApp`,
          actionTaken: 'omnichannel_telegram_to_wa',
        })
        .catch(() => {});
    }

    return { forwarded };
  }
}

export const omnichannelService = new OmnichannelService();
