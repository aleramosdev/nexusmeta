import { v4 as uuidv4 } from 'uuid';
import { whatsappIdentityRepository } from '../../repositories/whatsappIdentityRepository.js';
import type { InstanceQueueTelemetry } from '../../types/index.js';
import { formatNowInTimezone } from '../../utils/timezone.js';
import { botSafetyGuardService } from './botSafetyGuardService.js';
import { mediaStickerToolsService } from './mediaStickerToolsService.js';

interface GroupLookupCacheEntry {
  name: string;
  communityName: string | null;
  participantsCount: number;
  expiresAt: number;
}

const groupMetaCache = new Map<string, GroupLookupCacheEntry>();

function normalizeJidForMentions(jid?: string | null): string {
  if (!jid) return '';
  const raw = String(jid).trim();
  if (!raw) return '';
  const [userPart, domainPart] = raw.split('@');
  const cleanUser = (userPart || '').split(':')[0].trim();
  if (!cleanUser) return '';
  const domain = (domainPart || 's.whatsapp.net').trim().toLowerCase();
  if (domain === 'g.us' || domain === 'lid' || domain === 's.whatsapp.net') {
    return `${cleanUser}@${domain}`;
  }
  return `${cleanUser}@s.whatsapp.net`;
}

async function resolveGroupQuickMeta(groupJid: string, sock?: any): Promise<GroupLookupCacheEntry> {
  const now = Date.now();
  const cached = groupMetaCache.get(groupJid);
  if (cached && cached.expiresAt > now) return cached;

  let name = '';
  let communityName: string | null = null;
  let participantsCount = 0;

  try {
    const row = await whatsappIdentityRepository.findGroupQuickMeta(groupJid);
    if (row) {
      name = String(row.name || '').trim();
      communityName = row.community_name ? String(row.community_name).trim() : null;
      participantsCount = Number(row.participants_count || 0);
    }
  } catch {}

  if (!name && typeof sock?.groupMetadata === 'function') {
    try {
      const meta = await sock.groupMetadata(groupJid);
      if (meta?.subject) name = String(meta.subject).trim();
      if (Array.isArray(meta?.participants)) participantsCount = meta.participants.length;
    } catch {}
  }

  const entry: GroupLookupCacheEntry = {
    name: name || 'Grupo',
    communityName,
    participantsCount,
    expiresAt: now + 60_000,
  };
  groupMetaCache.set(groupJid, entry);
  return entry;
}

interface PacingWindow {
  minDelayMs: number;
  maxDelayMs: number;
}

interface TelemetryState {
  pendingCount: number;
  processedCount: number;
  failedCount: number;
  lastDelayMs: number | null;
  lastSentAt: string | null;
  lastError: string | null;
}

export interface EnqueueOptions {
  minDelayMs?: number;
  maxDelayMs?: number;
  retries?: number;
  tenantId?: string;
  bypassKillSwitch?: boolean;
  persistMeta?: {
    tenantId: string;
    targetJid: string;
    jobType?: string;
    payload?: Record<string, any>;
  };
}

interface ChatAnchorEntry {
  key: any;
  createdAt: number;
  updatedAt: number;
  messagesSinceAnchor: number;
}

const CHAT_ANCHOR_TTL_MS = 12 * 60_000; // 12 min (dentro da janela nativa de 15 min de edição do WhatsApp)
const CHAT_ANCHOR_MAX_INTERVENING_MSGS = 6; // se > 6 mensagens humanas passaram, envia nova mensagem no rodapé

class SendQueueManager {
  private queues = new Map<string, Promise<any>>();
  private pacing = new Map<string, PacingWindow>();
  private telemetry = new Map<string, TelemetryState>();
  private instanceTenantMap = new Map<string, string>();
  private abortEpochByTenant = new Map<string, number>();
  private chatAnchors = new Map<string, ChatAnchorEntry>();

  constructor() {
    botSafetyGuardService.onKillSwitchActivated((tenantId) => {
      this.abortPendingForTenant(tenantId);
    });
  }

  private anchorMapKey(instanceId: string, jid: string): string {
    return `${instanceId}:${jid}`;
  }

