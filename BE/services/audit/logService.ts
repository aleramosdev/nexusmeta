import { v4 as uuidv4 } from 'uuid';
import { auditRepository } from '../../repositories/auditRepository.js';
import type { AuditLogInput, LogCategory, LogSeverity } from '../../types/index.js';
import { realtimeHub } from './realtimeHub.js';
import { webhookDispatcher } from './webhookDispatcher.js';

class LogService {
  private lastRecentLog = new Map<string, number>();

  public async record(input: AuditLogInput, options?: { dedupeSeconds?: number; dispatchWebhook?: boolean }): Promise<string | null> {
    try {
      if (options?.dedupeSeconds) {
        const key = `${input.tenantId || 'global'}:${input.category}:${input.title}:${input.groupJid || ''}`;
        const now = Date.now();
        const prev = this.lastRecentLog.get(key) || 0;
        if (now - prev < options.dedupeSeconds * 1000) {
          return null;
        }
        this.lastRecentLog.set(key, now);
      }

      const id = uuidv4();
      const createdAt = new Date().toISOString();
      const detailsJson = input.details ? JSON.stringify(input.details) : null;

      await auditRepository.insertAuditLog({
        id,
        tenantId: input.tenantId ?? null,
        instanceId: input.instanceId ?? null,
        category: input.category,
        severity: input.severity,
        groupJid: input.groupJid ?? null,
        groupName: input.groupName ?? null,
        actorJid: input.actorJid ?? null,
        actorName: input.actorName ?? null,
        targetJid: input.targetJid ?? null,
        targetName: input.targetName ?? null,
        title: input.title.slice(0, 250),
        actionTaken: input.actionTaken ?? null,
        detailsJson,
      });

      const emitted = {
        id,
        tenantId: input.tenantId ?? null,
        instanceId: input.instanceId ?? null,
        category: input.category,
        severity: input.severity,
        groupJid: input.groupJid ?? null,
        groupName: input.groupName ?? null,
        actorJid: input.actorJid ?? null,
        actorName: input.actorName ?? null,
        targetJid: input.targetJid ?? null,
        targetName: input.targetName ?? null,
        title: input.title,
        actionTaken: input.actionTaken ?? null,
        details: input.details ?? null,
        createdAt,
      };

      realtimeHub.emit(input.tenantId ?? null, 'audit_log', emitted);

      if (options?.dispatchWebhook!== false && input.tenantId) {
        webhookDispatcher.dispatch(input.tenantId, `log.${input.category}`, emitted).catch(() => {});
      }

      return id;
    } catch (err: any) {
      console.error('[LogService] Erro ao registrar log:', err?.message || err);
      return null;
    }
  }

  public async list(filters: {
    tenantId?: string | null;
    category?: LogCategory | string;
    severity?: LogSeverity | string;
    groupJid?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ logs: any[]; total: number }> {
    const { rows, total } = await auditRepository.queryAuditLogs(filters);

    const logs = rows.map((r) => ({
      id: r.id,
      tenantId: r.tenant_id,
      instanceId: r.instance_id,
      category: r.category,
      severity: r.severity,
      groupJid: r.group_jid,
      groupName: r.group_name,
      actorJid: r.actor_jid,
      actorName: r.actor_name,
      targetJid: r.target_jid,
      targetName: r.target_name,
      title: r.title,
      actionTaken: r.action_taken,
      details: safeJsonParse(r.details_json),
      createdAt: r.created_at,
    }));

    return { logs, total };
  }
}

function safeJsonParse(raw: string | null): any {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

export const logService = new LogService();
