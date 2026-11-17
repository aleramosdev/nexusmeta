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
      `SELECT id, sender_jid, sender_name, message_text, message_type, created_at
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
    const [topActive, inactiveMembers] = await Promise.all([
      this.findAll<any>(
        `SELECT member_jid, member_name, message_count, last_message_at
         FROM member_engagement
         WHERE tenant_id = ? AND group_jid = ?
         ORDER BY message_count DESC, last_message_at DESC
         LIMIT 25`,
        [tenantId, groupJid]
      ),
      this.findAll<any>(
        `SELECT member_jid, member_name, message_count, last_message_at,
                TIMESTAMPDIFF(DAY, last_message_at, NOW()) AS days_inactive
         FROM member_engagement
         WHERE tenant_id = ? AND group_jid = ? AND last_message_at < DATE_SUB(NOW(), INTERVAL ? DAY)
         ORDER BY last_message_at ASC
         LIMIT 50`,
        [tenantId, groupJid, inactiveDays]
      ),
    ]);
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
      `UPDATE config_snapshots SET rolled_back_at = NOW(), rolled_back_by = ? WHERE id = ? AND tenant_id = ?`,
      [actorName, snapshotId, tenantId]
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
}

export const groupsRepository = new GroupsRepository();