  public noteIncomingChatMessage(jid: string): void {
    if (!jid) return;
    const suffix = `:${jid}`;
    for (const [k, entry] of this.chatAnchors.entries()) {
      if (k.endsWith(suffix)) {
        entry.messagesSinceAnchor += 1;
      }
    }
  }

  public getChatAnchorKey(instanceId: string, jid: string): any | null {
    const k = this.anchorMapKey(instanceId, jid);
    const entry = this.chatAnchors.get(k);
    if (!entry || !entry.key?.id) return null;
    if (
      Date.now() - entry.createdAt > CHAT_ANCHOR_TTL_MS ||
      entry.messagesSinceAnchor > CHAT_ANCHOR_MAX_INTERVENING_MSGS
    ) {
      this.chatAnchors.delete(k);
      return null;
    }
    return entry.key;
  }

  public setChatAnchorKey(instanceId: string, jid: string, key: any): void {
    if (!instanceId || !jid || !key?.id) return;
    const k = this.anchorMapKey(instanceId, jid);
    const now = Date.now();
    const existing = this.chatAnchors.get(k);
    this.chatAnchors.set(k, {
      key,
      createdAt: existing && existing.key?.id === key.id ? existing.createdAt : now,
      updatedAt: now,
      messagesSinceAnchor: 0,
    });
    if (this.chatAnchors.size > 3000) {
      const oldestKey = this.chatAnchors.keys().next().value;
      if (oldestKey) this.chatAnchors.delete(oldestKey);
    }
  }

  public clearChatAnchor(instanceId: string, jid: string): void {
    if (!jid) return;
    if (instanceId) {
      this.chatAnchors.delete(this.anchorMapKey(instanceId, jid));
      return;
    }
    const suffix = `:${jid}`;
    for (const k of Array.from(this.chatAnchors.keys())) {
      if (k.endsWith(suffix)) this.chatAnchors.delete(k);
    }
  }

  public registerInstanceTenant(instanceId: string, tenantId: string): void {
    if (instanceId && tenantId) {
      this.instanceTenantMap.set(instanceId, tenantId);
    }
  }

  public getTenantForInstance(instanceId: string): string | null {
    return this.instanceTenantMap.get(instanceId) || null;
  }

  public abortPendingForTenant(tenantId: string): void {
    if (!tenantId) return;
    const prev = this.abortEpochByTenant.get(tenantId) || 0;
    this.abortEpochByTenant.set(tenantId, prev + 1);
  }

  private async isBlockedByKillSwitch(
    instanceId: string,
    options?: { tenantId?: string; bypassKillSwitch?: boolean; persistMeta?: { tenantId?: string } },
    enqueuedEpoch?: number
  ): Promise<boolean> {
    if (options?.bypassKillSwitch) return false;
    const tenantId =
      options?.tenantId || options?.persistMeta?.tenantId || this.instanceTenantMap.get(instanceId) || null;
    if (!tenantId) return false;
    if (enqueuedEpoch !== undefined && (this.abortEpochByTenant.get(tenantId) || 0) !== enqueuedEpoch) {
      return true;
    }
    return await botSafetyGuardService.isGloballyPaused(tenantId).catch(() => false);
  }

  private ensureTelemetry(instanceId: string): TelemetryState {
    let state = this.telemetry.get(instanceId);
    if (!state) {
      state = {
        pendingCount: 0,
        processedCount: 0,
        failedCount: 0,
        lastDelayMs: null,
        lastSentAt: null,
        lastError: null,
      };
      this.telemetry.set(instanceId, state);
    }
    return state;
  }

  public setInstancePacing(instanceId: string, minDelayMs: number, maxDelayMs: number): void {
    const safeMin = Math.max(300, Math.min(30000, Math.round(Number(minDelayMs) || 1100)));
    const safeMax = Math.max(safeMin, Math.min(45000, Math.round(Number(maxDelayMs) || safeMin + 900)));
    this.pacing.set(instanceId, { minDelayMs: safeMin, maxDelayMs: safeMax });
  }

