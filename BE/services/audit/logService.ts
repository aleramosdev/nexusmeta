import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../../BD/connection.js';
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

      await exec(
        `INSERT INTO audit_logs (
          id, tenant_id, instance_id, category, severity,
          group_jid, group_name, actor_jid, actor_name,
          target_jid, target_name, title, action_taken, details_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.tenantId ?? null,
          input.instanceId ?? null,
          input.category,
          input.severity,
          input.groupJid ?? null,
          input.groupName ?? null,
          input.actorJid ?? null,
          input.actorName ?? null,
          input.targetJid ?? null,
          input.targetName ?? null,
          input.title.slice(0, 250),
          input.actionTaken ?? null,
          detailsJson,
        ]
      );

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
    const where: string[] = [];
    const params: any[] = [];

    if (filters.tenantId) {
      where.push('tenant_id = ?');
      params.push(filters.tenantId);
    }
    if (filters.category && filters.category!== 'all') {
      where.push('category = ?');
      params.push(filters.category);
    }
    if (filters.severity && filters.severity!== 'all') {
      where.push('severity = ?');
      params.push(filters.severity);
    }
    if (filters.groupJid && filters.groupJid!== 'all') {
      where.push('group_jid = ?');
      params.push(filters.groupJid);
    }
    if (filters.search && filters.search.trim()) {
      const q = `%${filters.search.trim()}%`;
      where.push('(title LIKE ? OR action_taken LIKE ? OR group_name LIKE ? OR actor_name LIKE ? OR target_name LIKE ? OR target_jid LIKE ? OR details_json LIKE ?)');
      params.push(q, q, q, q, q, q, q);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const limit = Math.min(Math.max(Number(filters.limit || 80), 1), 300);
    const offset = Math.max(Number(filters.offset || 0), 0);

    const countRows = await query<any>(`SELECT COUNT(*) AS cnt FROM audit_logs ${whereClause}`, params);
    const total = Number(countRows[0]?.cnt || 0);

    const rows = await query<any>(
      `SELECT * FROM audit_logs ${whereClause} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params
    );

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
