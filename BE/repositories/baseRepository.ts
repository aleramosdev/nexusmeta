import { exec, query, universalExec, universalQuery, withTransaction } from '../../BD/connection.js';

export interface PaginationParams {
  limit?: number;
  offset?: number;
  maxLimit?: number;
}

export abstract class BaseRepository {
  protected async findAll<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    return await query<T>(sql, params);
  }

  protected async findOne<T = any>(sql: string, params: any[] = []): Promise<T | null> {
    const rows = await query<T>(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  protected async run(sql: string, params: any[] = []): Promise<any> {
    return await exec(sql, params);
  }

  protected async countRows(sql: string, params: any[] = []): Promise<number> {
    const rows = await query<any>(sql, params);
    return Number(rows[0]?.cnt ?? rows[0]?.total ?? 0);
  }

  protected async findUniversalAll<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    return await universalQuery<T>(sql, params);
  }

  protected async runUniversal(sql: string, params: any[] = []): Promise<any> {
    return await universalExec(sql, params);
  }

  protected normalizePagination(params: PaginationParams): { limit: number; offset: number } {
    const maxLimit = Math.min(Math.max(Number(params.maxLimit || 250), 1), 500);
    const limit = Math.min(Math.max(Number(params.limit || 50), 1), maxLimit);
    const offset = Math.max(Number(params.offset || 0), 0);
    return { limit, offset };
  }

  public async transaction<T>(fn: Parameters<typeof withTransaction<T>>[0]): Promise<T> {
    return await withTransaction<T>(fn);
  }
}
