import crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { BaseRepository } from './baseRepository.js';

export interface GroupReportRecord {
  id: string;
  ticketCode: string;
  tenantId: string;
  groupJid: string;
  groupName: string | null;
  reporterJid: string;
  reporterName: string | null;
  reportedJid: string | null;
  reportedName: string | null;
  reason: string;
  messageExcerpt: string | null;
  status: 'OPEN' | 'RESOLVED' | 'DISMISSED';
  resolvedBy: string | null;
  resolutionNote: string | null;
  resolvedAt: string | null;
  createdAt: string | null;
}

function mapReportRow(r: any): GroupReportRecord {
  return {
    id: String(r.id),
    ticketCode: String(r.ticket_code),
    tenantId: String(r.tenant_id),
    groupJid: String(r.group_jid),
    groupName: r.group_name || null,
    reporterJid: String(r.reporter_jid),
    reporterName: r.reporter_name || null,
    reportedJid: r.reported_jid || null,
    reportedName: r.reported_name || null,
    reason: String(r.reason || ''),
    messageExcerpt: r.message_excerpt || null,
    status: (r.status || 'OPEN') as 'OPEN' | 'RESOLVED' | 'DISMISSED',
    resolvedBy: r.resolved_by || null,
    resolutionNote: r.resolution_note || null,
    resolvedAt: r.resolved_at || null,
    createdAt: r.created_at || null,
  };
}

export class ReportsRepository extends BaseRepository {
  public async createReport(params: {
    tenantId: string;
    groupJid: string;
    groupName?: string | null;
    reporterJid: string;
    reporterName?: string | null;
    reportedJid?: string | null;
    reportedName?: string | null;
    reason: string;
    messageExcerpt?: string | null;
  }): Promise<GroupReportRecord> {
    const id = uuidv4();
    const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    const ticketCode = `REP-${suffix}`;

    await this.run(
      `INSERT INTO group_reports (
        id, ticket_code, tenant_id, group_jid, group_name,
        reporter_jid, reporter_name, reported_jid, reported_name,
        reason, message_excerpt, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN')`,
      [
        id,
        ticketCode,
        params.tenantId,
        params.groupJid,
        params.groupName || null,
        params.reporterJid,
        params.reporterName || null,
        params.reportedJid || null,
        params.reportedName || null,
        params.reason.slice(0, 1000),
        params.messageExcerpt ? params.messageExcerpt.slice(0, 1000) : null,
      ]
    );

    return {
      id,
      ticketCode,
      tenantId: params.tenantId,
      groupJid: params.groupJid,
      groupName: params.groupName || null,
      reporterJid: params.reporterJid,
      reporterName: params.reporterName || null,
      reportedJid: params.reportedJid || null,
      reportedName: params.reportedName || null,
      reason: params.reason.slice(0, 1000),
      messageExcerpt: params.messageExcerpt ? params.messageExcerpt.slice(0, 1000) : null,
      status: 'OPEN',
      resolvedBy: null,
      resolutionNote: null,
      resolvedAt: null,
      createdAt: this.nowUtc(),
    };
  }

  public async listReports(params: {
    tenantId: string;
    groupJid?: string;
    status?: 'OPEN' | 'RESOLVED' | 'DISMISSED' | 'ALL';
    limit?: number;
  }): Promise<GroupReportRecord[]> {
    const where: string[] = ['tenant_id = ?'];
    const args: any[] = [params.tenantId];
    if (params.groupJid) {
      where.push('group_jid = ?');
      args.push(params.groupJid);
    }
    if (params.status && params.status !== 'ALL') {
      where.push('status = ?');
      args.push(params.status);
    }
    const limit = Math.max(1, Math.min(200, Number(params.limit || 50)));
    args.push(limit);

    const rows = await this.findAll<any>(
      `SELECT * FROM group_reports WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT ?`,
      args
    );
    return rows.map(mapReportRow);
  }

  public async findByCodeOrId(tenantId: string, codeOrId: string): Promise<GroupReportRecord | null> {
    const clean = String(codeOrId || '').trim();
    const row = await this.findOne<any>(
      `SELECT * FROM group_reports WHERE tenant_id = ? AND (UPPER(ticket_code) = ? OR id = ?) LIMIT 1`,
      [tenantId, clean.toUpperCase(), clean]
    );
    return row ? mapReportRow(row) : null;
  }

  public async resolveReport(params: {
    tenantId: string;
    codeOrId: string;
    status: 'RESOLVED' | 'DISMISSED';
    resolvedBy: string;
    resolutionNote?: string | null;
  }): Promise<GroupReportRecord | null> {
    const found = await this.findByCodeOrId(params.tenantId, params.codeOrId);
    if (!found) return null;

    const now = this.nowUtc();
    await this.run(
      `UPDATE group_reports
       SET status = ?, resolved_by = ?, resolution_note = ?, resolved_at = ?
       WHERE id = ? AND tenant_id = ?`,
      [
        params.status,
        params.resolvedBy.slice(0, 180),
        params.resolutionNote ? params.resolutionNote.slice(0, 600) : null,
        now,
        found.id,
        params.tenantId,
      ]
    );

    return {
      ...found,
      status: params.status,
      resolvedBy: params.resolvedBy,
      resolutionNote: params.resolutionNote || null,
      resolvedAt: now,
    };
  }

  public async getMemberTrustScore(tenantId: string, groupJid: string, memberJid: string): Promise<number> {
    const row = await this.findOne<{ trust_score: number }>(
      `SELECT trust_score FROM community_members
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ? LIMIT 1`,
      [tenantId, groupJid, memberJid]
    ).catch(() => null);
    if (!row || row.trust_score === undefined || row.trust_score === null) return 60;
    return Math.max(0, Math.min(100, Number(row.trust_score)));
  }

  public async adjustMemberTrustScore(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    delta: number
  ): Promise<number> {
    const current = await this.getMemberTrustScore(tenantId, groupJid, memberJid);
    const next = Math.max(0, Math.min(100, Math.round(current + delta)));
    await this.run(
      `UPDATE community_members SET trust_score = ?
       WHERE tenant_id = ? AND group_jid = ? AND member_jid = ?`,
      [next, tenantId, groupJid, memberJid]
    ).catch(() => {});
    return next;
  }
}

export const reportsRepository = new ReportsRepository();
