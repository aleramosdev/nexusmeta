import type { UnitOfWorkClient } from '../../BD/ports/DatabaseAdapter.js';
import { BaseRepository } from './baseRepository.js';

export class AuditRepository extends BaseRepository {
  // === Audit Logs ===
  public async insertAuditLog(params: {
    id: string;
    tenantId: string | null;
    instanceId: string | null;
    category: string;
    severity: string;
    groupJid: string | null;
    groupName: string | null;
    actorJid: string | null;
    actorName: string | null;
    targetJid: string | null;
    targetName: string | null;
    title: string;
    actionTaken: string | null;
    detailsJson: string | null;
  }, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(
      `INSERT INTO audit_logs (
        id, tenant_id, instance_id, category, severity,
        group_jid, group_name, actor_jid, actor_name,
        target_jid, target_name, title, action_taken, details_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        params.id,
        params.tenantId,
        params.instanceId,
        params.category,
        params.severity,
        params.groupJid,
        params.groupName,
        params.actorJid,
        params.actorName,
        params.targetJid,
        params.targetName,
        params.title,
        params.actionTaken,
        params.detailsJson,
      ],
      tx
    );
  }

  public async queryAuditLogs(filters: {
    tenantId?: string | null;
    category?: string;
    severity?: string;
    groupJid?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ rows: any[]; total: number }> {
    const where: string[] = [];
    const params: any[] = [];

    if (filters.tenantId) {
      where.push('tenant_id = ?');
      params.push(filters.tenantId);
    }
    if (filters.category && filters.category !== 'all') {
      where.push('category = ?');
      params.push(filters.category);
    }
    if (filters.severity && filters.severity !== 'all') {
      where.push('severity = ?');
      params.push(filters.severity);
    }
    if (filters.groupJid && filters.groupJid !== 'all') {
      where.push('group_jid = ?');
      params.push(filters.groupJid);
    }
    if (filters.search && filters.search.trim()) {
      const q = `%${filters.search.trim()}%`;
      where.push(
        '(title LIKE ? OR action_taken LIKE ? OR group_name LIKE ? OR actor_name LIKE ? OR target_name LIKE ? OR target_jid LIKE ? OR details_json LIKE ?)'
      );
      params.push(q, q, q, q, q, q, q);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const limit = Math.min(Math.max(Number(filters.limit || 80), 1), 300);
    const offset = Math.max(Number(filters.offset || 0), 0);

    const total = await this.countRows(`SELECT COUNT(*) AS cnt FROM audit_logs ${whereClause}`, params);
    const rows = await this.findAll<any>(
      `SELECT * FROM audit_logs ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    return { rows, total };
  }

  public async findTenantHealthAlertConfig(tenantId: string): Promise<{
    alert_whatsapp_phone: string | null;
    alerts_enabled: number | boolean;
    name: string;
  } | null> {
    return await this.findOne(
      `SELECT alert_whatsapp_phone, alerts_enabled, name FROM tenants WHERE id = ? LIMIT 1`,
      [tenantId]
    );
  }

  // === Webhooks Outbound ===
  public async listActiveWebhooks(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(`SELECT * FROM webhooks WHERE tenant_id = ? AND is_active = 1`, [tenantId]);
  }

  public async listWebhooks(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(`SELECT * FROM webhooks WHERE tenant_id = ? ORDER BY created_at DESC`, [tenantId]);
  }

  public async findWebhookById(id: string, tenantId: string): Promise<any | null> {
    return await this.findOne<any>(`SELECT * FROM webhooks WHERE id = ? AND tenant_id = ? LIMIT 1`, [id, tenantId]);
  }

  public async createWebhook(params: {
    id: string;
    tenantId: string;
    name: string;
    url: string;
    secret: string | null;
    headersJson: string;
    eventsJson: string;
    retryCount: number;
  }): Promise<void> {
    await this.run(
      `INSERT INTO webhooks (id, tenant_id, name, url, secret, headers_json, events_json, retry_count, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        params.id,
        params.tenantId,
        params.name,
        params.url,
        params.secret,
        params.headersJson,
        params.eventsJson,
        params.retryCount,
      ]
    );
  }

  public async updateWebhook(params: {
    id: string;
    tenantId: string;
    name: string;
    url: string;
    secret: string | null;
    headersJson: string;
    eventsJson: string;
    retryCount: number;
    isActive: boolean;
  }): Promise<void> {
    await this.run(
      `UPDATE webhooks
       SET name = ?, url = ?, secret = ?, headers_json = ?, events_json = ?, retry_count = ?, is_active = ?
       WHERE id = ? AND tenant_id = ?`,
      [
        params.name,
        params.url,
        params.secret,
        params.headersJson,
        params.eventsJson,
        params.retryCount,
        params.isActive ? 1 : 0,
        params.id,
        params.tenantId,
      ]
    );
  }

  public async deleteWebhook(id: string, tenantId: string): Promise<void> {
    await this.run(`DELETE FROM webhooks WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
  }

  public async insertWebhookDelivery(params: {
    id: string;
    webhookId: string;
    tenantId: string;
    eventName: string;
    payloadJson: string;
    statusCode: number | null;
    responseBody: string | null;
    durationMs: number;
    attempt: number;
    success: boolean;
    errorMessage: string | null;
  }): Promise<void> {
    await this.run(
      `INSERT INTO webhook_deliveries (
        id, webhook_id, tenant_id, event_name, payload_json, status_code, response_body, duration_ms, attempt, success, error_message
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        params.id,
        params.webhookId,
        params.tenantId,
        params.eventName,
        params.payloadJson,
        params.statusCode,
        params.responseBody,
        params.durationMs,
        params.attempt,
        params.success ? 1 : 0,
        params.errorMessage,
      ]
    );
  }

  public async updateWebhookDeliveryStats(webhookId: string, statusCode: number | null, succeeded: boolean): Promise<void> {
    await this.run(
      `UPDATE webhooks
       SET last_status_code = ?,
           last_delivery_at = ?,
           failure_count = CASE WHEN ? = 1 THEN 0 ELSE COALESCE(failure_count, 0) + 1 END
       WHERE id = ?`,
      [statusCode, this.nowUtc(), succeeded ? 1 : 0, webhookId]
    );
  }

  public async listWebhookDeliveries(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT d.*, w.name AS webhook_name, w.url AS webhook_url
       FROM webhook_deliveries d
       LEFT JOIN webhooks w ON w.id = d.webhook_id
       WHERE d.tenant_id = ?
       ORDER BY d.created_at DESC
       LIMIT 100`,
      [tenantId]
    );
  }

  public async findWebhookDeliveryById(id: string, tenantId: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT * FROM webhook_deliveries WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [id, tenantId]
    );
  }

  // === Inbound Webhooks & API Keys ===
  public async findActiveInboundByEndpointKey(endpointKey: string): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT * FROM inbound_webhooks WHERE endpoint_key = ? AND is_active = 1 LIMIT 1`,
      [endpointKey]
    );
  }

  public async touchInboundHit(id: string): Promise<void> {
    await this.run(`UPDATE inbound_webhooks SET hit_count = hit_count + 1, last_hit_at = ? WHERE id = ?`, [
      this.nowUtc(),
      id,
    ]);
  }

  public async listInboundWebhooks(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(`SELECT * FROM inbound_webhooks WHERE tenant_id = ? ORDER BY created_at DESC`, [tenantId]);
  }

  public async createInboundWebhook(params: {
    id: string;
    tenantId: string;
    name: string;
    endpointKey: string;
    secretHash: string;
    targetAction: string;
    targetWorkflowId: string | null;
    targetGroupJid: string | null;
  }): Promise<void> {
    await this.run(
      `INSERT INTO inbound_webhooks (
        id, tenant_id, name, endpoint_key, secret_hash, target_action, target_workflow_id, target_group_jid, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        params.id,
        params.tenantId,
        params.name,
        params.endpointKey,
        params.secretHash,
        params.targetAction,
        params.targetWorkflowId,
        params.targetGroupJid,
      ]
    );
  }

  public async deleteInboundWebhook(id: string, tenantId: string): Promise<void> {
    await this.run(`DELETE FROM inbound_webhooks WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
  }

  public async listApiKeys(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT id, name, key_prefix, is_active, last_used_at, created_at FROM api_keys WHERE tenant_id = ? ORDER BY created_at DESC`,
      [tenantId]
    );
  }

  public async createApiKey(params: {
    id: string;
    tenantId: string;
    name: string;
    keyHash: string;
    keyPrefix: string;
  }): Promise<void> {
    await this.run(
      `INSERT INTO api_keys (id, tenant_id, name, key_hash, key_prefix, is_active) VALUES (?, ?, ?, ?, ?, 1)`,
      [params.id, params.tenantId, params.name, params.keyHash, params.keyPrefix]
    );
  }

  public async deleteApiKey(id: string, tenantId: string): Promise<void> {
    await this.run(`DELETE FROM api_keys WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
  }
}

export const auditRepository = new AuditRepository();
