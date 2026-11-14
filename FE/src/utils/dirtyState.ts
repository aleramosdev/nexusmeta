/**
 * Serialização determinística para detecção confiável de alterações não salvas (isDirty)
 * em modais com navegação por setas (Comunidades e Grupos).
 */
export function stableSerialize(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableSerialize(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableSerialize(obj[k])}`).join(',')}}`;
}

export function isSnapshotDirty(initialSnapshot: string, currentValue: unknown): boolean {
  if (!initialSnapshot) return false;
  return stableSerialize(currentValue) !== initialSnapshot;
}
