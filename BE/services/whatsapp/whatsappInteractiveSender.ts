import crypto from 'node:crypto';
import {
  decryptPollVote,
  generateWAMessageFromContent,
  jidNormalizedUser,
  proto,
} from '@whiskeysockets/baileys';
import { botSafetyGuardService } from './botSafetyGuardService.js';
import { sendQueue } from './sendQueue.js';

export type InteractiveMenuStyle = 'clean_card' | 'poll_menu' | 'native_buttons';

export interface InteractiveQuickButton {
  id: string;
  label: string;
  kind?: 'quick_reply' | 'cta_url';
  url?: string;
}

export interface InteractiveCardPayload {
  headerTitle: string;
  body: string;
  footer?: string;
  buttons: InteractiveQuickButton[];
  fallbackText: string;
}

export interface InteractiveSendResult {
  key: any;
  modeUsed: InteractiveMenuStyle;
  edited: boolean;
}

export interface TrackedPollMenu {
  pollMsgId: string;
  groupJid: string;
  tenantId: string;
  creatorJid: string;
  encKey: Uint8Array;
  options: Array<{ label: string; buttonId: string }>;
  expiresAt: number;
}

const POLL_MENU_TTL_MS = 10 * 60_000; // 10 min
const trackedPollMenus = new Map<string, TrackedPollMenu>();

function pruneExpiredPollMenus(): void {
  if (trackedPollMenus.size <= 600) return;
  const now = Date.now();
  for (const [id, item] of trackedPollMenus.entries()) {
    if (item.expiresAt <= now) trackedPollMenus.delete(id);
  }
}

export function registerTrackedPollMenu(entry: Omit<TrackedPollMenu, 'expiresAt'>): void {
  if (!entry.pollMsgId || !entry.encKey) return;
  trackedPollMenus.set(entry.pollMsgId, {
    ...entry,
    expiresAt: Date.now() + POLL_MENU_TTL_MS,
  });
  pruneExpiredPollMenus();
}

export function getTrackedPollMenu(pollMsgId: string): TrackedPollMenu | null {
  const item = trackedPollMenus.get(pollMsgId);
  if (!item) return null;
  if (Date.now() > item.expiresAt) {
    trackedPollMenus.delete(pollMsgId);
    return null;
  }
  return item;
}

/**
 * Descriptografa um voto de Enquete Nativa (Baileys v7 `decryptPollVote`) e retorna
 * o `buttonId` (`nwa:...`) correspondente à opção tocada pelo usuário no WhatsApp!
 */
export function resolvePollVoteToMenuAction(params: {
  pollMsgId: string;
  voterJid: string;
  vote: proto.Message.IPollEncValue | null | undefined;
}): { buttonId: string; optionLabel: string; tenantId: string; groupJid: string } | null {
  const { pollMsgId, voterJid, vote } = params;
  if (!pollMsgId || !voterJid || !vote?.encPayload || !vote?.encIv) return null;
  const tracked = getTrackedPollMenu(pollMsgId);
  if (!tracked) return null;

  try {
    const normalizedCreator = jidNormalizedUser(tracked.creatorJid);
    const normalizedVoter = jidNormalizedUser(voterJid);
    const decrypted = decryptPollVote(vote, {
      pollCreatorJid: normalizedCreator,
      pollMsgId: tracked.pollMsgId,
      pollEncKey: tracked.encKey,
      voterJid: normalizedVoter,
    });
    const hashes = decrypted?.selectedOptions || [];
    if (!hashes.length) return null;

    // Compara SHA-256 de cada opção registrada na enquete com o último voto selecionado
    const selectedHexSet = new Set(hashes.map((h) => Buffer.from(h).toString('hex')));
    for (let i = tracked.options.length - 1; i >= 0; i--) {
      const opt = tracked.options[i];
      const optHash = crypto.createHash('sha256').update(opt.label).digest('hex');
      if (selectedHexSet.has(optHash)) {
        return {
          buttonId: opt.buttonId,
          optionLabel: opt.label,
          tenantId: tracked.tenantId,
          groupJid: tracked.groupJid,
        };
      }
    }
  } catch {
    // Se a descriptografia falhar (ex: voterJid @lid vs phone), tenta fallback com raw voterJid
    try {
      const decrypted = decryptPollVote(vote, {
        pollCreatorJid: tracked.creatorJid,
        pollMsgId: tracked.pollMsgId,
        pollEncKey: tracked.encKey,
        voterJid,
      });
      const hashes = decrypted?.selectedOptions || [];
      if (!hashes.length) return null;
      const selectedHexSet = new Set(hashes.map((h) => Buffer.from(h).toString('hex')));
      for (const opt of tracked.options) {
        const optHash = crypto.createHash('sha256').update(opt.label).digest('hex');
        if (selectedHexSet.has(optHash)) {
          return {
            buttonId: opt.buttonId,
            optionLabel: opt.label,
            tenantId: tracked.tenantId,
            groupJid: tracked.groupJid,
          };
        }
      }
    } catch {}
  }

  return null;
}

