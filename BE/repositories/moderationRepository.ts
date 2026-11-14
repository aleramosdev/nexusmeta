import { BaseRepository } from './baseRepository.js';

export class ModerationRepository extends BaseRepository {
  public async listReviews(tenantId: string, status: string): Promise<any[]> {
    const isAll = status === 'ALL';
    return isAll
      ? await this.findUniversalAll<any>(
          `SELECT * FROM universal_review_queue WHERE tenant_id = ? ORDER BY FIELD(status, 'PENDING', 'BLOCKED_AND_KICKED', 'BLOCKED_MEDIA', 'APPROVED', 'DISMISSED'), created_at DESC LIMIT 150`,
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
       SET verdict = ?, risk_category = COALESCE(?, risk_category), reviewed_by = ?, reviewed_at = NOW()
       WHERE id = ?`,
      [params.verdict, params.riskCategory || null, params.reviewedBy, params.id]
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
        `SELECT COUNT(*) AS cnt FROM group_mutes WHERE tenant_id = ? AND (expires_at IS NULL OR expires_at > NOW())`,
        [tenantId]
      ),
      this.countRows(`SELECT COUNT(*) AS cnt FROM community_members WHERE tenant_id = ? AND warns_count > 0`, [
        tenantId,
      ]),
    ]);
    return { events, activeMutes: muteCount, activeStrikes: strikeCount };
  }
}

export const moderationRepository = new ModerationRepository();
