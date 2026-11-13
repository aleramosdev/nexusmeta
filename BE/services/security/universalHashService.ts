import crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { exec, universalExec, universalQuery } from '../../../BD/connection.js';
import { logService } from '../audit/logService.js';
import { realtimeHub } from '../audit/realtimeHub.js';

export type MediaContentType = 'sticker' | 'image' | 'video' | 'audio' | 'document' | 'link' | 'text';
export type HashVerdict = 'APPROVED' | 'BLOCKED' | 'PENDING_REVIEW';
export type ReviewStatus = 'PENDING' | 'APPROVED' | 'BLOCKED_MEDIA' | 'BLOCKED_AND_KICKED' | 'DISMISSED';

class UniversalHashService {
  /**
   * Calcula assinatura estrutural/perceptual deterministica sem dependencias nativas C++.
   * Captura histograma quantizado do miolo dos bytes (ignorando metadados/headers variaveis),
   * permitindo reconhecer figurinhas e imagens reencodadas com estrutura semelhante.
   */
  public computePerceptualFingerprint(buffer: Buffer): string {
    if (!buffer || buffer.length === 0) return '';
    const start = Math.min(32, Math.floor(buffer.length * 0.05));
    const end = Math.max(start + 1, Math.floor(buffer.length * 0.95));
    const slice = buffer.subarray(start, end);
    const step = Math.max(1, Math.floor(slice.length / 64));
    let bits = '';
    const samples: number[] = [];
    for (let i = 0; i < 64; i++) {
      const idx = (i * step) % slice.length;
      samples.push(slice[idx]);
    }
    const avg = samples.reduce((a, b) => a + b, 0) / (samples.length || 1);
    for (const s of samples) {
      bits += s >= avg ? '1' : '0';
    }
    // Converte 64 bits em 16 hex chars
    let hex = '';
    for (let i = 0; i < 64; i += 4) {
      hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
    }
    return hex;
  }

  public computeSha256(data: Buffer | string): string {
    return crypto.createHash('sha256').update(data).digest('hex');
  }

