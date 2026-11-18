import type { UnitOfWorkClient } from '../../BD/ports/DatabaseAdapter.js';
import { BaseRepository } from './baseRepository.js';

function hammingDistanceU64(aDec: string, bRaw: string | number | bigint): number {
  const a = BigInt.asUintN(64, BigInt(aDec));
  const b = BigInt.asUintN(64, BigInt(bRaw));
  let x = a ^ b;
  let count = 0;
  while (x > 0n) {
    x &= x - 1n;
    count++;
  }
  return count;
}

const VERDICT_ORDER_CASE = `CASE verdict WHEN 'BLOCKED' THEN 1 WHEN 'APPROVED' THEN 2 WHEN 'PENDING_REVIEW' THEN 3 ELSE 4 END`;

export class SecurityHashRepository extends BaseRepository {
  public async touchHashHit(id: string): Promise<void> {
    await this.runUniversal(
      `UPDATE universal_media_hashes
       SET hit_count = hit_count + 1,
           tokens_saved_estimate = tokens_saved_estimate + 650
       WHERE id = ?`,
      [id]
    );
  }

  public async findExactMediaHash(clauses: string[], values: any[]): Promise<any | null> {
    if (!clauses.length) return null;
    const rows = await this.findUniversalAll<any>(
      `SELECT * FROM universal_media_hashes WHERE ${clauses.join(' OR ')} ORDER BY ${VERDICT_ORDER_CASE} LIMIT 1`,
      values
    );
    return rows.length ? rows[0] : null;
  }

  public async findSimilarDhash(dhashU64: string, mediaType?: string): Promise<any | null> {
    if (this.dialect === 'mysql') {
      const typeFilter = mediaType ? 'AND media_type = ?' : '';
      const params: any[] = [dhashU64, dhashU64];
      if (mediaType) params.push(mediaType);
      const rows = await this.findUniversalAll<any>(
        `SELECT *, BIT_COUNT(dhash_u64 ^ CAST(? AS UNSIGNED)) AS hamming_dist
         FROM universal_media_hashes
         WHERE dhash_u64 IS NOT NULL
           AND BIT_COUNT(dhash_u64 ^ CAST(? AS UNSIGNED)) <= 5
           ${typeFilter}
         ORDER BY ${VERDICT_ORDER_CASE}, hamming_dist ASC
         LIMIT 1`,
        params
      );
      return rows.length ? rows[0] : null;
    }

    const typeFilter = mediaType ? 'AND media_type = ?' : '';
    const params: any[] = mediaType ? [mediaType] : [];
    const candidates = await this.findUniversalAll<any>(
      `SELECT * FROM universal_media_hashes WHERE dhash_u64 IS NOT NULL ${typeFilter}`,
      params
    );
    const verdictRank: Record<string, number> = { BLOCKED: 1, APPROVED: 2, PENDING_REVIEW: 3 };
    let best: any | null = null;
    for (const row of candidates) {
      if (row.dhash_u64 === null || row.dhash_u64 === undefined) continue;
      const dist = hammingDistanceU64(dhashU64, row.dhash_u64);
      if (dist > 5) continue;
      const rRank = verdictRank[String(row.verdict)] ?? 4;
      const bRank = best ? (verdictRank[String(best.verdict)] ?? 4) : 99;
      if (!best || rRank < bRank || (rRank === bRank && dist < best.hamming_dist)) {
        best = { ...row, hamming_dist: dist };
      }
    }
    return best;
  }

