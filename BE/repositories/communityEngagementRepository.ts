import { v4 as uuidv4 } from 'uuid';
import { BaseRepository } from './baseRepository.js';

export interface StudySessionRow {
  id: string;
  tenant_id: string;
  group_jid: string;
  community_id: string | null;
  theme: string;
  title: string;
  content_text: string;
  questions_json: string;
  participants_json: string | null;
  status: 'ACTIVE' | 'CONCLUDED';
  anchor_message_id: string | null;
  bot_replies_count: number;
  summary_text: string | null;
  started_at: string;
  expires_at: string | null;
  concluded_at: string | null;
  created_at: string;
}

export interface AutoEventStateRow {
  id: string;
  tenant_id: string;
  group_jid: string;
  event_key: string;
  last_triggered_at: string | null;
  daily_date: string | null;
  daily_count: number;
  human_msgs_since_last: number;
  recent_items_json: string | null;
  updated_at: string;
}

export interface PdfLibrarySourceRow {
  id: string;
  tenant_id: string;
  scope_type: 'GLOBAL' | 'COMMUNITY' | 'GROUP';
  scope_id: string | null;
  title: string;
  url: string;
  source_kind: 'direct_pdf' | 'directory_page';
  tags_json: string | null;
  indexed_items_json: string | null;
  last_indexed_at: string | null;
  is_active: number | boolean;
  created_at: string;
  updated_at: string;
}

export interface TopicRedirectIncidentRow {
  id: string;
  tenant_id: string;
  group_jid: string;
  member_jid: string;
  member_name: string | null;
  detected_topic: string | null;
  target_group_jid: string | null;
  target_group_name: string | null;
  warning_count: number;
  strike_applied: number | boolean;
  message_excerpt: string | null;
  created_at: string;
}

export class CommunityEngagementRepository extends BaseRepository {
  // =========================================================================
  // 1. ESTUDOS & DEBATES GUIADOS
  // =========================================================================
  public async createStudySession(params: {
    tenantId: string;
    groupJid: string;
    communityId?: string | null;
    theme: string;
    title: string;
    contentText: string;
    questions: string[];
    anchorMessageId?: string | null;
    expiresAt: Date;
  }): Promise<string> {
    const id = uuidv4();
    const now = this.nowUtc();
    // Conclui eventual estudo ativo anterior no mesmo grupo para manter no máximo 1 ativo
    await this.run(
      `UPDATE group_study_sessions
       SET status = 'CONCLUDED', concluded_at = ?
       WHERE tenant_id = ? AND group_jid = ? AND status = 'ACTIVE'`,
      [now, params.tenantId, params.groupJid]
    );

    await this.run(
      `INSERT INTO group_study_sessions
         (id, tenant_id, group_jid, community_id, theme, title, content_text, questions_json, participants_json, status, anchor_message_id, bot_replies_count, started_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]', 'ACTIVE', ?, 0, ?, ?)`,
      [
        id,
        params.tenantId,
        params.groupJid,
        params.communityId || null,
        params.theme.slice(0, 220),
        params.title.slice(0, 220),
        params.contentText,
        JSON.stringify(params.questions),
        params.anchorMessageId || null,
        now,
        params.expiresAt,
      ]
    );
    return id;
  }

  public async updateStudyAnchorMessageId(studyId: string, anchorMessageId: string): Promise<void> {
    await this.run(`UPDATE group_study_sessions SET anchor_message_id = ? WHERE id = ?`, [anchorMessageId, studyId]);
  }

  public async findActiveStudy(tenantId: string, groupJid: string): Promise<StudySessionRow | null> {
    return await this.findOne<StudySessionRow>(
      `SELECT * FROM group_study_sessions
       WHERE tenant_id = ? AND group_jid = ? AND status = 'ACTIVE'
       ORDER BY started_at DESC LIMIT 1`,
      [tenantId, groupJid]
    );
  }

  public async listActiveExpiredStudies(): Promise<StudySessionRow[]> {
    return await this.findAll<StudySessionRow>(
      `SELECT * FROM group_study_sessions
       WHERE status = 'ACTIVE' AND expires_at IS NOT NULL AND expires_at <= ?
       ORDER BY expires_at ASC LIMIT 30`,
      [this.nowUtc()]
    );
  }

  public async listStudyHistory(tenantId: string, groupJid: string, limit = 15): Promise<StudySessionRow[]> {
    const safeLimit = Math.max(1, Math.min(50, Number(limit || 15)));
    return await this.findAll<StudySessionRow>(
      `SELECT * FROM group_study_sessions
       WHERE tenant_id = ? AND group_jid = ?
       ORDER BY started_at DESC LIMIT ?`,
      [tenantId, groupJid, safeLimit]
    );
  }

