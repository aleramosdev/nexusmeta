import type { UnitOfWorkClient } from '../../BD/ports/DatabaseAdapter.js';
import { BaseRepository } from './baseRepository.js';

export class WhatsappIdentityRepository extends BaseRepository {
  // === Baileys Auth State ===
  public async clearAuthState(instanceId: string, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(`DELETE FROM baileys_auth_state WHERE instance_id = ?`, [instanceId], tx);
  }

  public async loadAuthStateRows(
    instanceId: string,
    tx?: UnitOfWorkClient
  ): Promise<Array<{ data_key: string; data_value: string }>> {
    return await this.findAll<{ data_key: string; data_value: string }>(
      `SELECT data_key, data_value FROM baileys_auth_state WHERE instance_id = ?`,
      [instanceId],
      tx
    );
  }

  public async upsertAuthStateEntry(
    instanceId: string,
    key: string,
    serialized: string,
    tx?: UnitOfWorkClient
  ): Promise<void> {
    await this.run(
      `INSERT INTO baileys_auth_state (instance_id, data_key, data_value)
       VALUES (?, ?, ?)
       ${this.upsertClause(['instance_id', 'data_key'], [{ column: 'data_value' }])}`,
      [instanceId, key, serialized],
      tx
    );
  }

  public async deleteAuthStateEntry(instanceId: string, key: string, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(`DELETE FROM baileys_auth_state WHERE instance_id = ? AND data_key = ?`, [instanceId, key], tx);
  }

  // === JID / LID Mappings ===
  public async upsertJidMapping(params: {
    id: string;
    tenantId: string;
    lid: string;
    phoneJid: string | null;
    phoneNumber: string | null;
    pushName: string | null;
  }, tx?: UnitOfWorkClient): Promise<void> {
    const valFn = this.dialect === 'sqlite' ? 'excluded.' : 'VALUES(';
    const valEnd = this.dialect === 'sqlite' ? '' : ')';
    const updClause =
      this.dialect === 'sqlite'
        ? `ON CONFLICT(tenant_id, lid) DO UPDATE SET
             phone_jid = COALESCE(excluded.phone_jid, jid_mappings.phone_jid),
             phone_number = COALESCE(excluded.phone_number, jid_mappings.phone_number),
             push_name = COALESCE(excluded.push_name, jid_mappings.push_name)`
        : `ON DUPLICATE KEY UPDATE
             phone_jid = COALESCE(${valFn}phone_jid${valEnd}, phone_jid),
             phone_number = COALESCE(${valFn}phone_number${valEnd}, phone_number),
             push_name = COALESCE(${valFn}push_name${valEnd}, push_name)`;

    await this.run(
      `INSERT INTO jid_mappings (id, tenant_id, lid, phone_jid, phone_number, push_name)
       VALUES (?, ?, ?, ?, ?, ?)
       ${updClause}`,
      [params.id, params.tenantId, params.lid, params.phoneJid, params.phoneNumber, params.pushName],
      tx
    );
  }

  public async findJidMappingByLid(
    tenantId: string,
    lid: string,
    tx?: UnitOfWorkClient
  ): Promise<{ lid: string; phone_jid: string | null; phone_number: string | null; push_name: string | null } | null> {
    return await this.findOne(
      `SELECT lid, phone_jid, phone_number, push_name FROM jid_mappings WHERE tenant_id = ? AND lid = ? LIMIT 1`,
      [tenantId, lid],
      tx
    );
  }

  // === Blacklist ===
  public async listBlacklistEntries(tenantId: string, tx?: UnitOfWorkClient): Promise<any[]> {
    return await this.findAll<any>(
      `SELECT * FROM blacklist_entries WHERE tenant_id = ? ORDER BY created_at DESC`,
      [tenantId],
      tx
    );
  }

