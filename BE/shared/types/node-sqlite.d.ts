declare module 'node:sqlite' {
  export interface StatementSync {
    all(...namedOrPositionalParams: any[]): Record<string, any>[];
    get(...namedOrPositionalParams: any[]): Record<string, any> | undefined;
    run(...namedOrPositionalParams: any[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  }

  export class DatabaseSync {
    constructor(location: string, options?: { open?: boolean; readOnly?: boolean; enableForeignKeyConstraints?: boolean });
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
    close(): void;
  }
}