/**
 * Monta o payload Protobuf de InteractiveMessage (nativeFlowMessage) compatível com Baileys v7.
 */
export function buildNativeFlowInteractiveMessage(card: InteractiveCardPayload): proto.IMessage {
  const nativeButtons: proto.Message.InteractiveMessage.NativeFlowMessage.INativeFlowButton[] = card.buttons
    .slice(0, 4)
    .map((btn) => {
      if (btn.kind === 'cta_url' && btn.url) {
        return {
          name: 'cta_url',
          buttonParamsJson: JSON.stringify({
            display_text: btn.label.slice(0, 25),
            url: btn.url,
            merchant_url: btn.url,
          }),
        };
      }
      return {
        name: 'quick_reply',
        buttonParamsJson: JSON.stringify({
          display_text: btn.label.slice(0, 25),
          id: btn.id,
        }),
      };
    });

  const interactiveMessage: proto.Message.IInteractiveMessage = {
    header: card.headerTitle
      ? {
          title: card.headerTitle.slice(0, 60),
          hasMediaAttachment: false,
        }
      : undefined,
    body: {
      text: card.body,
    },
    footer: card.footer ? { text: card.footer.slice(0, 80) } : undefined,
    nativeFlowMessage: {
      buttons: nativeButtons,
      messageParamsJson: '',
    },
  };

  return {
    viewOnceMessage: {
      message: {
        messageContextInfo: {
          deviceListMetadata: {},
          deviceListMetadataVersion: 2,
        },
        interactiveMessage,
      },
    },
  };
}

/**
 * Envia (ou edita no lugar!) um cartão interativo no WhatsApp usando o estilo configurado:
 * 1. `clean_card` (PADRÃO RECOMENDADO): Cartão limpo editado in-place — 100% funcional em TODOS os
 *    grupos e celulares (iOS/Android/Web), reaproveita a última mensagem do bot e nunca polui o chat!
 * 2. `poll_menu`: Enquete Nativa Clicável (botões 100% reais no WhatsApp) com rastreamento do segredo
 *    da enquete para descriptografar o clique via `decryptPollVote` e executar na hora!
 * 3. `native_buttons`: Experimental (`nativeFlowMessage` via `relayMessage` + `biz` node) com fallback automático.
 */