  public async recordStudyReply(params: {
    studyId: string;
    participantsJson: string;
    botRepliesCount: number;
  }): Promise<void> {
    await this.run(
      `UPDATE group_study_sessions
       SET participants_json = ?, bot_replies_count = ?
       WHERE id = ?`,
      [params.participantsJson, params.botRepliesCount, params.studyId]
    );
  }

  public async concludeStudySession(studyId: string, summaryText: string): Promise<void> {
    await this.run(
      `UPDATE group_study_sessions
       SET status = 'CONCLUDED', summary_text = ?, concluded_at = ?
       WHERE id = ?`,
      [summaryText, this.nowUtc(), studyId]
    );
  }

  // =========================================================================
  // 2. CADÊNCIA & ANTI-REPETIÇÃO (EVENTOS AUTOMÁTICOS)
  // =========================================================================
  private autoEventId(tenantId: string, groupJid: string, eventKey: string): string {
    return `${tenantId}:${groupJid}:${eventKey}`.slice(0, 180);
  }

  public async getAutoEventState(
    tenantId: string,
    groupJid: string,
    eventKey: string
  ): Promise<AutoEventStateRow | null> {
    return await this.findOne<AutoEventStateRow>(
      `SELECT * FROM group_auto_event_state
       WHERE tenant_id = ? AND group_jid = ? AND event_key = ?
       LIMIT 1`,
      [tenantId, groupJid, eventKey]
    );
  }

  public async listAutoEventStatesForGroup(tenantId: string, groupJid: string): Promise<AutoEventStateRow[]> {
    return await this.findAll<AutoEventStateRow>(
      `SELECT * FROM group_auto_event_state
       WHERE tenant_id = ? AND group_jid = ?
       ORDER BY event_key ASC`,
      [tenantId, groupJid]
    );
  }

  public async ensureAutoEventInitialized(
    tenantId: string,
    groupJid: string,
    eventKey: string,
    dailyDate: string
  ): Promise<AutoEventStateRow> {
    const existing = await this.getAutoEventState(tenantId, groupJid, eventKey);
    if (existing) return existing;
    const id = this.autoEventId(tenantId, groupJid, eventKey);
    const now = this.nowUtc();
    await this.run(
      `INSERT INTO group_auto_event_state
         (id, tenant_id, group_jid, event_key, last_triggered_at, daily_date, daily_count, human_msgs_since_last, recent_items_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, 0, '[]', ?)`,
      [id, tenantId, groupJid, eventKey, now, dailyDate, now]
    ).catch(() => {});
    return (
      (await this.getAutoEventState(tenantId, groupJid, eventKey)) || {
        id,
        tenant_id: tenantId,
        group_jid: groupJid,
        event_key: eventKey,
        last_triggered_at: now,
        daily_date: dailyDate,
        daily_count: 0,
        human_msgs_since_last: 0,
        recent_items_json: '[]',
        updated_at: now,
      }
    );
  }

  public async incrementHumanMessageCounter(
    tenantId: string,
    groupJid: string,
    eventKeys: string[] = ['emoji_gold', 'study']
  ): Promise<void> {
    const now = this.nowUtc();
    for (const eventKey of eventKeys) {
      const existing = await this.getAutoEventState(tenantId, groupJid, eventKey);
      if (existing) {
        await this.run(
          `UPDATE group_auto_event_state
           SET human_msgs_since_last = human_msgs_since_last + 1, updated_at = ?
           WHERE id = ?`,
          [now, existing.id]
        );
      } else {
        const id = this.autoEventId(tenantId, groupJid, eventKey);
        await this.run(
          `INSERT INTO group_auto_event_state
             (id, tenant_id, group_jid, event_key, last_triggered_at, daily_date, daily_count, human_msgs_since_last, recent_items_json, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, 1, '[]', ?)`,
          [id, tenantId, groupJid, eventKey, now, String(now).slice(0, 10), now]
        ).catch(() => {});
      }
    }
  }

  public async recordAutoEventTrigger(params: {
    tenantId: string;
    groupJid: string;
    eventKey: string;
    dailyDate: string;
    recentItems?: string[];
  }): Promise<void> {
    const now = this.nowUtc();
    const existing = await this.getAutoEventState(params.tenantId, params.groupJid, params.eventKey);
    const nextDailyCount = existing && existing.daily_date === params.dailyDate ? Number(existing.daily_count || 0) + 1 : 1;
    const recentJson = JSON.stringify((params.recentItems || []).slice(-30));
    if (existing) {
      await this.run(
        `UPDATE group_auto_event_state
         SET last_triggered_at = ?, daily_date = ?, daily_count = ?, human_msgs_since_last = 0, recent_items_json = ?, updated_at = ?
         WHERE id = ?`,
        [now, params.dailyDate, nextDailyCount, recentJson, now, existing.id]
      );
    } else {
      const id = this.autoEventId(params.tenantId, params.groupJid, params.eventKey);
      await this.run(
        `INSERT INTO group_auto_event_state
           (id, tenant_id, group_jid, event_key, last_triggered_at, daily_date, daily_count, human_msgs_since_last, recent_items_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?, ?)`,
        [id, params.tenantId, params.groupJid, params.eventKey, now, params.dailyDate, recentJson, now]
      );
    }
  }

