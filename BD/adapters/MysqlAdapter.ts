import fs from 'node:fs';
import path from 'node:path';
import * as mysql from 'mysql2/promise';
import { env } from '../../BE/config/env.js';
import { logger } from '../../BE/services/audit/logger.js';
import type {
  DatabaseAdapter,
  DbExecResult,
  DbHealthMetrics,
  UnitOfWorkClient,
} from '../ports/DatabaseAdapter.js';

export function resolveMysqlDbNames(): { dbName: string; universalDbName: string } {
  const getDbName = (): string => {
    if (process.env.MYSQL_DATABASE) return process.env.MYSQL_DATABASE.replace(/[^a-zA-Z0-9_]/g, '');
    if (process.env.MYSQLDATABASE) return process.env.MYSQLDATABASE.replace(/[^a-zA-Z0-9_]/g, '');
    if (process.env.MYSQL_URL || process.env.DATABASE_URL) {
      try {
        const parsed = new URL(process.env.MYSQL_URL || process.env.DATABASE_URL || '');
        const pathname = parsed.pathname.replace(/^\//, '');
        if (pathname) return pathname.replace(/[^a-zA-Z0-9_]/g, '');
      } catch {}
    }
    return 'botwhatsapp';
  };

  const dbName = getDbName();
  const universalDbName = (process.env.UNIVERSAL_DB_NAME || `${dbName}_universal`).replace(/[^a-zA-Z0-9_]/g, '');
  return { dbName, universalDbName };
}

function buildSslOptions(): mysql.SslOptions | undefined {
  if (!env.mysqlSsl) return undefined;
  const ssl: mysql.SslOptions = {
    rejectUnauthorized: env.mysqlSslRejectUnauthorized,
  };
  if (env.mysqlSslCa && fs.existsSync(env.mysqlSslCa)) {
    ssl.ca = fs.readFileSync(env.mysqlSslCa, 'utf8');
  }
  return ssl;
}

function buildBaseConnectionOptions(): mysql.PoolOptions {
  const ssl = buildSslOptions();
  if (process.env.MYSQL_URL || process.env.DATABASE_URL) {
    try {
      const parsed = new URL(process.env.MYSQL_URL || process.env.DATABASE_URL || '');
      return {
        host: parsed.hostname,
        port: parseInt(parsed.port || '3306', 10),
        user: decodeURIComponent(parsed.username || 'root'),
        password: decodeURIComponent(parsed.password || ''),
        waitForConnections: true,
        connectionLimit: parseInt(process.env.MYSQL_CONNECTION_LIMIT || '25', 10),
        maxIdle: 10,
        idleTimeout: 60000,
        queueLimit: 0,
        enableKeepAlive: true,
        keepAliveInitialDelay: 10000,
        charset: 'utf8mb4',
        ...(ssl ? { ssl } : {}),
      };
    } catch {}
  }

  const base: mysql.PoolOptions = {
    user: process.env.MYSQL_USER || process.env.MYSQLUSER || 'root',
    password: process.env.MYSQL_PASSWORD || process.env.MYSQLPASSWORD || '',
    waitForConnections: true,
    connectionLimit: parseInt(process.env.MYSQL_CONNECTION_LIMIT || '25', 10),
    maxIdle: 10,
    idleTimeout: 60000,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    charset: 'utf8mb4',
    ...(ssl ? { ssl } : {}),
  };

  if (process.env.MYSQL_SOCKET_PATH) {
    base.socketPath = process.env.MYSQL_SOCKET_PATH;
  } else {
    base.host = process.env.MYSQL_HOST || process.env.MYSQLHOST || '127.0.0.1';
    base.port = parseInt(process.env.MYSQL_PORT || process.env.MYSQLPORT || '3306', 10);
  }

  return base;
}

function recordSqlTelemetry(db: 'main' | 'universal', sql: string, startMs: number): void {
  const elapsedMs = Math.round(performance.now() - startMs);
  if (elapsedMs >= env.slowQueryMs) {
    logger.warn({ scope: 'SQL_SLOW', db, elapsedMs, sql: sql.replace(/\s+/g, ' ').trim().slice(0, 220) });
  } else if (env.debugSql) {
    logger.debug({ scope: 'SQL', db, elapsedMs, sql: sql.replace(/\s+/g, ' ').trim().slice(0, 180) });
  }
}

export class MysqlAdapter implements DatabaseAdapter {
  public readonly dialect = 'mysql' as const;
  private poolInstance: mysql.Pool | null = null;
  private universalPoolInstance: mysql.Pool | null = null;
  private readonly dbNames = resolveMysqlDbNames();

  public getPool(): mysql.Pool {
    if (!this.poolInstance) {
      this.poolInstance = mysql.createPool({
        ...buildBaseConnectionOptions(),
        database: this.dbNames.dbName,
      });
    }
    return this.poolInstance;
  }

  public getUniversalPool(): mysql.Pool {
    if (!this.universalPoolInstance) {
      this.universalPoolInstance = mysql.createPool({
        ...buildBaseConnectionOptions(),
        database: this.dbNames.universalDbName,
      });
    }
    return this.universalPoolInstance;
  }

  public async ensureDatabasesReady(): Promise<void> {
    try {
      const conn = (await mysql.createConnection(buildBaseConnectionOptions())) as any;
      await conn.query(
        `CREATE DATABASE IF NOT EXISTS \`${this.dbNames.dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
      );
      await conn.query(
        `CREATE DATABASE IF NOT EXISTS \`${this.dbNames.universalDbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
      );
      await conn.end();
    } catch (err: any) {
      logger.warn({ err: err?.message || err }, '[DATABASE] Aviso ao garantir banco MySQL');
    }
  }

  public async testConnection(): Promise<boolean> {
    try {
      await this.ensureDatabasesReady();
      const conn = await this.getPool().getConnection();
      await conn.ping();
      conn.release();
      const uConn = await this.getUniversalPool().getConnection();
      await uConn.ping();
      uConn.release();
      return true;
    } catch (err: any) {
      logger.error({ err: err?.message || err }, '[DATABASE] Falha na conexao MySQL');
      return false;
    }
  }

  public async query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    const start = performance.now();
    const [rows] = await (this.getPool() as any).execute(sql, params);
    recordSqlTelemetry('main', sql, start);
    return rows as T[];
  }

  public async exec(sql: string, params: any[] = []): Promise<DbExecResult> {
    const start = performance.now();
    const [result] = await (this.getPool() as any).execute(sql, params);
    recordSqlTelemetry('main', sql, start);
    return {
      affectedRows: Number((result as any)?.affectedRows ?? 0),
      insertId: Number((result as any)?.insertId ?? 0),
      changedRows: Number((result as any)?.changedRows ?? 0),
    };
  }

  public async universalQuery<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    const start = performance.now();
    const [rows] = await (this.getUniversalPool() as any).execute(sql, params);
    recordSqlTelemetry('universal', sql, start);
    return rows as T[];
  }

  public async universalExec(sql: string, params: any[] = []): Promise<DbExecResult> {
    const start = performance.now();
    const [result] = await (this.getUniversalPool() as any).execute(sql, params);
    recordSqlTelemetry('universal', sql, start);
    return {
      affectedRows: Number((result as any)?.affectedRows ?? 0),
      insertId: Number((result as any)?.insertId ?? 0),
      changedRows: Number((result as any)?.changedRows ?? 0),
    };
  }

  public async withTransaction<T>(fn: (client: UnitOfWorkClient) => Promise<T>): Promise<T> {
    const conn = await this.getPool().getConnection();
    const client: UnitOfWorkClient = {
      dialect: 'mysql',
      query: async <R = any>(sql: string, params: any[] = []): Promise<R[]> => {
        const start = performance.now();
        const [rows] = await (conn as any).execute(sql, params);
        recordSqlTelemetry('main', sql, start);
        return rows as R[];
      },
      exec: async (sql: string, params: any[] = []): Promise<DbExecResult> => {
        const start = performance.now();
        const [result] = await (conn as any).execute(sql, params);
        recordSqlTelemetry('main', sql, start);
        return {
          affectedRows: Number((result as any)?.affectedRows ?? 0),
          insertId: Number((result as any)?.insertId ?? 0),
          changedRows: Number((result as any)?.changedRows ?? 0),
        };
      },
      universalQuery: (sql, params = []) => this.universalQuery(sql, params),
      universalExec: (sql, params = []) => this.universalExec(sql, params),
    };

    try {
      await conn.beginTransaction();
      const result = await fn(client);
      await conn.commit();
      return result;
    } catch (err) {
      await conn.rollback().catch(() => {});
      throw err;
    } finally {
      conn.release();
    }
  }

  public async healthMetrics(): Promise<DbHealthMetrics> {
    const t0 = performance.now();
    let mainOk = false;
    let universalOk = false;
    try {
      await this.query(`SELECT 1 AS ok`);
      mainOk = true;
    } catch {}
    try {
      await this.universalQuery(`SELECT 1 AS ok`);
      universalOk = true;
    } catch {}
    return {
      dialect: 'mysql',
      mainOk,
      universalOk,
      latencyMs: Math.round(performance.now() - t0),
      sslEnabled: Boolean(env.mysqlSsl),
    };
  }

  public async close(): Promise<void> {
    if (this.poolInstance) {
      await this.poolInstance.end().catch(() => {});
      this.poolInstance = null;
    }
    if (this.universalPoolInstance) {
      await this.universalPoolInstance.end().catch(() => {});
      this.universalPoolInstance = null;
    }
  }
}
