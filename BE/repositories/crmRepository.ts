import { v4 as uuidv4 } from 'uuid';
import { BaseRepository } from './baseRepository.js';

export type CrmStage = 'NEW' | 'IN_PROGRESS' | 'NEGOTIATING' | 'VIP_CONVERTED' | 'ARCHIVED';

export interface CrmContactRow {
  id: string;
  tenant_id: string;
  contact_jid: string;
  phone: string | null;
  name: string | null;
  stage: CrmStage;
  assigned_user_id: string | null;
  tags_json: string | null;
  notes: string | null;
  ai_paused_until: string | null;
  lifetime_value: number;
  interactions_count: number;
  last_interaction_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CrmQuickReplyRow {
  id: string;
  tenant_id: string;
  shortcut: string;
  title: string;
  message_text: string;
  category: string;
  created_at: string;
}

class CrmRepository extends BaseRepository {
  public async listContacts(params: {
    tenantId: string;
    stage?: string;
    search?: string;
    limit?: number;
  }): Promise<CrmContactRow[]> {
    const conds = ['tenant_id = ?'];
    const args: any[] = [params.tenantId];
    if (params.stage && params.stage !== 'ALL') {
      conds.push('stage = ?');
      args.push(params.stage);
    }
    if (params.search && params.search.trim()) {
      const q = `%${params.search.trim().toLowerCase()}%`;
      conds.push('(LOWER(COALESCE(name, \'\')) LIKE ? OR LOWER(COALESCE(phone, \'\')) LIKE ? OR LOWER(COALESCE(tags_json, \'\')) LIKE ?)');
      args.push(q, q, q);
    }
    const safeLimit = Math.min(300, Math.max(1, Number(params.limit || 150)));
    args.push(safeLimit);
    return await this.findAll<CrmContactRow>(
      `SELECT * FROM crm_contacts WHERE ${conds.join(' AND ')} ORDER BY last_interaction_at DESC, created_at DESC LIMIT ?`,
      args
    );
  }

  public async findContactById(tenantId: string, id: string): Promise<CrmContactRow | null> {
    return await this.findOne<CrmContactRow>(
      `SELECT * FROM crm_contacts WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [id, tenantId]
    );
  }

  public async findContactByJid(tenantId: string, contactJid: string): Promise<CrmContactRow | null> {
    return await this.findOne<CrmContactRow>(
      `SELECT * FROM crm_contacts WHERE tenant_id = ? AND contact_jid = ? LIMIT 1`,
      [tenantId, contactJid]
    );
  }

  public async upsertContactInteraction(params: {
    tenantId: string;
    contactJid: string;
    phone?: string | null;
    name?: string | null;
    stageIfNew?: CrmStage;
    tags?: string[];
  }): Promise<CrmContactRow> {
    const existing = await this.findContactByJid(params.tenantId, params.contactJid);
    const now = this.nowUtc();
    if (existing) {
      await this.run(
        `UPDATE crm_contacts
         SET name = COALESCE(?, name),
             phone = COALESCE(?, phone),
             interactions_count = interactions_count + 1,
             last_interaction_at = ?,
             updated_at = ?
         WHERE id = ? AND tenant_id = ?`,
        [params.name || null, params.phone || null, now, now, existing.id, params.tenantId]
      );
      return (await this.findContactById(params.tenantId, existing.id))!;
    }
    const id = uuidv4();
    await this.run(
      `INSERT INTO crm_contacts (
        id, tenant_id, contact_jid, phone, name, stage, tags_json, interactions_count, last_interaction_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        id,
        params.tenantId,
        params.contactJid,
        params.phone || params.contactJid.split('@')[0].replace(/\D/g, '') || null,
        params.name || null,
        params.stageIfNew || 'NEW',
        JSON.stringify(params.tags || []),
        now,
      ]
    );
    return (await this.findContactById(params.tenantId, id))!;
  }

