import dotenv from 'dotenv';
import { env } from '../BE/config/env.js';
import { MysqlAdapter, resolveMysqlDbNames } from './adapters/MysqlAdapter.js';
import { SqliteAdapter } from './adapters/SqliteAdapter.js';
import type {
  DatabaseAdapter,
  DbDialect,
  DbExecResult,
  DbHealthMetrics,
  UnitOfWorkClient,
} from './ports/DatabaseAdapter.js';

dotenv.config();

const mysqlNames = resolveMysqlDbNames();
export const DB_NAME = mysqlNames.dbName;
export const UNIVERSAL_DB_NAME = mysqlNames.universalDbName;

let activeAdapter: DatabaseAdapter | null = null;

export function getDatabaseAdapter(): DatabaseAdapter {
  if (!activeAdapter) {
    activeAdapter = env.dbClient === 'sqlite' ? new SqliteAdapter() : new MysqlAdapter();
  }
  return activeAdapter;
}

export function setDatabaseAdapterOverride(adapter: DatabaseAdapter | null): void {
  activeAdapter = adapter;
}

export function getDialect(): DbDialect {
  return getDatabaseAdapter().dialect;
}

export function getPool() {
  const adapter = getDatabaseAdapter();
  if (adapter instanceof MysqlAdapter) return adapter.getPool();
  throw new Error('getPool() é exclusivo do adaptador MySQL. Use DatabaseAdapter/query/withTransaction.');
}

export function getUniversalPool() {
  const adapter = getDatabaseAdapter();
  if (adapter instanceof MysqlAdapter) return adapter.getUniversalPool();
  throw new Error('getUniversalPool() é exclusivo do adaptador MySQL. Use DatabaseAdapter.');
}

export async function ensureDatabaseExists(): Promise<void> {
  await getDatabaseAdapter().ensureDatabasesReady();
}

export async function ensureUniversalDatabaseExists(): Promise<void> {
  await ensureDatabaseExists();
}

export async function testConnection(): Promise<boolean> {
  return getDatabaseAdapter().testConnection();
}

export async function query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  return getDatabaseAdapter().query<T>(sql, params);
}

export async function exec(sql: string, params: any[] = []): Promise<DbExecResult> {
  return getDatabaseAdapter().exec(sql, params);
}

export async function universalQuery<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  return getDatabaseAdapter().universalQuery<T>(sql, params);
}

export async function universalExec(sql: string, params: any[] = []): Promise<DbExecResult> {
  return getDatabaseAdapter().universalExec(sql, params);
}

export async function withTransaction<T>(fn: (client: UnitOfWorkClient) => Promise<T>): Promise<T> {
  return getDatabaseAdapter().withTransaction<T>(fn);
}

export async function getDbHealthMetrics(): Promise<DbHealthMetrics> {
  return getDatabaseAdapter().healthMetrics();
}

export async function closeDatabase(): Promise<void> {
  if (activeAdapter) {
    await activeAdapter.close();
    activeAdapter = null;
  }
}

export const closePool = closeDatabase;