export async function sendInteractiveCard(params: {
  instanceId: string;
  tenantId: string;
  sock: any;
  jid: string;
  card: InteractiveCardPayload;
  style?: InteractiveMenuStyle;
  editKey?: any;
  reuseChatAnchor?: boolean;
  quoted?: any;
  preferEditInPlace?: boolean;
}): Promise<InteractiveSendResult | null> {
  const { instanceId, tenantId, sock, jid, card, editKey, reuseChatAnchor, quoted, preferEditInPlace } = params;
  if (!sock || !jid) return null;
  if (await botSafetyGuardService.isGloballyPaused(tenantId)) return null;

  const requestedStyle: InteractiveMenuStyle = params.style || 'clean_card';

  // Modo Experimental: Botões nativos (`nativeFlowMessage`)
  if (requestedStyle === 'native_buttons' && card.buttons.length > 0 && typeof sock.relayMessage === 'function') {
    try {
      const sent = await sendQueue.enqueue(
        instanceId,
        async () => {
          const protoMsg = buildNativeFlowInteractiveMessage(card);
          const waMsg = generateWAMessageFromContent(jid, protoMsg, {
            userJid: sock?.user?.id || sock?.authState?.creds?.me?.id || jid,
            quoted: quoted || undefined,
          });
          if (!waMsg?.message || !waMsg?.key?.id) {
            throw new Error('Falha ao montar envelope interactiveMessage');
          }
          await sock.relayMessage(jid, waMsg.message, {
            messageId: waMsg.key.id,
            additionalNodes: [
              {
                tag: 'biz',
                attrs: {},
                content: [
                  {
                    tag: 'interactive',
                    attrs: { type: 'native_flow', v: '1' },
                    content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }],
                  },
                ],
              },
            ],
          });
          return waMsg;
        },
        { minDelayMs: 220, maxDelayMs: 480, tenantId }
      );
      if (sent?.key?.id) {
        return { key: sent.key, modeUsed: 'native_buttons', edited: false };
      }
    } catch {
      // Fallback automático e silencioso para cartão limpo editável
    }
  }

  // Modo Enquete Nativa Clicável (100% compatível em iOS/Android/Web + descriptografia de voto real!)
  if (requestedStyle === 'poll_menu' && card.buttons.length >= 2 && typeof sock.sendMessage === 'function') {
    try {
      const pollTitle = `${card.headerTitle}\n${card.body}`.slice(0, 255);
      const optionEntries = card.buttons.slice(0, 12).map((b) => ({
        label: b.label.slice(0, 95),
        buttonId: b.id,
      }));
      const pollValues = optionEntries.map((o) => o.label);
      const generatedSecret = crypto.randomBytes(32);
      const sent = await sendQueue.enqueue(
        instanceId,
        async () =>
          await sock.sendMessage(
            jid,
            {
              poll: {
                name: pollTitle,
                values: pollValues,
                selectableCount: 1,
                messageSecret: generatedSecret,
              },
            },
            quoted ? { quoted } : undefined
          ),
        { minDelayMs: 220, maxDelayMs: 480, tenantId }
      );
      if (sent?.key?.id) {
        const secret =
          sent?.message?.messageContextInfo?.messageSecret ||
          sent?.message?.pollCreationMessage?.contextInfo?.messageSecret ||
          sent?.message?.pollCreationMessageV3?.contextInfo?.messageSecret ||
          generatedSecret;
        const creatorJid =
          sock?.user?.id || sock?.authState?.creds?.me?.id || sent?.key?.participant || jid;
        if (secret) {
          registerTrackedPollMenu({
            pollMsgId: String(sent.key.id),
            groupJid: jid,
            tenantId,
            creatorJid: String(creatorJid),
            encKey: secret instanceof Uint8Array ? secret : new Uint8Array(secret),
            options: optionEntries,
          });
        }
        return { key: sent.key, modeUsed: 'poll_menu', edited: false };
      }
    } catch {
      // Fallback seguro para cartão limpo editável
    }
  }

  // Modo Padrão (ou fallback automático): Cartão Limpo Editável In-Place (0 poluição!)
  if (typeof sendQueue.editOrSendText === 'function') {
    const res = await sendQueue.editOrSendText(instanceId, sock, jid, card.fallbackText, {
      editKey: preferEditInPlace !== false ? editKey : undefined,
      reuseChatAnchor: reuseChatAnchor !== false,
      trackAsChatAnchor: true,
      quoted: editKey ? undefined : quoted,
      tenantId,
    });
    if (!res) return null;
    return { key: res.key, modeUsed: 'clean_card', edited: res.edited };
  }
  const res = await sendQueue.sendHumanizedText(instanceId, sock, jid, card.fallbackText, {
    quoted,
    tenantId,
  });
  if (!res) return null;
  return { key: res?.key, modeUsed: 'clean_card', edited: false };
}
