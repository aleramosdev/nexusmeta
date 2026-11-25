import { downloadMediaMessage } from '@whiskeysockets/baileys';
import { groupsRepository } from '../../repositories/groupsRepository.js';
import { moderationRepository } from '../../repositories/moderationRepository.js';
import { fridayEngine } from '../ai/fridayEngine.js';
import { aiUsageService } from '../ai/aiUsageService.js';
import { logService } from '../audit/logService.js';
import { webhookDispatcher } from '../audit/webhookDispatcher.js';
import { workflowEngine } from '../automation/workflowEngine.js';
import { scanBufferForQrCode } from '../security/qrScannerService.js';
import { universalHashService } from '../security/universalHashService.js';
import {
  type GroupRecord,
  notifyCommunityStaff,
  notifyStaffMovement,
  rotateGroupInviteLink,
} from './groupHelper.js';
import { blacklistService } from './blacklistService.js';
import { botSafetyGuardService } from './botSafetyGuardService.js';
import { cleanJidDigits, jidResolver } from './jidResolver.js';
import { sendQueue } from './sendQueue.js';
import type { GroupConfig, ProtectionPenalty } from '../../types/index.js';

const URL_REGEX = /((?:https?:\/\/)?(?:www\.)?[a-zA-Z0-9-]+\.[a-zA-Z]{2,}(?:\/[^\s]*)?)/gi;
const WA_LINK_REGEX = /(chat\.whatsapp\.com\/[A-Za-z0-9]+|wa\.me\/[0-9]+)/i;

const inFlightMediaAnalysis = new Map<string, Promise<any>>();

const AUDIO_SCAM_RE =
  /(pix\s*(pra|para|meu|chave)|deposita|transfer[eê]ncia\s*urgente|link\s*no\s*(perfil|pv|bio)|arroba\s+|ponto\s+com|wa\.me|chat\.whatsapp|ganhe\s+dinheiro|renda\s+extra|urubu\s+do\s+pix|clona\s+cart[aã]o|aposta\s+certa|tigrinho|casa\s+de\s+aposta)/i;

function isAudioSilentOrTooShort(audioNode: any): { skip: boolean; reason?: string } {
  const seconds = Number(audioNode?.seconds || 0);
  if (seconds > 0 && seconds <= 1) {
    return { skip: true, reason: 'áudio curto <= 1s' };
  }
  const wf = audioNode?.waveform;
  if (wf && (Buffer.isBuffer(wf) || wf instanceof Uint8Array) && wf.length >= 16) {
    let sum = 0;
    for (let i = 0; i < wf.length; i++) sum += Number(wf[i] || 0);
    if (sum / wf.length < 3) {
      return { skip: true, reason: 'onda sonora silenciosa' };
    }
  }
  return { skip: false };
}

class ModerationEngine {
  private msgFloodMap = new Map<string, number[]>();
  private stickerFloodMap = new Map<string, number[]>();
  private raidJoinMap = new Map<string, number[]>();
  private repeatSpamMap = new Map<string, { text: string; count: number; firstAt: number }>();

  private pruneMap<T>(map: Map<string, T>): void {
    if (map.size <= 2000) return;
    const excess = map.size - 1500;
    let i = 0;
    for (const k of map.keys()) {
      map.delete(k);
      if (++i >= excess) break;
    }
  }

  private hasDisallowedLink(candidateText: string, cfg: GroupRecord['config']): boolean {
    if (!candidateText || cfg.antiLinkMode === 'off') return false;
    if (cfg.antiLinkMode === 'whatsapp_groups_only') {
      return WA_LINK_REGEX.test(candidateText);
    }
    if (cfg.antiLinkMode === 'block_all') {
      const hit = URL_REGEX.test(candidateText);
      URL_REGEX.lastIndex = 0;
      return hit;
    }
    if (cfg.antiLinkMode === 'whitelist_only') {
      const matches = candidateText.match(URL_REGEX) || [];
      URL_REGEX.lastIndex = 0;
      const whitelist = (cfg.linkWhitelist || []).map((w) => w.toLowerCase().trim()).filter(Boolean);
      return matches.some((url) => {
        const lowerUrl = url.toLowerCase();
        return !whitelist.some((allowed) => lowerUrl.includes(allowed));
      });
    }
    return false;
  }

  public async checkAntiRaidOnJoin(params: {
    tenantId: string;
    instanceId: string;
    sock: any;
    group: GroupRecord;
    globalAdminGroupJid?: string | null;
    addedCount: number;
  }): Promise<boolean> {
    const { tenantId, instanceId, sock, group, globalAdminGroupJid, addedCount } = params;
    if (!group.config.antiRaidEnabled) return false;

    const key = `${tenantId}:${group.groupJid}`;
    const now = Date.now();
    const windowMs = (group.config.antiRaidWindowSeconds || 15) * 1000;
    const recent = (this.raidJoinMap.get(key) || []).filter((t) => now - t <= windowMs);
    for (let i = 0; i < addedCount; i++) recent.push(now);
    this.raidJoinMap.set(key, recent);

    if (recent.length >= (group.config.antiRaidMaxJoins || 6)) {
      this.raidJoinMap.set(key, []);
      try {
        await sock.groupSettingUpdate(group.groupJid, 'announcement');
        if (group.config.inviteAutoRevokeOnLeak !== false) {
          await rotateGroupInviteLink({
            tenantId,
            instanceId,
            sock,
            groupJid: group.groupJid,
            groupName: group.name,
            globalAdminGroupJid,
            reason: `[ANTI-RAID] Pico de ${recent.length} entradas em ${group.config.antiRaidWindowSeconds || 60}s (0 tokens)`,
            notifyStaff: false,
          }).catch(() => {});
        }
        await sendQueue.sendHumanizedText(
          instanceId,
          sock,
          group.groupJid,
          '[ALERTA] *DEFESA ANTI-RAID ATIVADA*\nEntrada em massa detectada! O grupo foi fechado temporariamente para proteção. Administradores notificados.'
        );
        await notifyStaffMovement({
          tenantId,
          instanceId,
          sock,
          group,
          globalAdminGroupJid,
          category: 'admin_action',
          actionTitle: 'ALERTA ANTI-RAID',
          actorName: 'Blindagem Automática',
          details: `Grupo fechado automaticamente após pico de ${recent.length} entradas em ${group.config.antiRaidWindowSeconds}s.`,
        });
        await logService.record({
          tenantId,
          instanceId,
          category: 'moderation',
          severity: 'warn',
          groupJid: group.groupJid,
          groupName: group.name,
          title: `Anti-Raid ativado em ${group.name}`,
          actionTaken: 'group_locked_antiraid',
          details: { joinsDetected: recent.length, windowSeconds: group.config.antiRaidWindowSeconds },
        });
        return true;
      } catch {}
    }
    return false;
  }

