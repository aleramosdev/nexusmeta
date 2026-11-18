import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { env } from '../../BE/config/env.js';
import { logger } from '../../BE/services/audit/logger.js';
import type {
  DatabaseAdapter,
  DbExecResult,
  DbHealthMetrics,
  UnitOfWorkClient,
} from '../ports/DatabaseAdapter.js';
import {
  normalizeSqliteParams,
  normalizeSqliteRow,
  translateMysqlDmlForSqlite,
} from './SqlDialectHelper.js';

function recordSqliteTelemetry(db: 'main' | 'universal', sql: string, startMs: number): void {
  const elapsedMs = Math.round(performance.now() - startMs);
  if (elapsedMs >= env.slowQueryMs) {
    logger.warn({ scope: 'SQLITE_SLOW', db, elapsedMs, sql: sql.replace(/\s+/g, ' ').trim().slice(0, 220) });
  } else if (env.debugSql) {
    logger.debug({ scope: 'SQLITE', db, elapsedMs, sql: sql.replace(/\s+/g, ' ').trim().slice(0, 180) });
  }
}

export class SqliteAdapter implements DatabaseAdapter {
  public readonly dialect = 'sqlite' as const;
  private mainDb: DatabaseSync | null = null;
  private universalDb: DatabaseSync | null = null;
  private txTail: Promise<void> = Promise.resolve();
  private readonly mainPath: string;
  private readonly universalPath: string;

  constructor(options?: { mainPath?: string; universalPath?: string }) {
    if (options?.mainPath) {
      this.mainPath = options.mainPath;
    } else if (env.sqliteMemory) {
      this.mainPath = ':memory:';
    } else {
      this.mainPath = path.resolve(process.cwd(), env.sqliteDbPath);
    }

    if (options?.universalPath) {
      this.universalPath = options.universalPath;
    } else if (env.sqliteMemory) {
      this.universalPath = ':memory:';
    } else {
      this.universalPath = path.resolve(process.cwd(), env.sqliteUniversalDbPath);
    }
  }

  private async openDb(filePath: string): Promise<DatabaseSync> {
    const { DatabaseSync: SqliteDatabase } = await import('node:sqlite');
    if (filePath !== ':memory:') {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
    }
    const db = new SqliteDatabase(filePath);
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec('PRAGMA busy_timeout = 5000;');
    if (filePath !== ':memory:') {
      db.exec('PRAGMA journal_mode = WAL;');
      db.exec('PRAGMA synchronous = NORMAL;');
    }
    return db;
  }

  private async getMainDb(): Promise<DatabaseSync> {
    if (!this.mainDb) {
      this.mainDb = await this.openDb(this.mainPath);
    }
    return this.mainDb;
  }

  private async getUniversalDb(): Promise<DatabaseSync> {
    if (!this.universalDb) {
      this.universalDb = await this.openDb(this.universalPath);
    }
    return this.universalDb;
  }

  public async ensureDatabasesReady(): Promise<void> {
    await this.getMainDb();
    await this.getUniversalDb();
  }

  public async testConnection(): Promise<boolean> {
    try {
      await this.ensureDatabasesReady();
      await this.query('SELECT 1 AS ok');
      await this.universalQuery('SELECT 1 AS ok');
      return true;
    } catch (err: any) {
      logger.error({ err: err?.message || err }, '[DATABASE] Falha na conexao SQLite');
      return false;
    }
  }

  private executeQuerySync<T = any>(db: DatabaseSync, scope: 'main' | 'universal', sql: string, params: any[] = []): T[] {
    const start = performance.now();
    const translated = translateMysqlDmlForSqlite(sql);
    const normParams = normalizeSqliteParams(params);
    const stmt = db.prepare(translated);
    const rows = stmt.all(...normParams).map((r) => normalizeSqliteRow<T>(r));
    recordSqliteTelemetry(scope, translated, start);
    return rows;
  }

  private executeRunSync(db: DatabaseSync, scope: 'main' | 'universal', sql: string, params: any[] = []): DbExecResult {
    const start = performance.now();
    const translated = translateMysqlDmlForSqlite(sql);
    const normParams = normalizeSqliteParams(params);
    if (normParams.length === 0 && /^(CREATE|DROP|PRAGMA|BEGIN|COMMIT|ROLLBACK|ALTER)\b/i.test(translated.trim())) {
      db.exec(translated);
      recordSqliteTelemetry(scope, translated, start);
      return { affectedRows: 0, insertId: 0, changedRows: 0 };
    }
    const stmt = db.prepare(translated);
    const res = stmt.run(...normParams);
    recordSqliteTelemetry(scope, translated, start);
    return {
      affectedRows: Number(res.changes || 0),
      insertId: Number(res.lastInsertRowid || 0),
      changedRows: Number(res.changes || 0),
    };
  }

  public async query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    const db = await this.getMainDb();
    return this.executeQuerySync<T>(db, 'main', sql, params);
  }

  public async exec(sql: string, params: any[] = []): Promise<DbExecResult> {
    const db = await this.getMainDb();
    return this.executeRunSync(db, 'main', sql, params);
  }

  public async universalQuery<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    const db = await this.getUniversalDb();
    return this.executeQuerySync<T>(db, 'universal', sql, params);
  }

  public async universalExec(sql: string, params: any[] = []): Promise<DbExecResult> {
    const db = await this.getUniversalDb();
    return this.executeRunSync(db, 'universal', sql, params);
  }

  public async withTransaction<T>(fn: (client: UnitOfWorkClient) => Promise<T>): Promise<T> {
    const runTx = async (): Promise<T> => {
      const db = await this.getMainDb();
      const client: UnitOfWorkClient = {
        dialect: 'sqlite',
        query: async <R = any>(sql: string, params: any[] = []): Promise<R[]> =>
          this.executeQuerySync<R>(db, 'main', sql, params),
        exec: async (sql: string, params: any[] = []): Promise<DbExecResult> =>
          this.executeRunSync(db, 'main', sql, params),
        universalQuery: (sql, params = []) => this.universalQuery(sql, params),
        universalExec: (sql, params = []) => this.universalExec(sql, params),
      };

      db.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(client);
        db.exec('COMMIT');
        return result;
      } catch (err) {
        try {
          db.exec('ROLLBACK');
        } catch {}
        throw err;
      }
    };

    const prev = this.txTail;
    let release!: () => void;
    this.txTail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    try {
      return await runTx();
    } finally {
      release();
    }
  }

  public async healthMetrics(): Promise<DbHealthMetrics> {
    const t0 = performance.now();
    let mainOk = false;
    let universalOk = false;
    try {
      await this.query('SELECT 1 AS ok');
      mainOk = true;
    } catch {}
    try {
      await this.universalQuery('SELECT 1 AS ok');
      universalOk = true;
    } catch {}
    return {
      dialect: 'sqlite',
      mainOk,
      universalOk,
      latencyMs: Math.round(performance.now() - t0),
      sslEnabled: false,
    };
  }

  public async close(): Promise<void> {
    try {
      this.mainDb?.close();
    } catch {}
    try {
      this.universalDb?.close();
    } catch {}
    this.mainDb = null;
    this.universalDb = null;
  }
}