  public async updateContact(
    tenantId: string,
    id: string,
    patch: Partial<{
      name: string;
      stage: CrmStage;
      assignedUserId: string | null;
      tags: string[];
      notes: string;
      aiPausedUntil: string | null;
      lifetimeValue: number;
    }>
  ): Promise<boolean> {
    const fields: string[] = [];
    const values: any[] = [];
    if (patch.name !== undefined) {
      fields.push('name = ?');
      values.push(patch.name);
    }
    if (patch.stage !== undefined) {
      fields.push('stage = ?');
      values.push(patch.stage);
    }
    if (patch.assignedUserId !== undefined) {
      fields.push('assigned_user_id = ?');
      values.push(patch.assignedUserId);
    }
    if (patch.tags !== undefined) {
      fields.push('tags_json = ?');
      values.push(JSON.stringify(patch.tags));
    }
    if (patch.notes !== undefined) {
      fields.push('notes = ?');
      values.push(patch.notes);
    }
    if (patch.aiPausedUntil !== undefined) {
      fields.push('ai_paused_until = ?');
      values.push(patch.aiPausedUntil);
    }
    if (patch.lifetimeValue !== undefined) {
      fields.push('lifetime_value = ?');
      values.push(patch.lifetimeValue);
    }
    if (fields.length === 0) return false;
    fields.push('updated_at = ?');
    values.push(this.nowUtc(), id, tenantId);
    const res = await this.run(
      `UPDATE crm_contacts SET ${fields.join(', ')} WHERE id = ? AND tenant_id = ?`,
      values
    );
    return res.affectedRows > 0;
  }

  public async setAiPauseByJid(tenantId: string, contactJid: string, pausedUntilIso: string | null): Promise<void> {
    await this.run(
      `UPDATE crm_contacts SET ai_paused_until = ?, updated_at = ? WHERE tenant_id = ? AND contact_jid = ?`,
      [pausedUntilIso, this.nowUtc(), tenantId, contactJid]
    );
  }

  public async deleteContact(tenantId: string, id: string): Promise<boolean> {
    const res = await this.run(`DELETE FROM crm_contacts WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
    return res.affectedRows > 0;
  }

  public async getMemberGroupsContext(tenantId: string, memberJid: string, phone?: string | null) {
    const members = await this.findAll<any>(
      `SELECT cm.group_jid, cm.presentation_status, cm.warns_count, cm.trust_score, cm.joined_at, g.name AS group_name
       FROM community_members cm
       LEFT JOIN whatsapp_groups g ON g.tenant_id = cm.tenant_id AND g.group_jid = cm.group_jid
       WHERE cm.tenant_id = ? AND (cm.member_jid = ? OR (? IS NOT NULL AND cm.member_phone = ?))
       LIMIT 25`,
      [tenantId, memberJid, phone || null, phone || null]
    );
    const inbox = await this.findAll<any>(
      `SELECT id, direction, is_dm, message_text, group_name, created_at
       FROM panel_inbox_messages
       WHERE tenant_id = ? AND (chat_jid = ? OR sender_jid = ?)
       ORDER BY created_at DESC
       LIMIT 30`,
      [tenantId, memberJid, memberJid]
    );
    const vipSubs = phone
      ? await this.findAll<any>(
          `SELECT s.id, s.status, s.expires_at, s.amount_paid, p.name AS plan_name
           FROM vip_member_subscriptions s
           LEFT JOIN vip_plans p ON p.id = s.vip_plan_id
           WHERE s.tenant_id = ? AND s.member_phone = ?
           ORDER BY s.created_at DESC
           LIMIT 10`,
          [tenantId, phone]
        )
      : [];
    return { groups: members, inbox, vipSubs };
  }

  // === Quick Replies (/macros) ===
  public async listQuickReplies(tenantId: string): Promise<CrmQuickReplyRow[]> {
    return await this.findAll<CrmQuickReplyRow>(
      `SELECT * FROM crm_quick_replies WHERE tenant_id = ? ORDER BY shortcut ASC`,
      [tenantId]
    );
  }

  public async createQuickReply(params: {
    tenantId: string;
    shortcut: string;
    title: string;
    messageText: string;
    category?: string;
  }): Promise<string> {
    const id = uuidv4();
    const cleanShortcut = params.shortcut.trim().toLowerCase().replace(/^\/+/, '');
    await this.run(
      `INSERT INTO crm_quick_replies (id, tenant_id, shortcut, title, message_text, category)
       VALUES (?, ?, ?, ?, ?, ?)
       ${this.upsertClause(['tenant_id', 'shortcut'], [{ column: 'title' }, { column: 'message_text' }, { column: 'category' }])}`,
      [id, params.tenantId, cleanShortcut, params.title.trim(), params.messageText.trim(), params.category || 'geral']
    );
    return id;
  }

  public async deleteQuickReply(tenantId: string, id: string): Promise<boolean> {
    const res = await this.run(`DELETE FROM crm_quick_replies WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
    return res.affectedRows > 0;
  }
}

export const crmRepository = new CrmRepository();
