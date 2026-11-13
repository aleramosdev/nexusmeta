import { downloadMediaMessage } from '@whiskeysockets/baileys';
import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../../BD/connection.js';
import { fridayEngine } from '../ai/fridayEngine.js';
import { logService } from '../audit/logService.js';
import { webhookDispatcher } from '../audit/webhookDispatcher.js';
import { workflowEngine } from '../automation/workflowEngine.js';
import { scanBufferForQrCode } from '../security/qrScannerService.js';
import { universalHashService } from '../security/universalHashService.js';
import { blacklistService } from './blacklistService.js';
import { type GroupRecord, notifyCommunityStaff } from './groupHelper.js';
import { cleanJidDigits, jidResolver } from './jidResolver.js';
import { sendQueue } from './sendQueue.js';

const URL_REGEX = /((?:https?:\/\/)?(?:www\.)?[a-zA-Z0-9-]+\.[a-zA-Z]{2,}(?:\/[^\s]*)?)/gi;
const WA_LINK_REGEX = /(chat\.whatsapp\.com\/[A-Za-z0-9]+|wa\.me\/[0-9]+)/i;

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
        await sendQueue.sendHumanizedText(
          instanceId,
          sock,
          group.groupJid,
          '[ALERTA] *DEFESA ANTI-RAID ATIVADA*\nEntrada em massa detectada! O grupo foi fechado temporariamente para proteção. Administradores notificados.'
        );
        await notifyCommunityStaff({
          tenantId,
          instanceId,
          sock,
          group,
          globalAdminGroupJid,
          text: `[ALERTA] *ALERTA ANTI-RAID*\n\nGrupo: *${group.name}*\nAção: Grupo fechado automaticamente após pico de ${recent.length} entradas em ${group.config.antiRaidWindowSeconds}s.`,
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
      await notifyCommunityStaff({
        tenantId,
        instanceId,
        sock,
        group,
        globalAdminGroupJid,
        text: `[BLINDAGEM] *Blacklist / DDI Acionada*\nGrupo: *${group.name}*\nUsuário: ${senderName} (${bl.resolvedPhone || senderJid})\nMotivo: ${bl.reason}\nAção: Mensagem apagada e usuário removido.`,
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

    // 3. Encaminhamentos frequentes & Menções ocultas
    if (cfg.blockFrequentForwards && (contextInfo.forwardingScore || 0) >= 5) {
      return await this.applyViolation({
        ...params,
        reason: 'Mensagem encaminhada com frequência não permitida.',
        penalty: 'delete_warn',
      });
    }

    if (cfg.blockHiddenMentions && Array.isArray(contextInfo.mentionedJid)) {
      if (contextInfo.mentionedJid.length >= Math.max(8, Math.floor(group.participantsCount * 0.45))) {
        return await this.applyViolation({
          ...params,
          reason: 'Marcação em massa (@todos / menção fantasma) não autorizada.',
          penalty: 'strike',
        });
      }
    }

    // 4. Filtros de Mídia seletivos
    if (cfg.blockAudio && messageContent.audioMessage) {
      return await this.applyViolation({ ...params, reason: 'Envio de áudios bloqueado neste grupo.', penalty: 'delete_warn' });
    }
    if (cfg.blockVideo && messageContent.videoMessage) {
      return await this.applyViolation({ ...params, reason: 'Envio de vídeos bloqueado neste grupo.', penalty: 'delete_warn' });
    }
    if (cfg.blockSticker && messageContent.stickerMessage) {
      return await this.applyViolation({ ...params, reason: 'Envio de figurinhas bloqueado neste grupo.', penalty: 'delete_warn' });
    }
    if (cfg.blockVcard && (messageContent.contactMessage || messageContent.contactsArrayMessage)) {
      return await this.applyViolation({ ...params, reason: 'Compartilhamento de contatos bloqueado neste grupo.', penalty: 'delete_warn' });
    }
    if (cfg.blockLocation && (messageContent.locationMessage || messageContent.liveLocationMessage)) {
      return await this.applyViolation({ ...params, reason: 'Envio de localização bloqueado neste grupo.', penalty: 'delete_warn' });
    }
    if (cfg.blockDocumentApk && messageContent.documentMessage) {
      const fileName = String(messageContent.documentMessage.fileName || '').toLowerCase();
      if (/\.(apk|exe|bat|cmd|msi|vbs|sh|scr)$/i.test(fileName)) {
        return await this.applyViolation({
          ...params,
          reason: `Arquivo potencialmente malicioso bloqueado (${fileName}).`,
          penalty: 'strike',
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
          penalty: 'strike',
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
          penalty: 'strike',
        });
      }
    }

    // 6b. Anti-Spam repetitivo (mensagens identicas em sequencia)
    if (cfg.antiFloodEnabled && text && text.trim().length >= 12) {
      const norm = text.trim().toLowerCase().replace(/\s+/g, ' ');
      const key = `${group.groupJid}:${senderJid}`;
      const now = Date.now();
      const prev = this.repeatSpamMap.get(key);
      if (prev && prev.text === norm && now - prev.firstAt <= 45000) {
        prev.count += 1;
        this.repeatSpamMap.set(key, prev);
        if (prev.count >= 3) {
          this.repeatSpamMap.delete(key);
          return await this.applyViolation({
            ...params,
            reason: `Spam repetitivo detectado (${prev.count} mensagens idênticas em sequência).`,
            penalty: 'strike',
          });
        }
      } else {
        this.repeatSpamMap.set(key, { text: norm, count: 1, firstAt: now });
        this.pruneMap(this.repeatSpamMap);
      }
    }

    // 7. Anti-Link
    if (cfg.antiLinkMode !== 'off' && text && this.hasDisallowedLink(text, cfg)) {
      return await this.applyViolation({
        ...params,
        reason: `Link não autorizado (${cfg.antiLinkMode}).`,
        penalty: cfg.antiLinkPenalty || 'delete_warn',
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
          penalty: 'strike',
        });
      }
    }

    // 9. Base Universal de Dominios e Palavras-Chave (valida para todos os usuarios)
    if (text && cfg.enforceGlobalBlacklist !== false) {
      const univText = await universalHashService.checkUniversalTextOrDomain(text);
      if (univText.blocked) {
        return await this.applyViolation({
          ...params,
          reason: univText.reason || 'Conteúdo bloqueado pela Base Universal.',
          penalty: 'strike',
        });
      }
    }

    // 10. Banco Universal de Hashes (Figurinhas / Imagens / Videos por hash + QR Code Oculto + Audios PTT) & Escalamento Humano (#15 + #16)
    if (messageContent.videoMessage?.fileSha256) {
      const videoShaB64 = Buffer.from(messageContent.videoMessage.fileSha256).toString('base64');
      const videoHit = await universalHashService.lookupMediaOrContent({ fileSha256B64: videoShaB64 });
      if (videoHit.found && videoHit.entry?.verdict === 'BLOCKED') {
        webhookDispatcher
          .dispatch(tenantId, 'media.hash_matched', {
            groupJid: group.groupJid,
            mediaType: 'video',
            verdict: 'BLOCKED',
            sha256Hash: videoHit.entry.sha256_hash,
            tokensSaved: 450,
          })
          .catch(() => {});
        return await this.applyViolation({
          ...params,
          reason: `Vídeo bloqueado no Banco Universal (${videoHit.entry.risk_category}).`,
          penalty: 'strike',
        });
      }
    }

    const mediaTarget = messageContent.stickerMessage
      ? { type: 'sticker' as const, node: messageContent.stickerMessage, mime: messageContent.stickerMessage.mimetype || 'image/webp' }
      : messageContent.imageMessage
      ? { type: 'image' as const, node: messageContent.imageMessage, mime: messageContent.imageMessage.mimetype || 'image/jpeg' }
      : messageContent.audioMessage && cfg.aiAnalyzeAudio !== false
      ? { type: 'audio' as const, node: messageContent.audioMessage, mime: messageContent.audioMessage.mimetype || 'audio/ogg; codecs=opus' }
      : null;

    if (mediaTarget) {
      const fileShaB64 = mediaTarget.node.fileSha256
        ? Buffer.from(mediaTarget.node.fileSha256).toString('base64')
        : null;

      // Primeiro consulta rapida pelo fileSha256 sem baixar mídia nem gastar tokens
      const quickHit = fileShaB64
        ? await universalHashService.lookupMediaOrContent({ fileSha256B64: fileShaB64 })
        : { found: false };

      if (quickHit.found && quickHit.entry) {
        if (quickHit.entry.verdict === 'BLOCKED') {
          webhookDispatcher
            .dispatch(tenantId, 'media.hash_matched', {
              groupJid: group.groupJid,
              mediaType: mediaTarget.type,
              verdict: 'BLOCKED',
              sha256Hash: quickHit.entry.sha256_hash,
              tokensSaved: 450,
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
      const shouldAnalyzeAudio = mediaTarget.type === 'audio' && cfg.aiAnalyzeAudio !== false;

      if (shouldAnalyzeVisual || shouldAnalyzeAudio) {
        try {
          const mediaBuffer = (await downloadMediaMessage(msg, 'buffer', {})) as Buffer;
          if (mediaBuffer && mediaBuffer.length > 0 && mediaBuffer.length <= 4 * 1024 * 1024) {
            const sha256Hash = universalHashService.computeSha256(mediaBuffer);
            const perceptualHash =
              mediaTarget.type === 'audio' ? '' : universalHashService.computePerceptualFingerprint(mediaBuffer);

            const deepHit = await universalHashService.lookupMediaOrContent({
              sha256Hash,
              fileSha256B64: fileShaB64,
              perceptualHash: perceptualHash || null,
            });

            if (deepHit.found && deepHit.entry) {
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
              // Varredura offline gratuita de QR Code oculto em imagens/figurinhas (0 tokens)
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
                      mediaType: mediaTarget.type,
                      verdict: 'BLOCKED',
                      riskCategory: 'hidden_qr_link',
                      confidence: 99,
                      aiSummary: qrReason,
                      samplePreview: qrPayload.slice(0, 160),
                      sourceTenantId: tenantId,
                    });
                    return await this.applyViolation({
                      ...params,
                      reason: qrReason,
                      penalty: 'strike',
                    });
                  }
                }
              }

              // Analisa UMA UNICA VEZ com IA para povoar o Banco Universal
              const analysis = await fridayEngine.analyzeMediaOrContentSafety({
                tenantId,
                mediaType: mediaTarget.type,
                mimeType: mediaTarget.mime,
                mediaBuffer,
                textContent: text,
                groupName: group.name,
              });
              const previewSummary = analysis.transcription
                ? `[Transcrição áudio]: ${analysis.transcription.slice(0, 180)}`
                : text || `[${mediaTarget.type} avaliada]`;

              if (analysis.verdict === 'APPROVED') {
                await universalHashService.upsertHashVerdict({
                  sha256Hash,
                  fileSha256B64: fileShaB64,
                  perceptualHash,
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
    penalty: 'delete_warn' | 'strike' | 'kick';
  }): Promise<{ blocked: boolean; reason: string }> {
    const { tenantId, instanceId, sock, group, globalAdminGroupJid, msg, senderJid, senderName, text, reason, penalty } = params;
    await this.deleteMessageSafely(sock, group.groupJid, msg);

    const mentionTag = `@${senderJid.split('@')[0].split(':')[0]}`;
    let actionTaken = 'message_deleted';

    if (penalty === 'kick') {
      await this.kickMemberSafely(sock, group.groupJid, senderJid);
      actionTaken = 'deleted_and_kicked';
      await sendQueue.sendHumanizedText(
        instanceId,
        sock,
        group.groupJid,
        `[BLOQUEADO] *${senderName}* foi removido(a).\nMotivo: ${reason}`,
        { simulateTyping: true, readKey: msg?.key }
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

    if (actionTaken.includes('kicked')) {
      await notifyCommunityStaff({
        tenantId,
        instanceId,
        sock,
        group,
        globalAdminGroupJid,
        text: `[BLINDAGEM] *Moderação Automática*\nGrupo: *${group.name}*\nMembro removido: ${senderName}\nMotivo: ${reason}`,
      });
    }

    return { blocked: true, reason };
  }

  public async incrementStrike(tenantId: string, group: GroupRecord, memberJid: string, memberName: string): Promise<number> {
    const resolved = await jidResolver.resolve(tenantId, memberJid);
    const existing = await query<any>(
      `SELECT id, warns_count, last_warn_at FROM community_members WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
      [tenantId, group.groupJid, memberJid]
    );
    const expireDays = Math.max(1, Number(group.config.strikeExpirationDays || 30));
    if (existing.length > 0) {
      const lastAt = existing[0].last_warn_at ? new Date(existing[0].last_warn_at).getTime() : 0;
      const isExpired = lastAt > 0 && Date.now() - lastAt > expireDays * 24 * 60 * 60 * 1000;
      const next = isExpired ? 1 : Number(existing[0].warns_count || 0) + 1;
      await exec(
        `UPDATE community_members SET warns_count = ?, last_warn_at = NOW(), member_name = COALESCE(?, member_name) WHERE id = ?`,
        [next, memberName, existing[0].id]
      );
      return next;
    }

    await exec(
      `INSERT INTO community_members (
        id, tenant_id, community_id, group_jid, member_jid, member_phone, member_name,
        presentation_status, joined_at, warns_count, last_warn_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'APPROVED', NOW(), 1, NOW())`,
      [
        uuidv4(),
        tenantId,
        group.communityId,
        group.groupJid,
        memberJid,
        resolved.phoneNumber,
        memberName,
      ]
    );
    return 1;
  }

  public async deleteMessageSafely(sock: any, groupJid: string, msg: any): Promise<void> {
    try {
      if (msg?.key) {
        await sock.sendMessage(groupJid, { delete: msg.key });
      }
    } catch {}
  }

  public async kickMemberSafely(sock: any, groupJid: string, memberJid: string): Promise<boolean> {
    try {
      await sock.groupParticipantsUpdate(groupJid, [memberJid], 'remove');
      return true;
    } catch {
      return false;
    }
  }
}

export const moderationEngine = new ModerationEngine();
