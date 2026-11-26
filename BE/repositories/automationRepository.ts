import { toSqlUtcDate } from '../../BD/adapters/SqlDialectHelper.js';
import type { UnitOfWorkClient } from '../../BD/ports/DatabaseAdapter.js';
import { BaseRepository } from './baseRepository.js';

export class AutomationRepository extends BaseRepository {
  // === Workflows & Executions ===
  public async findActiveWorkflowById(id: string, tenantId: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT * FROM automation_workflows WHERE id = ? AND tenant_id = ? AND is_active = 1 LIMIT 1`,
      [id, tenantId]
    );
  }

  public async findWorkflowById(id: string, tenantId: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT * FROM automation_workflows WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [id, tenantId]
    );
  }

  public async createWorkflow(params: {
    id: string;
    tenantId: string;
    name: string;
    description: string;
    triggerType: string;
    nodesJson: string;
    edgesJson: string;
    isActive: boolean;
  }): Promise<void> {
    await this.run(
      `INSERT INTO automation_workflows (id, tenant_id, name, description, trigger_type, nodes_json, edges_json, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        params.id,
        params.tenantId,
        params.name,
        params.description,
        params.triggerType,
        params.nodesJson,
        params.edgesJson,
        params.isActive ? 1 : 0,
      ]
    );
  }

  public async updateWorkflow(params: {
    id: string;
    tenantId: string;
    name: string;
    description: string;
    triggerType: string;
    nodesJson: string;
    edgesJson: string;
    isActive: boolean;
  }): Promise<void> {
    await this.run(
      `UPDATE automation_workflows
       SET name = ?, description = ?, trigger_type = ?, nodes_json = ?, edges_json = ?, is_active = ?
       WHERE id = ? AND tenant_id = ?`,
      [
        params.name,
        params.description,
        params.triggerType,
        params.nodesJson,
        params.edgesJson,
        params.isActive ? 1 : 0,
        params.id,
        params.tenantId,
      ]
    );
  }

  public async deleteWorkflow(id: string, tenantId: string): Promise<void> {
    await this.run(`DELETE FROM automation_workflows WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
  }

  public async listWorkflowExecutions(tenantId: string, workflowId?: string): Promise<any[]> {
    if (workflowId) {
      return await this.findAll<any>(
        `SELECT * FROM automation_executions WHERE tenant_id = ? AND workflow_id = ? ORDER BY started_at DESC LIMIT 80`,
        [tenantId, workflowId]
      );
    }
    return await this.findAll<any>(
      `SELECT * FROM automation_executions WHERE tenant_id = ? ORDER BY started_at DESC LIMIT 80`,
      [tenantId]
    );
  }

  public async listActiveScheduleWorkflows(): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT * FROM automation_workflows WHERE is_active = 1 AND trigger_type = 'trigger.schedule_interval'`
    );
  }

  public async listActiveWorkflowsByTrigger(tenantId: string, triggerType: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT * FROM automation_workflows WHERE tenant_id = ? AND is_active = 1 AND trigger_type = ?`,
      [tenantId, triggerType]
    );
  }

  public async insertWorkflowExecution(params: {
    id: string;
    workflowId: string;
    tenantId: string;
    triggerType: string;
    triggerPayloadJson: string;
  }): Promise<void> {
    await this.run(
      `INSERT INTO automation_executions (id, workflow_id, tenant_id, trigger_type, status, trigger_payload_json)
       VALUES (?, ?, ?, ?, 'running', ?)`,
      [params.id, params.workflowId, params.tenantId, params.triggerType, params.triggerPayloadJson]
    );
  }

  public async completeWorkflowExecution(params: {
    executionId: string;
    workflowId: string;
    status: 'success' | 'error';
    nodeLogsJson: string;
    errorMessage: string | null;
    durationMs: number;
  }): Promise<void> {
    await this.run(
      `UPDATE automation_executions
       SET status = ?, node_logs_json = ?, error_message = ?, duration_ms = ?, finished_at = ?
       WHERE id = ?`,
      [params.status, params.nodeLogsJson, params.errorMessage, params.durationMs, this.nowUtc(), params.executionId]
    );
    await this.run(
      `UPDATE automation_workflows SET execution_count = execution_count + 1, last_executed_at = ? WHERE id = ?`,
      [this.nowUtc(), params.workflowId]
    );
  }

  // === Group Scheduler (NightMode, DailySummary, Inactivity, Presentations, Scheduled Messages, Invite Rotations) ===
  public async listGroupsWithBotAdmin(): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT g.*, c.name AS community_name, c.admin_group_jid AS community_admin_group_jid
       FROM whatsapp_groups g
       LEFT JOIN communities c ON g.community_id = c.id
       WHERE g.bot_is_admin = 1`
    );
  }

  public async listAllActiveGroupsForScheduler(): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT g.*, c.name AS community_name, c.admin_group_jid AS community_admin_group_jid
       FROM whatsapp_groups g
       LEFT JOIN communities c ON g.community_id = c.id`
    );
  }

  public async countRecentGroupMessages(tenantId: string, groupJid: string, hours = 24): Promise<number> {
    const cutoff = toSqlUtcDate(new Date(Date.now() - Math.max(1, hours) * 3600_000));
    return await this.countRows(
      `SELECT COUNT(*) AS cnt FROM ai_chat_memory
       WHERE tenant_id = ? AND group_jid = ? AND role = 'user' AND created_at >= ?`,
      [tenantId, groupJid, cutoff]
    );
  }

  public async updateGroupNightState(groupId: string, state: 'closed' | 'open'): Promise<void> {
    await this.run(
      `UPDATE whatsapp_groups SET last_night_state = ?, last_night_action_at = ? WHERE id = ?`,
      [state, this.nowUtc(), groupId]
    );
  }

  public async listPendingPresentationsWithDeadline(limit = 120): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT * FROM community_members
       WHERE presentation_status = 'PENDING' AND deadline_at IS NOT NULL
       ORDER BY deadline_at ASC LIMIT ?`,
      [limit]
    );
  }

  public async updateMemberPresentationStatus(
    memberId: string,
    status: 'EXPIRED_REMOVED' | 'ON_HOLD' | 'EXPIRED_WARNED'
  ): Promise<void> {
    if (status === 'ON_HOLD') {
      await this.run(
        `UPDATE community_members
         SET presentation_status = 'ON_HOLD',
             hold_reason = COALESCE(hold_reason, 'Prazo expirado — aguardando revisão administrativa')
         WHERE id = ?`,
        [memberId]
      );
      return;
    }
    await this.run(`UPDATE community_members SET presentation_status = ? WHERE id = ?`, [status, memberId]);
  }

  public async markMemberPvWarningSent(memberId: string): Promise<void> {
    await this.run(`UPDATE community_members SET pv_warning_sent_at = ? WHERE id = ?`, [this.nowUtc(), memberId]);
  }

  public async markMemberMidwayReminderSent(memberId: string): Promise<void> {
    await this.run(`UPDATE community_members SET midway_reminder_sent_at = ? WHERE id = ?`, [this.nowUtc(), memberId]);
  }

  public async listActiveScheduledMessagesWithGroup(): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT sm.*, g.name AS group_name, g.assigned_instance_id
       FROM scheduled_messages sm
       LEFT JOIN whatsapp_groups g ON g.tenant_id = sm.tenant_id AND g.group_jid = sm.group_jid
       WHERE sm.is_active = 1`
    );
  }

  public async markScheduledMessageSent(id: string, dateStr: string): Promise<void> {
    await this.run(`UPDATE scheduled_messages SET last_sent_date = ?, last_sent_at = ? WHERE id = ?`, [
      dateStr,
      this.nowUtc(),
      id,
    ]);
  }

  public async listDueInviteRotationGroups(limit = 15): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT id, tenant_id, group_jid, name, assigned_instance_id, invite_auto_rotate_hours, config_json
       FROM whatsapp_groups
       WHERE bot_is_admin = 1
         AND invite_auto_rotate_hours > 0
         AND invite_next_rotate_at IS NOT NULL
         AND invite_next_rotate_at <= ?
       ORDER BY invite_next_rotate_at ASC
       LIMIT ?`,
      [this.nowUtc(), limit]
    );
  }

  public async getUpcomingEventsBundle(tenantId: string): Promise<{
    groups: any[];
    pendingMembers: any[];
    scheduled: any[];
  }> {
    const [groups, pendingMembers, scheduled] = await Promise.all([
      this.findAll<any>(`SELECT group_jid, name, config_json, bot_is_admin FROM whatsapp_groups WHERE tenant_id = ?`, [
        tenantId,
      ]).catch(() => []),
      this.findAll<any>(
        `SELECT cm.id, cm.group_jid, cm.member_name, cm.member_phone, cm.deadline_at, wg.name AS group_name, wg.config_json
         FROM community_members cm
         LEFT JOIN whatsapp_groups wg ON wg.tenant_id = cm.tenant_id AND wg.group_jid = cm.group_jid
         WHERE cm.tenant_id = ? AND cm.presentation_status = 'PENDING' AND cm.deadline_at IS NOT NULL
         ORDER BY cm.deadline_at ASC LIMIT 20`,
        [tenantId]
      ).catch(() => []),
      this.findAll<any>(
        `SELECT sm.*, wg.name AS group_name
         FROM scheduled_messages sm
         LEFT JOIN whatsapp_groups wg ON wg.tenant_id = sm.tenant_id AND wg.group_jid = sm.group_jid
         WHERE sm.tenant_id = ? AND sm.is_active = 1
         ORDER BY sm.schedule_time ASC LIMIT 30`,
        [tenantId]
      ).catch(() => []),
    ]);
    return { groups, pendingMembers, scheduled };
  }

  // === Group Extras (Auto-Responses, AFK, Notes, Sticker Commands, Anti-Inativos) ===
  public async listActiveGroupAutoResponses(tenantId: string, groupJid: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT id, trigger_words_json, match_mode, reply_type, reply_payload
       FROM group_auto_responses
       WHERE tenant_id = ? AND (group_jid = ? OR group_jid = '*') AND is_active = 1`,
      [tenantId, groupJid]
    );
  }

  public async incrementAutoResponseHit(id: string): Promise<void> {
    await this.run(`UPDATE group_auto_responses SET hit_count = hit_count + 1 WHERE id = ?`, [id]);
  }

  public async setAfkUser(id: string, tenantId: string, groupJid: string, memberJid: string, reason: string, tx?: UnitOfWorkClient): Promise<void> {
    const now = this.nowUtc();
    await this.run(
      `INSERT INTO group_afk_users (id, tenant_id, group_jid, member_jid, reason, since_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ${this.upsertClause(['tenant_id', 'group_jid', 'member_jid'], [{ column: 'reason' }, { column: 'since_at' }])}`,
      [id, tenantId, groupJid, memberJid, reason, now],
      tx
    );
  }

  public async popAfkUser(tenantId: string, groupJid: string, memberJid: string): Promise<string | null> {
    const row = await this.findOne<{ id: string; reason: string | null }>(
      `SELECT id, reason FROM group_afk_users WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
      [tenantId, groupJid, memberJid]
    );
    if (!row) return null;
    await this.run(`DELETE FROM group_afk_users WHERE id = ?`, [row.id]);
    return row.reason || 'Ausente';
  }

  public async findAfkUser(
    tenantId: string,
    groupJid: string,
    memberJid: string
  ): Promise<{ member_jid: string; reason: string | null; since_at: string } | null> {
    return await this.findOne(
      `SELECT member_jid, reason, since_at FROM group_afk_users WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
      [tenantId, groupJid, memberJid]
    );
  }

  public async saveGroupNote(
    id: string,
    tenantId: string,
    groupJid: string,
    title: string,
    content: string,
    createdBy: string
  ): Promise<void> {
    await this.run(
      `INSERT INTO group_notes (id, tenant_id, group_jid, title, content, created_by)
       VALUES (?, ?, ?, ?, ?, ?)
       ${this.upsertClause(['tenant_id', 'group_jid', 'title'], [{ column: 'content' }, { column: 'created_by' }])}`,
      [id, tenantId, groupJid, title, content, createdBy]
    );
  }

  public async getGroupNote(tenantId: string, groupJid: string, title: string): Promise<string | null> {
    const row = await this.findOne<{ content: string }>(
      `SELECT content FROM group_notes WHERE tenant_id = ? AND group_jid = ? AND title = ? LIMIT 1`,
      [tenantId, groupJid, title]
    );
    return row ? row.content : null;
  }

  public async listGroupNotes(tenantId: string, groupJid: string): Promise<Array<{ title: string; content: string }>> {
    return await this.findAll(
      `SELECT title, content FROM group_notes WHERE tenant_id = ? AND group_jid = ? ORDER BY title ASC`,
      [tenantId, groupJid]
    );
  }

  public async deleteGroupNote(tenantId: string, groupJid: string, title: string): Promise<boolean> {
    const res = await this.run(`DELETE FROM group_notes WHERE tenant_id = ? AND group_jid = ? AND title = ?`, [
      tenantId,
      groupJid,
      title,
    ]);
    return Number(res.affectedRows || 0) > 0;
  }

  public async upsertStickerCommand(
    id: string,
    tenantId: string,
    groupJid: string,
    sha256: string,
    commandText: string,
    createdBy: string
  ): Promise<void> {
    await this.run(
      `INSERT INTO group_sticker_commands (id, tenant_id, group_jid, sha256, command_text, created_by)
       VALUES (?, ?, ?, ?, ?, ?)
       ${this.upsertClause(['tenant_id', 'group_jid', 'sha256'], [{ column: 'command_text' }, { column: 'created_by' }])}`,
      [id, tenantId, groupJid, sha256, commandText, createdBy]
    );
  }

  public async lookupStickerCommand(tenantId: string, groupJid: string, sha256: string): Promise<string | null> {
    const row = await this.findOne<{ command_text: string }>(
      `SELECT command_text FROM group_sticker_commands
       WHERE tenant_id = ? AND (group_jid = ? OR group_jid = '*') AND sha256 = ?
       ORDER BY CASE WHEN group_jid = ? THEN 0 ELSE 1 END LIMIT 1`,
      [tenantId, groupJid, sha256, groupJid]
    );
    return row ? row.command_text : null;
  }

  public async deleteStickerCommand(tenantId: string, groupJid: string, sha256: string): Promise<boolean> {
    const res = await this.run(
      `DELETE FROM group_sticker_commands WHERE tenant_id = ? AND group_jid = ? AND sha256 = ?`,
      [tenantId, groupJid, sha256]
    );
    return Number(res.affectedRows || 0) > 0;
  }

  public async upsertStickerAudioLink(params: {
    id: string;
    tenantId: string;
    groupJid: string;
    sha256: string;
    title: string;
    transcript?: string | null;
    audioBase64: string;
    audioMimetype: string;
    durationSec: number;
    voiceFilter?: string;
    createdBy?: string | null;
  }): Promise<void> {
    await this.run(
      `INSERT INTO sticker_audio_links (
        id, tenant_id, group_jid, sha256, title, transcript,
        audio_base64, audio_mimetype, duration_sec, voice_filter, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ${this.upsertClause(
        ['tenant_id', 'group_jid', 'sha256'],
        [
          { column: 'title' },
          { column: 'transcript' },
          { column: 'audio_base64' },
          { column: 'audio_mimetype' },
          { column: 'duration_sec' },
          { column: 'voice_filter' },
          { column: 'created_by' },
        ]
      )}`,
      [
        params.id,
        params.tenantId,
        params.groupJid || '*',
        params.sha256,
        params.title.slice(0, 175),
        params.transcript ? params.transcript.slice(0, 600) : null,
        params.audioBase64,
        params.audioMimetype || 'audio/mpeg',
        Math.max(0, Number(params.durationSec || 0)),
        params.voiceFilter || 'normal',
        params.createdBy || null,
      ]
    );
  }

  public async lookupStickerAudioLink(
    tenantId: string,
    groupJid: string,
    sha256: string
  ): Promise<{
    id: string;
    groupJid: string;
    sha256: string;
    title: string;
    transcript: string | null;
    audioBase64: string;
    audioMimetype: string;
    durationSec: number;
    voiceFilter: string;
    createdBy: string | null;
    playCount: number;
  } | null> {
    const row = await this.findOne<any>(
      `SELECT id, group_jid AS groupJid, sha256, title, transcript,
              audio_base64 AS audioBase64, audio_mimetype AS audioMimetype,
              duration_sec AS durationSec, voice_filter AS voiceFilter,
              created_by AS createdBy, play_count AS playCount
       FROM sticker_audio_links
       WHERE tenant_id = ? AND (group_jid = ? OR group_jid = '*') AND sha256 = ?
       ORDER BY CASE WHEN group_jid = ? THEN 0 ELSE 1 END
       LIMIT 1`,
      [tenantId, groupJid, sha256, groupJid]
    );
    if (!row) return null;
    return {
      ...row,
      durationSec: Number(row.durationSec || 0),
      playCount: Number(row.playCount || 0),
    };
  }

  public async listStickerAudioLinks(
    tenantId: string,
    groupJid?: string
  ): Promise<
    Array<{
      id: string;
      groupJid: string;
      sha256: string;
      title: string;
      transcript: string | null;
      audioMimetype: string;
      durationSec: number;
      voiceFilter: string;
      createdBy: string | null;
      playCount: number;
      createdAt: string;
    }>
  > {
    const rows = groupJid
      ? await this.findAll<any>(
          `SELECT id, group_jid AS groupJid, sha256, title, transcript,
                  audio_mimetype AS audioMimetype, duration_sec AS durationSec,
                  voice_filter AS voiceFilter, created_by AS createdBy,
                  play_count AS playCount, created_at AS createdAt
           FROM sticker_audio_links
           WHERE tenant_id = ? AND (group_jid = ? OR group_jid = '*')
           ORDER BY play_count DESC, created_at DESC
           LIMIT 40`,
          [tenantId, groupJid]
        )
      : await this.findAll<any>(
          `SELECT id, group_jid AS groupJid, sha256, title, transcript,
                  audio_mimetype AS audioMimetype, duration_sec AS durationSec,
                  voice_filter AS voiceFilter, created_by AS createdBy,
                  play_count AS playCount, created_at AS createdAt
           FROM sticker_audio_links
           WHERE tenant_id = ?
           ORDER BY created_at DESC
           LIMIT 60`,
          [tenantId]
        );
    return rows.map((r) => ({
      ...r,
      durationSec: Number(r.durationSec || 0),
      playCount: Number(r.playCount || 0),
    }));
  }

  public async incrementStickerAudioPlayCount(id: string): Promise<void> {
    await this.run(`UPDATE sticker_audio_links SET play_count = play_count + 1 WHERE id = ?`, [id]).catch(() => {});
  }

  public async deleteStickerAudioLink(tenantId: string, groupJid: string, sha256: string): Promise<boolean> {
    const res = await this.run(
      `DELETE FROM sticker_audio_links WHERE tenant_id = ? AND (group_jid = ? OR group_jid = '*') AND sha256 = ?`,
      [tenantId, groupJid, sha256]
    );
    return Number(res.affectedRows || 0) > 0;
  }

  public async deleteStickerAudioLinkById(tenantId: string, id: string): Promise<boolean> {
    const res = await this.run(
      `DELETE FROM sticker_audio_links WHERE tenant_id = ? AND id = ?`,
      [tenantId, id]
    );
    return Number(res.affectedRows || 0) > 0;
  }

  public async listInactiveMembers(
    tenantId: string,
    groupJid: string,
    daysThreshold: number,
    minMessages: number
  ): Promise<Array<{ memberJid: string; memberName: string | null; messageCount: number; lastMessageAt: string }>> {
    const cutoff = toSqlUtcDate(new Date(Date.now() - Math.max(0, daysThreshold) * 86_400_000));
    return await this.findAll(
      `SELECT member_jid AS memberJid, member_name AS memberName, message_count AS messageCount, last_message_at AS lastMessageAt
       FROM member_engagement
       WHERE tenant_id = ? AND group_jid = ?
         AND (message_count < ? OR last_message_at < ?)
       ORDER BY last_message_at ASC
       LIMIT 50`,
      [tenantId, groupJid, minMessages, cutoff]
    );
  }
}

export const automationRepository = new AutomationRepository();