  public getInstanceTelemetry(instanceId: string): InstanceQueueTelemetry {
    const t = this.ensureTelemetry(instanceId);
    const p = this.pacing.get(instanceId) || { minDelayMs: 1800, maxDelayMs: 4200 };
    return {
      pendingCount: t.pendingCount,
      processedCount: t.processedCount,
      failedCount: t.failedCount,
      minDelayMs: p.minDelayMs,
      maxDelayMs: p.maxDelayMs,
      lastDelayMs: t.lastDelayMs,
      lastSentAt: t.lastSentAt,
      lastError: t.lastError,
    };
  }

  public getAllTelemetry(): Record<string, InstanceQueueTelemetry> {
    const result: Record<string, InstanceQueueTelemetry> = {};
    const ids = new Set([...this.pacing.keys(), ...this.telemetry.keys()]);
    for (const id of ids) {
      result[id] = this.getInstanceTelemetry(id);
    }
    return result;
  }

  public enqueue<T>(instanceId: string, fn: () => Promise<T>, options?: EnqueueOptions): Promise<T> {
    const stats = this.ensureTelemetry(instanceId);
    stats.pendingCount += 1;
    const maxRetries = Math.max(0, Math.min(3, options?.retries ?? 0));

    let persistId: string | null = null;
    if (options?.persistMeta) {
      persistId = uuidv4();
      const meta = options.persistMeta;
      void whatsappIdentityRepository
        .insertOutboundQueueJob({
          id: persistId,
          tenantId: meta.tenantId,
          instanceId,
          targetJid: meta.targetJid,
          jobType: meta.jobType || 'text',
          payloadJson: JSON.stringify(meta.payload || {}),
          maxAttempts: maxRetries + 1,
        })
        .catch(() => {});
    }

    const effectiveTenantId =
      options?.tenantId || options?.persistMeta?.tenantId || this.instanceTenantMap.get(instanceId) || null;
    const enqueuedEpoch = effectiveTenantId ? this.abortEpochByTenant.get(effectiveTenantId) || 0 : 0;

    const prev = this.queues.get(instanceId) || Promise.resolve();
    const next = prev
      .catch(() => {})
      .then(async () => {
        try {
          if (await this.isBlockedByKillSwitch(instanceId, options, enqueuedEpoch)) {
            if (persistId) {
              void whatsappIdentityRepository
                .updateOutboundQueueJobStatus({
                  id: persistId,
                  status: 'failed',
                  attempts: 0,
                  lastError: 'Cancelado pelo Kill Switch Global',
                })
                .catch(() => {});
            }
            return null as unknown as T;
          }

          if (persistId) {
            void whatsappIdentityRepository
              .updateOutboundQueueJobStatus({ id: persistId, status: 'processing' })
              .catch(() => {});
          }

          let attempt = 0;
          let lastErr: unknown;
          let res!: T;
          while (attempt <= maxRetries) {
            if (await this.isBlockedByKillSwitch(instanceId, options, enqueuedEpoch)) {
              return null as unknown as T;
            }
            try {
              attempt += 1;
              res = await fn();
              lastErr = undefined;
              break;
            } catch (err) {
              lastErr = err;
              if (attempt <= maxRetries) {
                await new Promise((r) => setTimeout(r, 350 * attempt));
              }
            }
          }

          if (lastErr !== undefined) {
            stats.failedCount += 1;
            stats.lastError = String((lastErr as any)?.message || lastErr || 'Erro na fila de envio').slice(0, 240);
            if (persistId) {
              void whatsappIdentityRepository
                .updateOutboundQueueJobStatus({
                  id: persistId,
                  status: 'failed',
                  attempts: attempt,
                  lastError: stats.lastError,
                })
                .catch(() => {});
            }
            throw lastErr;
          }

          stats.processedCount += 1;
          stats.lastSentAt = new Date().toISOString();
          if (persistId) {
            void whatsappIdentityRepository
              .updateOutboundQueueJobStatus({ id: persistId, status: 'completed', attempts: attempt })
              .catch(() => {});
          }

          // Pacing humano anti-ban configurável por chip (com fallback seguro)
          const registered = this.pacing.get(instanceId);
          const minMs = Math.max(150, Number(options?.minDelayMs ?? registered?.minDelayMs ?? 1100));
          const maxMs = Math.max(minMs, Number(options?.maxDelayMs ?? registered?.maxDelayMs ?? 2000));
          const delayMs = minMs + Math.floor(Math.random() * (maxMs - minMs + 1));
          stats.lastDelayMs = delayMs;
          await new Promise((r) => setTimeout(r, delayMs));
          return res;
        } finally {
          stats.pendingCount = Math.max(0, stats.pendingCount - 1);
        }
      });
    this.queues.set(instanceId, next);
    return next;
  }

