export type DbDialect = 'mysql' | 'sqlite';

export interface DbExecResult {
  affectedRows: number;
  insertId: number;
  changedRows?: number;
}

export interface DbHealthMetrics {
  dialect: DbDialect;
  mainOk: boolean;
  universalOk: boolean;
  latencyMs: number;
  sslEnabled: boolean;
}

export interface SqlClient {
  readonly dialect: DbDialect;
  query<T = any>(sql: string, params?: any[]): Promise<T[]>;
  exec(sql: string, params?: any[]): Promise<DbExecResult>;
}

export interface UnitOfWorkClient extends SqlClient {
  /** Executa operacoes no banco universal dentro da mesma coordenacao logica */
  universalQuery<T = any>(sql: string, params?: any[]): Promise<T[]>;
  universalExec(sql: string, params?: any[]): Promise<DbExecResult>;
}

export interface DatabaseAdapter {
  readonly dialect: DbDialect;
  ensureDatabasesReady(): Promise<void>;
  testConnection(): Promise<boolean>;
  query<T = any>(sql: string, params?: any[]): Promise<T[]>;
  exec(sql: string, params?: any[]): Promise<DbExecResult>;
  universalQuery<T = any>(sql: string, params?: any[]): Promise<T[]>;
  universalExec(sql: string, params?: any[]): Promise<DbExecResult>;
  withTransaction<T>(fn: (client: UnitOfWorkClient) => Promise<T>): Promise<T>;
  healthMetrics(): Promise<DbHealthMetrics>;
  close(): Promise<void>;
}