  public async handleGroupMessage(params: {
    tenantId: string;
    instanceId: string;
    sock: any;
    group: GroupRecord;
    globalAdminGroupJid?: string | null;
    msg: any;
    senderJid: string;
    senderName: string;
    text: string;
    isAdmin: boolean;
  }): Promise<{ blocked: boolean; reason?: string }> {
    const { tenantId, instanceId, sock, group, globalAdminGroupJid, msg, senderJid, senderName, text, isAdmin } = params;
    const cfg = group.config;

    // 1. Admins não sofrem bloqueios automáticos de moderação (exceto comando explícito)
    if (isAdmin) return { blocked: false };

    // 2. Checa Blacklist & DDI Internacional em toda mensagem
    const bl = await blacklistService.checkMember({
      tenantId,
      groupJid: group.groupJid,
      communityId: group.communityId,
      memberJid: senderJid,
      groupConfig: cfg,
    });

    if (bl.blocked) {
      await this.deleteMessageSafely(sock, group.groupJid, msg);
      await this.kickMemberSafely(sock, group.groupJid, senderJid);
      if (group.botIsAdmin && cfg.inviteAutoRevokeOnLeak) {
        await rotateGroupInviteLink({
          tenantId,
          instanceId,
          sock,
          groupJid: group.groupJid,
          groupName: group.name,
          globalAdminGroupJid,
          reason: `[AUTO-REVOKE] Regra ${bl.entryType || 'BLACKLIST'} acionada por ${senderName} (0 tokens)`,
          notifyStaff: false,
        }).catch(() => {});
      }
      await logService.record({
        tenantId,
        instanceId,
        category: 'blacklist',
        severity: 'action',
        groupJid: group.groupJid,
        groupName: group.name,
        targetJid: senderJid,
        targetName: senderName,
        title: `Bloqueio automático (${bl.entryType}): ${senderName}`,
        actionTaken: 'message_deleted_and_kicked',
        details: { reason: bl.reason, resolvedPhone: bl.resolvedPhone, messageText: text },
      });
      await notifyStaffMovement({
        tenantId,
        instanceId,
        sock,
        group,
        globalAdminGroupJid,
        category: 'moderation_delete',
        actionTitle: 'Blacklist / DDI Acionada',
        actorName: 'Blindagem Automática',
        targetName: senderName,
        targetJid: senderJid,
        details: `Motivo: ${bl.reason}. Mensagem apagada e usuário removido.`,
        excerpt: text || undefined,
      });
      return { blocked: true, reason: bl.reason };
    }

    const messageContent = msg.message || {};
    const contextInfo =
      messageContent.extendedTextMessage?.contextInfo ||
      messageContent.imageMessage?.contextInfo ||
      messageContent.videoMessage?.contextInfo ||
      messageContent.audioMessage?.contextInfo ||
      messageContent.stickerMessage?.contextInfo ||
      {};

    // 2b. Usuário mutado no grupo
    if (await this.isUserMuted(tenantId, group.groupJid, senderJid)) {
      await this.deleteMessageSafely(sock, group.groupJid, msg);
      await logService
        .record({
          tenantId,
          instanceId,
          category: 'moderation',
          severity: 'action',
          groupJid: group.groupJid,
          groupName: group.name,
          targetJid: senderJid,
          targetName: senderName,
          title: `Mensagem de usuário mutado apagada em ${group.name}`,
          actionTaken: 'muted_message_deleted',
          details: { originalText: text?.slice(0, 200) || null },
        })
        .catch(() => {});
      await notifyStaffMovement({
        tenantId,
        instanceId,
        sock,
        group,
        globalAdminGroupJid,
        category: 'moderation_delete',
        actionTitle: 'Mensagem de Mutado Apagada',
        actorName: 'Moderação Automática',
        targetName: senderName,
        targetJid: senderJid,
        details: 'Usuário está mutado no grupo — mensagem removida automaticamente.',
        excerpt: text || undefined,
      }).catch(() => {});
      return { blocked: true, reason: 'Usuário mutado neste grupo.' };
    }

    // 2c. Proteções Avançadas de Mensagens & Mídias (100% configuráveis com punição individual)
    const ep = cfg.extraProtections;
    if (ep) {
      const epFallback: ProtectionPenalty = ep.extraPenalty || 'delete_warn';

      if (ep.stickerOnlyMode && !messageContent.stickerMessage) {
        return await this.applyViolation({
          ...params,
          reason: 'Modo Figurinha ativo: apenas figurinhas são permitidas no grupo.',
          penalty: this.resolvePenalty(cfg, 'stickerOnlyMode', epFallback),
        });
      }

      if (
        ep.antiPayment &&
        (messageContent.requestPaymentMessage ||
          messageContent.sendPaymentMessage ||
          messageContent.declinePaymentRequestMessage ||
          messageContent.cancelPaymentRequestMessage ||
          messageContent.viewOnceMessage?.message?.requestPaymentMessage ||
          messageContent.viewOnceMessageV2?.message?.requestPaymentMessage ||
          messageContent.interactiveMessage?.nativeFlowMessage?.buttons?.some?.((b: any) =>
            String(b?.name || '').toLowerCase().includes('payment')
          ))
      ) {
        return await this.applyViolation({
          ...params,
          reason: 'Pedido/envio de pagamento bloqueado neste grupo.',
          penalty: this.resolvePenalty(cfg, 'antiPayment', epFallback),
        });
      }

      if (ep.antiCatalog && (messageContent.productMessage || messageContent.orderMessage || messageContent.catalogMessage)) {
        return await this.applyViolation({
          ...params,
          reason: 'Envio de catálogo/produto bloqueado neste grupo.',
          penalty: this.resolvePenalty(cfg, 'antiCatalog', epFallback),
        });
      }

      if (
        ep.antiInteractive &&
        (messageContent.buttonsMessage ||
          messageContent.listMessage ||
          messageContent.interactiveMessage ||
          messageContent.templateMessage)
      ) {
        return await this.applyViolation({
          ...params,
          reason: 'Mensagens interativas (botões/listas) bloqueadas neste grupo.',
          penalty: this.resolvePenalty(cfg, 'antiInteractive', epFallback),
        });
      }

      if (
        ep.antiPoll &&
        (messageContent.pollCreationMessage ||
          messageContent.pollCreationMessageV2 ||
          messageContent.pollCreationMessageV3)
      ) {
        return await this.applyViolation({
          ...params,
          reason: 'Criação de enquetes bloqueada neste grupo.',
          penalty: this.resolvePenalty(cfg, 'antiPoll', epFallback),
        });
      }

      if (ep.antiEvent && messageContent.eventMessage) {
        return await this.applyViolation({
          ...params,
          reason: 'Envio de eventos bloqueado neste grupo.',
          penalty: this.resolvePenalty(cfg, 'antiEvent', epFallback),
        });
      }

      if (
        ep.antiChannel &&
        (messageContent.newsletterAdminInviteMessage ||
          (text && /whatsapp\.com\/channel\//i.test(text)))
      ) {
        return await this.applyViolation({
          ...params,
          reason: 'Divulgação de canal do WhatsApp bloqueada neste grupo.',
          penalty: this.resolvePenalty(cfg, 'antiChannel', epFallback),
        });
      }

      if (
        ep.antiStatus &&
        (messageContent.groupStatusMentionMessage ||
          messageContent.statusMentionMessage)
      ) {
        return await this.applyViolation({
          ...params,
          reason: 'Menção de status bloqueada neste grupo.',
          penalty: this.resolvePenalty(cfg, 'antiStatus', epFallback),
        });
      }

      if (ep.antiViewOnceSticker && (messageContent.viewOnceMessage?.message?.stickerMessage || messageContent.viewOnceMessageV2?.message?.stickerMessage)) {
        return await this.applyViolation({
          ...params,
          reason: 'Figurinha de visualização única bloqueada neste grupo.',
          penalty: this.resolvePenalty(cfg, 'antiViewOnceSticker', epFallback),
        });
      }

      if (messageContent.stickerMessage) {
        if (ep.antiLottieSticker && messageContent.stickerMessage.isLottie) {
          return await this.applyViolation({
            ...params,
            reason: 'Figurinha animada oficial (Lottie) bloqueada neste grupo.',
            penalty: this.resolvePenalty(cfg, 'antiLottieSticker', epFallback),
          });
        }
        const stickerLen = Number(messageContent.stickerMessage.fileLength || 0);
        if (ep.antiGiantSticker && stickerLen > (ep.giantStickerMaxBytes || 500000)) {
          return await this.applyViolation({
            ...params,
            reason: `Figurinha gigante bloqueada (${Math.round(stickerLen / 1024)} KB).`,
            penalty: this.resolvePenalty(cfg, 'antiGiantSticker', epFallback),
          });
        }
      }
    }

    // 3. Encaminhamentos frequentes & Menções ocultas
    if (cfg.blockFrequentForwards && (contextInfo.forwardingScore || 0) >= 5) {
      return await this.applyViolation({
        ...params,
        reason: 'Mensagem encaminhada com frequência não permitida.',
        penalty: this.resolvePenalty(cfg, 'blockFrequentForwards', 'delete_warn'),
      });
    }

    if (cfg.blockHiddenMentions && Array.isArray(contextInfo.mentionedJid)) {
      if (contextInfo.mentionedJid.length >= Math.max(8, Math.floor(group.participantsCount * 0.45))) {
        return await this.applyViolation({
          ...params,
          reason: 'Marcação em massa (@todos / menção fantasma) não autorizada.',
          penalty: this.resolvePenalty(cfg, 'blockHiddenMentions', 'strike'),
        });
      }
    }

    // 4. Filtros de Mídia seletivos
    if (cfg.blockImage && (messageContent.imageMessage || messageContent.viewOnceMessage?.message?.imageMessage || messageContent.viewOnceMessageV2?.message?.imageMessage)) {
      return await this.applyViolation({ ...params, reason: 'Envio de imagens bloqueado neste grupo.', penalty: this.resolvePenalty(cfg, 'blockImage', cfg.extraProtections?.extraPenalty || 'delete_warn') });
    }
    if (cfg.blockAudio && messageContent.audioMessage) {
      return await this.applyViolation({ ...params, reason: 'Envio de áudios bloqueado neste grupo.', penalty: this.resolvePenalty(cfg, 'blockAudio', 'delete_warn') });
    }
    if (cfg.blockVideo && messageContent.videoMessage) {
      return await this.applyViolation({ ...params, reason: 'Envio de vídeos bloqueado neste grupo.', penalty: this.resolvePenalty(cfg, 'blockVideo', 'delete_warn') });
    }
    if (cfg.blockSticker && messageContent.stickerMessage) {
      return await this.applyViolation({ ...params, reason: 'Envio de figurinhas bloqueado neste grupo.', penalty: this.resolvePenalty(cfg, 'blockSticker', 'delete_warn') });
    }
    if (cfg.blockVcard && (messageContent.contactMessage || messageContent.contactsArrayMessage)) {
      return await this.applyViolation({ ...params, reason: 'Compartilhamento de contatos bloqueado neste grupo.', penalty: this.resolvePenalty(cfg, 'blockVcard', 'delete_warn') });
    }
    if (cfg.blockLocation && (messageContent.locationMessage || messageContent.liveLocationMessage)) {
      return await this.applyViolation({ ...params, reason: 'Envio de localização bloqueado neste grupo.', penalty: this.resolvePenalty(cfg, 'blockLocation', 'delete_warn') });
    }
    if (cfg.blockDocumentApk && messageContent.documentMessage) {
      const fileName = String(messageContent.documentMessage.fileName || '').toLowerCase();
      if (/\.(apk|exe|bat|cmd|msi|vbs|sh|scr)$/i.test(fileName)) {
        return await this.applyViolation({
          ...params,
          reason: `Arquivo potencialmente malicioso bloqueado (${fileName}).`,
          penalty: this.resolvePenalty(cfg, 'blockDocumentApk', 'strike'),
        });
      }
    }

    // 5. Anti-Sticker Flood
    if (cfg.antiStickerFloodEnabled && messageContent.stickerMessage) {
      const key = `${group.groupJid}:${senderJid}`;
      const now = Date.now();
      const recent = (this.stickerFloodMap.get(key) || []).filter((t) => now - t <= 12000);
      recent.push(now);
      this.stickerFloodMap.set(key, recent);
      this.pruneMap(this.stickerFloodMap);
      if (recent.length >= 4) {
        this.stickerFloodMap.set(key, []);
        return await this.applyViolation({
          ...params,
          reason: 'Flood de figurinhas detectado.',
          penalty: this.resolvePenalty(cfg, 'antiStickerFloodEnabled', 'strike'),
        });
      }
    }

    // 6. Anti-Flood de mensagens
    if (cfg.antiFloodEnabled) {
      const key = `${group.groupJid}:${senderJid}`;
      const now = Date.now();
      const win = (cfg.antiFloodWindowSeconds || 10) * 1000;
      const recent = (this.msgFloodMap.get(key) || []).filter((t) => now - t <= win);
      recent.push(now);
      this.msgFloodMap.set(key, recent);
      this.pruneMap(this.msgFloodMap);
      if (recent.length > (cfg.antiFloodMaxMessages || 6)) {
        this.msgFloodMap.set(key, []);
        return await this.applyViolation({
          ...params,
          reason: `Flood detectado (${recent.length} mensagens em ${cfg.antiFloodWindowSeconds}s).`,
          penalty: this.resolvePenalty(cfg, 'antiFloodEnabled', 'strike'),
        });
      }
    }

    // 6b. Anti-Spam repetitivo unificado (configurável em Blindagem)
    const repeatEnabled = ep?.antiRepeatSpam ?? cfg.antiFloodEnabled;
    if (repeatEnabled && text && text.trim().length >= 8) {
      const norm = text.trim().toLowerCase().replace(/\s+/g, ' ');
      const key = `${group.groupJid}:${senderJid}`;
      const now = Date.now();
      const repeatWinMs = Math.max(5, Number(ep?.repeatWindowSeconds || 30)) * 1000;
      const repeatLimit = Math.max(2, Number(ep?.repeatMaxCount || 3));
      const prev = this.repeatSpamMap.get(key);
      if (prev && prev.text === norm && now - prev.firstAt <= repeatWinMs) {
        prev.count += 1;
        this.repeatSpamMap.set(key, prev);
        if (prev.count >= repeatLimit) {
          this.repeatSpamMap.delete(key);
          const repFallback = ep?.extraPenalty === 'mute' || ep?.extraPenalty === 'kick' ? ep.extraPenalty : 'strike';
          return await this.applyViolation({
            ...params,
            reason: `Spam repetitivo detectado (${prev.count} mensagens idênticas em ${Math.round(repeatWinMs / 1000)}s).`,
            penalty: this.resolvePenalty(cfg, 'antiRepeatSpam', repFallback),
          });
        }
      } else {
        this.repeatSpamMap.set(key, { text: norm, count: 1, firstAt: now });
        this.pruneMap(this.repeatSpamMap);
      }
    }

    // 7. Anti-Link + Deteccao de Link de Convite Vazado (0 tokens)
    if (cfg.inviteAutoRevokeOnLeak && text) {
      const inviteMatch = text.match(/chat\.whatsapp\.com\/([A-Za-z0-9]{10,40})/i);
      if (inviteMatch?.[1] && group.botIsAdmin) {
        const matchedRows = await groupsRepository
          .listAdminGroupsByInviteCode(tenantId, inviteMatch[1], 3)
          .catch(() => []);
        for (const leaked of matchedRows) {
          let leakedConn: { instanceId: string; sock: any } | null =
            leaked.group_jid === group.groupJid ? { instanceId, sock } : null;
          if (!leakedConn) {
            try {
              const sm = await import('./sessionManager.js');
              leakedConn = sm.sessionManager.resolveSocketForGroup(
                tenantId,
                leaked.group_jid,
                leaked.assigned_instance_id
              );
            } catch {}
          }
          if (leakedConn?.sock) {
            await rotateGroupInviteLink({
              tenantId,
              instanceId: leakedConn.instanceId,
              sock: leakedConn.sock,
              groupJid: leaked.group_jid,
              groupName: leaked.name,
              globalAdminGroupJid,
              autoRotateHours: Number(leaked.invite_auto_rotate_hours || 0),
              reason: `[AUTO-REVOKE VAZAMENTO] Link de convite ${inviteMatch[1]} vazado em ${group.name}`,
              notifyStaff: true,
            }).catch(() => {});
          }
        }
      }
    }

    if (cfg.antiLinkMode !== 'off' && text && this.hasDisallowedLink(text, cfg)) {
      return await this.applyViolation({
        ...params,
        reason: `Link não autorizado (${cfg.antiLinkMode}).`,
        penalty: this.resolvePenalty(cfg, 'antiLinkMode', cfg.antiLinkPenalty || 'delete_warn'),
      });
    }

    // 8. Filtro de palavras proibidas
    if (cfg.antiToxicEnabled && Array.isArray(cfg.bannedWords) && cfg.bannedWords.length > 0 && text) {
      const lowerText = text.toLowerCase();
      const hitWord = cfg.bannedWords.find((w) => w.trim() && lowerText.includes(w.toLowerCase().trim()));
      if (hitWord) {
        return await this.applyViolation({
          ...params,
          reason: `Termo proibido detectado ("${hitWord}").`,
          penalty: this.resolvePenalty(cfg, 'antiToxicEnabled', 'strike'),
        });
      }
    }

    // 9. Base Universal de Dominios, Palavras-Chave e Cache de Texto Normalizado (0 tokens)
    if (text && cfg.enforceGlobalBlacklist !== false) {
      const univText = await universalHashService.checkUniversalTextOrDomain(text);
      if (univText.blocked) {
        return await this.applyViolation({
          ...params,
          reason: univText.reason || 'Conteúdo bloqueado pela Base Universal.',
          penalty: 'strike',
        });
      }
      if (text.trim().length >= 35) {
        const textNorm = universalHashService.normalizeTextForHash(text);
        const textSha = textNorm ? universalHashService.computeSha256(textNorm) : '';
        if (textSha) {
          const textHit = await universalHashService.lookupMediaOrContent({
            textNormalizedHash: textSha,
            mediaType: 'text',
          });
          if (textHit.found && textHit.entry?.verdict === 'BLOCKED') {
            void aiUsageService.recordSavedEvent({
              tenantId,
              feature: 'moderacao',
              tokensSavedEstimate: 450,
              modelUsed: textHit.cacheLayer || 'text-hash-cache',
              groupJid: group.groupJid,
            });
            return await this.applyViolation({
              ...params,
              reason: `Texto spam bloqueado pelo cache universal (${textHit.entry.risk_category || 'spam'}).`,
              penalty: 'strike',
            });
          }
        }
      }
    }

    // 10. Pipeline 5 Camadas (Camada 0 RAM/Meta -> Camada 1 dHash Hamming <= 5 -> Camada 2 jsQR -> Camada 3 Audio STT -> Camada 4 Vision 512px Q68 + Mutex)
    if (messageContent.videoMessage?.fileSha256) {
      const videoShaB64 = Buffer.from(messageContent.videoMessage.fileSha256).toString('base64');
      const videoHit = await universalHashService.lookupMediaOrContent({ fileSha256B64: videoShaB64 });
      if (videoHit.found && videoHit.entry?.verdict === 'BLOCKED') {
        void aiUsageService.recordSavedEvent({
          tenantId,
          feature: 'moderacao',
          tokensSavedEstimate: 650,
          modelUsed: videoHit.cacheLayer || 'video-sha-cache',
          groupJid: group.groupJid,
        });
        webhookDispatcher
          .dispatch(tenantId, 'media.hash_matched', {
            groupJid: group.groupJid,
            mediaType: 'video',
            verdict: 'BLOCKED',
            sha256Hash: videoHit.entry.sha256_hash,
            tokensSaved: 650,
          })
          .catch(() => {});
        return await this.applyViolation({
          ...params,
          reason: `Vídeo bloqueado no Banco Universal (${videoHit.entry.risk_category}).`,
          penalty: 'strike',
        });
      }
    }

    const audioMode = cfg.audioSecurityMode || cfg.extraProtections?.audioSecurityMode || (cfg.aiAnalyzeAudio === false ? 'off' : 'smart_free');
    const mediaTarget = messageContent.stickerMessage
      ? { type: 'sticker' as const, node: messageContent.stickerMessage, mime: messageContent.stickerMessage.mimetype || 'image/webp' }
      : messageContent.imageMessage
      ? { type: 'image' as const, node: messageContent.imageMessage, mime: messageContent.imageMessage.mimetype || 'image/jpeg' }
      : messageContent.audioMessage && audioMode !== 'off'
      ? { type: 'audio' as const, node: messageContent.audioMessage, mime: messageContent.audioMessage.mimetype || 'audio/ogg; codecs=opus' }
      : null;

    if (mediaTarget) {
      // Camada 0b: Pre-triagem instantanea de audio curto / silencioso sem baixar buffer nem chamar IA
      if (mediaTarget.type === 'audio') {
        const audioSkip = isAudioSilentOrTooShort(mediaTarget.node);
        if (audioSkip.skip) {
          void aiUsageService.recordSavedEvent({
            tenantId,
            feature: 'audio_stt',
            tokensSavedEstimate: 550,
            modelUsed: 'audio-metadata-fastpath',
            groupJid: group.groupJid,
          });
          return { blocked: false };
        }
      }

      const fileShaB64 = mediaTarget.node.fileSha256
        ? Buffer.from(mediaTarget.node.fileSha256).toString('base64')
        : null;

      // Camada 0: Consulta rapida (RAM LRU / fileSha256) sem baixar midia nem gastar tokens
      const quickHit = fileShaB64
        ? await universalHashService.lookupMediaOrContent({ fileSha256B64: fileShaB64 })
        : { found: false };

      if (quickHit.found && quickHit.entry) {
        void aiUsageService.recordSavedEvent({
          tenantId,
          feature: 'moderacao',
          tokensSavedEstimate: 650,
          modelUsed: quickHit.cacheLayer || 'file-sha-cache',
          groupJid: group.groupJid,
        });
        if (quickHit.entry.verdict === 'BLOCKED') {
          webhookDispatcher
            .dispatch(tenantId, 'media.hash_matched', {
              groupJid: group.groupJid,
              mediaType: mediaTarget.type,
              verdict: 'BLOCKED',
              sha256Hash: quickHit.entry.sha256_hash,
              tokensSaved: 650,
            })
            .catch(() => {});
          return await this.applyViolation({
            ...params,
            reason: `Mídia bloqueada no Banco Universal (${quickHit.entry.risk_category}).`,
            penalty: 'strike',
          });
        }
        if (quickHit.entry.verdict === 'APPROVED') {
          return { blocked: false };
        }
      }

      const shouldAnalyzeVisual = mediaTarget.type !== 'audio' && cfg.aiAnalyzeStickersAndImages !== false;
      const shouldAnalyzeAudio = mediaTarget.type === 'audio' && audioMode !== 'off';

      if (shouldAnalyzeVisual || shouldAnalyzeAudio) {
        try {
          const mediaBuffer = (await downloadMediaMessage(msg, 'buffer', {})) as Buffer;
          if (mediaBuffer && mediaBuffer.length > 0 && mediaBuffer.length <= 4 * 1024 * 1024) {
            const sha256Hash = universalHashService.computeSha256(mediaBuffer);
            const fp =
              mediaTarget.type === 'audio'
                ? { perceptualHash: '', dhashU64: null, dhashPrefix: null }
                : await universalHashService.computeMediaFingerprints(mediaBuffer);
            const perceptualHash = fp.perceptualHash;
            const dhashU64 = fp.dhashU64;
            const dhashPrefix = fp.dhashPrefix;

            // Camada 1: Lookup por SHA-256 ou similaridade perceptual dHash Hamming <= 5
            const deepHit = await universalHashService.lookupMediaOrContent({
              sha256Hash,
              fileSha256B64: fileShaB64,
              perceptualHash: perceptualHash || null,
              dhashU64,
              mediaType: mediaTarget.type,
            });

            if (deepHit.found && deepHit.entry) {
              void aiUsageService.recordSavedEvent({
                tenantId,
                feature: 'moderacao',
                tokensSavedEstimate: 650,
                modelUsed: deepHit.cacheLayer || 'dhash-cache',
                groupJid: group.groupJid,
              });
              if (deepHit.entry.verdict === 'BLOCKED') {
                return await this.applyViolation({
                  ...params,
                  reason: `Mídia bloqueada por correspondência de hash universal (${deepHit.entry.risk_category}).`,
                  penalty: 'strike',
                });
              }
              if (deepHit.entry.verdict === 'APPROVED') {
                return { blocked: false };
              }
              if (deepHit.entry.verdict === 'PENDING_REVIEW' && cfg.quarantineUncertainMedia !== false) {
                await this.deleteMessageSafely(sock, group.groupJid, msg);
                return { blocked: true, reason: 'Mídia em quarentena aguardando revisão dos administradores.' };
              }
            } else {
              // Camada 2: Varredura offline multi-escala de QR Code em imagens/figurinhas (0 tokens)
              if (mediaTarget.type !== 'audio') {
                const qrPayload = await scanBufferForQrCode(mediaBuffer);
                if (qrPayload) {
                  const qrUniv: { blocked: boolean; reason?: string } =
                    cfg.enforceGlobalBlacklist !== false
                      ? await universalHashService.checkUniversalTextOrDomain(qrPayload)
                      : { blocked: false };
                  const qrDisallowedLink = this.hasDisallowedLink(qrPayload, cfg);
                  if (qrUniv.blocked || qrDisallowedLink) {
                    const qrReason = qrUniv.blocked
                      ? qrUniv.reason || 'QR Code com conteúdo proibido'
                      : `QR Code oculto com link não autorizado (${qrPayload.slice(0, 80)})`;
                    await universalHashService.upsertHashVerdict({
                      sha256Hash,
                      fileSha256B64: fileShaB64,
                      perceptualHash: perceptualHash || null,
                      dhashU64,
                      dhashPrefix,
                      mediaType: mediaTarget.type,
                      verdict: 'BLOCKED',
                      riskCategory: 'hidden_qr_link',
                      confidence: 99,
                      aiSummary: qrReason,
                      samplePreview: qrPayload.slice(0, 160),
                      sourceTenantId: tenantId,
                      tokensSavedEstimate: 800,
                    });
                    void aiUsageService.recordSavedEvent({
                      tenantId,
                      feature: 'moderacao',
                      tokensSavedEstimate: 800,
                      modelUsed: 'jsqr-offline-0token',
                      groupJid: group.groupJid,
                    });
                    if (group.botIsAdmin && cfg.inviteAutoRevokeOnLeak) {
                      await rotateGroupInviteLink({
                        tenantId,
                        instanceId,
                        sock,
                        groupJid: group.groupJid,
                        groupName: group.name,
                        globalAdminGroupJid,
                        reason: '[AUTO-REVOKE] QR Code malicioso / link vazado detectado offline (0 tokens)',
                        notifyStaff: false,
                      }).catch(() => {});
                    }
                    return await this.applyViolation({
                      ...params,
                      reason: qrReason,
                      penalty: 'strike',
                    });
                  }
                }
              }

              // Camada 3 & 4: Triagem Audio Economica (Whisper Free -> Regex / Humano) + Vision Compacto 512px Q68 + Single-Flight Mutex
              const runAnalysis = async (): Promise<{
                verdict: 'APPROVED' | 'BLOCKED' | 'NEEDS_REVIEW';
                category: string;
                confidence: number;
                reason: string;
                transcription?: string;
              }> => {
                if (mediaTarget.type === 'audio') {
                  if (audioMode === 'review_only') {
                    return {
                      verdict: 'NEEDS_REVIEW',
                      category: 'audio_human_triage',
                      confidence: 50,
                      reason: 'Áudio encaminhado diretamente para Triagem Humana (economia 0-token).',
                    };
                  }
                  if (audioMode === 'smart_free') {
                    const stt =
                      typeof (fridayEngine as any).transcribeAudioIfFreeRoute === 'function'
                        ? await (fridayEngine as any).transcribeAudioIfFreeRoute(tenantId, mediaBuffer, mediaTarget.mime)
                        : null;
                    if (stt?.text) {
                      const tx = String(stt.text);
                      const hitUniv =
                        cfg.enforceGlobalBlacklist !== false
                          ? await universalHashService.checkUniversalTextOrDomain(tx)
                          : { blocked: false };
                      const hasLink = this.hasDisallowedLink(tx, cfg);
                      const hasScam = AUDIO_SCAM_RE.test(tx);
                      if (hitUniv.blocked || hasLink || hasScam) {
                        return {
                          verdict: 'BLOCKED',
                          category: hitUniv.blocked ? 'universal_audio_block' : 'audio_scam_or_link',
                          confidence: 94,
                          reason: ('reason' in hitUniv && hitUniv.reason) || 'Transcrição de áudio detectou golpe, link ou violação.',
                          transcription: tx,
                        };
                      }
                      const suspiciousAudioKeywords = /(golpe|nude|pack|porn|droga|trafic|arma|hack|clonar)/i.test(tx);
                      if (!suspiciousAudioKeywords) {
                        void aiUsageService.recordSavedEvent({
                          tenantId,
                          feature: 'audio_stt',
                          tokensSavedEstimate: 450,
                          modelUsed: `${stt.model || 'whisper-free'}-local-clean`,
                          groupJid: group.groupJid,
                        });
                        return {
                          verdict: 'APPROVED',
                          category: 'clean',
                          confidence: 90,
                          reason: 'Áudio verificado via STT gratuito sem sinais de risco.',
                          transcription: tx,
                        };
                      }
                      return {
                        verdict: 'NEEDS_REVIEW',
                        category: 'audio_suspicious_keywords',
                        confidence: 60,
                        reason: 'Transcrição de áudio com termos sensíveis encaminhada aos admins.',
                        transcription: tx,
                      };
                    }
                    // Sem rota Whisper gratuita no modo smart_free: envia direto para Triagem Humana (0 LLM pago!)
                    void aiUsageService.recordSavedEvent({
                      tenantId,
                      feature: 'audio_stt',
                      tokensSavedEstimate: 700,
                      modelUsed: 'human-triage-no-paid-audio',
                      groupJid: group.groupJid,
                    });
                    return {
                      verdict: 'NEEDS_REVIEW',
                      category: 'audio_no_free_stt',
                      confidence: 55,
                      reason: 'Áudio enviado para triagem humana (nenhuma rota Whisper gratuita configurada).',
                    };
                  }
                }

                const preparedBuffer =
                  mediaTarget.type !== 'audio'
                    ? await universalHashService.preprocessImageForVision(mediaBuffer)
                    : mediaBuffer;

                return await fridayEngine.analyzeMediaOrContentSafety({
                  tenantId,
                  mediaType: mediaTarget.type,
                  mimeType: mediaTarget.mime,
                  mediaBuffer: preparedBuffer,
                  textContent: text,
                  groupName: group.name,
                });
              };

              const mutexKey = `${tenantId}:${sha256Hash}`;
              let pendingPromise = inFlightMediaAnalysis.get(mutexKey);
              if (!pendingPromise) {
                pendingPromise = runAnalysis().finally(() => {
                  inFlightMediaAnalysis.delete(mutexKey);
                });
                inFlightMediaAnalysis.set(mutexKey, pendingPromise);
              }
              const analysis = await pendingPromise;
              const previewSummary = analysis.transcription
                ? `[Transcrição áudio]: ${analysis.transcription.slice(0, 180)}`
                : text || `[${mediaTarget.type} avaliada]`;

              if (analysis.verdict === 'APPROVED') {
                await universalHashService.upsertHashVerdict({
                  sha256Hash,
                  fileSha256B64: fileShaB64,
                  perceptualHash,
                  dhashU64,
                  dhashPrefix,
                  mediaType: mediaTarget.type,
                  verdict: 'APPROVED',
                  riskCategory: analysis.category,
                  confidence: analysis.confidence,
                  aiSummary: analysis.reason,
                  samplePreview: previewSummary,
                  sourceTenantId: tenantId,
                });
              } else if (analysis.verdict === 'BLOCKED') {
                await universalHashService.upsertHashVerdict({
                  sha256Hash,
                  fileSha256B64: fileShaB64,
                  perceptualHash,
                  dhashU64,
                  dhashPrefix,
                  mediaType: mediaTarget.type,
                  verdict: 'BLOCKED',
                  riskCategory: analysis.category,
                  confidence: analysis.confidence,
                  aiSummary: analysis.reason,
                  samplePreview: previewSummary,
                  sourceTenantId: tenantId,
                });
                return await this.applyViolation({
                  ...params,
                  reason: `Mídia bloqueada (${analysis.category}): ${analysis.reason}`,
                  penalty: 'strike',
                });
              } else {
                // Em duvida: cria ticket e envia aos admins para decisao manual (#16)
                const resolvedSender = await jidResolver.resolve(tenantId, senderJid);
                const previewB64 =
                  mediaTarget.type !== 'audio' && mediaBuffer.length <= 180 * 1024
                    ? `data:${mediaTarget.mime};base64,${mediaBuffer.toString('base64')}`
                    : null;
                const ticket = await universalHashService.createReviewTicket({
                  tenantId,
                  instanceId,
                  groupJid: group.groupJid,
                  groupName: group.name,
                  communityId: group.communityId,
                  senderJid,
                  senderName,
                  senderPhone: resolvedSender.phoneNumber || cleanJidDigits(senderJid),
                  messageKey: msg.key,
                  mediaType: mediaTarget.type,
                  sha256Hash,
                  fileSha256B64: fileShaB64,
                  perceptualHash,
                  contentExcerpt: previewSummary,
                  mediaPreviewB64: previewB64,
                  botReason: analysis.reason,
                  aiConfidence: analysis.confidence,
                });

                await notifyCommunityStaff({
                  tenantId,
                  instanceId,
                  sock,
                  group,
                  globalAdminGroupJid,
                  text:
                    `[REVISÃO MANUAL] *Ticket ${ticket.ticketCode}*\n` +
                    `Grupo: *${group.name}*\n` +
                    `Autor: ${senderName}\n` +
                    `Tipo: ${mediaTarget.type}\n` +
                    `Motivo da dúvida: ${analysis.reason} (confiança ${analysis.confidence}%)\n\n` +
                    `Responda neste grupo ou decida no painel:\n` +
                    `• *!aprovar ${ticket.ticketCode}* — libera figurinha/mídia no Banco Universal\n` +
                    `• *!bloquear ${ticket.ticketCode}* — bloqueia mídia para todos e apaga`,
                });

                webhookDispatcher
                  .dispatch(tenantId, 'moderation.review_created', {
                    ticketCode: ticket.ticketCode,
                    groupJid: group.groupJid,
                    groupName: group.name,
                    senderName,
                    mediaType: mediaTarget.type,
                    reason: analysis.reason,
                  })
                  .catch(() => {});

                workflowEngine
                  .triggerEvent(tenantId, 'trigger.review_needed', {
                    ticketCode: ticket.ticketCode,
                    groupJid: group.groupJid,
                    groupName: group.name,
                    senderJid,
                    senderName,
                    mediaType: mediaTarget.type,
                    reason: analysis.reason,
                    instanceId,
                  })
                  .catch(() => {});

                if (cfg.quarantineUncertainMedia !== false) {
                  await this.deleteMessageSafely(sock, group.groupJid, msg);
                  return { blocked: true, reason: `Encaminhado para revisão manual dos administradores (${ticket.ticketCode}).` };
                }
              }
            }
          }
        } catch {
          // Falha ao baixar midia nao trava o grupo
        }
      }
    }

    return { blocked: false };
  }

  private resolvePenalty(
    cfg: GroupConfig,
    ruleKey: string,
    fallback: ProtectionPenalty
  ): ProtectionPenalty {
    const custom = cfg.extraProtections?.punishments?.[ruleKey];
    if (
      custom === 'delete' ||
      custom === 'warn' ||
      custom === 'delete_warn' ||
      custom === 'strike' ||
      custom === 'mute' ||
      custom === 'kick'
    ) {
      return custom;
    }
    return fallback;
  }

  public async applyExternalViolation(params: {
    tenantId: string;
    instanceId: string;
    sock: any;
    group: GroupRecord;
    globalAdminGroupJid?: string | null;
    msg: any;
    senderJid: string;
    senderName: string;
    text: string;
    reason: string;
    penalty: ProtectionPenalty;
  }): Promise<{ blocked: boolean; reason: string }> {
    return await this.applyViolation(params);
  }

  private async applyViolation(params: {
    tenantId: string;
    instanceId: string;
    sock: any;
    group: GroupRecord;
    globalAdminGroupJid?: string | null;
    msg: any;
    senderJid: string;
    senderName: string;
    text: string;
    reason: string;
    penalty: ProtectionPenalty;
  }): Promise<{ blocked: boolean; reason: string }> {
    const { tenantId, instanceId, sock, group, globalAdminGroupJid, msg, senderJid, senderName, text, reason, penalty } = params;
    if (penalty !== 'warn') {
      await this.deleteMessageSafely(sock, group.groupJid, msg);
    }

    const mentionTag = `@${senderJid.split('@')[0].split(':')[0]}`;
    let actionTaken = penalty === 'delete' ? 'message_deleted_silent' : penalty === 'warn' ? 'warned_only' : 'message_deleted';

    if (penalty === 'delete') {
      // Exclusao silenciosa solicitada pela regra individual
    } else if (penalty === 'warn') {
      await sendQueue.sendHumanizedText(
        instanceId,
        sock,
        group.groupJid,
        `[AVISO] ${mentionTag}, atenção às regras do grupo.\nMotivo: ${reason}`,
        { mentions: [senderJid], simulateTyping: true, readKey: msg?.key }
      );
    } else if (penalty === 'kick') {
      await this.kickMemberSafely(sock, group.groupJid, senderJid);
      actionTaken = 'deleted_and_kicked';
      await sendQueue.sendHumanizedText(
        instanceId,
        sock,
        group.groupJid,
        `[BLOQUEADO] *${senderName}* foi removido(a).\nMotivo: ${reason}`,
        { simulateTyping: true, readKey: msg?.key }
      );
    } else if (penalty === 'mute') {
      const muteMinutes = Math.max(1, Number(group.config.extraProtections?.muteMinutesOnPenalty || 15));
      await this.muteUser(tenantId, group.groupJid, senderJid, muteMinutes, reason, 'moderation');
      actionTaken = `muted_${muteMinutes}m`;
      await sendQueue.sendHumanizedText(
        instanceId,
        sock,
        group.groupJid,
        `[MUTADO] ${mentionTag} foi silenciado(a) por *${muteMinutes} min*.\nMotivo: ${reason}`,
        { mentions: [senderJid], simulateTyping: true, readKey: msg?.key }
      );
    } else if (penalty === 'strike' && group.config.strikesEnabled) {
      const warns = await this.incrementStrike(tenantId, group, senderJid, senderName);
      const maxStrikes = group.config.maxStrikesBeforeKick || 3;
      if (warns >= maxStrikes) {
        await this.kickMemberSafely(sock, group.groupJid, senderJid);
        actionTaken = `strike_${warns}_of_${maxStrikes}_kicked`;
        await sendQueue.sendHumanizedText(
          instanceId,
          sock,
          group.groupJid,
          `[DESATIVADO] *${senderName}* atingiu o limite de *${warns}/${maxStrikes} advertências* e foi removido(a).\nÚltimo motivo: ${reason}`,
          { simulateTyping: true, readKey: msg?.key }
        );
      } else {
        actionTaken = `strike_${warns}_of_${maxStrikes}`;
        await sendQueue.sendHumanizedText(
          instanceId,
          sock,
          group.groupJid,
          `[AVISO] ${mentionTag}, sua mensagem foi removida.\nMotivo: ${reason}\nAdvertência: *${warns}/${maxStrikes}*`,
          { mentions: [senderJid], simulateTyping: true, readKey: msg?.key }
        );
      }
    } else {
      await sendQueue.sendHumanizedText(
        instanceId,
        sock,
        group.groupJid,
        `[BLINDAGEM] ${mentionTag}, mensagem apagada.\nMotivo: ${reason}`,
        { mentions: [senderJid], simulateTyping: true, readKey: msg?.key }
      );
    }

    webhookDispatcher
      .dispatch(tenantId, 'moderation.flagged', {
        groupJid: group.groupJid,
        groupName: group.name,
        senderJid,
        senderName,
        reason,
        actionTaken,
      })
      .catch(() => {});

    await logService.record({
      tenantId,
      instanceId,
      category: 'moderation',
      severity: penalty === 'kick' || actionTaken.includes('kicked') ? 'warn' : 'action',
      groupJid: group.groupJid,
      groupName: group.name,
      targetJid: senderJid,
      targetName: senderName,
      title: `Moderação em ${group.name}: ${reason}`,
      actionTaken,
      details: { reason, penalty, originalText: text },
    });

    const actionLabelMap: Record<string, string> = {
      message_deleted_silent: 'Mensagem Apagada (Silencioso)',
      message_deleted: 'Mensagem Apagada + Aviso',
      warned_only: 'Advertência Verbal Aplicada',
      deleted_and_kicked: 'Mensagem Apagada + Membro Removido',
    };
    const staffActionTitle =
      actionLabelMap[actionTaken] ||
      (actionTaken.includes('kicked')
        ? 'Limite de Strikes — Membro Removido'
        : actionTaken.startsWith('muted_')
        ? 'Mensagem Apagada + Usuário Mutado'
        : actionTaken.startsWith('strike_')
        ? 'Mensagem Apagada + Strike Aplicado'
        : 'Ação de Moderação Automática');

    await notifyStaffMovement({
      tenantId,
      instanceId,
      sock,
      group,
      globalAdminGroupJid,
      category: 'moderation_delete',
      actionTitle: staffActionTitle,
      actorName: 'Moderação Automática',
      targetName: senderName,
      targetJid: senderJid,
      details: `${reason} (ação: ${actionTaken})`,
      excerpt: text || undefined,
    }).catch(() => {});

    return { blocked: true, reason };
  }

  public async incrementStrike(tenantId: string, group: GroupRecord, memberJid: string, memberName: string): Promise<number> {
    const resolved = await jidResolver.resolve(tenantId, memberJid);
    const expireDays = Math.max(1, Number(group.config.strikeExpirationDays || 30));
    return await groupsRepository.getOrIncrementStrike({
      tenantId,
      communityId: group.communityId,
      groupJid: group.groupJid,
      memberJid,
      memberPhone: resolved.phoneNumber,
      memberName,
      expireDays,
    });
  }

  public async deleteMessageSafely(sock: any, groupJid: string, msg: any, tenantId?: string): Promise<void> {
    try {
      if (tenantId && (await botSafetyGuardService.isGloballyPaused(tenantId).catch(() => false))) {
        return;
      }
      if (msg?.key) {
        await sock.sendMessage(groupJid, { delete: msg.key });
      }
    } catch {}
  }

  public async kickMemberSafely(sock: any, groupJid: string, memberJid: string, tenantId?: string): Promise<boolean> {
    try {
      if (tenantId && (await botSafetyGuardService.isGloballyPaused(tenantId).catch(() => false))) {
        return false;
      }
      await sock.groupParticipantsUpdate(groupJid, [memberJid], 'remove');
      return true;
    } catch {
      return false;
    }
  }

  public async muteUser(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    minutes: number | null,
    reason?: string,
    mutedBy?: string
  ): Promise<void> {
    const expiresAt = minutes && minutes > 0 ? new Date(Date.now() + minutes * 60_000) : null;
    await moderationRepository.upsertGroupMute({
      tenantId,
      groupJid,
      memberJid,
      reason,
      mutedBy,
      expiresAt,
    });
  }

  public async unmuteUser(tenantId: string, groupJid: string, memberJid: string): Promise<void> {
    await moderationRepository.deleteGroupMute(tenantId, groupJid, memberJid);
  }

  public async isUserMuted(tenantId: string, groupJid: string, memberJid: string): Promise<boolean> {
    try {
      const row = await moderationRepository.findGroupMute(tenantId, groupJid, memberJid);
      if (!row) return false;
      const exp = row.expires_at ? new Date(row.expires_at).getTime() : null;
      if (exp && Date.now() > exp) {
        await this.unmuteUser(tenantId, groupJid, memberJid);
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  public async listMutedUsers(tenantId: string, groupJid: string): Promise<any[]> {
    return moderationRepository.listActiveGroupMutes(tenantId, groupJid);
  }

  public async listAllTenantMutes(tenantId: string): Promise<any[]> {
    return moderationRepository.listAllTenantMutesClean(tenantId);
  }

  public async unmuteById(tenantId: string, muteId: string): Promise<void> {
    await moderationRepository.deleteGroupMuteById(muteId, tenantId);
  }
}

export const moderationEngine = new ModerationEngine();
