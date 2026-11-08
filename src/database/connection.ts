import mysql, { Pool, PoolOptions } from 'mysql2/promise';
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

const DB_NAME = getDbName();

function buildBaseConnectionOptions(): PoolOptions {
    if (process.env.MYSQL_URL || process.env.DATABASE_URL) {
        try {
            const parsed = new URL(process.env.MYSQL_URL || process.env.DATABASE_URL || '');
            return {
                host: parsed.hostname,
                port: parseInt(parsed.port || '3306', 10),
                user: decodeURIComponent(parsed.username || 'root'),
                password: decodeURIComponent(parsed.password || ''),
                waitForConnections: true,
                connectionLimit: parseInt(process.env.MYSQL_CONNECTION_LIMIT || '15', 10),
                maxIdle: 5,
                idleTimeout: 60000,
                queueLimit: 0,
                enableKeepAlive: true,
                keepAliveInitialDelay: 10000,
            };
        } catch {}
    }

    const base: PoolOptions = {
        user: process.env.MYSQL_USER || process.env.MYSQLUSER || 'root',
        password: process.env.MYSQL_PASSWORD || process.env.MYSQLPASSWORD || 'root',
        waitForConnections: true,
        connectionLimit: parseInt(process.env.MYSQL_CONNECTION_LIMIT || '15', 10),
        maxIdle: 5,
        idleTimeout: 60000,
        queueLimit: 0,
        enableKeepAlive: true,
        keepAliveInitialDelay: 10000,
    };

    if (process.env.MYSQL_SOCKET_PATH) {
        // Suporte nativo para Google Cloud SQL Unix Socket (/cloudsql/PROJECT:REGION:INSTANCE)
        base.socketPath = process.env.MYSQL_SOCKET_PATH;
    } else {
        base.host = process.env.MYSQL_HOST || process.env.MYSQLHOST || '127.0.0.1';
        base.port = parseInt(process.env.MYSQL_PORT || process.env.MYSQLPORT || '3306', 10);
    }

    return base;
}

let pool: Pool | null = null;
let isConnected = false;
let dbEnsured = false;

export async function ensureDatabaseExists(): Promise<void> {
    if (dbEnsured) return;
    const baseOpts = buildBaseConnectionOptions();
    const conn = await mysql.createConnection({
        host: baseOpts.host,
        port: baseOpts.port,
        socketPath: baseOpts.socketPath,
        user: baseOpts.user,
        password: baseOpts.password,
    });
    try {
        await (conn as any).query(
            `CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
        );
        dbEnsured = true;
    } finally {
        await conn.end();
    }
}

export function getDbPool(): Pool {
    if (!pool) {
        pool = mysql.createPool({
            ...buildBaseConnectionOptions(),
            database: DB_NAME,
        });
    }
    return pool;
}

export const getPool = getDbPool;

export async function testConnection(): Promise<boolean> {
    try {
        await ensureDatabaseExists();
        const currentPool = getDbPool();
        const connection = await currentPool.getConnection();
        await (connection as any).query('SELECT 1');
        connection.release();
        isConnected = true;
        console.log(`[DATABASE] Conexao com MySQL (${DB_NAME}) estabelecida com sucesso.`);
        return true;
    } catch (error: any) {
        isConnected = false;
        console.error('[DATABASE] Falha ao conectar ao MySQL:', error?.message || error);
        return false;
    }
}

export function isDbConnected(): boolean {
    return isConnected;
}

export async function query<T = any>(sql: string, params?: any[]): Promise<T> {
    if (!dbEnsured) {
        try {
            await ensureDatabaseExists();
        } catch {
            // Se falhar no bootstrap, deixa o pool tentar ou disparar erro tratado pelos servicos
        }
    }
    const currentPool = getDbPool();
    const [results] = await (currentPool as any).query(sql, params);
    isConnected = true;
    return results as T;
}
