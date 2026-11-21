import { type GroupReportRecord, reportsRepository } from '../../repositories/reportsRepository.js';
import { logService } from '../audit/logService.js';
import { formatMentionTag, type GroupRecord, notifyCommunityStaff } from './groupHelper.js';

class ReportsService {
  public async submitReport(params: {
    tenantId: string;
    instanceId: string;
    sock: any;
    group: GroupRecord;
    globalAdminGroupJid?: string | null;
    reporterJid: string;
    reporterName: string;
    reportedJid?: string | null;
    reportedName?: string | null;
    reason: string;
    messageExcerpt?: string | null;
  }): Promise<GroupReportRecord> {
    const report = await reportsRepository.createReport({
      tenantId: params.tenantId,
      groupJid: params.group.groupJid,
      groupName: params.group.name,
      reporterJid: params.reporterJid,
      reporterName: params.reporterName,
      reportedJid: params.reportedJid || null,
      reportedName: params.reportedName || null,
      reason: params.reason || 'Denúncia sem motivo detalhado',
      messageExcerpt: params.messageExcerpt || null,
    });

    const reportedLine = params.reportedJid
      ? `• Denunciado: ${params.reportedName || formatMentionTag(params.reportedJid)}`
      : '';
    const excerptLine = params.messageExcerpt ? `• Trecho: "${params.messageExcerpt.slice(0, 220)}"` : '';

    await notifyCommunityStaff({
      tenantId: params.tenantId,
      instanceId: params.instanceId,
      sock: params.sock,
      group: params.group,
      globalAdminGroupJid: params.globalAdminGroupJid,
      text: [
        `🚨 *NOVA DENÚNCIA — ${report.ticketCode}*`,
        `• Grupo: *${params.group.name}*`,
        `• Denunciante: ${params.reporterName}`,
        reportedLine,
        `• Motivo: ${report.reason}`,
        excerptLine,
        `\n_Use \`!resolver ${report.ticketCode}\` no grupo ou gerencie no Mini-App Admin._`,
      ]
        .filter(Boolean)
        .join('\n'),
    }).catch(() => {});

    await logService
      .record({
        tenantId: params.tenantId,
        instanceId: params.instanceId,
        category: 'moderation',
        severity: 'warn',
        groupJid: params.group.groupJid,
        groupName: params.group.name,
        actorJid: params.reporterJid,
        actorName: params.reporterName,
        targetJid: params.reportedJid || null,
        targetName: params.reportedName || null,
        title: `Denúncia ${report.ticketCode} registrada em "${params.group.name}"`,
        actionTaken: 'report_created',
        details: { ticketCode: report.ticketCode, reason: report.reason },
      })
      .catch(() => {});

    return report;
  }

  public async listReports(params: {
    tenantId: string;
    groupJid?: string;
    status?: 'OPEN' | 'RESOLVED' | 'DISMISSED' | 'ALL';
    limit?: number;
  }): Promise<GroupReportRecord[]> {
    return await reportsRepository.listReports(params);
  }

  public async resolveReport(params: {
    tenantId: string;
    codeOrId: string;
    status: 'RESOLVED' | 'DISMISSED';
    resolvedBy: string;
    resolutionNote?: string | null;
  }): Promise<GroupReportRecord | null> {
    return await reportsRepository.resolveReport(params);
  }
}

export const reportsService = new ReportsService();
