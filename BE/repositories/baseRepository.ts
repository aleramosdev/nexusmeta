import {
  addDaysUtcSql,
  addHoursUtcSql,
  addMinutesUtcSql,
  insertIgnorePrefix,
  toSqlUtcDate,
  upsertClauseSql,
} from '../../BD/adapters/SqlDialectHelper.js';
import { exec, getDialect, query, universalExec, universalQuery, withTransaction } from '../../BD/connection.js';
import type { DbDialect, DbExecResult, UnitOfWorkClient } from '../../BD/ports/DatabaseAdapter.js';

export interface PaginationParams {
  limit?: number;
  offset?: number;
  maxLimit?: number;
}

export abstract class BaseRepository {
  protected get dialect(): DbDialect {
    return getDialect();
  }

  protected nowUtc(): string {
    return toSqlUtcDate();
  }

  protected addMinutesUtc(minutes: number): string {
    return addMinutesUtcSql(minutes);
  }

  protected addHoursUtc(hours: number): string {
    return addHoursUtcSql(hours);
  }

  protected addDaysUtc(days: number): string {
    return addDaysUtcSql(days);
  }

  protected insertIgnore(table: string): string {
    return `${insertIgnorePrefix(this.dialect)} ${table}`;
  }

  protected upsertClause(
    conflictColumns: string[],
    updateAssignments: Array<{ column: string; expr?: string }>
  ): string {
    return upsertClauseSql(this.dialect, conflictColumns, updateAssignments);
  }

  protected async findAll<T = any>(sql: string, params: any[] = [], tx?: UnitOfWorkClient): Promise<T[]> {
    return tx ? await tx.query<T>(sql, params) : await query<T>(sql, params);
  }

  protected async findOne<T = any>(sql: string, params: any[] = [], tx?: UnitOfWorkClient): Promise<T | null> {
    const rows = await this.findAll<T>(sql, params, tx);
    return rows.length > 0 ? rows[0] : null;
  }

  protected async run(sql: string, params: any[] = [], tx?: UnitOfWorkClient): Promise<DbExecResult> {
    return tx ? await tx.exec(sql, params) : await exec(sql, params);
  }

  protected async countRows(sql: string, params: any[] = [], tx?: UnitOfWorkClient): Promise<number> {
    const rows = await this.findAll<any>(sql, params, tx);
    return Number(rows[0]?.cnt ?? rows[0]?.total ?? 0);
  }

  protected async findUniversalAll<T = any>(sql: string, params: any[] = [], tx?: UnitOfWorkClient): Promise<T[]> {
    return tx ? await tx.universalQuery<T>(sql, params) : await universalQuery<T>(sql, params);
  }

  protected async runUniversal(sql: string, params: any[] = [], tx?: UnitOfWorkClient): Promise<DbExecResult> {
    return tx ? await tx.universalExec(sql, params) : await universalExec(sql, params);
  }

  protected normalizePagination(params: PaginationParams): { limit: number; offset: number } {
    const maxLimit = Math.min(Math.max(Number(params.maxLimit || 250), 1), 500);
    const limit = Math.min(Math.max(Number(params.limit || 50), 1), maxLimit);
    const offset = Math.max(Number(params.offset || 0), 0);
    return { limit, offset };
  }

  public async transaction<T>(fn: (uow: UnitOfWorkClient) => Promise<T>): Promise<T> {
    return await withTransaction<T>(fn);
  }
}

export async function runInUnitOfWork<T>(fn: (uow: UnitOfWorkClient) => Promise<T>): Promise<T> {
  return withTransaction<T>(fn);
}
