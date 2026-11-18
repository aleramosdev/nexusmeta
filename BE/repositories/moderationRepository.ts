import { v4 as uuidv4 } from 'uuid';
import { toSqlUtcDate } from '../../BD/adapters/SqlDialectHelper.js';
import { BaseRepository } from './baseRepository.js';

export class ModerationRepository extends BaseRepository {
  public async listReviews(tenantId: string, status: string): Promise<any[]> {
    const isAll = status === 'ALL';
    return isAll
      ? await this.findUniversalAll<any>(
          `SELECT * FROM universal_review_queue WHERE tenant_id = ? ORDER BY CASE status WHEN 'PENDING' THEN 1 WHEN 'BLOCKED_AND_KICKED' THEN 2 WHEN 'BLOCKED_MEDIA' THEN 3 WHEN 'APPROVED' THEN 4 WHEN 'DISMISSED' THEN 5 ELSE 6 END, created_at DESC LIMIT 150`,
          [tenantId]
        )
      : await this.findUniversalAll<any>(
          `SELECT * FROM universal_review_queue WHERE tenant_id = ? AND status = ? ORDER BY created_at DESC LIMIT 150`,
          [tenantId, status]
        );
  }

  public async listUniversalHashes(filters: { verdict?: string; mediaType?: string }): Promise<any[]> {
    const where: string[] = [];
    const params: any[] = [];
    if (filters.verdict) {
      where.push('verdict = ?');
      params.push(filters.verdict);
    }
    if (filters.mediaType) {
      where.push('media_type = ?');
      params.push(filters.mediaType);
    }
    const sqlWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
    return await this.findUniversalAll<any>(
      `SELECT id, sha256_hash, perceptual_hash, dhash_u64, media_type, verdict, risk_category, confidence,
              ai_summary, sample_preview, hit_count, tokens_saved_estimate, reviewed_by, reviewed_at, created_at
       FROM universal_media_hashes ${sqlWhere}
       ORDER BY hit_count DESC, updated_at DESC LIMIT 200`,
      params
    );
  }

  public async findUniversalHashOwner(id: string): Promise<{ source_tenant_id: string | null } | null> {
    const rows = await this.findUniversalAll<any>(
      `SELECT source_tenant_id FROM universal_media_hashes WHERE id = ? LIMIT 1`,
      [id]
    );
    return rows.length ? rows[0] : null;
  }

  public async updateUniversalHashVerdict(params: {
    id: string;
    verdict: string;
    riskCategory?: string | null;
    reviewedBy: string;
  }): Promise<void> {
    await this.runUniversal(
      `UPDATE universal_media_hashes
       SET verdict = ?, risk_category = COALESCE(?, risk_category), reviewed_by = ?, reviewed_at = ?
       WHERE id = ?`,
      [params.verdict, params.riskCategory || null, params.reviewedBy, this.nowUtc(), params.id]
    );
  }

  public async deleteUniversalHash(id: string): Promise<void> {
    await this.runUniversal(`DELETE FROM universal_media_hashes WHERE id = ?`, [id]);
  }

  public async findUniversalListRuleOwner(id: string): Promise<{ added_by_tenant_id: string | null } | null> {
    const rows = await this.findUniversalAll<any>(
      `SELECT added_by_tenant_id FROM universal_list_entries WHERE id = ? LIMIT 1`,
      [id]
    );
    return rows.length ? rows[0] : null;
  }

  public async deleteUniversalListRule(id: string): Promise<void> {
    await this.runUniversal(`DELETE FROM universal_list_entries WHERE id = ?`, [id]);
  }