  public async upsertHashVerdict(params: {
    id: string;
    sha256Hash: string;
    fileSha256B64: string | null;
    perceptualHash: string | null;
    dhashU64: string | null;
    dhashPrefix: number | null;
    textNormalizedHash: string | null;
    mediaType: string;
    verdict: string;
    riskCategory: string;
    confidence: number;
    aiSummary: string | null;
    samplePreview: string | null;
    tokensSavedEstimate: number;
    sourceTenantId: string | null;
    reviewedBy: string | null;
    reviewedAt: string | null;
  }): Promise<void> {
    const upd =
      this.dialect === 'sqlite'
        ? `ON CONFLICT(sha256_hash) DO UPDATE SET
             file_sha256_b64 = COALESCE(excluded.file_sha256_b64, universal_media_hashes.file_sha256_b64),
             perceptual_hash = COALESCE(excluded.perceptual_hash, universal_media_hashes.perceptual_hash),
             dhash_u64 = COALESCE(excluded.dhash_u64, universal_media_hashes.dhash_u64),
             dhash_prefix = COALESCE(excluded.dhash_prefix, universal_media_hashes.dhash_prefix),
             verdict = excluded.verdict,
             risk_category = excluded.risk_category,
             confidence = MAX(universal_media_hashes.confidence, excluded.confidence),
             ai_summary = COALESCE(excluded.ai_summary, universal_media_hashes.ai_summary),
             reviewed_by = COALESCE(excluded.reviewed_by, universal_media_hashes.reviewed_by),
             reviewed_at = COALESCE(excluded.reviewed_at, universal_media_hashes.reviewed_at)`
        : `ON DUPLICATE KEY UPDATE
             file_sha256_b64 = COALESCE(VALUES(file_sha256_b64), file_sha256_b64),
             perceptual_hash = COALESCE(VALUES(perceptual_hash), perceptual_hash),
             dhash_u64 = COALESCE(VALUES(dhash_u64), dhash_u64),
             dhash_prefix = COALESCE(VALUES(dhash_prefix), dhash_prefix),
             verdict = VALUES(verdict),
             risk_category = VALUES(risk_category),
             confidence = GREATEST(confidence, VALUES(confidence)),
             ai_summary = COALESCE(VALUES(ai_summary), ai_summary),
             reviewed_by = COALESCE(VALUES(reviewed_by), reviewed_by),
             reviewed_at = COALESCE(VALUES(reviewed_at), reviewed_at)`;

    await this.runUniversal(
      `INSERT INTO universal_media_hashes (
        id, sha256_hash, file_sha256_b64, perceptual_hash, dhash_u64, dhash_prefix, text_normalized_hash,
        media_type, verdict, risk_category, confidence, ai_summary, sample_preview,
        tokens_saved_estimate, source_tenant_id, reviewed_by, reviewed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ${upd}`,
      [
        params.id,
        params.sha256Hash,
        params.fileSha256B64,
        params.perceptualHash,
        params.dhashU64,
        params.dhashPrefix,
        params.textNormalizedHash,
        params.mediaType,
        params.verdict,
        params.riskCategory,
        params.confidence,
        params.aiSummary,
        params.samplePreview,
        params.tokensSavedEstimate,
        params.sourceTenantId,
        params.reviewedBy,
        params.reviewedAt,
      ]
    );
  }

  public async insertReviewQueueTicket(params: {
    id: string;
    ticketCode: string;
    tenantId: string;
    instanceId: string | null;
    groupJid: string;
    groupName: string;
    communityId: string | null;
    senderJid: string;
    senderName: string | null;
    senderPhone: string | null;
    messageKeyJson: string | null;
    mediaType: string;
    sha256Hash: string | null;
    perceptualHash: string | null;
    contentExcerpt: string | null;
    mediaPreviewB64: string | null;
    botReason: string;
    aiConfidence: number;
  }): Promise<void> {
    await this.runUniversal(
      `INSERT INTO universal_review_queue (
        id, ticket_code, tenant_id, instance_id, group_jid, group_name, community_id,
        sender_jid, sender_name, sender_phone, message_key_json, media_type,
        sha256_hash, perceptual_hash, content_excerpt, media_preview_b64, bot_reason, ai_confidence, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`,
      [
        params.id,
        params.ticketCode,
        params.tenantId,
        params.instanceId,
        params.groupJid,
        params.groupName,
        params.communityId,
        params.senderJid,
        params.senderName,
        params.senderPhone,
        params.messageKeyJson,
        params.mediaType,
        params.sha256Hash,
        params.perceptualHash,
        params.contentExcerpt,
        params.mediaPreviewB64,
        params.botReason,
        params.aiConfidence,
      ]
    );
  }

  public async findTicketByCodeOrId(codeOrId: string, tenantId?: string): Promise<any | null> {
    const clean = String(codeOrId || '').trim().toUpperCase();
    const rows = tenantId
      ? await this.findUniversalAll<any>(
          `SELECT * FROM universal_review_queue WHERE (id = ? OR UPPER(ticket_code) = ?) AND tenant_id = ? LIMIT 1`,
          [codeOrId, clean, tenantId]
        )
      : await this.findUniversalAll<any>(
          `SELECT * FROM universal_review_queue WHERE id = ? OR UPPER(ticket_code) = ? LIMIT 1`,
          [codeOrId, clean]
        );
    return rows.length ? rows[0] : null;
  }

  public async resolveReviewTicketAndHash(params: {
    ticketId: string;
    decision: string;
    decidedBy: string;
    decidedVia: string;
    notes: string | null;
    sha256Hash: string | null;
    hashVerdict: string;
    riskCategory: string;
  }, tx?: UnitOfWorkClient): Promise<void> {
    const now = this.nowUtc();
    await this.runUniversal(
      `UPDATE universal_review_queue
       SET status = ?, decided_by = ?, decided_via = ?, decision_notes = ?, decided_at = ?
       WHERE id = ?`,
      [params.decision, params.decidedBy, params.decidedVia, params.notes, now, params.ticketId],
      tx
    );
    if (params.sha256Hash) {
      await this.runUniversal(
        `UPDATE universal_media_hashes
         SET verdict = ?, confidence = 100, reviewed_by = ?, reviewed_at = ?, risk_category = ?
         WHERE sha256_hash = ?`,
        [params.hashVerdict, params.decidedBy, now, params.riskCategory, params.sha256Hash],
        tx
      );
    }
  }

