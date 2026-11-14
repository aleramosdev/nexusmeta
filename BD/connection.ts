import fs from 'node:fs';
import * as mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import { env } from '../BE/config/env.js';
import { logger } from '../BE/services/audit/logger.js';

dotenv.config();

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

export const DB_NAME = getDbName();
export const UNIVERSAL_DB_NAME = (
  process.env.UNIVERSAL_DB_NAME || `${DB_NAME}_universal`
).replace(/[^a-zA-Z0-9_]/g, '');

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

let poolInstance: mysql.Pool | null = null;
let universalPoolInstance: mysql.Pool | null = null;

function recordSqlTelemetry(db: 'main' | 'universal', sql: string, startMs: number): void {
  const elapsedMs = Math.round(performance.now() - startMs);
  if (elapsedMs >= env.slowQueryMs) {
    logger.warn({ scope: 'SQL_SLOW', db, elapsedMs, sql: sql.replace(/\s+/g, ' ').trim().slice(0, 220) });
  } else if (env.debugSql) {
    logger.debug({ scope: 'SQL', db, elapsedMs, sql: sql.replace(/\s+/g, ' ').trim().slice(0, 180) });
  }
}

export function getPool(): mysql.Pool {
  if (!poolInstance) {
    poolInstance = mysql.createPool({
      ...buildBaseConnectionOptions(),
      database: DB_NAME,
    });
  }
  return poolInstance;
}

export function getUniversalPool(): mysql.Pool {
  if (!universalPoolInstance) {
    universalPoolInstance = mysql.createPool({
      ...buildBaseConnectionOptions(),
      database: UNIVERSAL_DB_NAME,
    });
  }
  return universalPoolInstance;
}

export async function ensureDatabaseExists(): Promise<void> {
  try {
    const conn = (await mysql.createConnection(buildBaseConnectionOptions())) as any;
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${UNIVERSAL_DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await conn.end();
  } catch (err: any) {
    logger.warn({ err: err?.message || err }, '[DATABASE] Aviso ao garantir banco');
  }
}

export async function ensureUniversalDatabaseExists(): Promise<void> {
  await ensureDatabaseExists();
}

export async function testConnection(): Promise<boolean> {
  try {
    await ensureDatabaseExists();
    const conn = await getPool().getConnection();
    await conn.ping();
    conn.release();
    const uConn = await getUniversalPool().getConnection();
    await uConn.ping();
    uConn.release();
    return true;
  } catch (err: any) {
    logger.error({ err: err?.message || err }, '[DATABASE] Falha na conexao MySQL');
    return false;
  }
}

export async function query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  const start = performance.now();
  const [rows] = await (getPool() as any).execute(sql, params);
  recordSqlTelemetry('main', sql, start);
  return rows as T[];
}

export async function exec(sql: string, params: any[] = []): Promise<any> {
  const start = performance.now();
  const [result] = await (getPool() as any).execute(sql, params);
  recordSqlTelemetry('main', sql, start);
  return result;
}

export async function universalQuery<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  const start = performance.now();
  const [rows] = await (getUniversalPool() as any).execute(sql, params);
  recordSqlTelemetry('universal', sql, start);
  return rows as T[];
}

export async function universalExec(sql: string, params: any[] = []): Promise<any> {
  const start = performance.now();
  const [result] = await (getUniversalPool() as any).execute(sql, params);
  recordSqlTelemetry('universal', sql, start);
  return result;
}

export async function withTransaction<T>(fn: (conn: mysql.PoolConnection) => Promise<T>): Promise<T> {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

export async function getDbHealthMetrics(): Promise<{
  mainOk: boolean;
  universalOk: boolean;
  latencyMs: number;
  sslEnabled: boolean;
}> {
  const t0 = performance.now();
  let mainOk = false;
  let universalOk = false;
  try {
    await query(`SELECT 1 AS ok`);
    mainOk = true;
  } catch {}
  try {
    await universalQuery(`SELECT 1 AS ok`);
    universalOk = true;
  } catch {}
  return {
    mainOk,
    universalOk,
    latencyMs: Math.round(performance.now() - t0),
    sslEnabled: env.mysqlSsl,
  };
}

export async function closePool(): Promise<void> {
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
  }
  if (universalPoolInstance) {
    await universalPoolInstance.end();
    universalPoolInstance = null;
  }
}
