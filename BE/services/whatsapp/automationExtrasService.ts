import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { automationRepository } from '../../repositories/automationRepository.js';
import { tenantService } from '../tenantService.js';
import { formatMentionTag, type GroupRecord, renderGroupTemplate } from './groupHelper.js';
import { mediaDownloadService } from './mediaDownloadService.js';
import { mediaStickerToolsService } from './mediaStickerToolsService.js';
import { moderationEngine } from './moderationEngine.js';
import { sendQueue } from './sendQueue.js';

interface PresetAutoReply {
  id: string;
  para: string;
  contenha: string[];
  enviar: string[];
  tipo: string;
}

class AutomationExtrasService {
  private readonly greetingCooldown = new Map<string, number>();
  private readonly autoRespCooldown = new Map<string, number>();
  private presetCache: PresetAutoReply[] | null = null;

  private loadPresets(): PresetAutoReply[] {
    if (this.presetCache) return this.presetCache;
    try {
      const filePath = path.resolve(process.cwd(), 'BE/data/modules/autoresposta.json');
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
        if (Array.isArray(parsed)) {
          this.presetCache = parsed;
          return parsed;
        }
      }
    } catch {}
    this.presetCache = [];
    return [];
  }

  public async getEditablePresets(tenantId: string): Promise<
    Array<{
      id: string;
      name: string;
      triggers: string[];
      replies: string[];
      replyType: string;
      isActive: boolean;
      isEdited: boolean;
    }>
  > {
    const raw = this.loadPresets();
    const tenantData = await tenantService.getById(tenantId).catch(() => null);
    const gs = tenantData?.tenant?.globalSettings;
    const disabled = new Set(gs?.disabledAutoResponsePresets || []);
    const edits = gs?.editedAutoResponsePresets || {};

    return raw.map((p) => {
      const ed = edits[p.id];
      return {
        id: p.id,
        name: p.para || p.id,
        triggers: ed?.triggers || p.contenha || [],
        replies: ed?.replies || p.enviar || [],
        replyType: ed?.replyType || p.tipo || 'text',
        isActive: !disabled.has(p.id),
        isEdited: Boolean(ed),
      };
    });
  }

  /**
   * Saudação automática ("bom dia", "boa tarde", "boa noite") em texto ou áudio PTT real.
   */
  public async handleGreeting(params: {
    instanceId: string;
    sock: any;
    group: GroupRecord;
    senderJid: string;
    senderName: string;
    text: string;
    botName?: string;
    msg?: any;
  }): Promise<boolean> {
    const { instanceId, sock, group, senderJid, text } = params;
    const gr = group.config.greeting;
    if (!gr?.enabled || !text) return false;

    const lower = text.trim().toLowerCase();
    let kind: 'morning' | 'afternoon' | 'night' | null = null;
    if (/^(bom dia|bdia|bomdia)\b/i.test(lower)) kind = 'morning';
    else if (/^(boa tarde|btarde|boatarde)\b/i.test(lower)) kind = 'afternoon';
    else if (/^(boa noite|bnoite|boanoite)\b/i.test(lower)) kind = 'night';
    if (!kind) return false;

    const key = `${group.groupJid}:${senderJid}:${kind}`;
    const cooldownMs = Math.max(1, gr.cooldownMinutes || 30) * 60_000;
    const last = this.greetingCooldown.get(key) || 0;
    if (Date.now() - last < cooldownMs) return false;
    this.greetingCooldown.set(key, Date.now());

    const mentionTag = formatMentionTag(senderJid);
    const tpl =
      kind === 'morning'
        ? gr.morningMessage
        : kind === 'afternoon'
        ? gr.afternoonMessage
        : gr.nightMessage;
    const reply = renderGroupTemplate(tpl || 'Olá, {mencao}!', {
      mentionTag,
      senderJid,
      name: params.senderName || 'Membro',
      groupJid: group.groupJid,
      groupName: group.name,
      communityName: group.communityName || group.name,
      participantsCount: group.participantsCount,
      timezone: group.config.nightTimezone || 'America/Sao_Paulo',
    });

    if (gr.sendAudio) {
      let audioBuf: Buffer | null = null;
      const voiceStyle = gr.voiceStyle || 'auto';
      if (voiceStyle === 'tts') {
        const plainSpeech = reply.replace(/@\d+/g, params.senderName || '').slice(0, 180);
        const tts = await mediaStickerToolsService.generateVoiceAudio({ text: plainSpeech });
        audioBuf = tts?.buffer || null;
      }
      if (!audioBuf) {
        audioBuf = mediaStickerToolsService.loadGreetingAudioMp3(kind);
      }
      if (!audioBuf && voiceStyle === 'auto') {
        const plainSpeech = reply.replace(/@\d+/g, params.senderName || '').slice(0, 180);
        const tts = await mediaStickerToolsService.generateVoiceAudio({ text: plainSpeech });
        audioBuf = tts?.buffer || null;
      }
      if (audioBuf) {
        await sendQueue.sendVoiceNotePtt(instanceId, sock, group.groupJid, audioBuf, {
          quoted: params.msg,
          tenantId: group.tenantId,
        });
        return true;
      }
    }

    await sendQueue.sendHumanizedText(instanceId, sock, group.groupJid, reply, {
      mentions: [senderJid],
      groupName: group.name,
      communityName: group.communityName,
      senderName: params.senderName,
      simulateTyping: true,
    });
    return true;
  }

  /**
   * Auto-Figurinha e Auto-Download de links detectados no chat (sem gastar tokens de IA).
   */
  public async handlePassiveMediaAutomation(params: {
    instanceId: string;
    sock: any;
    group: GroupRecord;
    msg: any;
    text: string;
  }): Promise<boolean> {
    const { instanceId, sock, group, msg, text } = params;
    const trimmed = String(text || '').trim();
    const isCommandMsg = /^[!/\.#]\S+/.test(trimmed);

    // 1. Auto-Figurinha (imagens ou videos/GIFs quando nao e comando)
    if (group.config.autoSticker?.enabled && !isCommandMsg) {
      const hasMedia = Boolean(msg?.message?.imageMessage || msg?.message?.videoMessage);
      if (hasMedia) {
        const extracted = await mediaStickerToolsService.extractMediaForStickerFromMsg(msg);
        if (extracted) {
          const exifMeta = {
            packName: group.config.autoSticker.packName || group.name,
            authorName: group.config.autoSticker.authorName || 'NexusWA',
          };
          const webp =
            extracted.kind === 'video'
              ? await mediaStickerToolsService.videoBufferToAnimatedWebp(extracted.buffer, exifMeta)
              : await mediaStickerToolsService.imageBufferToWebpSticker(extracted.buffer, exifMeta);
          if (webp) {
            await sendQueue.enqueue(instanceId, () =>
              sock.sendMessage(group.groupJid, { sticker: webp }, { quoted: msg })
            );
            if (group.config.autoSticker.deleteOriginal && group.botIsAdmin) {
              await moderationEngine.deleteMessageSafely(sock, group.groupJid, msg);
            }
            return true;
          }
        }
      }
    }

    // 2. Auto-Baixar links (TikTok, Instagram, YouTube, Spotify, Kwai, X, Threads, Pinterest)
    if (group.config.autoDownload?.enabled && !isCommandMsg && trimmed) {
      const detected = mediaDownloadService.extractMediaUrlFromText(
        trimmed,
        group.config.autoDownload.platforms
      );
      if (detected) {
        const res = await mediaDownloadService.downloadMedia(detected.url, 'auto');
        if (res.ok) {
          if (res.buffer && res.kind === 'audio') {
            await sendQueue.enqueue(instanceId, async () => {
              await sock.sendPresenceUpdate?.('recording', group.groupJid).catch(() => {});
              await sock.sendMessage(
                group.groupJid,
                { audio: res.buffer!, mimetype: res.mimetype || 'audio/mpeg', ptt: false },
                { quoted: msg }
              );
            });
            return true;
          }
          if (res.buffer && res.kind === 'video') {
            await sendQueue.enqueue(instanceId, async () => {
              await sock.sendPresenceUpdate?.('composing', group.groupJid).catch(() => {});
              await sock.sendMessage(
                group.groupJid,
                {
                  video: res.buffer!,
                  mimetype: res.mimetype || 'video/mp4',
                  caption: `🎬 *${res.title}* (${res.platform.toUpperCase()})`,
                },
                { quoted: msg }
              );
            });
            return true;
          }
          await sendQueue.sendHumanizedText(
            instanceId,
            sock,
            group.groupJid,
            `📥 *MÍDIA DETECTADA (${res.platform.toUpperCase()})*\n• Título: *${res.title}*${
              res.author ? `\n• Autor: *${res.author}*` : ''
            }\n• Link: ${res.url}`,
            { quoted: msg, simulateTyping: false }
          );
          return true;
        }
      }
    }

    return false;
  }

  /**
   * Auto-Resposta (regras customizadas do grupo + 51 presets integrados).
   */
  public async handleAutoResponse(params: {
    tenantId: string;
    instanceId: string;
    sock: any;
    group: GroupRecord;
    senderJid: string;
    senderName?: string;
    text: string;
    botName?: string;
  }): Promise<boolean> {
    const { tenantId, instanceId, sock, group, senderJid, text, botName } = params;
    const ar = group.config.autoResponse;
    const simiOn = Boolean(group.config.fun?.simiEnabled);
    if ((!ar?.enabled && !simiOn) || !text) return false;

    const now = Date.now();
    const cdMs = Math.max(1, ar?.cooldownSeconds || 10) * 1000;
    const last = this.autoRespCooldown.get(group.groupJid) || 0;
    if (now - last < cdMs) return false;

    const lower = text.trim().toLowerCase();
    const botLabel = (botName || 'Bot').toLowerCase();

    if (!ar?.enabled && simiOn) {
      this.autoRespCooldown.set(group.groupJid, now);
      const simiReplies = [
        'Kkkk verdade, concordo demais!',
        'Rapaz, isso aí dá pano pra manga hein!',
        'Tô só de olho nessa conversa de vocês!',
        'Falou tudo! Assino embaixo.',
        'Sei não hein, acho que tem história aí kkk',
      ];
      const pick = simiReplies[Math.floor(Math.random() * simiReplies.length)];
      await sendQueue.sendHumanizedText(instanceId, sock, group.groupJid, pick, { simulateTyping: true });
      return true;
    }

    // 1. Regras customizadas do banco
    const customRules = await automationRepository.listActiveGroupAutoResponses(tenantId, group.groupJid);

    const mentionTag = formatMentionTag(senderJid);
    for (const rule of customRules) {
      let triggers: string[] = [];
      try {
        triggers = JSON.parse(rule.trigger_words_json || '[]');
      } catch {}
      const hit = triggers.some((t) => {
        const kw = String(t).toLowerCase().replace(/#nomebot#/g, botLabel).trim();
        if (!kw) return false;
        if (rule.match_mode === 'exact') return lower === kw;
        if (rule.match_mode === 'starts_with') return lower.startsWith(kw);
        return lower.includes(kw);
      });
      if (hit) {
        this.autoRespCooldown.set(group.groupJid, now);
        await automationRepository.incrementAutoResponseHit(rule.id);
        if (rule.reply_type === 'text') {
          const rawReply = String(rule.reply_payload || '');
          const hasSenderMention = /\{mencao\}|\{mention\}/i.test(rawReply);
          const renderedReply = renderGroupTemplate(rawReply, {
            mentionTag,
            senderJid,
            name: params.senderName || 'Membro',
            groupJid: group.groupJid,
            groupName: group.name,
            communityName: group.communityName || group.name,
            participantsCount: group.participantsCount,
            timezone: group.config.nightTimezone || 'America/Sao_Paulo',
          });
          await sendQueue.sendHumanizedText(instanceId, sock, group.groupJid, renderedReply, {
            mentions: hasSenderMention ? [senderJid] : undefined,
            groupName: group.name,
            communityName: group.communityName,
            senderName: params.senderName,
            simulateTyping: true,
          });
          return true;
        }
        if (rule.reply_type === 'audio' && /^https?:\/\//i.test(rule.reply_payload)) {
          try {
            const rAud = await fetch(rule.reply_payload);
            if (rAud.ok) {
              const b = Buffer.from(await rAud.arrayBuffer());
              await sendQueue.sendVoiceNotePtt(instanceId, sock, group.groupJid, b, { tenantId });
              return true;
            }
          } catch {}
          await sock.sendMessage(group.groupJid, { audio: { url: rule.reply_payload }, mimetype: 'audio/ogg; codecs=opus', ptt: true });
          return true;
        }
        if (rule.reply_type === 'image' && /^https?:\/\//i.test(rule.reply_payload)) {
          await sock.sendMessage(group.groupJid, { image: { url: rule.reply_payload } });
          return true;
        }
      }
    }

    // 2. Presets globais (autoresposta.json com suporte a ativar/editar/excluir por tenant)
    if (ar.useGlobalPresets) {
      const presets = await this.getEditablePresets(tenantId);
      for (const p of presets) {
        if (!p.isActive) continue;
        const hit = (p.triggers || []).some((rawKw) => {
          const kw = rawKw.toLowerCase().replace(/#nomebot#/g, botLabel).trim();
          return kw && lower.includes(kw);
        });
        if (hit && Array.isArray(p.replies) && p.replies.length > 0) {
          this.autoRespCooldown.set(group.groupJid, now);
          const chosen = p.replies[Math.floor(Math.random() * p.replies.length)];
          if (p.replyType === 'audio' && /^https?:\/\//i.test(chosen)) {
            try {
              const rAud = await fetch(chosen);
              if (rAud.ok) {
                const b = Buffer.from(await rAud.arrayBuffer());
                await sendQueue.sendVoiceNotePtt(instanceId, sock, group.groupJid, b, { tenantId });
                return true;
              }
            } catch {}
            await sock.sendMessage(group.groupJid, { audio: { url: chosen }, mimetype: 'audio/ogg; codecs=opus', ptt: true });
            return true;
          }
          if (p.replyType === 'text') {
            const hasSenderMention = /\{mencao\}|\{mention\}/i.test(chosen);
            const renderedPreset = renderGroupTemplate(chosen, {
              mentionTag,
              senderJid,
              name: params.senderName || 'Membro',
              groupJid: group.groupJid,
              groupName: group.name,
              communityName: group.communityName || group.name,
              participantsCount: group.participantsCount,
              timezone: group.config.nightTimezone || 'America/Sao_Paulo',
            });
            await sendQueue.sendHumanizedText(instanceId, sock, group.groupJid, renderedPreset, {
              mentions: hasSenderMention ? [senderJid] : undefined,
              groupName: group.name,
              communityName: group.communityName,
              senderName: params.senderName,
              simulateTyping: true,
            });
            return true;
          }
        }
      }
    }

    return false;
  }

  // === Sistema AFK ===
  public async setAfk(tenantId: string, groupJid: string, memberJid: string, reason: string): Promise<void> {
    await automationRepository.setAfkUser(uuidv4(), tenantId, groupJid, memberJid, reason || 'Ausente');
  }

  public async clearAfkIfPresent(tenantId: string, groupJid: string, memberJid: string): Promise<string | null> {
    return await automationRepository.popAfkUser(tenantId, groupJid, memberJid);
  }

  public async findAfkMentions(
    tenantId: string,
    groupJid: string,
    mentionedJids: string[]
  ): Promise<Array<{ memberJid: string; reason: string; sinceAt: string }>> {
    if (!mentionedJids.length) return [];
    const results: Array<{ memberJid: string; reason: string; sinceAt: string }> = [];
    for (const jid of mentionedJids) {
      const row = await automationRepository.findAfkUser(tenantId, groupJid, jid);
      if (row) {
        results.push({
          memberJid: row.member_jid,
          reason: row.reason || 'Ausente',
          sinceAt: row.since_at,
        });
      }
    }
    return results;
  }

  // === Anotações do Grupo ===
  public async saveNote(tenantId: string, groupJid: string, title: string, content: string, createdBy: string): Promise<void> {
    await automationRepository.saveGroupNote(uuidv4(), tenantId, groupJid, title.toLowerCase().trim(), content, createdBy);
  }

  public async getNote(tenantId: string, groupJid: string, title: string): Promise<string | null> {
    return await automationRepository.getGroupNote(tenantId, groupJid, title.toLowerCase().trim());
  }

  public async listNotes(tenantId: string, groupJid: string): Promise<Array<{ title: string; content: string }>> {
    return await automationRepository.listGroupNotes(tenantId, groupJid);
  }

  public async deleteNote(tenantId: string, groupJid: string, title: string): Promise<boolean> {
    return await automationRepository.deleteGroupNote(tenantId, groupJid, title.toLowerCase().trim());
  }

  // === Sticker Commands (SHA-256 -> Comando) ===
  public async registerStickerCommand(
    tenantId: string,
    groupJid: string,
    sha256: string,
    commandText: string,
    createdBy: string
  ): Promise<void> {
    await automationRepository.upsertStickerCommand(uuidv4(), tenantId, groupJid, sha256, commandText.trim(), createdBy);
  }

  public async lookupStickerCommand(tenantId: string, groupJid: string, sha256: string): Promise<string | null> {
    return await automationRepository.lookupStickerCommand(tenantId, groupJid, sha256);
  }

  public async deleteStickerCommand(tenantId: string, groupJid: string, sha256: string): Promise<boolean> {
    return await automationRepository.deleteStickerCommand(tenantId, groupJid, sha256);
  }

  // === Figurinhas Falantes (SHA-256 -> Áudio PTT) ===
  private stickerAudioCooldown = new Map<string, number>();

  public async registerStickerAudioLink(params: {
    tenantId: string;
    groupJid: string;
    sha256: string;
    title: string;
    transcript?: string | null;
    audioBuffer: Buffer;
    audioMimetype: string;
    durationSec: number;
    voiceFilter?: string;
    createdBy?: string | null;
  }): Promise<string> {
    const id = uuidv4();
    await automationRepository.upsertStickerAudioLink({
      id,
      tenantId: params.tenantId,
      groupJid: params.groupJid || '*',
      sha256: params.sha256,
      title: params.title,
      transcript: params.transcript || null,
      audioBase64: params.audioBuffer.toString('base64'),
      audioMimetype: params.audioMimetype || 'audio/mpeg',
      durationSec: params.durationSec,
      voiceFilter: params.voiceFilter || 'normal',
      createdBy: params.createdBy || null,
    });
    return id;
  }

  public async lookupStickerAudioLink(tenantId: string, groupJid: string, sha256: string) {
    return await automationRepository.lookupStickerAudioLink(tenantId, groupJid, sha256);
  }

  public checkAndMarkStickerAudioCooldown(groupJid: string, sha256: string, cooldownMs = 4500): boolean {
    const key = `${groupJid}:${sha256}`;
    const now = Date.now();
    const last = this.stickerAudioCooldown.get(key) || 0;
    if (now - last < cooldownMs) return false;
    this.stickerAudioCooldown.set(key, now);
    if (this.stickerAudioCooldown.size > 500) {
      for (const [k, ts] of this.stickerAudioCooldown.entries()) {
        if (now - ts > 60_000) this.stickerAudioCooldown.delete(k);
      }
    }
    return true;
  }

  public async incrementStickerAudioPlayCount(id: string): Promise<void> {
    await automationRepository.incrementStickerAudioPlayCount(id);
  }

  public async listStickerAudioLinks(tenantId: string, groupJid?: string) {
    return await automationRepository.listStickerAudioLinks(tenantId, groupJid);
  }

  public async deleteStickerAudioLink(tenantId: string, groupJid: string, sha256: string): Promise<boolean> {
    return await automationRepository.deleteStickerAudioLink(tenantId, groupJid, sha256);
  }

  public async deleteStickerAudioLinkById(tenantId: string, id: string): Promise<boolean> {
    return await automationRepository.deleteStickerAudioLinkById(tenantId, id);
  }

  // === Anti-Inativos ===
  public async listInactiveMembers(
    tenantId: string,
    groupJid: string,
    daysThreshold: number,
    minMessages: number
  ): Promise<Array<{ memberJid: string; memberName: string | null; messageCount: number; lastMessageAt: string }>> {
    return await automationRepository.listInactiveMembers(tenantId, groupJid, daysThreshold, minMessages);
  }
}

export const automationExtrasService = new AutomationExtrasService();