  /**
   * Simula comportamento humano realista ao ler mensagem recebida
   */
  public async simulateHumanRead(sock: any, msgKey: any): Promise<void> {
    if (!sock || !msgKey) return;
    try {
      await new Promise((r) => setTimeout(r, 450 + Math.floor(Math.random() * 550)));
      await sock.readMessages([msgKey]).catch(() => {});
    } catch {}
  }

  public async sendHumanizedText(
    instanceId: string,
    sock: any,
    jid: string,
    text: string,
    options?: {
      mentions?: string[];
      groupMentions?: Array<{ groupJid: string; groupSubject: string }>;
      quoted?: any;
      simulateTyping?: boolean;
      splitLongMessages?: boolean;
      readKey?: any;
      groupName?: string;
      communityName?: string | null;
      senderName?: string;
      timezone?: string;
      tenantId?: string;
      bypassKillSwitch?: boolean;
    }
  ): Promise<any> {
    if (!sock || !jid || !text?.trim()) return null;
    if (await this.isBlockedByKillSwitch(instanceId, options)) return null;

    const isGroupChat = jid.endsWith('@g.us');
    let workingText = text.trim();

    const normalizedMentions = Array.from(
      new Set((options?.mentions || []).map((m) => normalizeJidForMentions(m)).filter(Boolean))
    );
    const groupMentionsList: Array<{ groupJid: string; groupSubject: string }> = Array.isArray(options?.groupMentions)
      ? [...options!.groupMentions!]
      : [];

    const hasTemplateOrGroupTag =
      /\{(?:grupo|nome_grupo|comunidade|total_membros|mencao|mention|nome|usuario|hora|data|mencao_grupo)\}/i.test(
        workingText
      ) ||
      /@\{grupo\}/i.test(workingText) ||
      /(?:^|\s)@grupo(?=\b|\s|$|[.,!?:;])/i.test(workingText) ||
      (isGroupChat && workingText.includes(`@${jid}`));

    if (hasTemplateOrGroupTag) {
      const grpMeta = isGroupChat
        ? await resolveGroupQuickMeta(jid, sock)
        : {
            name: options?.groupName || 'Grupo',
            communityName: options?.communityName || null,
            participantsCount: 0,
            expiresAt: 0,
          };
      const effectiveGroupName = options?.groupName || grpMeta.name || 'Grupo';
      const effectiveCommName = options?.communityName || grpMeta.communityName || effectiveGroupName;
      const clock = formatNowInTimezone(options?.timezone || 'America/Sao_Paulo');

      // Se o texto usar @{grupo}, {mencao_grupo}, @grupo ou @<groupJid>, converte em Menção Nativa de Grupo do WhatsApp (groupMentions)
      const wantsNativeGroupMention =
        isGroupChat &&
        (/@\{grupo\}/i.test(workingText) ||
          /\{mencao_grupo\}/i.test(workingText) ||
          /(?:^|\s)@grupo(?=\b|\s|$|[.,!?:;])/i.test(workingText) ||
          workingText.includes(`@${jid}`));

      if (wantsNativeGroupMention) {
        workingText = workingText
          .replace(/@\{grupo\}/gi, `@${jid}`)
          .replace(/\{mencao_grupo\}/gi, `@${jid}`)
          .replace(/(^|\s)@grupo(?=\b|\s|$|[.,!?:;])/gi, `$1@${jid}`);
        if (!groupMentionsList.some((gm) => gm.groupJid === jid)) {
          groupMentionsList.push({ groupJid: jid, groupSubject: effectiveGroupName });
        }
      }

      const firstMentionUser = normalizedMentions[0] ? normalizedMentions[0].split('@')[0] : '';
      const fallbackMentionTag = firstMentionUser
        ? `@${firstMentionUser}`
        : options?.senderName
          ? `@${options.senderName}`
          : '@membro';

      workingText = workingText
        .replace(/\{grupo\}/gi, effectiveGroupName)
        .replace(/\{nome_grupo\}/gi, effectiveGroupName)
        .replace(/\{comunidade\}/gi, effectiveCommName)
        .replace(/\{total_membros\}/gi, String(grpMeta.participantsCount || 0))
        .replace(/\{mencao\}/gi, fallbackMentionTag)
        .replace(/\{mention\}/gi, fallbackMentionTag)
        .replace(/\{nome\}/gi, options?.senderName || 'Membro')
        .replace(/\{usuario\}/gi, options?.senderName || 'Membro')
        .replace(/\{hora\}/gi, clock.timeHHMM)
        .replace(/\{data\}/gi, clock.dateBR);
    }

    // Auto-detecta tags numéricas @5511999999999 ou @12345678901234 no texto que ainda não estejam em normalizedMentions
    const inlineNumberMatches = workingText.match(/@(\d{8,20})(?!@)/g) || [];
    if (inlineNumberMatches.length > 0) {
      let groupParticipants: any[] = [];
      if (isGroupChat && typeof sock?.groupMetadata === 'function') {
        try {
          const meta = await sock.groupMetadata(jid);
          groupParticipants = Array.isArray(meta?.participants) ? meta.participants : [];
        } catch {}
      }
      for (const rawTag of inlineNumberMatches) {
        const digits = rawTag.slice(1);
        const alreadyIncluded = normalizedMentions.some((m) => m.split('@')[0] === digits);
        if (alreadyIncluded) continue;
        const matchedPart = groupParticipants.find((p: any) => {
          const pUser = String(p?.id || '').split('@')[0].split(':')[0];
          const pPhone = String(p?.phoneNumber || '').replace(/\D/g, '');
          return pUser === digits || pPhone === digits;
        });
        if (matchedPart?.id) {
          const norm = normalizeJidForMentions(matchedPart.id);
          if (norm && !normalizedMentions.includes(norm)) normalizedMentions.push(norm);
        } else {
          const fallbackJid = `${digits}@s.whatsapp.net`;
          if (!normalizedMentions.includes(fallbackJid)) normalizedMentions.push(fallbackJid);
        }
      }
    }

    const shouldSplit = options?.splitLongMessages !== false;
    const chunks = shouldSplit ? splitTextNaturally(workingText, 1800) : [workingText];
    const effectiveTenantId = options?.tenantId || this.instanceTenantMap.get(instanceId) || null;
    const enqueuedEpoch = effectiveTenantId ? this.abortEpochByTenant.get(effectiveTenantId) || 0 : 0;

    return this.enqueue(
      instanceId,
      async () => {
        if (await this.isBlockedByKillSwitch(instanceId, options, enqueuedEpoch)) return null;

        // Marca como lido naturalmente antes de comecar a responder
        if (options?.readKey || options?.quoted?.key) {
          await this.simulateHumanRead(sock, options?.readKey || options?.quoted?.key);
        }

        const doTyping = options?.simulateTyping !== false;
        let lastSent: any = null;

        for (let i = 0; i < chunks.length; i++) {
          if (await this.isBlockedByKillSwitch(instanceId, options, enqueuedEpoch)) return lastSent;

          const chunk = chunks[i];
          if (doTyping) {
            try {
              await sock.presenceSubscribe(jid).catch(() => {});
              await sock.sendPresenceUpdate('composing', jid).catch(() => {});
              // Ritmo de digitacao humana (~35-55 ms por caractere com jitter, entre 900ms e 4200ms)
              const jitter = 200 + Math.floor(Math.random() * 450);
              const delayMs = Math.min(Math.max(chunk.length * 24 + jitter, 900), 4200);
              await new Promise((r) => setTimeout(r, delayMs));
              await sock.sendPresenceUpdate('paused', jid).catch(() => {});
            } catch {}
          }

          // Re-checa imediatamente após delay de digitação caso o Pânico tenha sido acionado no meio!
          if (await this.isBlockedByKillSwitch(instanceId, options, enqueuedEpoch)) return lastSent;

          const msgPayload: any = { text: chunk };
          const chunkHasMention = chunk.includes('@');
          if (normalizedMentions.length > 0 && (i === 0 || chunkHasMention)) {
            msgPayload.mentions = normalizedMentions;
          }
          if (groupMentionsList.length > 0 && (i === 0 || chunk.includes(`@${jid}`))) {
            msgPayload.contextInfo = {
              ...(msgPayload.contextInfo || {}),
              groupMentions: groupMentionsList,
              nonJidMentions: 1,
            };
            msgPayload.mentionAll = true;
          }
          lastSent = await sock.sendMessage(
            jid,
            msgPayload,
            i === 0 && options?.quoted ? { quoted: options.quoted } : undefined
          );

          if (i < chunks.length - 1) {
            await new Promise((r) => setTimeout(r, 700 + Math.floor(Math.random() * 500)));
          }
        }
        return lastSent;
      },
      { tenantId: options?.tenantId, bypassKillSwitch: options?.bypassKillSwitch }
    );
  }