  public async resetAutoEventCounters(tenantId: string, groupJid: string, eventKey?: string): Promise<void> {
    if (eventKey) {
      await this.run(
        `UPDATE group_auto_event_state
         SET daily_count = 0, human_msgs_since_last = 999, last_triggered_at = NULL, updated_at = ?
         WHERE tenant_id = ? AND group_jid = ? AND event_key = ?`,
        [this.nowUtc(), tenantId, groupJid, eventKey]
      );
      return;
    }
    await this.run(
      `UPDATE group_auto_event_state
       SET daily_count = 0, human_msgs_since_last = 999, last_triggered_at = NULL, updated_at = ?
       WHERE tenant_id = ? AND group_jid = ?`,
      [this.nowUtc(), tenantId, groupJid]
    );
  }

  // =========================================================================
  // 3. ACERVO DE LINKS PRÉ-GRAVADOS DE PDF
  // =========================================================================
  public async listPdfSources(
    tenantId: string,
    filters?: { scopeType?: string; scopeId?: string; onlyActive?: boolean }
  ): Promise<PdfLibrarySourceRow[]> {
    const where: string[] = ['tenant_id = ?'];
    const params: any[] = [tenantId];
    if (filters?.onlyActive) {
      where.push('is_active = 1');
    }
    if (filters?.scopeType) {
      where.push('scope_type = ?');
      params.push(filters.scopeType);
    }
    if (filters?.scopeId) {
      where.push('scope_id = ?');
      params.push(filters.scopeId);
    }
    return await this.findAll<PdfLibrarySourceRow>(
      `SELECT * FROM pdf_library_sources WHERE ${where.join(' AND ')} ORDER BY created_at DESC`,
      params
    );
  }

  public async listAllActiveDirectoryPdfSources(limit = 60): Promise<PdfLibrarySourceRow[]> {
    const safeLimit = Math.max(1, Math.min(200, Number(limit || 60)));
    return await this.findAll<PdfLibrarySourceRow>(
      `SELECT * FROM pdf_library_sources
       WHERE is_active = 1 AND source_kind = 'directory_page'
       ORDER BY updated_at DESC LIMIT ?`,
      [safeLimit]
    );
  }

  public async listApplicablePdfSources(
    tenantId: string,
    groupJid: string,
    communityId?: string | null
  ): Promise<PdfLibrarySourceRow[]> {
    if (communityId) {
      return await this.findAll<PdfLibrarySourceRow>(
        `SELECT * FROM pdf_library_sources
         WHERE tenant_id = ? AND is_active = 1
           AND (
             scope_type = 'GLOBAL'
             OR (scope_type = 'GROUP' AND scope_id = ?)
             OR (scope_type = 'COMMUNITY' AND scope_id = ?)
           )
         ORDER BY CASE scope_type WHEN 'GROUP' THEN 1 WHEN 'COMMUNITY' THEN 2 ELSE 3 END, created_at DESC`,
        [tenantId, groupJid, communityId]
      );
    }
    return await this.findAll<PdfLibrarySourceRow>(
      `SELECT * FROM pdf_library_sources
       WHERE tenant_id = ? AND is_active = 1
         AND (scope_type = 'GLOBAL' OR (scope_type = 'GROUP' AND scope_id = ?))
       ORDER BY CASE scope_type WHEN 'GROUP' THEN 1 ELSE 2 END, created_at DESC`,
      [tenantId, groupJid]
    );
  }

  public async findPdfSourceById(tenantId: string, id: string): Promise<PdfLibrarySourceRow | null> {
    return await this.findOne<PdfLibrarySourceRow>(
      `SELECT * FROM pdf_library_sources WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [id, tenantId]
    );
  }

  public async createPdfSource(params: {
    tenantId: string;
    scopeType: 'GLOBAL' | 'COMMUNITY' | 'GROUP';
    scopeId?: string | null;
    title: string;
    url: string;
    sourceKind: 'direct_pdf' | 'directory_page';
    tags?: string[];
    isActive?: boolean;
  }): Promise<string> {
    const id = uuidv4();
    await this.run(
      `INSERT INTO pdf_library_sources
         (id, tenant_id, scope_type, scope_id, title, url, source_kind, tags_json, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        params.tenantId,
        params.scopeType,
        params.scopeId || null,
        params.title.slice(0, 200),
        params.url.slice(0, 1024),
        params.sourceKind,
        JSON.stringify(params.tags || []),
        params.isActive === false ? 0 : 1,
      ]
    );
    return id;
  }

