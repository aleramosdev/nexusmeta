import type { UnitOfWorkClient } from '../../BD/ports/DatabaseAdapter.js';
import { BaseRepository } from './baseRepository.js';

export class InstancesRepository extends BaseRepository {
  public async countByTenant(tenantId: string): Promise<number> {
    return await this.countRows(`SELECT COUNT(*) AS cnt FROM whatsapp_instances WHERE tenant_id = ?`, [tenantId]);
  }

  public async listByTenant(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT * FROM whatsapp_instances WHERE tenant_id = ? ORDER BY created_at ASC`,
      [tenantId]
    );
  }

  public async findIdForTenant(id: string, tenantId: string): Promise<{ id: string; name?: string } | null> {
    return await this.findOne<{ id: string; name?: string }>(
      `SELECT id, name FROM whatsapp_instances WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [id, tenantId]
    );
  }

  public async setAllWorkersForTenant(tenantId: string, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(`UPDATE whatsapp_instances SET role = 'WORKER' WHERE tenant_id = ?`, [tenantId], tx);
  }

  public async createInstance(params: {
    id: string;
    tenantId: string;
    name: string;
    role: string;
  }, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(
      `INSERT INTO whatsapp_instances (id, tenant_id, name, role, status) VALUES (?, ?, ?, ?, 'disconnected')`,
      [params.id, params.tenantId, params.name, params.role],
      tx
    );
  }

  public async findWarmupStartedAt(id: string): Promise<string | null> {
    const row = await this.findOne<{ warmup_started_at: string | null }>(
      `SELECT warmup_started_at FROM whatsapp_instances WHERE id = ? LIMIT 1`,
      [id]
    );
    return row?.warmup_started_at ?? null;
  }

  public async updateInstanceFields(params: {
    id: string;
    tenantId: string;
    name: string | null;
    role: string | null;
    dailyLimit: number | null;
    minDelayMs: number | null;
    maxDelayMs: number | null;
    autoSyncOnConnect: boolean | null;
    autoFailover: boolean | null;
    warmupEnabled: boolean | null;
    shouldStartWarmup: boolean;
    failoverPriority: number | null;
    notes: string | null;
  }): Promise<void> {
    await this.transaction(async (tx) => {
      if (params.role === 'PRIMARY') {
        await this.setAllWorkersForTenant(params.tenantId, tx);
      }
      await this.run(
        `UPDATE whatsapp_instances
         SET name = COALESCE(?, name),
             role = COALESCE(?, role),
             daily_limit = COALESCE(?, daily_limit),
             min_delay_ms = COALESCE(?, min_delay_ms),
             max_delay_ms = COALESCE(?, max_delay_ms),
             auto_sync_on_connect = COALESCE(?, auto_sync_on_connect),
             auto_failover = COALESCE(?, auto_failover),
             warmup_enabled = COALESCE(?, warmup_enabled),
             warmup_started_at = CASE WHEN ? = 1 THEN ? ELSE warmup_started_at END,
             failover_priority = COALESCE(?, failover_priority),
             notes = COALESCE(?, notes)
         WHERE id = ? AND tenant_id = ?`,
        [
          params.name,
          params.role,
          params.dailyLimit,
          params.minDelayMs,
          params.maxDelayMs,
          params.autoSyncOnConnect === null ? null : params.autoSyncOnConnect ? 1 : 0,
          params.autoFailover === null ? null : params.autoFailover ? 1 : 0,
          params.warmupEnabled === null ? null : params.warmupEnabled ? 1 : 0,
          params.shouldStartWarmup ? 1 : 0,
          this.nowUtc(),
          params.failoverPriority,
          params.notes,
          params.id,
          params.tenantId,
        ],
        tx
      );
    });
  }

  public async incrementDailySentCount(id: string): Promise<void> {
    await this.run(`UPDATE whatsapp_instances SET daily_sent_count = daily_sent_count + 1 WHERE id = ?`, [id]);
  }

  public async deleteById(id: string, tenantId: string): Promise<void> {
    await this.run(`DELETE FROM whatsapp_instances WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
  }

  public async listBootstrapConnectedInstances(): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT DISTINCT i.*
       FROM whatsapp_instances i
       INNER JOIN baileys_auth_state a ON a.instance_id = i.id AND a.data_key = 'creds'
       INNER JOIN tenants t ON t.id = i.tenant_id
       WHERE t.subscription_status IN ('TRIAL', 'ACTIVE')`
    );
  }

  public async findById(instanceId: string): Promise<any | null> {
    return await this.findOne<any>(`SELECT * FROM whatsapp_instances WHERE id = ? LIMIT 1`, [instanceId]);
  }

  public async listByTenantOrdered(tenantId: string): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT * FROM whatsapp_instances
       WHERE tenant_id = ?
       ORDER BY CASE WHEN role = 'PRIMARY' THEN 0 ELSE 1 END, failover_priority ASC, created_at ASC`,
      [tenantId]
    );
  }

  public async updateStatus(instanceId: string, status: string): Promise<void> {
    await this.run(`UPDATE whatsapp_instances SET status = ? WHERE id = ?`, [status, instanceId]);
  }

  public async markConnected(
    instanceId: string,
    phoneNumber: string | null,
    lid: string | null
  ): Promise<void> {
    await this.run(
      `UPDATE whatsapp_instances SET status = 'connected', phone_number = ?, lid = ?, last_connected_at = ? WHERE id = ?`,
      [phoneNumber, lid, this.nowUtc(), instanceId]
    );
  }

  public async updateLid(instanceId: string, lid: string): Promise<void> {
    await this.run(`UPDATE whatsapp_instances SET lid = ? WHERE id = ?`, [lid, instanceId]);
  }
}

export const instancesRepository = new InstancesRepository();
