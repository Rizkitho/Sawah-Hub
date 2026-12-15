import * as XLSX from 'xlsx';
import { parseCount, parseDuration } from './durations';

type Kind = 'text' | 'count' | 'time';
// The 16 respond.io columns, exactly as exported
export const SPEC: [string, string, Kind][] = [
  ['User', 'user_name', 'text'], ['Team', 'team', 'text'],
  ['Conversations Assigned', 'conversations_assigned', 'count'], ['Conversations Closed', 'conversations_closed', 'count'],
  ['Unique Contacts Closed', 'unique_contacts_closed', 'count'], ['Messages Sent', 'messages_sent', 'count'], ['Comments', 'comments', 'count'],
  ['Average First Response Time', 'avg_first_response_s', 'time'], ['Average First Assignment to First Response Time', 'avg_first_assign_first_response_s', 'time'],
  ['Average Response Time', 'avg_response_s', 'time'], ['Average Resolution Time', 'avg_resolution_s', 'time'],
  ['Average First Assignment to Close Time', 'avg_first_assign_close_s', 'time'], ['Average Last Assignment to Close Time', 'avg_last_assign_close_s', 'time'],
  ['Max Resolution Time', 'max_resolution_s', 'time'], ['Max First Assignment to Close Time', 'max_first_assign_close_s', 'time'], ['Max Last Assignment to Close Time', 'max_last_assign_close_s', 'time'],
];
export const OPTIONAL: [string, string, Kind][] = [['Snoozed Chats', 'snoozed', 'count'], ['Improperly Answered Chats', 'improper', 'count'], ['Mentor Notes', 'mentor_note', 'text']];
export type ParsedRow = Record<string, any>;
export type ParseResult = { rows: ParsedRow[]; missing: string[]; extra: string[]; warnings: string[] };
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

export function parseWorkbook(buf: Uint8Array | ArrayBuffer | Buffer): ParseResult {
  const wb = XLSX.read(Buffer.from(buf as ArrayBuffer), { type: 'buffer', raw: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws) return { rows: [], missing: SPEC.map((s) => s[0]), extra: [], warnings: ['The file has no sheets.'] };
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null, blankrows: false });
  const hi = grid.findIndex((r) => r.some((c) => norm(c) === 'user'));
  if (hi < 0) return { rows: [], missing: SPEC.map((s) => s[0]), extra: [], warnings: ['Could not find the header row (a column named User).'] };
  const idx = new Map<string, number>(); grid[hi].forEach((c, i) => { if (norm(c)) idx.set(norm(c), i); });
  const known = new Set([...SPEC, ...OPTIONAL].map((s) => norm(s[0])));
  const missing = SPEC.filter((s) => !idx.has(norm(s[0]))).map((s) => s[0]);
  const extra = [...idx.keys()].filter((h) => !known.has(h));
  const rows: ParsedRow[] = []; const warnings: string[] = [];
  if (missing.length) return { rows, missing, extra, warnings };
  grid.slice(hi + 1).forEach((r, n) => {
    const u = r[idx.get('user')!]; const name = String(u ?? '').trim();
    if (!name || ['total', 'totals', 'grand total', 'all'].includes(name.toLowerCase())) return;
    const row: ParsedRow = {}; const raw: Record<string, string> = {};
    for (const [h, key, kind] of [...SPEC, ...OPTIONAL]) {
      const i = idx.get(norm(h)); if (i == null) continue; const cell = r[i];
      if (SPEC.some((s) => s[0] === h) && cell != null) raw[h] = String(cell);
      if (kind === 'text') row[key] = cell == null || String(cell).trim() === '' ? null : String(cell).trim();
      else if (kind === 'count') { row[key] = parseCount(cell); if (cell != null && cell !== '' && row[key] == null && warnings.length < 25) warnings.push(`Row ${hi + n + 2} (${name}): "${cell}" in ${h} is not a number`); }
      else { row[key] = parseDuration(cell); if (cell != null && String(cell).trim() !== '' && row[key] == null && warnings.length < 25) warnings.push(`Row ${hi + n + 2} (${name}): "${cell}" in ${h} is not a recognised duration`); }
    }
    row.raw = raw; rows.push(row);
  });
  return { rows, missing, extra, warnings };
}