  public normalizeTextForHash(text: string): string {
    return (text || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  public async lookupMediaOrContent(params: {
    sha256Hash?: string | null;
    fileSha256B64?: string | null;
    perceptualHash?: string | null;
    textNormalizedHash?: string | null;
  }): Promise<{
    found: boolean;
    entry?: any;
  }> {
    const clauses: string[] = [];
    const values: any[] = [];

    if (params.sha256Hash) {
      clauses.push('sha256_hash = ?');
      values.push(params.sha256Hash);
    }
    if (params.fileSha256B64) {
      clauses.push('file_sha256_b64 = ?');
      values.push(params.fileSha256B64);
    }
    if (params.perceptualHash) {
      clauses.push('perceptual_hash = ?');
      values.push(params.perceptualHash);
    }
    if (params.textNormalizedHash) {
      clauses.push('text_normalized_hash = ?');
      values.push(params.textNormalizedHash);
    }

    if (!clauses.length) return { found: false };

    const rows = await universalQuery<any>(
      `SELECT * FROM universal_media_hashes WHERE ${clauses.join(' OR ')} ORDER BY FIELD(verdict, 'BLOCKED', 'APPROVED', 'PENDING_REVIEW') LIMIT 1`,
      values
    ).catch(() => []);

    if (!rows.length) return { found: false };

    const entry = rows[0];
    // Incrementa cache hit & estimativa de tokens economizados (~450 tokens por analise evitada)
    await universalExec(
      `UPDATE universal_media_hashes
       SET hit_count = hit_count + 1,
           tokens_saved_estimate = tokens_saved_estimate + 450
       WHERE id = ?`,
      [entry.id]
    ).catch(() => {});

    return { found: true, entry };
  }

  public async upsertHashVerdict(params: {
    sha256Hash: string;
    fileSha256B64?: string | null;
    perceptualHash?: string | null;
    textNormalizedHash?: string | null;
    mediaType: MediaContentType;
    verdict: HashVerdict;
    riskCategory?: string;
    confidence?: number;
    aiSummary?: string;
    samplePreview?: string;
    sourceTenantId?: string | null;
    reviewedBy?: string | null;
  }): Promise<string> {
    const id = uuidv4();
    await universalExec(
      `INSERT INTO universal_media_hashes (
        id, sha256_hash, file_sha256_b64, perceptual_hash, text_normalized_hash,
        media_type, verdict, risk_category, confidence, ai_summary, sample_preview,
        source_tenant_id, reviewed_by, reviewed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        file_sha256_b64 = COALESCE(VALUES(file_sha256_b64), file_sha256_b64),
        perceptual_hash = COALESCE(VALUES(perceptual_hash), perceptual_hash),
        verdict = VALUES(verdict),
        risk_category = VALUES(risk_category),
        confidence = GREATEST(confidence, VALUES(confidence)),
        ai_summary = COALESCE(VALUES(ai_summary), ai_summary),
        reviewed_by = COALESCE(VALUES(reviewed_by), reviewed_by),
        reviewed_at = COALESCE(VALUES(reviewed_at), reviewed_at)`,
      [
        id,
        params.sha256Hash,
        params.fileSha256B64 || null,
        params.perceptualHash || null,
        params.textNormalizedHash || null,
        params.mediaType,
        params.verdict,
        params.riskCategory || 'clean',
        Math.min(100, Math.max(0, Number(params.confidence || 0))),
        params.aiSummary ? params.aiSummary.slice(0, 1000) : null,
        params.samplePreview ? params.samplePreview.slice(0, 600) : null,
        params.sourceTenantId || null,
        params.reviewedBy || null,
        params.reviewedBy ? new Date() : null,
      ]
    );
    return id;
  }

  public async createReviewTicket(params: {
    tenantId: string;
    instanceId: string;
    groupJid: string;
    groupName: string;
    communityId: string | null;
    senderJid: string;
    senderName: string;
    senderPhone: string | null;
    messageKey?: any;
    mediaType: MediaContentType;
    sha256Hash: string;
    fileSha256B64?: string | null;
    perceptualHash?: string | null;
    contentExcerpt?: string;
    mediaPreviewB64?: string | null;
    botReason: string;
    aiConfidence: number;
  }): Promise<{ id: string; ticketCode: string }> {
    const id = uuidv4();
    const ticketCode = `REV-${Math.floor(1000 + Math.random() * 8999)}${Date.now().toString(36).slice(-2).toUpperCase()}`;

    await this.upsertHashVerdict({
      sha256Hash: params.sha256Hash,
      fileSha256B64: params.fileSha256B64,
      perceptualHash: params.perceptualHash,
      mediaType: params.mediaType,
      verdict: 'PENDING_REVIEW',
      riskCategory: 'uncertain',
      confidence: params.aiConfidence,
      aiSummary: params.botReason,
      samplePreview: params.contentExcerpt || `[${params.mediaType}]`,
      sourceTenantId: params.tenantId,
    });

    await universalExec(
      `INSERT INTO universal_review_queue (
        id, ticket_code, tenant_id, instance_id, group_jid, group_name, community_id,
        sender_jid, sender_name, sender_phone, message_key_json, media_type,
        sha256_hash, perceptual_hash, content_excerpt, media_preview_b64, bot_reason, ai_confidence, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`,
      [
        id,
        ticketCode,
        params.tenantId,
        params.instanceId,
        params.groupJid,
        params.groupName,
        params.communityId,
        params.senderJid,
        params.senderName,
        params.senderPhone,
        params.messageKey ? JSON.stringify(params.messageKey) : null,
        params.mediaType,
        params.sha256Hash,
        params.perceptualHash || null,
        params.contentExcerpt ? params.contentExcerpt.slice(0, 1200) : null,
        params.mediaPreviewB64 || null,
        params.botReason,
        params.aiConfidence,
      ]
    );

    realtimeHub.emit(params.tenantId, 'review_required', {
      id,
      ticketCode,
      groupName: params.groupName,
      senderName: params.senderName,
      mediaType: params.mediaType,
      botReason: params.botReason,
    });

    await logService.record({
      tenantId: params.tenantId,
      instanceId: params.instanceId,
      category: 'review',
      severity: 'warn',
      groupJid: params.groupJid,
      groupName: params.groupName,
      targetJid: params.senderJid,
      targetName: params.senderName,
      title: `Revisão manual solicitada (${ticketCode}): ${params.mediaType}`,
      actionTaken: 'review_ticket_created',
      details: { ticketCode, sha256Hash: params.sha256Hash, reason: params.botReason },
    });

    return { id, ticketCode };
  }

  public async findTicketByCodeOrId(codeOrId: string, tenantId?: string): Promise<any | null> {
    const clean = String(codeOrId || '').trim().toUpperCase();
    const rows = tenantId
      ? await universalQuery<any>(
          `SELECT * FROM universal_review_queue WHERE (id = ? OR UPPER(ticket_code) = ?) AND tenant_id = ? LIMIT 1`,
          [codeOrId, clean, tenantId]
        )
      : await universalQuery<any>(
          `SELECT * FROM universal_review_queue WHERE id = ? OR UPPER(ticket_code) = ? LIMIT 1`,
          [codeOrId, clean]
        );
    return rows.length ? rows[0] : null;
  }

  public async resolveReviewTicket(params: {
    codeOrId: string;
    tenantId?: string;
    decision: 'APPROVED' | 'BLOCKED_MEDIA' | 'BLOCKED_AND_KICKED' | 'DISMISSED';
    decidedBy: string;
    decidedVia: 'panel' | 'whatsapp_cmd';
    notes?: string;
  }): Promise<any> {
    const ticket = await this.findTicketByCodeOrId(params.codeOrId, params.tenantId);
    if (!ticket) {
      throw new Error('Ticket de revisão não encontrado.');
    }

    await universalExec(
      `UPDATE universal_review_queue
       SET status = ?, decided_by = ?, decided_via = ?, decision_notes = ?, decided_at = NOW()
       WHERE id = ?`,
      [params.decision, params.decidedBy, params.decidedVia, params.notes || null, ticket.id]
    );

    if (ticket.sha256_hash) {
      const hashVerdict: HashVerdict =
        params.decision === 'APPROVED' || params.decision === 'DISMISSED' ? 'APPROVED' : 'BLOCKED';
      await universalExec(
        `UPDATE universal_media_hashes
         SET verdict = ?, confidence = 100, reviewed_by = ?, reviewed_at = NOW(),
             risk_category = ?
         WHERE sha256_hash = ?`,
        [
          hashVerdict,
          params.decidedBy,
          hashVerdict === 'BLOCKED' ? 'admin_blocked' : 'admin_approved',
          ticket.sha256_hash,
        ]
      );
    }

    if (params.decision === 'BLOCKED_AND_KICKED' && ticket.sender_phone) {
      await this.addUniversalListEntry({
        listType: 'BLACKLIST',
        matchType: 'PHONE',
        patternValue: ticket.sender_phone,
        reason: `Bloqueado na revisão manual (${ticket.ticket_code}): ${params.notes || ticket.bot_reason}`,
        severity: 'high',
        addedByTenantId: ticket.tenant_id,
        addedByUser: params.decidedBy,
      }).catch(() => {});
    }

    realtimeHub.emit(ticket.tenant_id, 'review_resolved', {
      id: ticket.id,
      ticketCode: ticket.ticket_code,
      decision: params.decision,
    });

    await logService.record({
      tenantId: ticket.tenant_id,
      category: 'review',
      severity: 'action',
      groupJid: ticket.group_jid,
      groupName: ticket.group_name,
      actorName: params.decidedBy,
      targetJid: ticket.sender_jid,
      targetName: ticket.sender_name,
      title: `Revisão ${ticket.ticket_code} decidida como ${params.decision} (${params.decidedVia})`,
      actionTaken: `review_${params.decision.toLowerCase()}`,
    });

    return { ...ticket, status: params.decision };
  }

  public async listUniversalLists(listType?: 'BLACKLIST' | 'WHITELIST'): Promise<any[]> {
    if (listType) {
      return universalQuery<any>(
        `SELECT * FROM universal_list_entries WHERE list_type = ? ORDER BY created_at DESC LIMIT 500`,
        [listType]
      );
    }
    return universalQuery<any>(`SELECT * FROM universal_list_entries ORDER BY created_at DESC LIMIT 500`);
  }

  public async addUniversalListEntry(params: {
    listType: 'BLACKLIST' | 'WHITELIST';
    matchType: 'PHONE' | 'DDI' | 'DOMAIN' | 'REGEX' | 'KEYWORD';
    patternValue: string;
    reason?: string;
    severity?: 'low' | 'medium' | 'high' | 'critical';
    addedByTenantId?: string | null;
    addedByUser?: string | null;
  }): Promise<string> {
    const cleanPattern =
      params.matchType === 'PHONE' || params.matchType === 'DDI'
        ? params.patternValue.replace(/\D/g, '')
        : params.patternValue.trim().toLowerCase();
    if (!cleanPattern) {
      throw new Error('Padrão inválido para regra universal.');
    }
    const id = uuidv4();
    await universalExec(
      `INSERT INTO universal_list_entries (
        id, list_type, match_type, pattern_value, reason, severity, added_by_tenant_id, added_by_user, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, TRUE)
      ON DUPLICATE KEY UPDATE
        reason = COALESCE(VALUES(reason), reason),
        severity = VALUES(severity),
        is_active = TRUE`,
      [
        id,
        params.listType,
        params.matchType,
        cleanPattern,
        params.reason || null,
        params.severity || 'medium',
        params.addedByTenantId || null,
        params.addedByUser || null,
      ]
    );
    return id;
  }

  public async checkUniversalPhoneOrDdi(digits: string): Promise<{
    blocked: boolean;
    whitelisted: boolean;
    reason?: string;
    entryId?: string;
  }> {
    if (!digits) return { blocked: false, whitelisted: false };
    const entries = await universalQuery<any>(
      `SELECT * FROM universal_list_entries
       WHERE is_active = TRUE AND match_type IN ('PHONE', 'DDI')
         AND (expires_at IS NULL OR expires_at > NOW())`
    ).catch(() => []);

    for (const row of entries) {
      if (row.list_type !== 'WHITELIST' || row.match_type !== 'PHONE') continue;
      const p = String(row.pattern_value || '').replace(/\D/g, '');
      if (p && (digits === p || digits.endsWith(p) || p.endsWith(digits))) {
        return { blocked: false, whitelisted: true, entryId: row.id };
      }
    }

    for (const row of entries) {
      if (row.list_type !== 'BLACKLIST') continue;
      const p = String(row.pattern_value || '').replace(/\D/g, '');
      if (!p) continue;
      const matched =
        row.match_type === 'PHONE'
          ? digits === p || (digits.length >= 8 && p.length >= 8 && (digits.endsWith(p) || p.endsWith(digits)))
          : digits.startsWith(p);
      if (matched) {
        await universalExec(`UPDATE universal_list_entries SET hit_count = hit_count + 1 WHERE id = ?`, [row.id]).catch(
          () => {}
        );
        return {
          blocked: true,
          whitelisted: false,
          reason: row.reason || `Bloqueado pela Lista Negra Universal (${row.match_type}: ${p})`,
          entryId: row.id,
        };
      }
    }

    return { blocked: false, whitelisted: false };
  }

  public async checkUniversalTextOrDomain(text: string): Promise<{
    blocked: boolean;
    whitelisted: boolean;
    reason?: string;
  }> {
    const clean = (text || '').trim().toLowerCase();
    if (!clean) return { blocked: false, whitelisted: false };

    const entries = await universalQuery<any>(
      `SELECT * FROM universal_list_entries
       WHERE is_active = TRUE AND match_type IN ('DOMAIN', 'KEYWORD', 'REGEX')
         AND (expires_at IS NULL OR expires_at > NOW())`
    ).catch(() => []);

    for (const row of entries) {
      if (row.list_type !== 'WHITELIST') continue;
      const p = String(row.pattern_value || '').trim().toLowerCase();
      if (p && clean.includes(p)) {
        return { blocked: false, whitelisted: true };
      }
    }

    for (const row of entries) {
      if (row.list_type !== 'BLACKLIST') continue;
      const p = String(row.pattern_value || '').trim();
      if (!p) continue;
      let hit = false;
      if (row.match_type === 'REGEX') {
        try {
          hit = new RegExp(p, 'i').test(text);
        } catch {}
      } else {
        hit = clean.includes(p.toLowerCase());
      }
      if (hit) {
        await universalExec(`UPDATE universal_list_entries SET hit_count = hit_count + 1 WHERE id = ?`, [row.id]).catch(
          () => {}
        );
        return {
          blocked: true,
          whitelisted: false,
          reason: row.reason || `Conteúdo bloqueado pela base universal (${row.match_type})`,
        };
      }
    }

    return { blocked: false, whitelisted: false };
  }

  public async getStats(tenantId?: string | null): Promise<{
    totalHashes: number;
    approvedHashes: number;
    blockedHashes: number;
    pendingReviews: number;
    totalCacheHits: number;
    tokensSaved: number;
    universalBlacklistCount: number;
    universalWhitelistCount: number;
  }> {
    const [hashStats, reviewStats, listStats] = await Promise.all([
      universalQuery<any>(
        `SELECT COUNT(*) AS total,
                SUM(verdict = 'APPROVED') AS approved,
                SUM(verdict = 'BLOCKED') AS blocked,
                COALESCE(SUM(hit_count), 0) AS hits,
                COALESCE(SUM(tokens_saved_estimate), 0) AS tokens_saved
         FROM universal_media_hashes`
      ).catch(() => [{}]),
      tenantId
        ? universalQuery<any>(
            `SELECT COUNT(*) AS pending FROM universal_review_queue WHERE tenant_id = ? AND status = 'PENDING'`,
            [tenantId]
          ).catch(() => [{}])
        : universalQuery<any>(
            `SELECT COUNT(*) AS pending FROM universal_review_queue WHERE status = 'PENDING'`
          ).catch(() => [{}]),
      universalQuery<any>(
        `SELECT SUM(list_type = 'BLACKLIST' AND is_active = TRUE) AS bl,
                SUM(list_type = 'WHITELIST' AND is_active = TRUE) AS wl
         FROM universal_list_entries`
      ).catch(() => [{}]),
    ]);

    const h = hashStats[0] || {};
    const r = reviewStats[0] || {};
    const l = listStats[0] || {};
    return {
      totalHashes: Number(h.total || 0),
      approvedHashes: Number(h.approved || 0),
      blockedHashes: Number(h.blocked || 0),
      pendingReviews: Number(r.pending || 0),
      totalCacheHits: Number(h.hits || 0),
      tokensSaved: Number(h.tokens_saved || 0),
      universalBlacklistCount: Number(l.bl || 0),
      universalWhitelistCount: Number(l.wl || 0),
    };
  }
}

export const universalHashService = new UniversalHashService();
