import * as XLSX from 'xlsx';
import { parseCount, parseDuration } from './durations';

// The four columns of the admin's daily conversation report ("Comments" is accepted as a spelling of "Comment")
export const DAILY_HEADERS = ['User', 'Conversations Assigned', 'Average First Assignment to First Response Time', 'Comment'] as const;
export type DailyParsed = { user_name: string; conversations_assigned: number | null; avg_first_assign_first_response_s: number | null; comment: string | null; raw_time: string | null };
export type DailyParseResult = { rows: DailyParsed[]; missing: string[]; extra: string[]; warnings: string[] };
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const ALIAS: Record<string, string> = { comments: 'comment' };

// Accepts an .xlsx / .xls / .csv file, or text copied from Google Sheets or Excel (tab separated)
export function parseDailyReport(input: Uint8Array | ArrayBuffer | Buffer | string): DailyParseResult {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : Buffer.from(input as ArrayBuffer);
  const wb = XLSX.read(buf, { type: 'buffer', raw: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const none = (warnings: string[]): DailyParseResult => ({ rows: [], missing: [...DAILY_HEADERS], extra: [], warnings });
  if (!ws) return none(['The file has no data.']);
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null, blankrows: false });
  const hi = grid.findIndex((r) => r.some((c) => norm(c) === 'user'));
  if (hi < 0) return none(['Could not find the header row (a column named User).']);
  const idx = new Map<string, number>(); grid[hi].forEach((c, i) => { const k = ALIAS[norm(c)] ?? norm(c); if (k) idx.set(k, i); });
  const need = DAILY_HEADERS.map((h) => [h, norm(h)] as const);
  const missing = need.filter(([, k]) => !idx.has(k)).map(([h]) => h);
  const extra = [...idx.keys()].filter((k) => !need.some(([, n]) => n === k));
  if (missing.length) return { rows: [], missing, extra, warnings: [] };
  const byUser = new Map<string, DailyParsed>(); const warnings: string[] = [];
  grid.slice(hi + 1).forEach((r, n) => {
    const name = String(r[idx.get('user')!] ?? '').trim();
    if (!name || ['total', 'totals', 'grand total', 'all'].includes(name.toLowerCase())) return;
    const a = r[idx.get('conversations assigned')!], t = r[idx.get('average first assignment to first response time')!], c = r[idx.get('comment')!];
    const row: DailyParsed = {
      user_name: name, conversations_assigned: parseCount(a),
      avg_first_assign_first_response_s: parseDuration(t),
      comment: c == null || String(c).trim() === '' ? null : String(c).trim(), raw_time: t == null ? null : String(t),
    };
    if (a != null && String(a).trim() !== '' && row.conversations_assigned == null && warnings.length < 25) warnings.push(`Row ${hi + n + 2} (${name}): "${a}" in Conversations Assigned is not a number`);
    if (t != null && String(t).trim() !== '' && row.avg_first_assign_first_response_s == null && warnings.length < 25) warnings.push(`Row ${hi + n + 2} (${name}): "${t}" is not a recognised duration`);
    if (byUser.has(name.toLowerCase()) && warnings.length < 25) warnings.push(`${name} appears more than once; the last row is used`);
    byUser.set(name.toLowerCase(), row);
  });
  return { rows: [...byUser.values()], missing, extra, warnings };
}
