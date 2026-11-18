import type { UnitOfWorkClient } from '../../BD/ports/DatabaseAdapter.js';
import { BaseRepository } from './baseRepository.js';

export interface IdempotencyRecord {
  id: string;
  request_hash: string;
  status: string;
  response_status: number | null;
  response_body_json: string | null;
  expires_at: string | null;
}

export class IdempotencyRepository extends BaseRepository {
  public async findByKey(
    tenantId: string,
    routeKey: string,
    idempotencyKey: string,
    tx?: UnitOfWorkClient
  ): Promise<IdempotencyRecord | null> {
    return await this.findOne<IdempotencyRecord>(
      `SELECT id, request_hash, status, response_status, response_body_json, expires_at
       FROM idempotency_keys
       WHERE tenant_id = ? AND route_key = ? AND idempotency_key = ?
       LIMIT 1`,
      [tenantId, routeKey, idempotencyKey],
      tx
    );
  }

  public async deleteById(id: string, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(`DELETE FROM idempotency_keys WHERE id = ?`, [id], tx);
  }

  public async deleteInProgressById(id: string, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(`DELETE FROM idempotency_keys WHERE id = ? AND status = 'in_progress'`, [id], tx);
  }

  public async tryAcquire(params: {
    id: string;
    tenantId: string;
    idempotencyKey: string;
    routeKey: string;
    requestHash: string;
    ttlHours: number;
  }, tx?: UnitOfWorkClient): Promise<boolean> {
    const expiresAt = this.addHoursUtc(params.ttlHours);
    const res = await this.run(
      `${this.insertIgnore('idempotency_keys')} (
        id, tenant_id, idempotency_key, route_key, request_hash, status, expires_at
      ) VALUES (?, ?, ?, ?, ?, 'in_progress', ?)`,
      [params.id, params.tenantId, params.idempotencyKey, params.routeKey, params.requestHash, expiresAt],
      tx
    );
    return Number(res.affectedRows || 0) > 0;
  }

  public async markCompleted(id: string, responseStatus: number, responseBodyJson: string, tx?: UnitOfWorkClient): Promise<void> {
    await this.run(
      `UPDATE idempotency_keys SET status = 'completed', response_status = ?, response_body_json = ? WHERE id = ?`,
      [responseStatus, responseBodyJson, id],
      tx
    );
  }

  public async purgeExpired(tx?: UnitOfWorkClient): Promise<number> {
    const res = await this.run(`DELETE FROM idempotency_keys WHERE expires_at < ?`, [this.nowUtc()], tx);
    return Number(res.affectedRows || 0);
  }
}

export const idempotencyRepository = new IdempotencyRepository();
