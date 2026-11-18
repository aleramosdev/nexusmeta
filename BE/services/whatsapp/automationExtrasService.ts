import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../../BD/connection.js';
import { tenantService } from '../tenantService.js';
import { formatMentionTag, type GroupRecord, renderGroupTemplate } from './groupHelper.js';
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
   * Saudação automática ("bom dia", "boa tarde", "boa noite").
   */
  public async handleGreeting(params: {
    instanceId: string;
    sock: any;
    group: GroupRecord;
    senderJid: string;
    senderName: string;
    text: string;
    botName?: string;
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
    const customRules = await query<any>(
      `SELECT id, trigger_words_json, match_mode, reply_type, reply_payload
       FROM group_auto_responses
       WHERE tenant_id = ? AND (group_jid = ? OR group_jid = '*') AND is_active = TRUE`,
      [tenantId, group.groupJid]
    );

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
        await exec(`UPDATE group_auto_responses SET hit_count = hit_count + 1 WHERE id = ?`, [rule.id]);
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
          await sock.sendMessage(group.groupJid, { audio: { url: rule.reply_payload }, mimetype: 'audio/mp4', ptt: true });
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
            await sock.sendMessage(group.groupJid, { audio: { url: chosen }, mimetype: 'audio/mp4', ptt: true });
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
    await exec(
      `INSERT INTO group_afk_users (id, tenant_id, group_jid, member_jid, reason, since_at)
       VALUES (?, ?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE reason = VALUES(reason), since_at = NOW()`,
      [uuidv4(), tenantId, groupJid, memberJid, reason || 'Ausente']
    );
  }

  public async clearAfkIfPresent(tenantId: string, groupJid: string, memberJid: string): Promise<string | null> {
    const rows = await query<any>(
      `SELECT id, reason, since_at FROM group_afk_users WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
      [tenantId, groupJid, memberJid]
    );
    if (!rows.length) return null;
    await exec(`DELETE FROM group_afk_users WHERE id = ?`, [rows[0].id]);
    return rows[0].reason || 'Ausente';
  }

  public async findAfkMentions(
    tenantId: string,
    groupJid: string,
    mentionedJids: string[]
  ): Promise<Array<{ memberJid: string; reason: string; sinceAt: string }>> {
    if (!mentionedJids.length) return [];
    const results: Array<{ memberJid: string; reason: string; sinceAt: string }> = [];
    for (const jid of mentionedJids) {
      const rows = await query<any>(
        `SELECT member_jid, reason, since_at FROM group_afk_users WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
        [tenantId, groupJid, jid]
      );
      if (rows.length) {
        results.push({
          memberJid: rows[0].member_jid,
          reason: rows[0].reason || 'Ausente',
          sinceAt: rows[0].since_at,
        });
      }
    }
    return results;
  }

  // === Anotações do Grupo ===
  public async saveNote(tenantId: string, groupJid: string, title: string, content: string, createdBy: string): Promise<void> {
    await exec(
      `INSERT INTO group_notes (id, tenant_id, group_jid, title, content, created_by)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE content = VALUES(content), created_by = VALUES(created_by)`,
      [uuidv4(), tenantId, groupJid, title.toLowerCase().trim(), content, createdBy]
    );
  }

  public async getNote(tenantId: string, groupJid: string, title: string): Promise<string | null> {
    const rows = await query<any>(
      `SELECT content FROM group_notes WHERE tenant_id = ? AND group_jid = ? AND title = ? LIMIT 1`,
      [tenantId, groupJid, title.toLowerCase().trim()]
    );
    return rows.length ? rows[0].content : null;
  }

  public async listNotes(tenantId: string, groupJid: string): Promise<Array<{ title: string; content: string }>> {
    return query<any>(
      `SELECT title, content FROM group_notes WHERE tenant_id = ? AND group_jid = ? ORDER BY title ASC`,
      [tenantId, groupJid]
    );
  }

  public async deleteNote(tenantId: string, groupJid: string, title: string): Promise<boolean> {
    const res = await exec(
      `DELETE FROM group_notes WHERE tenant_id = ? AND group_jid = ? AND title = ?`,
      [tenantId, groupJid, title.toLowerCase().trim()]
    );
    return Number((res as any)?.affectedRows || 0) > 0;
  }

  // === Sticker Commands (SHA-256 -> Comando) ===
  public async registerStickerCommand(
    tenantId: string,
    groupJid: string,
    sha256: string,
    commandText: string,
    createdBy: string
  ): Promise<void> {
    await exec(
      `INSERT INTO group_sticker_commands (id, tenant_id, group_jid, sha256, command_text, created_by)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE command_text = VALUES(command_text), created_by = VALUES(created_by)`,
      [uuidv4(), tenantId, groupJid, sha256, commandText.trim(), createdBy]
    );
  }

  public async lookupStickerCommand(tenantId: string, groupJid: string, sha256: string): Promise<string | null> {
    const rows = await query<any>(
      `SELECT command_text FROM group_sticker_commands
       WHERE tenant_id = ? AND (group_jid = ? OR group_jid = '*') AND sha256 = ?
       ORDER BY CASE WHEN group_jid = ? THEN 0 ELSE 1 END LIMIT 1`,
      [tenantId, groupJid, sha256, groupJid]
    );
    return rows.length ? rows[0].command_text : null;
  }

  public async deleteStickerCommand(tenantId: string, groupJid: string, sha256: string): Promise<boolean> {
    const res = await exec(
      `DELETE FROM group_sticker_commands WHERE tenant_id = ? AND group_jid = ? AND sha256 = ?`,
      [tenantId, groupJid, sha256]
    );
    return Number((res as any)?.affectedRows || 0) > 0;
  }

  // === Anti-Inativos ===
  public async listInactiveMembers(
    tenantId: string,
    groupJid: string,
    daysThreshold: number,
    minMessages: number
  ): Promise<Array<{ memberJid: string; memberName: string | null; messageCount: number; lastMessageAt: string }>> {
    return query<any>(
      `SELECT member_jid AS memberJid, member_name AS memberName, message_count AS messageCount, last_message_at AS lastMessageAt
       FROM member_engagement
       WHERE tenant_id = ? AND group_jid = ?
         AND (message_count < ? OR last_message_at < DATE_SUB(NOW(), INTERVAL ? DAY))
       ORDER BY last_message_at ASC
       LIMIT 50`,
      [tenantId, groupJid, minMessages, daysThreshold]
    );
  }
}

export const automationExtrasService = new AutomationExtrasService();
