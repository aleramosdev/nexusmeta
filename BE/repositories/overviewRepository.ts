import { BaseRepository } from './baseRepository.js';

export class OverviewRepository extends BaseRepository {
  public async getTenantMetrics(tenantId: string, userId: string): Promise<{
    presentationCounts: Array<{ presentation_status: string; cnt: number }>;
    pendingPresentationsPreview: any[];
    blacklistCounts: Array<{ entry_type: string; cnt: number }>;
    commandsSummary: { total: number; enabled_count: number; custom_count: number };
    credentialsByProvider: Array<{ provider: string; cnt: number }>;
    scheduledMessages: any[];
    workflows: any[];
    workflowErrors7d: number;
    outboundWebhooks: { total: number; active_count: number; total_failures: number };
    inboundWebhooks: { total: number; active_count: number; total_hits: number };
    apiKeysCount: number;
    oauthClientsCount: number;
    activeSessionsCount: number;
    paymentsSummary: { total_count: number; total_approved_brl: number; last_paid_at: string | null };
  }> {
    const [
      presentationCounts,
      pendingPresentationsPreview,
      blacklistCounts,
      commandsRows,
      credentialsByProvider,
      scheduledMessages,
      workflows,
      wfErrorRows,
      outboundRows,
      inboundRows,
      apiKeysCount,
      oauthClientsCount,
      activeSessionsCount,
      paymentRows,
    ] = await Promise.all([
      this.findAll<any>(
        `SELECT presentation_status, COUNT(*) AS cnt
         FROM community_members
         WHERE tenant_id = ?
         GROUP BY presentation_status`,
        [tenantId]
      ),
      this.findAll<any>(
        `SELECT cm.id, cm.member_name, cm.member_phone, cm.group_jid, cm.deadline_at,
                wg.id AS group_id, wg.name AS group_name
         FROM community_members cm
         LEFT JOIN whatsapp_groups wg ON wg.tenant_id = cm.tenant_id AND wg.group_jid = cm.group_jid
         WHERE cm.tenant_id = ? AND cm.presentation_status = 'PENDING'
         ORDER BY COALESCE(cm.deadline_at, '9999-12-31') ASC
         LIMIT 6`,
        [tenantId]
      ),
      this.findAll<any>(
        `SELECT entry_type, COUNT(*) AS cnt
         FROM blacklist_entries
         WHERE tenant_id = ?
         GROUP BY entry_type`,
        [tenantId]
      ),
      this.findOne<any>(
        `SELECT COUNT(*) AS total,
                COALESCE(SUM(CASE WHEN is_enabled = TRUE THEN 1 ELSE 0 END), 0) AS enabled_count,
                COALESCE(SUM(CASE WHEN is_system = FALSE THEN 1 ELSE 0 END), 0) AS custom_count
         FROM tenant_commands
         WHERE tenant_id = ?`,
        [tenantId]
      ),
      this.findAll<any>(
        `SELECT provider, COUNT(*) AS cnt
         FROM tenant_api_credentials
         WHERE tenant_id = ? AND is_active = TRUE
         GROUP BY provider`,
        [tenantId]
      ),
      this.findAll<any>(
        `SELECT sm.id, sm.group_jid, sm.title, sm.message_type, sm.schedule_time, sm.is_active, sm.last_sent_at,
                wg.id AS group_id, wg.name AS group_name
         FROM scheduled_messages sm
         LEFT JOIN whatsapp_groups wg ON wg.tenant_id = sm.tenant_id AND wg.group_jid = sm.group_jid
         WHERE sm.tenant_id = ?
         ORDER BY sm.is_active DESC, sm.schedule_time ASC
         LIMIT 12`,
        [tenantId]
      ),
      this.findAll<any>(
        `SELECT id, name, trigger_type, is_active, execution_count, last_executed_at
         FROM automation_workflows
         WHERE tenant_id = ?
         ORDER BY is_active DESC, updated_at DESC
         LIMIT 12`,
        [tenantId]
      ),
      this.countRows(
        `SELECT COUNT(*) AS cnt
         FROM automation_executions
         WHERE tenant_id = ? AND status = 'error' AND started_at >= ?`,
        [tenantId, this.addDaysUtc(-7)]
      ),
      this.findOne<any>(
        `SELECT COUNT(*) AS total,
                COALESCE(SUM(CASE WHEN is_active = TRUE THEN 1 ELSE 0 END), 0) AS active_count,
                COALESCE(SUM(failure_count), 0) AS total_failures
         FROM webhooks
         WHERE tenant_id = ?`,
        [tenantId]
      ),
      this.findOne<any>(
        `SELECT COUNT(*) AS total,
                COALESCE(SUM(CASE WHEN is_active = TRUE THEN 1 ELSE 0 END), 0) AS active_count,
                COALESCE(SUM(hit_count), 0) AS total_hits
         FROM inbound_webhooks
         WHERE tenant_id = ?`,
        [tenantId]
      ),
      this.countRows(`SELECT COUNT(*) AS cnt FROM api_keys WHERE tenant_id = ? AND is_active = TRUE`, [tenantId]),
      this.countRows(`SELECT COUNT(*) AS cnt FROM oauth_clients WHERE tenant_id = ? AND is_active = TRUE`, [tenantId]),
      this.countRows(
        `SELECT COUNT(*) AS cnt FROM jwt_refresh_tokens WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?`,
        [userId, this.nowUtc()]
      ),
      this.findOne<any>(
        `SELECT COUNT(*) AS total_count,
                COALESCE(SUM(CASE WHEN status = 'approved' THEN amount ELSE 0 END), 0) AS total_approved_brl,
                MAX(paid_at) AS last_paid_at
         FROM payments
         WHERE tenant_id = ?`,
        [tenantId]
      ),
    ]);

    return {
      presentationCounts,
      pendingPresentationsPreview,
      blacklistCounts,
      commandsSummary: {
        total: Number(commandsRows?.total || 0),
        enabled_count: Number(commandsRows?.enabled_count || 0),
        custom_count: Number(commandsRows?.custom_count || 0),
      },
      credentialsByProvider,
      scheduledMessages,
      workflows,
      workflowErrors7d: wfErrorRows,
      outboundWebhooks: {
        total: Number(outboundRows?.total || 0),
        active_count: Number(outboundRows?.active_count || 0),
        total_failures: Number(outboundRows?.total_failures || 0),
      },
      inboundWebhooks: {
        total: Number(inboundRows?.total || 0),
        active_count: Number(inboundRows?.active_count || 0),
        total_hits: Number(inboundRows?.total_hits || 0),
      },
      apiKeysCount,
      oauthClientsCount,
      activeSessionsCount,
      paymentsSummary: {
        total_count: Number(paymentRows?.total_count || 0),
        total_approved_brl: Number(paymentRows?.total_approved_brl || 0),
        last_paid_at: paymentRows?.last_paid_at ? new Date(paymentRows.last_paid_at).toISOString() : null,
      },
    };
  }
}

export const overviewRepository = new OverviewRepository();