  /**
   * Edita uma mensagem anterior do próprio bot no WhatsApp (evita poluição de chat em !menu, !play, !pdf, !estudo e comandos).
   * - Quando `reuseChatAnchor` é true e `editKey` não é informado, reaproveita automaticamente a última mensagem editável do bot naquele chat (se < 12 min e <= 6 mensagens humanas desde então).
   * - Preserva sempre a chave original `editKey` no retorno para permitir múltiplas edições consecutivas;
   * - Se a edição falhar (ex: mensagem antiga > 15 min ou mídia) ou não houver âncora recente, envia nova mensagem única sem quebrar em chunks.
   */
  public async editOrSendText(
    instanceId: string,
    sock: any,
    jid: string,
    text: string,
    options?: {
      editKey?: any;
      reuseChatAnchor?: boolean;
      trackAsChatAnchor?: boolean;
      mentions?: string[];
      quoted?: any;
      tenantId?: string;
      bypassKillSwitch?: boolean;
    }
  ): Promise<{ key: any; edited: boolean } | null> {
    if (!sock || !jid || !text?.trim()) return null;
    if (await this.isBlockedByKillSwitch(instanceId, options)) return null;

    const workingText = text.trim();
    const normalizedMentions = Array.from(
      new Set((options?.mentions || []).map((m) => normalizeJidForMentions(m)).filter(Boolean))
    );
    const effectiveTenantId = options?.tenantId || this.instanceTenantMap.get(instanceId) || null;
    const enqueuedEpoch = effectiveTenantId ? this.abortEpochByTenant.get(effectiveTenantId) || 0 : 0;
    const shouldTrack = options?.trackAsChatAnchor !== false;

    return this.enqueue(
      instanceId,
      async () => {
        if (await this.isBlockedByKillSwitch(instanceId, options, enqueuedEpoch)) return null;

        const payload: any = { text: workingText };
        if (normalizedMentions.length > 0) {
          payload.mentions = normalizedMentions;
        }

        const resolvedEditKey =
          options?.editKey?.id
            ? options.editKey
            : options?.reuseChatAnchor
              ? this.getChatAnchorKey(instanceId, jid)
              : null;

        if (resolvedEditKey?.id) {
          try {
            await sock.sendMessage(jid, { ...payload, edit: resolvedEditKey });
            // Importante no protocolo WhatsApp/Baileys: edições seguintes devem sempre mirar a `editKey` ORIGINAL!
            if (shouldTrack) {
              this.setChatAnchorKey(instanceId, jid, resolvedEditKey);
            }
            return { key: resolvedEditKey, edited: true };
          } catch {
            // Fallback seguro para novo envio caso o protocolo recuse a edição
            this.clearChatAnchor(instanceId, jid);
          }
        }

        const sent = await sock.sendMessage(
          jid,
          payload,
          options?.quoted ? { quoted: options.quoted } : undefined
        );
        const newKey = sent?.key || null;
        if (shouldTrack && newKey?.id) {
          this.setChatAnchorKey(instanceId, jid, newKey);
        }
        return { key: newKey, edited: false };
      },
      { minDelayMs: 250, maxDelayMs: 550, tenantId: options?.tenantId, bypassKillSwitch: options?.bypassKillSwitch }
    );
  }