  public async findBlacklistEntryById(id: string, tenantId: string, tx?: UnitOfWorkClient): Promise<any | null> {
    return await this.findOne<any>(
      `SELECT * FROM blacklist_entries WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [id, tenantId],
      tx
    );
  }

  public async insertBlacklistEntry(params: {
    id: string;
    tenantId: string;
    scope: string;
    targetScopeId: string | null;
    entryType: string;
    phoneOrDdi: string;
    dddCode: string | null;
    lid: string | null;
    reason: string | null;
    addedBy: string;
  }, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(
      `INSERT INTO blacklist_entries (
        id, tenant_id, scope, target_scope_id, entry_type, phone_or_ddi, ddd_code, lid, reason, added_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        params.id,
        params.tenantId,
        params.scope,
        params.targetScopeId,
        params.entryType,
        params.phoneOrDdi,
        params.dddCode,
        params.lid,
        params.reason,
        params.addedBy,
      ],
      tx
    );
  }

  public async updateBlacklistEntry(params: {
    id: string;
    tenantId: string;
    scope: string;
    targetScopeId: string | null;
    entryType: string;
    phoneOrDdi: string;
    dddCode: string | null;
    reason: string | null;
  }, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(
      `UPDATE blacklist_entries
       SET scope = ?, target_scope_id = ?, entry_type = ?, phone_or_ddi = ?, ddd_code = ?, reason = ?
       WHERE id = ? AND tenant_id = ?`,
      [params.scope, params.targetScopeId, params.entryType, params.phoneOrDdi, params.dddCode, params.reason, params.id, params.tenantId],
      tx
    );
  }

  public async deleteBlacklistEntry(id: string, tenantId: string, tx?: UnitOfWorkClient): Promise<number> {
    const res = await this.run(`DELETE FROM blacklist_entries WHERE id = ? AND tenant_id = ?`, [id, tenantId], tx);
    return Number(res.affectedRows || 0);
  }

  // === Outbound Queue Jobs & Quick Group Meta ===
  public async findGroupQuickMeta(
    groupJid: string,
    tx?: UnitOfWorkClient
  ): Promise<{ name: string | null; participants_count: number; community_name: string | null } | null> {
    return await this.findOne(
      `SELECT g.name, g.participants_count, c.name AS community_name
       FROM whatsapp_groups g
       LEFT JOIN communities c ON g.community_id = c.id
       WHERE g.group_jid = ?
       ORDER BY g.synced_at DESC LIMIT 1`,
      [groupJid],
      tx
    );
  }

  public async insertOutboundQueueJob(params: {
    id: string;
    tenantId: string;
    instanceId: string;
    targetJid: string;
    jobType: string;
    payloadJson: string;
    maxAttempts: number;
  }, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(
      `INSERT INTO outbound_queue_jobs (id, tenant_id, instance_id, target_jid, job_type, payload_json, status, max_attempts)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [params.id, params.tenantId, params.instanceId, params.targetJid, params.jobType, params.payloadJson, params.maxAttempts],
      tx
    );
  }

  public async updateOutboundQueueJobStatus(params: {
    id: string;
    status: 'processing' | 'failed' | 'completed';
    attempts?: number;
    lastError?: string | null;
  }, tx?: UnitOfWorkClient): Promise<void> {
    if (params.status === 'processing') {
      await this.run(`UPDATE outbound_queue_jobs SET status = 'processing' WHERE id = ?`, [params.id], tx);
      return;
    }
    if (params.status === 'failed') {
      await this.run(
        `UPDATE outbound_queue_jobs SET status = 'failed', attempts = ?, last_error = ? WHERE id = ?`,
        [params.attempts ?? 1, params.lastError ?? null, params.id],
        tx
      );
      return;
    }
    await this.run(
      `UPDATE outbound_queue_jobs SET status = 'completed', attempts = ? WHERE id = ?`,
      [params.attempts ?? 1, params.id],
      tx
    );
  }
}

export const whatsappIdentityRepository = new WhatsappIdentityRepository();