  public async listTenantStrikes(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT cm.id, cm.group_jid, cm.member_jid, cm.member_phone, cm.member_name,
              cm.warns_count, cm.last_warn_at, wg.id AS group_id, wg.name AS group_name, wg.config_json
       FROM community_members cm
       LEFT JOIN whatsapp_groups wg ON wg.tenant_id = cm.tenant_id AND wg.group_jid = cm.group_jid
       WHERE cm.tenant_id = ? AND cm.warns_count > 0
       ORDER BY cm.warns_count DESC, cm.last_warn_at DESC
       LIMIT 150`,
      [tenantId]
    );
  }

  public async resetMemberStrikes(memberId: string, tenantId: string): Promise<void> {
    await this.run(`UPDATE community_members SET warns_count = 0, last_warn_at = NULL WHERE id = ? AND tenant_id = ?`, [
      memberId,
      tenantId,
    ]);
  }

  public async listModerationEventsSummary(tenantId: string): Promise<{
    events: any[];
    activeMutes: number;
    activeStrikes: number;
  }> {
    const [events, muteCount, strikeCount] = await Promise.all([
      this.findAll<any>(
        `SELECT id, category, severity, group_jid, group_name, actor_name, target_name, title, action_taken, created_at
         FROM audit_logs
         WHERE tenant_id = ? AND category IN ('moderation', 'blacklist')
         ORDER BY created_at DESC LIMIT 60`,
        [tenantId]
      ),
      this.countRows(
        `SELECT COUNT(*) AS cnt FROM group_mutes WHERE tenant_id = ? AND (expires_at IS NULL OR expires_at > ?)`,
        [tenantId, this.nowUtc()]
      ),
      this.countRows(`SELECT COUNT(*) AS cnt FROM community_members WHERE tenant_id = ? AND warns_count > 0`, [
        tenantId,
      ]),
    ]);
    return { events, activeMutes: muteCount, activeStrikes: strikeCount };
  }

  // === Mutes & Blacklist Helpers ===
  public async upsertGroupMute(params: {
    tenantId: string;
    groupJid: string;
    memberJid: string;
    reason?: string | null;
    mutedBy?: string | null;
    expiresAt: Date | null;
  }): Promise<void> {
    const expStr = params.expiresAt ? toSqlUtcDate(params.expiresAt) : null;
    const res = await this.run(
      `UPDATE group_mutes
       SET reason = ?, muted_by = ?, expires_at = ?
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ?`,
      [
        params.reason || null,
        params.mutedBy || null,
        expStr,
        params.tenantId,
        params.groupJid,
        params.memberJid,
      ]
    );
    if (!res.affectedRows) {
      await this.run(
        `INSERT INTO group_mutes (id, tenant_id, group_jid, member_jid, reason, muted_by, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          uuidv4(),
          params.tenantId,
          params.groupJid,
          params.memberJid,
          params.reason || null,
          params.mutedBy || null,
          expStr,
        ]
      );
    }
  }

  public async deleteGroupMute(tenantId: string, groupJid: string, memberJid: string): Promise<void> {
    await this.run(
      `DELETE FROM group_mutes WHERE tenant_id = ? AND group_jid = ? AND member_jid = ?`,
      [tenantId, groupJid, memberJid]
    );
  }

  public async findGroupMute(
    tenantId: string,
    groupJid: string,
    memberJid: string
  ): Promise<{ id: string; expires_at: string | null } | null> {
    return await this.findOne<{ id: string; expires_at: string | null }>(
      `SELECT id, expires_at FROM group_mutes
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
      [tenantId, groupJid, memberJid]
    );
  }

  public async listActiveGroupMutes(tenantId: string, groupJid: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT id, member_jid, reason, muted_by, expires_at, created_at
       FROM group_mutes
       WHERE tenant_id = ? AND group_jid = ? AND (expires_at IS NULL OR expires_at > ?)`,
      [tenantId, groupJid, this.nowUtc()]
    );
  }

  public async listAllTenantMutesClean(tenantId: string): Promise<any[]> {
    await this.run(
      `DELETE FROM group_mutes WHERE tenant_id = ? AND expires_at IS NOT NULL AND expires_at <= ?`,
      [tenantId, this.nowUtc()]
    ).catch(() => {});
    return await this.findAll<any>(
      `SELECT m.id, m.group_jid, m.member_jid, m.reason, m.muted_by, m.expires_at, m.created_at,
              COALESCE(g.name, m.group_jid) AS group_name
       FROM group_mutes m
       LEFT JOIN whatsapp_groups g ON g.tenant_id = m.tenant_id AND g.group_jid = m.group_jid
       WHERE m.tenant_id = ?
       ORDER BY m.created_at DESC
       LIMIT 200`,
      [tenantId]
    );
  }

  public async deleteGroupMuteById(id: string, tenantId: string): Promise<void> {
    await this.run(`DELETE FROM group_mutes WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
  }

  public async deletePhoneBlacklistEntry(tenantId: string, phoneDigits: string): Promise<void> {
    await this.run(
      `DELETE FROM blacklist_entries WHERE tenant_id = ? AND entry_type = 'PHONE' AND phone_or_ddi = ?`,
      [tenantId, phoneDigits]
    );
  }
}

export const moderationRepository = new ModerationRepository();