  /**
   * Envia Nota de Voz PTT 100% compatível com iOS, Android e WhatsApp Web:
   * - Garante transcodificação OGG Opus (audio/ogg; codecs=opus, mono 48kHz, libopus voip)
   * - Anexa duração real (seconds) e waveform (64 bytes) para renderização nativa da onda
   * - Simula presença 'recording' -> envio -> 'paused'
   */
  public async sendVoiceNotePtt(
    instanceId: string,
    sock: any,
    jid: string,
    audioBuffer: Buffer,
    options?: {
      mimetype?: string;
      seconds?: number;
      waveform?: Uint8Array;
      quoted?: any;
      tenantId?: string;
      bypassKillSwitch?: boolean;
      alreadyOpus?: boolean;
    }
  ): Promise<any> {
    if (!sock || !jid || !Buffer.isBuffer(audioBuffer) || audioBuffer.length < 128) return null;
    if (await this.isBlockedByKillSwitch(instanceId, options)) return null;

    const isOggMagic = audioBuffer.length >= 4 && audioBuffer.subarray(0, 4).toString('ascii') === 'OggS';
    const isAlreadyValidOpus =
      Boolean(options?.alreadyOpus) ||
      (isOggMagic && String(options?.mimetype || '').toLowerCase().includes('opus'));

    let finalBuf = audioBuffer;
    let finalMime = isAlreadyValidOpus ? 'audio/ogg; codecs=opus' : options?.mimetype || 'audio/ogg; codecs=opus';
    let finalSeconds = options?.seconds;
    let finalWaveform = options?.waveform;

    if (!isAlreadyValidOpus || !finalSeconds || !finalWaveform) {
      try {
        const norm = await mediaStickerToolsService.transcodeToWhatsAppPttOpus(audioBuffer);
        finalBuf = norm.buffer;
        finalMime = norm.mimetype;
        finalSeconds = norm.seconds;
        finalWaveform = norm.waveform;
      } catch {}
    }

    return this.enqueue(
      instanceId,
      async () => {
        if (await this.isBlockedByKillSwitch(instanceId, options)) return null;
        await sock.sendPresenceUpdate?.('recording', jid).catch(() => {});
        const payload: any = {
          audio: finalBuf,
          mimetype: finalMime,
          ptt: true,
        };
        if (finalSeconds && finalSeconds > 0) payload.seconds = Math.round(finalSeconds);
        if (finalWaveform && finalWaveform.length > 0) payload.waveform = finalWaveform;
        const sent = await sock.sendMessage(jid, payload, options?.quoted ? { quoted: options.quoted } : undefined);
        await sock.sendPresenceUpdate?.('paused', jid).catch(() => {});
        return sent;
      },
      { minDelayMs: 350, maxDelayMs: 800, tenantId: options?.tenantId, bypassKillSwitch: options?.bypassKillSwitch }
    );
  }
}

function splitTextNaturally(text: string, maxChunkLen: number): string[] {
  if (text.length <= maxChunkLen) return [text];
  const paragraphs = text.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = '';

  for (const para of paragraphs) {
    if ((current ? current + '\n\n' + para : para).length <= maxChunkLen) {
      current = current ? current + '\n\n' + para : para;
    } else {
      if (current) chunks.push(current);
      if (para.length <= maxChunkLen) {
        current = para;
      } else {
        chunks.push(para);
        current = '';
      }
    }
  }
  if (current) chunks.push(current);
  return chunks.length > 0 ? chunks : [text];
}

export const sendQueue = new SendQueueManager();
