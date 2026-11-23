import { v4 as uuidv4 } from 'uuid';
import { toSqlUtcDate } from '../../BD/adapters/SqlDialectHelper.js';
import { BaseRepository } from './baseRepository.js';

const FORBIDDEN_MERGE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function deepMergePlain(base: any, patch: any): any {
  const out: any = { ...(base && typeof base === 'object' ? base : {}) };
  if (!patch || typeof patch !== 'object') return out;
  for (const [k, v] of Object.entries(patch)) {
    if (FORBIDDEN_MERGE_KEYS.has(k)) continue;
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
      out[k] = deepMergePlain(out[k], v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export class GroupsRepository extends BaseRepository {
  public async listCommunities(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT c.*,
        (SELECT COUNT(*) FROM whatsapp_groups wg WHERE wg.community_id = c.id) AS groups_count,
        (SELECT COUNT(*) FROM whatsapp_groups wg WHERE wg.community_id = c.id AND wg.bot_is_admin = TRUE) AS admin_groups_count,
        (SELECT COALESCE(SUM(wg.participants_count), 0) FROM whatsapp_groups wg WHERE wg.community_id = c.id) AS total_participants
       FROM communities c
       WHERE c.tenant_id = ?
       ORDER BY c.created_at DESC`,
      [tenantId]
    );
  }

  public async countCommunities(tenantId: string): Promise<number> {
    return await this.countRows(`SELECT COUNT(*) AS cnt FROM communities WHERE tenant_id = ?`, [tenantId]);
  }

  public async createCommunity(params: {
    id: string;
    tenantId: string;
    name: string;
    description: string | null;
    adminGroupJid: string | null;
    adminGroupName: string | null;
  }): Promise<void> {
    await this.run(
      `INSERT INTO communities (id, tenant_id, name, description, admin_group_jid, admin_group_name)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [params.id, params.tenantId, params.name, params.description, params.adminGroupJid, params.adminGroupName]
    );
  }

  public async updateCommunity(params: {
    id: string;
    tenantId: string;
    name?: string | null;
    description?: string | null;
    adminGroupJid?: string | null;
    adminGroupName?: string | null;
    welcomeVeteranTemplate?: string | null;
  }): Promise<void> {
    await this.run(
      `UPDATE communities
       SET name = COALESCE(?, name),
           description = COALESCE(?, description),
           admin_group_jid = ?,
           admin_group_name = ?,
           welcome_veteran_template = COALESCE(?, welcome_veteran_template)
       WHERE id = ? AND tenant_id = ?`,
      [
        params.name ?? null,
        params.description ?? null,
        params.adminGroupJid ?? null,
        params.adminGroupName ?? null,
        params.welcomeVeteranTemplate ?? null,
        params.id,
        params.tenantId,
      ]
    );
  }

  public async assignGroupsToCommunity(tenantId: string, communityId: string, groupIds: string[], replace = false): Promise<void> {
    if (replace) {
      await this.run(`UPDATE whatsapp_groups SET community_id = NULL WHERE community_id = ? AND tenant_id = ?`, [
        communityId,
        tenantId,
      ]);
    }
    for (const gid of groupIds) {
      await this.run(`UPDATE whatsapp_groups SET community_id = ? WHERE id = ? AND tenant_id = ?`, [
        communityId,
        gid,
        tenantId,
      ]);
    }
  }

  public async deleteCommunity(tenantId: string, communityId: string): Promise<void> {
    await this.run(`UPDATE whatsapp_groups SET community_id = NULL WHERE community_id = ? AND tenant_id = ?`, [
      communityId,
      tenantId,
    ]);
    await this.run(`DELETE FROM communities WHERE id = ? AND tenant_id = ?`, [communityId, tenantId]);
  }

  public async findBulkRevokeTargets(params: {
    tenantId: string;
    allAdminGroups: boolean;
    groupIds: string[];
    communityIds: string[];
  }): Promise<any[]> {
    if (params.allAdminGroups) {
      return await this.findAll<any>(
        `SELECT id, group_jid, name, assigned_instance_id, bot_is_admin
         FROM whatsapp_groups
         WHERE tenant_id = ? AND bot_is_admin = TRUE
         ORDER BY name ASC`,
        [params.tenantId]
      );
    }
    const clauses: string[] = [];
    const sqlParams: any[] = [params.tenantId];
    if (params.groupIds.length > 0) {
      clauses.push(`id IN (${params.groupIds.map(() => '?').join(',')})`);
      sqlParams.push(...params.groupIds);
    }
    if (params.communityIds.length > 0) {
      clauses.push(`(community_id IN (${params.communityIds.map(() => '?').join(',')}) AND bot_is_admin = TRUE)`);
      sqlParams.push(...params.communityIds);
    }
    return await this.findAll<any>(
      `SELECT id, group_jid, name, assigned_instance_id, bot_is_admin
       FROM whatsapp_groups
       WHERE tenant_id = ? AND (${clauses.join(' OR ')})
       ORDER BY name ASC`,
      sqlParams
    );
  }

  public async listCommunityGroupsConfig(tenantId: string, communityId: string, onlyAdminGroups: boolean): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT id, config_json FROM whatsapp_groups
       WHERE tenant_id = ? AND community_id = ? ${onlyAdminGroups ? 'AND bot_is_admin = TRUE' : ''}`,
      [tenantId, communityId]
    );
  }

  public async findCommunityById(tenantId: string, communityId: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT c.*,
        (SELECT COUNT(*) FROM whatsapp_groups wg WHERE wg.community_id = c.id) AS groups_count,
        (SELECT COALESCE(SUM(wg.participants_count), 0) FROM whatsapp_groups wg WHERE wg.community_id = c.id) AS total_participants
       FROM communities c
       WHERE c.id = ? AND c.tenant_id = ? LIMIT 1`,
      [communityId, tenantId]
    );
  }

  public async listCommunityGroupsFull(tenantId: string, communityId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT id, group_jid, name, description, participants_count, admins_count, bot_is_admin, is_community_announce, is_locked, config_json
       FROM whatsapp_groups
       WHERE tenant_id = ? AND community_id = ?
       ORDER BY bot_is_admin DESC, participants_count DESC LIMIT 50`,
      [tenantId, communityId]
    );
  }

  public async updateGroupConfigJson(tenantId: string, groupId: string, configJson: string): Promise<void> {
    await this.run(`UPDATE whatsapp_groups SET config_json = ? WHERE id = ? AND tenant_id = ?`, [
      configJson,
      groupId,
      tenantId,
    ]);
  }

  public async updateGroupClassification(params: {
    tenantId: string;
    groupId: string;
    groupCategory: string;
    customTagsJson: string;
    configJson?: string;
  }): Promise<void> {
    if (params.configJson !== undefined) {
      await this.run(
        `UPDATE whatsapp_groups
         SET group_category = ?, custom_tags_json = ?, config_json = ?
         WHERE id = ? AND tenant_id = ?`,
        [params.groupCategory, params.customTagsJson, params.configJson, params.groupId, params.tenantId]
      );
      return;
    }
    await this.run(
      `UPDATE whatsapp_groups
       SET group_category = ?, custom_tags_json = ?
       WHERE id = ? AND tenant_id = ?`,
      [params.groupCategory, params.customTagsJson, params.groupId, params.tenantId]
    );
  }

  public async updateTenantGlobalSettings(tenantId: string, settingsJson: string): Promise<void> {
    await this.run(`UPDATE tenants SET global_settings_json = ? WHERE id = ?`, [settingsJson, tenantId]);
  }

  public async listGroups(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT g.*, c.name AS community_name, c.admin_group_jid AS community_admin_group_jid
       FROM whatsapp_groups g
       LEFT JOIN communities c ON g.community_id = c.id
       WHERE g.tenant_id = ?
       ORDER BY g.bot_is_admin DESC, g.name ASC`,
      [tenantId]
    );
  }

  public async findGroupById(tenantId: string, groupId: string): Promise<any | null> {
    return await this.findOne<any>(`SELECT * FROM whatsapp_groups WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      groupId,
      tenantId,
    ]);
  }

  public async updateGroupFields(params: {
    groupId: string;
    tenantId: string;
    communityId: string | null;
    assignedInstanceId: string | null;
    adminGroupJidOverride: string | null;
    configJson: string;
  }): Promise<void> {
    await this.run(
      `UPDATE whatsapp_groups
       SET community_id = ?,
           assigned_instance_id = ?,
           admin_group_jid_override = ?,
           config_json = ?
       WHERE id = ? AND tenant_id = ?`,
      [
        params.communityId,
        params.assignedInstanceId,
        params.adminGroupJidOverride,
        params.configJson,
        params.groupId,
        params.tenantId,
      ]
    );
  }

  public async syncGroupInviteSchedule(params: {
    tenantId: string;
    groupId: string;
    autoRotateHours: number;
    autoRevokeLeak: boolean;
  }): Promise<void> {
    const hours = Math.max(0, Math.round(Number(params.autoRotateHours || 0)));
    const nextRotateAt = hours > 0 ? new Date(Date.now() + hours * 3600_000) : null;
    await this.run(
      `UPDATE whatsapp_groups
       SET invite_auto_rotate_hours = ?,
           invite_auto_revoke_leak = ?,
           invite_next_rotate_at = CASE WHEN ? > 0 THEN COALESCE(invite_next_rotate_at, ?) ELSE NULL END
       WHERE id = ? AND tenant_id = ?`,
      [hours, params.autoRevokeLeak ? 1 : 0, hours, nextRotateAt, params.groupId, params.tenantId]
    ).catch(() => {});
  }

  public async updateGroupLockState(groupId: string, state: 'closed' | 'open', isLocked: boolean): Promise<void> {
    await this.run(`UPDATE whatsapp_groups SET last_night_state = ?, is_locked = ? WHERE id = ?`, [
      state,
      isLocked,
      groupId,
    ]);
  }

  public async updateGroupDescription(groupId: string, description: string): Promise<void> {
    await this.run(`UPDATE whatsapp_groups SET description = ? WHERE id = ?`, [description, groupId]);
  }

  public async listRecentMessages(tenantId: string, groupJid: string, limit: number): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT id, message_id, sender_jid, sender_name, message_text, message_type, created_at
       FROM group_recent_messages
       WHERE tenant_id = ? AND group_jid = ?
       ORDER BY created_at DESC LIMIT ?`,
      [tenantId, groupJid, limit]
    );
  }

  public async listScheduledMessages(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT sm.*, g.name AS group_name
       FROM scheduled_messages sm
       LEFT JOIN whatsapp_groups g ON g.tenant_id = sm.tenant_id AND g.group_jid = sm.group_jid
       WHERE sm.tenant_id = ?
       ORDER BY sm.schedule_time ASC, sm.created_at DESC`,
      [tenantId]
    );
  }

  public async createScheduledMessage(params: {
    id: string;
    tenantId: string;
    instanceId: string | null;
    groupJid: string;
    title: string;
    messageType: string;
    messageText: string;
    pollOptionsJson: string;
    pollSelectableCount: number;
    scheduleTime: string;
    weekdaysJson: string;
    timezone: string;
  }): Promise<void> {
    await this.run(
      `INSERT INTO scheduled_messages (
        id, tenant_id, instance_id, group_jid, title, message_type, message_text,
        poll_options_json, poll_selectable_count, schedule_time, weekdays_json, timezone, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE)`,
      [
        params.id,
        params.tenantId,
        params.instanceId,
        params.groupJid,
        params.title,
        params.messageType,
        params.messageText,
        params.pollOptionsJson,
        params.pollSelectableCount,
        params.scheduleTime,
        params.weekdaysJson,
        params.timezone,
      ]
    );
  }

  public async toggleScheduledMessage(tenantId: string, schedId: string, isActive: boolean): Promise<void> {
    await this.run(`UPDATE scheduled_messages SET is_active = ? WHERE id = ? AND tenant_id = ?`, [
      isActive,
      schedId,
      tenantId,
    ]);
  }

  public async deleteScheduledMessage(tenantId: string, schedId: string): Promise<void> {
    await this.run(`DELETE FROM scheduled_messages WHERE id = ? AND tenant_id = ?`, [schedId, tenantId]);
  }

  public async listGroupStrikes(tenantId: string, groupJid: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT id, member_jid, member_phone, member_name, warns_count, last_warn_at
       FROM community_members
       WHERE tenant_id = ? AND group_jid = ? AND warns_count > 0
       ORDER BY warns_count DESC, last_warn_at DESC LIMIT 100`,
      [tenantId, groupJid]
    );
  }

  public async resetMemberStrikes(tenantId: string, memberId: string): Promise<void> {
    await this.run(`UPDATE community_members SET warns_count = 0, last_warn_at = NULL WHERE id = ? AND tenant_id = ?`, [
      memberId,
      tenantId,
    ]);
  }

  public async getGroupEngagement(tenantId: string, groupJid: string, inactiveDays: number): Promise<{
    topActive: any[];
    inactiveMembers: any[];
  }> {
    const cutoffIso = this.addDaysUtc(-Math.max(0, inactiveDays));
    const [topActive, rawInactive] = await Promise.all([
      this.findAll<any>(
        `SELECT member_jid, member_name, message_count, last_message_at
         FROM member_engagement
         WHERE tenant_id = ? AND group_jid = ?
         ORDER BY message_count DESC, last_message_at DESC
         LIMIT 25`,
        [tenantId, groupJid]
      ),
      this.findAll<any>(
        `SELECT member_jid, member_name, message_count, last_message_at
         FROM member_engagement
         WHERE tenant_id = ? AND group_jid = ? AND last_message_at < ?
         ORDER BY last_message_at ASC
         LIMIT 50`,
        [tenantId, groupJid, cutoffIso]
      ),
    ]);
    const nowMs = Date.now();
    const inactiveMembers = rawInactive.map((r) => ({
      ...r,
      days_inactive: r.last_message_at
        ? Math.max(0, Math.floor((nowMs - new Date(r.last_message_at).getTime()) / 86_400_000))
        : inactiveDays,
    }));
    return { topActive, inactiveMembers };
  }

  public async listGroupMembersForExport(tenantId: string, groupJid: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT m.member_name, m.member_phone, m.member_jid, m.presentation_status, m.warns_count, m.joined_at,
              COALESCE(e.message_count, 0) AS message_count, e.last_message_at
       FROM community_members m
       LEFT JOIN member_engagement e ON e.tenant_id = m.tenant_id AND e.group_jid = m.group_jid AND e.member_jid = m.member_jid
       WHERE m.tenant_id = ? AND m.group_jid = ?
       ORDER BY m.joined_at DESC LIMIT 1000`,
      [tenantId, groupJid]
    );
  }

  public async createConfigSnapshot(params: {
    id: string;
    tenantId: string;
    targetType: 'group' | 'community';
    targetId: string;
    targetName: string;
    actorName: string;
    reason: string;
    toneLabel?: string | null;
    previousCommDescription?: string | null;
    itemsJson: string;
    appliedKeysJson: string;
  }): Promise<void> {
    await this.run(
      `INSERT INTO config_snapshots (
        id, tenant_id, target_type, target_id, target_name, actor_name,
        reason, tone_label, previous_comm_description, items_json, applied_keys_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        params.id,
        params.tenantId,
        params.targetType,
        params.targetId,
        params.targetName,
        params.actorName,
        params.reason,
        params.toneLabel || null,
        params.previousCommDescription ?? null,
        params.itemsJson,
        params.appliedKeysJson,
      ]
    );
  }

  public async listConfigSnapshots(
    tenantId: string,
    targetType?: 'group' | 'community',
    targetId?: string,
    limit = 20
  ): Promise<any[]> {
    const clauses = ['tenant_id = ?'];
    const args: any[] = [tenantId];
    if (targetType) {
      clauses.push('target_type = ?');
      args.push(targetType);
    }
    if (targetId) {
      clauses.push('target_id = ?');
      args.push(targetId);
    }
    args.push(Math.max(1, Math.min(50, limit)));
    return await this.findAll<any>(
      `SELECT * FROM config_snapshots WHERE ${clauses.join(' AND ')} ORDER BY created_at DESC LIMIT ?`,
      args
    );
  }

  public async findConfigSnapshotById(tenantId: string, snapshotId: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT * FROM config_snapshots WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [snapshotId, tenantId]
    );
  }

  public async markConfigSnapshotRolledBack(tenantId: string, snapshotId: string, actorName: string): Promise<void> {
    await this.run(
      `UPDATE config_snapshots SET rolled_back_at = ?, rolled_back_by = ? WHERE id = ? AND tenant_id = ?`,
      [this.nowUtc(), actorName, snapshotId, tenantId]
    );
  }

  public async findGroupsByIds(tenantId: string, groupIds: string[]): Promise<any[]> {
    const cleanIds = Array.from(new Set(groupIds.map((id) => String(id || '').trim()).filter(Boolean)));
    if (cleanIds.length === 0) return [];
    const placeholders = cleanIds.map(() => '?').join(',');
    return await this.findAll<any>(
      `SELECT * FROM whatsapp_groups WHERE tenant_id = ? AND id IN (${placeholders})`,
      [tenantId, ...cleanIds]
    );
  }

  public async findCommunitiesByIds(tenantId: string, communityIds: string[]): Promise<any[]> {
    const cleanIds = Array.from(new Set(communityIds.map((id) => String(id || '').trim()).filter(Boolean)));
    if (cleanIds.length === 0) return [];
    const placeholders = cleanIds.map(() => '?').join(',');
    return await this.findAll<any>(
      `SELECT * FROM communities WHERE tenant_id = ? AND id IN (${placeholders})`,
      [tenantId, ...cleanIds]
    );
  }

  public async updateCommunityIdentityCopy(params: {
    tenantId: string;
    targetCommunityId: string;
    description: string | null;
    adminGroupJid: string | null;
    adminGroupName: string | null;
    welcomeVeteranTemplate: string | null;
  }): Promise<void> {
    await this.run(
      `UPDATE communities
       SET description = ?,
           admin_group_jid = ?,
           admin_group_name = ?,
           welcome_veteran_template = ?
       WHERE id = ? AND tenant_id = ?`,
      [
        params.description,
        params.adminGroupJid,
        params.adminGroupName,
        params.welcomeVeteranTemplate,
        params.targetCommunityId,
        params.tenantId,
      ]
    );
  }

  public async updateGroupAdminOverride(
    tenantId: string,
    groupId: string,
    adminGroupJidOverride: string | null
  ): Promise<void> {
    await this.run(
      `UPDATE whatsapp_groups SET admin_group_jid_override = ? WHERE id = ? AND tenant_id = ?`,
      [adminGroupJidOverride, groupId, tenantId]
    );
  }

  public async listGroupConfigsMeta(tenantId: string): Promise<Array<{ id: string; name: string; community_id: string | null; config_json: string | null }>> {
    return await this.findAll(
      `SELECT id, name, community_id, config_json FROM whatsapp_groups WHERE tenant_id = ?`,
      [tenantId]
    );
  }

  // === Presentations ===
  public async listPresentations(params: {
    tenantId: string;
    status?: string;
    groupJid?: string;
    communityId?: string;
    search?: string;
  }): Promise<any[]> {
    let sql = `
      SELECT cm.*, wg.name AS group_name, c.name AS community_name
      FROM community_members cm
      LEFT JOIN whatsapp_groups wg ON wg.tenant_id = cm.tenant_id AND wg.group_jid = cm.group_jid
      LEFT JOIN communities c ON c.id = cm.community_id
      WHERE cm.tenant_id = ?
    `;
    const sqlParams: any[] = [params.tenantId];

    if (params.status && params.status !== 'ALL') {
      sql += ` AND cm.presentation_status = ?`;
      sqlParams.push(params.status);
    }
    if (params.groupJid) {
      sql += ` AND cm.group_jid = ?`;
      sqlParams.push(params.groupJid);
    }
    if (params.communityId) {
      sql += ` AND cm.community_id = ?`;
      sqlParams.push(params.communityId);
    }
    if (params.search) {
      const like = `%${params.search}%`;
      sql += ` AND (cm.member_name LIKE ? OR cm.member_phone LIKE ? OR COALESCE(cm.last_presentation_text, cm.presentation_text, '') LIKE ? OR wg.name LIKE ?)`;
      sqlParams.push(like, like, like, like);
    }

    sql += ` ORDER BY CASE cm.presentation_status
      WHEN 'PENDING' THEN 1
      WHEN 'ON_HOLD' THEN 2
      WHEN 'REJECTED' THEN 3
      WHEN 'EXPIRED_WARNED' THEN 4
      WHEN 'APPROVED' THEN 5
      WHEN 'EXEMPT' THEN 6
      WHEN 'EXPIRED_REMOVED' THEN 7
      ELSE 8 END, cm.joined_at DESC LIMIT 300`;

    return await this.findAll<any>(sql, sqlParams);
  }

  public async findMemberById(memberId: string, tenantId: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT * FROM community_members WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [memberId, tenantId]
    );
  }

  public async approvePresentation(memberId: string, approvedBy: string, reviewedByUserId: string): Promise<void> {
    const now = this.nowUtc();
    await this.run(
      `UPDATE community_members
       SET presentation_status = 'APPROVED',
           approved_at = ?,
           approved_by = ?,
           hold_reason = NULL,
           hold_until = NULL,
           reviewed_by_user_id = ?,
           reviewed_at = ?
       WHERE id = ?`,
      [now, approvedBy, reviewedByUserId, now, memberId]
    );
  }

  public async exemptPresentation(memberId: string, approvedBy: string): Promise<void> {
    await this.run(
      `UPDATE community_members SET presentation_status = 'EXEMPT', approved_at = ?, approved_by = ? WHERE id = ?`,
      [this.nowUtc(), approvedBy, memberId]
    );
  }

  public async extendPresentationDeadline(memberId: string, currentDeadlineAt: string | null, extraMinutes: number): Promise<void> {
    const currentMs = currentDeadlineAt ? new Date(currentDeadlineAt).getTime() : 0;
    const baseMs = Math.max(Date.now(), Number.isFinite(currentMs) ? currentMs : 0);
    const nextIso = new Date(baseMs + extraMinutes * 60_000).toISOString().slice(0, 19).replace('T', ' ');
    await this.run(
      `UPDATE community_members SET deadline_at = ?, presentation_status = 'PENDING' WHERE id = ?`,
      [nextIso, memberId]
    );
  }

  public async markPresentationRemoved(memberId: string): Promise<void> {
    await this.run(`UPDATE community_members SET presentation_status = 'EXPIRED_REMOVED' WHERE id = ?`, [memberId]);
  }

  public async rejectPresentation(params: {
    memberId: string;
    nextStatus: string;
    reason: string | null;
    reviewedByUserId: string;
  }): Promise<void> {
    await this.run(
      `UPDATE community_members
       SET presentation_status = ?,
           review_note = COALESCE(?, review_note),
           reviewed_by_user_id = ?,
           reviewed_at = ?,
           hold_reason = NULL,
           hold_until = NULL
       WHERE id = ?`,
      [params.nextStatus, params.reason, params.reviewedByUserId, this.nowUtc(), params.memberId]
    );
  }

  public async holdPresentation(params: {
    memberId: string;
    reason: string;
    holdUntil: Date | null;
    reviewedByUserId: string;
  }): Promise<void> {
    await this.run(
      `UPDATE community_members
       SET presentation_status = 'ON_HOLD',
           hold_reason = ?,
           hold_until = ?,
           reviewed_by_user_id = ?,
           reviewed_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [params.reason, params.holdUntil, params.reviewedByUserId, params.memberId]
    );
  }

  public async markPresentationForwarded(memberId: string, note: string | null): Promise<void> {
    await this.run(
      `UPDATE community_members
       SET forwarded_to_admins_at = CURRENT_TIMESTAMP,
           review_note = COALESCE(?, review_note)
       WHERE id = ?`,
      [note, memberId]
    );
  }

  // === Group Auto Responses, Sticker Commands & Rentals ===
  public async createGroupAutoResponse(params: {
    id: string;
    tenantId: string;
    groupJid: string;
    triggersJson: string;
    matchMode: string;
    replyType: string;
    replyPayload: string;
  }): Promise<void> {
    await this.run(
      `INSERT INTO group_auto_responses (id, tenant_id, group_jid, trigger_words_json, match_mode, reply_type, reply_payload, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      [params.id, params.tenantId, params.groupJid, params.triggersJson, params.matchMode, params.replyType, params.replyPayload]
    );
  }

  public async updateGroupAutoResponse(id: string, tenantId: string, sets: string[], params: any[]): Promise<void> {
    await this.run(`UPDATE group_auto_responses SET ${sets.join(', ')} WHERE id = ? AND tenant_id = ?`, [
      ...params,
      id,
      tenantId,
    ]);
  }

  public async deleteGroupAutoResponse(id: string, tenantId: string): Promise<void> {
    await this.run(`DELETE FROM group_auto_responses WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
  }

  public async listStickerCommands(tenantId: string, groupJid: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT id, sha256, command_text, created_by, created_at
       FROM group_sticker_commands
       WHERE tenant_id = ? AND (group_jid = ? OR group_jid = '*')
       ORDER BY created_at DESC LIMIT 100`,
      [tenantId, groupJid]
    );
  }

  public async findStickerCommandById(id: string, tenantId: string): Promise<{ id: string } | null> {
    return await this.findOne<{ id: string }>(
      `SELECT id FROM group_sticker_commands WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [id, tenantId]
    );
  }

  public async updateStickerCommandText(id: string, tenantId: string, commandText: string): Promise<void> {
    await this.run(`UPDATE group_sticker_commands SET command_text = ? WHERE id = ? AND tenant_id = ?`, [
      commandText,
      id,
      tenantId,
    ]);
  }

  public async deleteStickerCommandById(id: string, tenantId: string): Promise<void> {
    await this.run(`DELETE FROM group_sticker_commands WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
  }

  public async findGroupRentalSummary(tenantId: string, groupJid: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT status, expires_at, last_payment_id FROM group_rentals WHERE tenant_id = ? AND group_jid = ? LIMIT 1`,
      [tenantId, groupJid]
    );
  }

  // === Runtime Helpers for GroupHelper, Moderation, CommandRouter & SessionManager ===
  public async findGroupWithCommunityByJid(tenantId: string, groupJid: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT g.*, c.name AS community_name, c.admin_group_jid AS community_admin_group_jid
       FROM whatsapp_groups g
       LEFT JOIN communities c ON g.community_id = c.id
       WHERE g.tenant_id = ? AND g.group_jid = ? LIMIT 1`,
      [tenantId, groupJid]
    );
  }

  public async updateGroupInviteRotationByJid(params: {
    tenantId?: string | null;
    groupJid: string;
    inviteCode: string | null;
    inviteUrl: string | null;
    nextRotateAt: Date | null;
    reason: string | null;
  }): Promise<void> {
    const where = params.tenantId ? 'tenant_id = ? AND group_jid = ?' : 'group_jid = ?';
    const args: any[] = [
      params.inviteCode,
      params.inviteUrl,
      this.nowUtc(),
      params.nextRotateAt ? toSqlUtcDate(params.nextRotateAt) : null,
      params.reason,
    ];
    if (params.tenantId) args.push(params.tenantId);
    args.push(params.groupJid);

    await this.run(
      `UPDATE whatsapp_groups
       SET invite_code = COALESCE(?, invite_code),
           invite_url = COALESCE(?, invite_url),
           invite_rotated_at = ?,
           invite_next_rotate_at = COALESCE(?, invite_next_rotate_at),
           invite_last_reason = COALESCE(?, invite_last_reason)
       WHERE ${where}`,
      args
    );
  }

  public async updateGroupConfigByJid(
    tenantId: string,
    groupJid: string,
    configJson: string
  ): Promise<void> {
    await this.run(
      `UPDATE whatsapp_groups SET config_json = ? WHERE tenant_id = ? AND group_jid = ?`,
      [configJson, tenantId, groupJid]
    );
  }

  public async listAdminGroupsByInviteCode(
    tenantId: string,
    inviteCode: string,
    limit = 3
  ): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT id, group_jid, name, assigned_instance_id, invite_code, invite_auto_rotate_hours
       FROM whatsapp_groups
       WHERE tenant_id = ? AND bot_is_admin = 1 AND invite_code = ?
       LIMIT ?`,
      [tenantId, inviteCode, limit]
    );
  }

  public async listBotAdminGroups(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT id, group_jid, name, assigned_instance_id, bot_is_admin, config_json
       FROM whatsapp_groups
       WHERE tenant_id = ? AND bot_is_admin = 1
       ORDER BY name ASC`,
      [tenantId]
    );
  }

  public async getOrIncrementStrike(params: {
    tenantId: string;
    communityId: string | null;
    groupJid: string;
    memberJid: string;
    memberPhone: string | null;
    memberName: string;
    expireDays: number;
  }): Promise<number> {
    const existing = await this.findOne<{ id: string; warns_count: number; last_warn_at: string | null }>(
      `SELECT id, warns_count, last_warn_at FROM community_members
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
      [params.tenantId, params.groupJid, params.memberJid]
    );
    if (existing) {
      const lastAt = existing.last_warn_at ? new Date(existing.last_warn_at).getTime() : 0;
      const isExpired = lastAt > 0 && Date.now() - lastAt > Math.max(1, params.expireDays) * 86_400_000;
      const next = isExpired ? 1 : Number(existing.warns_count || 0) + 1;
      await this.run(
        `UPDATE community_members SET warns_count = ?, last_warn_at = CURRENT_TIMESTAMP, member_name = COALESCE(?, member_name) WHERE id = ?`,
        [next, params.memberName, existing.id]
      );
      return next;
    }

    await this.run(
      `INSERT INTO community_members (
        id, tenant_id, community_id, group_jid, member_jid, member_phone, member_name,
        presentation_status, joined_at, warns_count, last_warn_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'APPROVED', CURRENT_TIMESTAMP, 1, CURRENT_TIMESTAMP)`,
      [
        uuidv4(),
        params.tenantId,
        params.communityId,
        params.groupJid,
        params.memberJid,
        params.memberPhone,
        params.memberName,
      ]
    );
    return 1;
  }

  public async decrementMemberWarns(tenantId: string, groupJid: string, memberJid: string): Promise<void> {
    await this.run(
      `UPDATE community_members
       SET warns_count = CASE WHEN warns_count - 1 < 0 THEN 0 ELSE warns_count - 1 END
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ?`,
      [tenantId, groupJid, memberJid]
    );
  }

  public async getMemberWarnsCount(tenantId: string, groupJid: string, memberJid: string): Promise<number> {
    const row = await this.findOne<{ warns_count: number }>(
      `SELECT warns_count FROM community_members WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
      [tenantId, groupJid, memberJid]
    );
    return Number(row?.warns_count || 0);
  }

  public async zeroMemberWarns(tenantId: string, groupJid: string, memberJid: string): Promise<void> {
    await this.run(
      `UPDATE community_members SET warns_count = 0 WHERE tenant_id = ? AND group_jid = ? AND member_jid = ?`,
      [tenantId, groupJid, memberJid]
    );
  }

  public async setMemberPresentationStatus(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    status: 'APPROVED' | 'EXEMPT',
    approvedBy: string
  ): Promise<void> {
    await this.run(
      `UPDATE community_members
       SET presentation_status = ?, approved_at = ?, approved_by = ?
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ?`,
      [status, this.nowUtc(), approvedBy, tenantId, groupJid, memberJid]
    );
  }

  public async listPendingMemberDeadlines(tenantId: string, groupJid: string, limit = 25): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT member_name, member_phone, member_jid, deadline_at
       FROM community_members
       WHERE tenant_id = ? AND group_jid = ? AND presentation_status = 'PENDING'
       ORDER BY deadline_at ASC LIMIT ?`,
      [tenantId, groupJid, limit]
    );
  }

  public async getMemberProfileStats(
    tenantId: string,
    groupJid: string,
    memberJid: string
  ): Promise<{ presentationStatus: string; warnsCount: number; messageCount: number }> {
    const [memRow, engRow] = await Promise.all([
      this.findOne<{ presentation_status: string | null; warns_count: number }>(
        `SELECT presentation_status, warns_count FROM community_members
         WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
        [tenantId, groupJid, memberJid]
      ),
      this.findOne<{ message_count: number }>(
        `SELECT message_count FROM member_engagement
         WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
        [tenantId, groupJid, memberJid]
      ),
    ]);
    return {
      presentationStatus: memRow?.presentation_status || 'APROVADO / LIVRE',
      warnsCount: Number(memRow?.warns_count || 0),
      messageCount: Number(engRow?.message_count || 0),
    };
  }

  public async listTopEngagementMembers(tenantId: string, groupJid: string, limit = 10): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT member_name, member_jid, message_count
       FROM member_engagement
       WHERE tenant_id = ? AND group_jid = ?
       ORDER BY message_count DESC LIMIT ?`,
      [tenantId, groupJid, limit]
    );
  }

  public async listRandomEngagementMembers(tenantId: string, groupJid: string, limit = 5): Promise<any[]> {
    const pool = await this.findAll<any>(
      `SELECT member_jid, member_name FROM member_engagement WHERE tenant_id = ? AND group_jid = ? LIMIT 100`,
      [tenantId, groupJid]
    );
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, limit);
  }

  public async listGroupParticipatingChips(
    tenantId: string
  ): Promise<Array<{ group_jid: string; participating_instances_json: string | null }>> {
    return await this.findAll<any>(
      `SELECT group_jid, participating_instances_json FROM whatsapp_groups WHERE tenant_id = ?`,
      [tenantId]
    );
  }

  public async updateGroupMetaOnUpdate(params: {
    tenantId: string;
    groupJid: string;
    subject: string | null;
    description: string | null;
    isLocked: boolean | null;
  }): Promise<void> {
    await this.run(
      `UPDATE whatsapp_groups
       SET name = COALESCE(?, name),
           description = COALESCE(?, description),
           is_locked = COALESCE(?, is_locked)
       WHERE tenant_id = ? AND group_jid = ?`,
      [
        params.subject,
        params.description,
        params.isLocked === null ? null : params.isLocked ? 1 : 0,
        params.tenantId,
        params.groupJid,
      ]
    );
  }

  public async countTenantGroups(tenantId: string): Promise<number> {
    return await this.countRows(`SELECT COUNT(*) AS cnt FROM whatsapp_groups WHERE tenant_id = ?`, [tenantId]);
  }

  public async listCommunitiesByParent(
    tenantId: string
  ): Promise<Array<{ id: string; wa_parent_jid: string | null; name: string }>> {
    return await this.findAll<any>(
      `SELECT id, wa_parent_jid, name FROM communities WHERE tenant_id = ?`,
      [tenantId]
    );
  }

  public async insertSyncedCommunity(params: {
    id: string;
    tenantId: string;
    waParentJid: string;
    name: string;
    description: string | null;
  }): Promise<void> {
    await this.run(
      `INSERT INTO communities (id, tenant_id, wa_parent_jid, name, description)
       VALUES (?, ?, ?, ?, ?)`,
      [params.id, params.tenantId, params.waParentJid, params.name, params.description]
    );
  }

  public async updateSyncedCommunity(params: {
    id: string;
    tenantId: string;
    name: string;
    description: string | null;
  }): Promise<void> {
    await this.run(
      `UPDATE communities SET name = ?, description = COALESCE(?, description) WHERE id = ? AND tenant_id = ?`,
      [params.name, params.description, params.id, params.tenantId]
    );
  }

  public async listExistingGroupsForSync(tenantId: string): Promise<
    Array<{
      id: string;
      group_jid: string;
      name: string;
      community_id: string | null;
      wa_parent_jid: string | null;
      assigned_instance_id: string | null;
      participating_instances_json: string | null;
    }>
  > {
    return await this.findAll<any>(
      `SELECT id, group_jid, name, community_id, wa_parent_jid, assigned_instance_id, participating_instances_json
       FROM whatsapp_groups
       WHERE tenant_id = ?`,
      [tenantId]
    );
  }

  public async findGroupForChipPrune(
    tenantId: string,
    groupJid: string
  ): Promise<{
    id: string;
    group_jid: string;
    name: string;
    community_id: string | null;
    wa_parent_jid: string | null;
    assigned_instance_id: string | null;
    participating_instances_json: string | null;
  } | null> {
    return await this.findOne<any>(
      `SELECT id, group_jid, name, community_id, wa_parent_jid, assigned_instance_id, participating_instances_json
       FROM whatsapp_groups
       WHERE tenant_id = ? AND group_jid = ?
       LIMIT 1`,
      [tenantId, groupJid]
    );
  }

  public async updateGroupParticipationAfterChipLeft(params: {
    tenantId: string;
    groupJid: string;
    participatingInstancesJson: string;
    botIsAdmin: boolean;
    botRole: 'OWNER' | 'ADMIN' | 'MEMBER';
    assignedInstanceId: string | null;
  }): Promise<void> {
    await this.run(
      `UPDATE whatsapp_groups
       SET participating_instances_json = ?,
           bot_is_admin = ?,
           bot_role = ?,
           assigned_instance_id = ?,
           synced_at = ?
       WHERE tenant_id = ? AND group_jid = ?`,
      [
        params.participatingInstancesJson,
        params.botIsAdmin ? 1 : 0,
        params.botRole,
        params.assignedInstanceId,
        this.nowUtc(),
        params.tenantId,
        params.groupJid,
      ]
    );
  }

  public async deleteGroupsByJids(tenantId: string, groupJids: string[]): Promise<number> {
    const unique = Array.from(new Set(groupJids.filter(Boolean)));
    if (unique.length === 0) return 0;
    let deleted = 0;
    const chunkSize = 50;
    for (let i = 0; i < unique.length; i += chunkSize) {
      const slice = unique.slice(i, i + chunkSize);
      const placeholders = slice.map(() => '?').join(', ');
      const res = await this.run(
        `DELETE FROM whatsapp_groups WHERE tenant_id = ? AND group_jid IN (${placeholders})`,
        [tenantId, ...slice]
      );
      deleted += Number(res.affectedRows || 0);
    }
    return deleted;
  }

  public async deleteEmptySyncedCommunities(tenantId: string, activeWaParentJids: string[] = []): Promise<number> {
    const activeSet = new Set(activeWaParentJids.filter(Boolean));
    const syncedComms = await this.findAll<{ id: string; wa_parent_jid: string | null; groups_count: number }>(
      `SELECT c.id, c.wa_parent_jid,
        (SELECT COUNT(*) FROM whatsapp_groups wg WHERE wg.community_id = c.id) AS groups_count
       FROM communities c
       WHERE c.tenant_id = ? AND c.wa_parent_jid IS NOT NULL`,
      [tenantId]
    );
    let removed = 0;
    for (const c of syncedComms) {
      const count = Number(c.groups_count || 0);
      if (count === 0 && (!c.wa_parent_jid || !activeSet.has(c.wa_parent_jid))) {
        const res = await this.run(`DELETE FROM communities WHERE id = ? AND tenant_id = ?`, [c.id, tenantId]);
        if (res.affectedRows) removed++;
      }
    }
    return removed;
  }

  public async upsertSyncedGroup(params: {
    tenantId: string;
    groupJid: string;
    communityId: string | null;
    waParentJid: string | null;
    clearCommunityIfDetached?: boolean;
    isCommunity: boolean;
    isCommunityAnnounce: boolean;
    name: string;
    description: string;
    participantsCount: number;
    adminsCount: number;
    assignedInstanceId: string;
    forceAssignedInstance?: boolean;
    botIsAdmin: boolean;
    botRole: 'OWNER' | 'ADMIN' | 'MEMBER';
    isLocked: boolean;
    participatingInstancesJson: string;
    defaultConfigJson: string;
  }): Promise<void> {
    const now = this.nowUtc();
    const communityClause = params.clearCommunityIfDetached
      ? `community_id = ?, wa_parent_jid = ?,`
      : `community_id = COALESCE(?, community_id), wa_parent_jid = COALESCE(?, wa_parent_jid),`;
    const assignedClause = params.forceAssignedInstance
      ? `assigned_instance_id = ?`
      : `assigned_instance_id = COALESCE(assigned_instance_id, ?)`;
    const res = await this.run(
      `UPDATE whatsapp_groups
       SET name = ?,
           description = ?,
           ${communityClause}
           is_community = ?,
           is_community_announce = ?,
           participants_count = ?,
           admins_count = ?,
           bot_is_admin = ?,
           bot_role = ?,
           is_locked = ?,
           participating_instances_json = ?,
           synced_at = ?,
           ${assignedClause}
       WHERE tenant_id = ? AND group_jid = ?`,
      [
        params.name,
        params.description,
        params.communityId,
        params.waParentJid,
        params.isCommunity ? 1 : 0,
        params.isCommunityAnnounce ? 1 : 0,
        params.participantsCount,
        params.adminsCount,
        params.botIsAdmin ? 1 : 0,
        params.botRole,
        params.isLocked ? 1 : 0,
        params.participatingInstancesJson,
        now,
        params.assignedInstanceId,
        params.tenantId,
        params.groupJid,
      ]
    );
    if (!res.affectedRows) {
      await this.run(
        `INSERT INTO whatsapp_groups (
          id, tenant_id, group_jid, community_id, wa_parent_jid, is_community, is_community_announce,
          name, description, participants_count, admins_count, assigned_instance_id, bot_is_admin,
          bot_role, is_locked, participating_instances_json, synced_at, config_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          uuidv4(),
          params.tenantId,
          params.groupJid,
          params.communityId,
          params.waParentJid,
          params.isCommunity ? 1 : 0,
          params.isCommunityAnnounce ? 1 : 0,
          params.name,
          params.description,
          params.participantsCount,
          params.adminsCount,
          params.assignedInstanceId,
          params.botIsAdmin ? 1 : 0,
          params.botRole,
          params.isLocked ? 1 : 0,
          params.participatingInstancesJson,
          now,
          params.defaultConfigJson,
        ]
      );
    }
  }

  public async insertRecentMessage(params: {
    tenantId: string;
    groupJid: string;
    messageId: string | null;
    senderJid: string | null;
    senderName: string;
    messageType: string;
    messageText: string;
    createdAt: Date;
  }): Promise<void> {
    const createdStr = toSqlUtcDate(params.createdAt);
    if (params.messageId) {
      await this.run(
        `${this.insertIgnore('group_recent_messages')} (
           id, tenant_id, group_jid, message_id, sender_jid, sender_name, message_type, message_text, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          uuidv4(),
          params.tenantId,
          params.groupJid,
          params.messageId,
          params.senderJid,
          params.senderName,
          params.messageType,
          params.messageText,
          createdStr,
        ]
      );
      return;
    }
    await this.run(
      `INSERT INTO group_recent_messages (
         id, tenant_id, group_jid, message_id, sender_jid, sender_name, message_type, message_text, created_at
       ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?)`,
      [
        uuidv4(),
        params.tenantId,
        params.groupJid,
        params.senderJid,
        params.senderName,
        params.messageType,
        params.messageText,
        createdStr,
      ]
    );
  }

  public async trimRecentMessages(tenantId: string, groupJid: string, keepCount = 50): Promise<void> {
    const keepRows = await this.findAll<{ id: string }>(
      `SELECT id FROM group_recent_messages
       WHERE tenant_id = ? AND group_jid = ?
       ORDER BY created_at DESC LIMIT ?`,
      [tenantId, groupJid, keepCount]
    );
    if (keepRows.length < keepCount) return;
    const ph = keepRows.map(() => '?').join(', ');
    await this.run(
      `DELETE FROM group_recent_messages
       WHERE tenant_id = ? AND group_jid = ? AND id NOT IN (${ph})`,
      [tenantId, groupJid, ...keepRows.map((r) => r.id)]
    );
  }

  public async markBotAdminInGroup(
    tenantId: string,
    groupJid: string,
    botRole: 'OWNER' | 'ADMIN'
  ): Promise<void> {
    await this.run(
      `UPDATE whatsapp_groups SET bot_is_admin = 1, bot_role = ? WHERE tenant_id = ? AND group_jid = ?`,
      [botRole, tenantId, groupJid]
    );
  }

  public async findCommunityVeteranApproved(params: {
    tenantId: string;
    communityId: string;
    memberJid: string;
    phoneNumber: string | null;
  }): Promise<{ id: string; member_name: string | null } | null> {
    return await this.findOne<{ id: string; member_name: string | null }>(
      `SELECT id, member_name FROM community_members
       WHERE tenant_id = ? AND community_id = ? AND presentation_status IN ('APPROVED', 'EXEMPT')
         AND (member_jid = ? OR (? IS NOT NULL AND member_phone = ?))
       LIMIT 1`,
      [params.tenantId, params.communityId, params.memberJid, params.phoneNumber, params.phoneNumber]
    );
  }

  public async upsertVeteranExemptMember(params: {
    tenantId: string;
    communityId: string | null;
    groupJid: string;
    memberJid: string;
    memberPhone: string | null;
    memberName: string | null;
  }): Promise<void> {
    const res = await this.run(
      `UPDATE community_members
       SET presentation_status = 'EXEMPT', approved_at = CURRENT_TIMESTAMP, approved_by = 'Veterano da Comunidade'
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ?`,
      [params.tenantId, params.groupJid, params.memberJid]
    );
    if (!res.affectedRows) {
      await this.run(
        `INSERT INTO community_members (
          id, tenant_id, community_id, group_jid, member_jid, member_phone, member_name,
          presentation_status, joined_at, approved_at, approved_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'EXEMPT', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'Veterano da Comunidade')`,
        [
          uuidv4(),
          params.tenantId,
          params.communityId,
          params.groupJid,
          params.memberJid,
          params.memberPhone,
          params.memberName,
        ]
      );
    }
  }

  public async upsertPendingPresentationMember(params: {
    tenantId: string;
    communityId: string | null;
    groupJid: string;
    memberJid: string;
    memberPhone: string | null;
    memberName: string;
    deadlineMinutes: number;
  }): Promise<void> {
    const now = this.nowUtc();
    const deadline = this.addMinutesUtc(params.deadlineMinutes);
    const res = await this.run(
      `UPDATE community_members
       SET presentation_status = 'PENDING',
           joined_at = ?,
           deadline_at = ?,
           pv_warning_sent_at = NULL,
           midway_reminder_sent_at = NULL
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ?`,
      [now, deadline, params.tenantId, params.groupJid, params.memberJid]
    );
    if (!res.affectedRows) {
      await this.run(
        `INSERT INTO community_members (
          id, tenant_id, community_id, group_jid, member_jid, member_phone, member_name,
          presentation_status, joined_at, deadline_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)`,
        [
          uuidv4(),
          params.tenantId,
          params.communityId,
          params.groupJid,
          params.memberJid,
          params.memberPhone,
          params.memberName,
          now,
          deadline,
        ]
      );
    }
  }

  public async incrementMemberEngagement(params: {
    tenantId: string;
    groupJid: string;
    memberJid: string;
    memberName: string | null;
  }): Promise<void> {
    const now = this.nowUtc();
    const cleanName = params.memberName && params.memberName.trim() ? params.memberName.trim() : null;
    const res = await this.run(
      `UPDATE member_engagement
       SET message_count = message_count + 1,
           last_message_at = ?,
           member_name = COALESCE(?, member_name)
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ?`,
      [now, cleanName, params.tenantId, params.groupJid, params.memberJid]
    );
    if (!res.affectedRows) {
      await this.run(
        `${this.insertIgnore('member_engagement')} (
          id, tenant_id, group_jid, member_jid, member_name, message_count, last_message_at, first_seen_at
        ) VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
        [uuidv4(), params.tenantId, params.groupJid, params.memberJid, cleanName, now, now]
      );
    }
  }

  public async findPendingOrHoldPresentation(
    tenantId: string,
    groupJid: string,
    memberJid: string
  ): Promise<{ id: string; presentation_status: string } | null> {
    return await this.findOne<{ id: string; presentation_status: string }>(
      `SELECT id, presentation_status FROM community_members
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ?
         AND presentation_status IN ('PENDING', 'REJECTED', 'ON_HOLD')
       LIMIT 1`,
      [tenantId, groupJid, memberJid]
    );
  }

  public async updateLastPresentationText(memberId: string, text: string): Promise<void> {
    await this.run(`UPDATE community_members SET last_presentation_text = ? WHERE id = ?`, [text, memberId]);
  }

  public async approvePresentationBySystem(params: {
    memberId: string;
    approvedBy: string;
    memberName?: string | null;
    presentationText: string;
    lastPresentationText?: string | null;
    reviewNote?: string | null;
  }): Promise<void> {
    await this.run(
      `UPDATE community_members
       SET presentation_status = 'APPROVED',
           approved_at = ?,
           approved_by = ?,
           member_name = COALESCE(?, member_name),
           presentation_text = ?,
           last_presentation_text = COALESCE(?, last_presentation_text),
           review_note = COALESCE(?, review_note)
       WHERE id = ?`,
      [
        this.nowUtc(),
        params.approvedBy,
        params.memberName || null,
        params.presentationText,
        params.lastPresentationText ?? null,
        params.reviewNote ?? null,
        params.memberId,
      ]
    );
  }

  public async holdPresentationReview(params: {
    memberId: string;
    lastPresentationText: string;
    reviewNote: string;
  }): Promise<void> {
    await this.run(
      `UPDATE community_members
       SET presentation_status = 'ON_HOLD', last_presentation_text = ?, review_note = ?, reviewed_at = ?
       WHERE id = ?`,
      [params.lastPresentationText, params.reviewNote, this.nowUtc(), params.memberId]
    );
  }
}

export const groupsRepository = new GroupsRepository();