  public async updatePdfSource(
    tenantId: string,
    id: string,
    patch: {
      title?: string;
      url?: string;
      sourceKind?: 'direct_pdf' | 'directory_page';
      scopeType?: 'GLOBAL' | 'COMMUNITY' | 'GROUP';
      scopeId?: string | null;
      tags?: string[];
      isActive?: boolean;
    }
  ): Promise<void> {
    const sets: string[] = [];
    const params: any[] = [];
    if (patch.title !== undefined) {
      sets.push('title = ?');
      params.push(patch.title.slice(0, 200));
    }
    if (patch.url !== undefined) {
      sets.push('url = ?');
      params.push(patch.url.slice(0, 1024));
    }
    if (patch.sourceKind !== undefined) {
      sets.push('source_kind = ?');
      params.push(patch.sourceKind);
    }
    if (patch.scopeType !== undefined) {
      sets.push('scope_type = ?');
      params.push(patch.scopeType);
    }
    if (patch.scopeId !== undefined) {
      sets.push('scope_id = ?');
      params.push(patch.scopeId || null);
    }
    if (patch.tags !== undefined) {
      sets.push('tags_json = ?');
      params.push(JSON.stringify(patch.tags));
    }
    if (patch.isActive !== undefined) {
      sets.push('is_active = ?');
      params.push(patch.isActive ? 1 : 0);
    }
    if (!sets.length) return;
    sets.push('updated_at = ?');
    params.push(this.nowUtc(), id, tenantId);
    await this.run(`UPDATE pdf_library_sources SET ${sets.join(', ')} WHERE id = ? AND tenant_id = ?`, params);
  }

  public async updatePdfSourceIndex(tenantId: string, id: string, indexedItemsJson: string): Promise<void> {
    const now = this.nowUtc();
    await this.run(
      `UPDATE pdf_library_sources SET indexed_items_json = ?, last_indexed_at = ?, updated_at = ?
       WHERE id = ? AND tenant_id = ?`,
      [indexedItemsJson, now, now, id, tenantId]
    );
  }

  public async deletePdfSource(tenantId: string, id: string): Promise<void> {
    await this.run(`DELETE FROM pdf_library_sources WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
  }

  // =========================================================================
  // 4. GUARDIÃO DE TÓPICO & INCIDENTES DE DIRECIONAMENTO EDUCADO
  // =========================================================================
  public async countRecentTopicWarnings(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    windowHours: number
  ): Promise<number> {
    const since = new Date(Date.now() - Math.max(1, windowHours) * 3600_000);
    return await this.countRows(
      `SELECT COUNT(*) AS cnt FROM topic_redirect_incidents
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? AND created_at >= ?`,
      [tenantId, groupJid, memberJid, since]
    );
  }

  public async recordTopicRedirectIncident(params: {
    tenantId: string;
    groupJid: string;
    memberJid: string;
    memberName: string;
    detectedTopic: string;
    targetGroupJid?: string | null;
    targetGroupName?: string | null;
    warningCount: number;
    strikeApplied: boolean;
    messageExcerpt?: string | null;
  }): Promise<string> {
    const id = uuidv4();
    await this.run(
      `INSERT INTO topic_redirect_incidents
         (id, tenant_id, group_jid, member_jid, member_name, detected_topic, target_group_jid, target_group_name, warning_count, strike_applied, message_excerpt, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        params.tenantId,
        params.groupJid,
        params.memberJid,
        params.memberName.slice(0, 180),
        params.detectedTopic.slice(0, 160),
        params.targetGroupJid || null,
        params.targetGroupName ? params.targetGroupName.slice(0, 255) : null,
        params.warningCount,
        params.strikeApplied ? 1 : 0,
        params.messageExcerpt ? params.messageExcerpt.slice(0, 500) : null,
        this.nowUtc(),
      ]
    );
    return id;
  }

  public async listTopicRedirectIncidents(
    tenantId: string,
    groupJid: string,
    limit = 40
  ): Promise<TopicRedirectIncidentRow[]> {
    const safeLimit = Math.max(1, Math.min(100, Number(limit || 40)));
    return await this.findAll<TopicRedirectIncidentRow>(
      `SELECT * FROM topic_redirect_incidents
       WHERE tenant_id = ? AND group_jid = ?
       ORDER BY created_at DESC LIMIT ?`,
      [tenantId, groupJid, safeLimit]
    );
  }

  public async clearMemberTopicIncidents(tenantId: string, groupJid: string, memberJid: string): Promise<void> {
    await this.run(
      `DELETE FROM topic_redirect_incidents WHERE tenant_id = ? AND group_jid = ? AND member_jid = ?`,
      [tenantId, groupJid, memberJid]
    );
  }
}

export const communityEngagementRepository = new CommunityEngagementRepository();
