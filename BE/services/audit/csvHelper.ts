export function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const safe = str.replace(/\r?\n/g, ' ').replace(/"/g, '""');
  return `"${safe}"`;
}

export function buildCsvDocument(headers: string[], rows: Array<Array<unknown>>): string {
  const lines = [
    headers.map(escapeCsvCell).join(';'),
    ...rows.map((r) => r.map(escapeCsvCell).join(';')),
  ];
  // UTF-8 BOM para abrir com acentuacao perfeita no Excel Brasil
  return '\uFEFF' + lines.join('\r\n');
}
