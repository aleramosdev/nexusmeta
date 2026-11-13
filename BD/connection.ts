import * as mysql from 'mysql2/promise';
import dotenv from 'dotenv';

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

function buildBaseConnectionOptions(): mysql.PoolOptions {
  if (process.env.MYSQL_URL || process.env.DATABASE_URL) {
    try {
      const parsed = new URL(process.env.MYSQL_URL || process.env.DATABASE_URL || '');
      return {
        host: parsed.hostname,
        port: parseInt(parsed.port || '3306', 10),
        user: decodeURIComponent(parsed.username || 'root'),
        password: decodeURIComponent(parsed.password || ''),
        waitForConnections: true,
        connectionLimit: parseInt(process.env.MYSQL_CONNECTION_LIMIT || '20', 10),
        maxIdle: 8,
        idleTimeout: 60000,
        queueLimit: 0,
        enableKeepAlive: true,
        keepAliveInitialDelay: 10000,
        charset: 'utf8mb4',
      };
    } catch {}
  }

  const base: mysql.PoolOptions = {
    user: process.env.MYSQL_USER || process.env.MYSQLUSER || 'root',
    password: process.env.MYSQL_PASSWORD || process.env.MYSQLPASSWORD || '',
    waitForConnections: true,
    connectionLimit: parseInt(process.env.MYSQL_CONNECTION_LIMIT || '20', 10),
    maxIdle: 8,
    idleTimeout: 60000,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    charset: 'utf8mb4',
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
    console.warn('[DATABASE] Aviso ao garantir banco:', err?.message || err);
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
    console.error('[DATABASE] Falha na conexao MySQL:', err?.message || err);
    return false;
  }
}

export async function query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  const [rows] = await (getPool() as any).execute(sql, params);
  return rows as T[];
}

export async function exec(sql: string, params: any[] = []): Promise<any> {
  const [result] = await (getPool() as any).execute(sql, params);
  return result;
}

export async function universalQuery<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  const [rows] = await (getUniversalPool() as any).execute(sql, params);
  return rows as T[];
}

export async function universalExec(sql: string, params: any[] = []): Promise<any> {
  const [result] = await (getUniversalPool() as any).execute(sql, params);
  return result;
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
