import type { DbDialect } from '../ports/DatabaseAdapter.js';

/** Formata data UTC compatível igualmente com MySQL DATETIME e SQLite CURRENT_TIMESTAMP */
export function toSqlUtcDate(input?: Date | string | number | null): string {
  const d = input ? new Date(input) : new Date();
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  return safe.toISOString().slice(0, 19).replace('T', ' ');
}

/** Interpreta datas vindas de MySQL/SQLite como UTC quando não trazem indicador explícito de fuso */
export function parseSqlUtcDate(input?: Date | string | number | null): Date | null {
  if (input === null || input === undefined || input === '') return null;
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }
  if (typeof input === 'number') {
    const d = new Date(input);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const raw = String(input).trim();
  if (!raw) return null;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(raw)
    ? `${raw.replace(' ', 'T')}Z`
    : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(raw)
    ? `${raw}Z`
    : raw;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function addMinutesUtcSql(minutes: number, from?: Date): string {
  const base = from ? from.getTime() : Date.now();
  return toSqlUtcDate(new Date(base + minutes * 60_000));
}

export function addHoursUtcSql(hours: number, from?: Date): string {
  const base = from ? from.getTime() : Date.now();
  return toSqlUtcDate(new Date(base + hours * 3_600_000));
}

export function addDaysUtcSql(days: number, from?: Date): string {
  const base = from ? from.getTime() : Date.now();
  return toSqlUtcDate(new Date(base + days * 86_400_000));
}

export function insertIgnorePrefix(dialect: DbDialect): string {
  return dialect === 'sqlite' ? 'INSERT OR IGNORE INTO' : 'INSERT IGNORE INTO';
}

export function upsertClauseSql(
  dialect: DbDialect,
  conflictColumns: string[],
  updateAssignments: Array<{ column: string; expr?: string }>
): string {
  if (dialect === 'sqlite') {
    const sets = updateAssignments.map((u) => `${u.column} = ${u.expr || `excluded.${u.column}`}`).join(', ');
    return `ON CONFLICT (${conflictColumns.join(', ')}) DO UPDATE SET ${sets}`;
  }
  const sets = updateAssignments
    .map((u) => `${u.column} = ${u.expr ? u.expr.replace(/\bexcluded\.([a-zA-Z0-9_]+)/g, 'VALUES($1)') : `VALUES(${u.column})`}`)
    .join(', ');
  return `ON DUPLICATE KEY UPDATE ${sets}`;
}

export function normalizeSqliteParams(params: any[] = []): any[] {
  return params.map((p) => {
    if (p === undefined || p === null) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    if (p instanceof Date) return toSqlUtcDate(p);
    if (Buffer.isBuffer(p) || p instanceof Uint8Array) return p;
    if (typeof p === 'bigint') return Number(p);
    if (typeof p === 'object') return JSON.stringify(p);
    return p;
  });
}

export function normalizeSqliteRow<T = any>(row: Record<string, any>): T {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(row)) {
    if (v instanceof Uint8Array && !Buffer.isBuffer(v)) {
      out[k] = Buffer.from(v);
    } else {
      out[k] = v;
    }
  }
  return out as T;
}

/**
 * Converte expressões DML comuns de MySQL para SQLite quando executado no adapter SQLite,
 * mantendo compatibilidade total com queries existentes enquanto repositórios adotam SQL agnóstico.
 */
export function translateMysqlDmlForSqlite(sql: string): string {
  let out = sql;

  // Datas e funções escalares
  out = out.replace(/DATE_ADD\s*\(\s*NOW\(\)\s*,\s*INTERVAL\s+(\d+)\s+(SECOND|MINUTE|HOUR|DAY|MONTH|YEAR)S?\s*\)/gi, (_, n, unit) => {
    const u = String(unit).toLowerCase();
    return `datetime('now', '+${n} ${u}${Number(n) === 1 ? '' : 's'}')`;
  });
  out = out.replace(/DATE_ADD\s*\(\s*NOW\(\)\s*,\s*INTERVAL\s+\?\s+(SECOND|MINUTE|HOUR|DAY)S?\s*\)/gi, (_, unit) => {
    const u = String(unit).toLowerCase();
    const mult = u === 'second' ? 'seconds' : u === 'minute' ? 'minutes' : u === 'hour' ? 'hours' : 'days';
    return `datetime('now', printf('+%d ${mult}', ?))`;
  });
  out = out.replace(/DATE_SUB\s*\(\s*NOW\(\)\s*,\s*INTERVAL\s+(\d+)\s+(SECOND|MINUTE|HOUR|DAY|MONTH|YEAR)S?\s*\)/gi, (_, n, unit) => {
    const u = String(unit).toLowerCase();
    return `datetime('now', '-${n} ${u}${Number(n) === 1 ? '' : 's'}')`;
  });
  out = out.replace(/DATE_SUB\s*\(\s*NOW\(\)\s*,\s*INTERVAL\s+\?\s+(SECOND|MINUTE|HOUR|DAY)S?\s*\)/gi, (_, unit) => {
    const u = String(unit).toLowerCase();
    const mult = u === 'second' ? 'seconds' : u === 'minute' ? 'minutes' : u === 'hour' ? 'hours' : 'days';
    return `datetime('now', printf('-%d ${mult}', ?))`;
  });

  out = out.replace(/\bUTC_TIMESTAMP\s*\(\s*\)/gi, 'CURRENT_TIMESTAMP');
  out = out.replace(/\bNOW\s*\(\s*\)/gi, 'CURRENT_TIMESTAMP');
  out = out.replace(/\bRAND\s*\(\s*\)/gi, 'RANDOM()');
  out = out.replace(/\bGREATEST\s*\(/gi, 'MAX(');
  out = out.replace(/\bLEAST\s*\(/gi, 'MIN(');
  out = out.replace(/\bIFNULL\s*\(/gi, 'COALESCE(');
  out = out.replace(/\bIF\s*\(/gi, 'IIF(');
  out = out.replace(/\bINSERT\s+IGNORE\s+INTO\b/gi, 'INSERT OR IGNORE INTO');

  // Converte VALUES(col) dentro de ON DUPLICATE KEY UPDATE para excluded.col caso apareça
  if (/ON\s+DUPLICATE\s+KEY\s+UPDATE/i.test(out)) {
    out = out.replace(/ON\s+DUPLICATE\s+KEY\s+UPDATE\s+([\s\S]+)$/i, (_m, body) => {
      const converted = String(body).replace(/\bVALUES\s*\(\s*([a-zA-Z0-9_]+)\s*\)/gi, 'excluded.$1');
      return `ON CONFLICT DO UPDATE SET ${converted}`;
    });
  }

  // Booleans explícitos em SQL
  out = out.replace(/=\s*TRUE\b/gi, '= 1').replace(/=\s*FALSE\b/gi, '= 0');

  return out;
}