  public async listUniversalLists(listType?: 'BLACKLIST' | 'WHITELIST'): Promise<any[]> {
    if (listType) {
      return await this.findUniversalAll<any>(
        `SELECT * FROM universal_list_entries WHERE list_type = ? ORDER BY created_at DESC LIMIT 500`,
        [listType]
      );
    }
    return await this.findUniversalAll<any>(`SELECT * FROM universal_list_entries ORDER BY created_at DESC LIMIT 500`);
  }

  public async upsertUniversalListEntry(params: {
    id: string;
    listType: string;
    matchType: string;
    patternValue: string;
    reason: string | null;
    severity: string;
    addedByTenantId: string | null;
    addedByUser: string | null;
  }): Promise<void> {
    const upd =
      this.dialect === 'sqlite'
        ? `ON CONFLICT(list_type, match_type, pattern_value) DO UPDATE SET
             reason = COALESCE(excluded.reason, universal_list_entries.reason),
             severity = excluded.severity,
             is_active = 1`
        : `ON DUPLICATE KEY UPDATE
             reason = COALESCE(VALUES(reason), reason),
             severity = VALUES(severity),
             is_active = TRUE`;

    await this.runUniversal(
      `INSERT INTO universal_list_entries (
        id, list_type, match_type, pattern_value, reason, severity, added_by_tenant_id, added_by_user, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
      ${upd}`,
      [
        params.id,
        params.listType,
        params.matchType,
        params.patternValue,
        params.reason,
        params.severity,
        params.addedByTenantId,
        params.addedByUser,
      ]
    );
  }

  public async listActiveUniversalEntriesByTypes(matchTypes: string[]): Promise<any[]> {
    const ph = matchTypes.map(() => '?').join(',');
    return await this.findUniversalAll<any>(
      `SELECT * FROM universal_list_entries
       WHERE is_active = 1 AND match_type IN (${ph})
         AND (expires_at IS NULL OR expires_at > ?)`,
      [...matchTypes, this.nowUtc()]
    );
  }

  public async incrementListEntryHit(id: string): Promise<void> {
    await this.runUniversal(`UPDATE universal_list_entries SET hit_count = hit_count + 1 WHERE id = ?`, [id]);
  }

  public async getStats(tenantId?: string | null): Promise<{
    hashStats: any;
    reviewStats: any;
    listStats: any;
  }> {
    const [hashRows, reviewRows, listRows] = await Promise.all([
      this.findUniversalAll<any>(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN verdict = 'APPROVED' THEN 1 ELSE 0 END) AS approved,
                SUM(CASE WHEN verdict = 'BLOCKED' THEN 1 ELSE 0 END) AS blocked,
                COALESCE(SUM(hit_count), 0) AS hits,
                COALESCE(SUM(tokens_saved_estimate), 0) AS tokens_saved
         FROM universal_media_hashes`
      ).catch(() => [{}]),
      tenantId
        ? this.findUniversalAll<any>(
            `SELECT COUNT(*) AS pending FROM universal_review_queue WHERE tenant_id = ? AND status = 'PENDING'`,
            [tenantId]
          ).catch(() => [{}])
        : this.findUniversalAll<any>(
            `SELECT COUNT(*) AS pending FROM universal_review_queue WHERE status = 'PENDING'`
          ).catch(() => [{}]),
      this.findUniversalAll<any>(
        `SELECT SUM(CASE WHEN list_type = 'BLACKLIST' AND is_active = 1 THEN 1 ELSE 0 END) AS bl,
                SUM(CASE WHEN list_type = 'WHITELIST' AND is_active = 1 THEN 1 ELSE 0 END) AS wl,
                SUM(CASE WHEN list_type = 'BLACKLIST' AND match_type = 'DDD' AND is_active = 1 THEN 1 ELSE 0 END) AS ddd_cnt,
                SUM(CASE WHEN list_type = 'BLACKLIST' AND match_type = 'DDI' AND is_active = 1 THEN 1 ELSE 0 END) AS ddi_cnt
         FROM universal_list_entries`
      ).catch(() => [{}]),
    ]);
    return {
      hashStats: hashRows[0] || {},
      reviewStats: reviewRows[0] || {},
      listStats: listRows[0] || {},
    };
  }
}

export const securityHashRepository = new SecurityHashRepository();
