import * as XLSX from 'xlsx';
import { parseCount, parseDuration } from './durations';

// The admin's respond.io agent report (from respond.io or the admin's own Google Sheet).
// Three columns are required; every other respond.io column is optional and kept when present.
// Duration headers may end with "Time" or not ("Average Response" = "Average Response Time").
export const REQUIRED_HEADERS = ['User', 'Conversations Assigned', 'Average First Assignment to First Response'] as const;
export const OPTIONAL_COLUMNS = [
  { key: 'team', header: 'Team', kind: 'text' },
  { key: 'conversations_closed', header: 'Conversations Closed', kind: 'count' },
  { key: 'unique_contacts_closed', header: 'Unique Contacts Closed', kind: 'count' },
  { key: 'messages_sent', header: 'Messages Sent', kind: 'count' },
  { key: 'comment', header: 'Comments', kind: 'text' },
  { key: 'avg_first_response_s', header: 'Average First Response', kind: 'duration' },
  { key: 'avg_response_s', header: 'Average Response', kind: 'duration' },
  { key: 'avg_resolution_s', header: 'Average Resolution', kind: 'duration' },
  { key: 'avg_first_assign_close_s', header: 'Average First Assignment to Close', kind: 'duration' },
  { key: 'avg_last_assign_close_s', header: 'Average Last Assignment to Close', kind: 'duration' },
  { key: 'max_resolution_s', header: 'Max Resolution', kind: 'duration' },
  { key: 'max_first_assign_close_s', header: 'Max First Assignment to Close', kind: 'duration' },
  { key: 'max_last_assign_close_s', header: 'Max Last Assignment to Close', kind: 'duration' },
] as const;
/** Kept for older callers: the required headers. */
export const DAILY_HEADERS = REQUIRED_HEADERS;
type OptKey = (typeof OPTIONAL_COLUMNS)[number]['key'];
export type DailyParsed = { user_name: string; conversations_assigned: number | null; avg_first_assign_first_response_s: number | null; comment: string | null; raw_time: string | null }
  & Partial<Record<Exclude<OptKey, 'comment'>, number | string | null>>;
export type DailyParseResult = { rows: DailyParsed[]; missing: string[]; extra: string[]; warnings: string[]; optionalFound: string[] };

// Header text -> canonical key: lower case, single spaces, no trailing "time", "comment" = "comments", "max." = "max".
const canon = (s: unknown) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/\(.*?\)/g, '').replace(/\bmaximum\b|\bmax\./g, 'max').replace(/\bavg\.?\b/g, 'average')
  .replace(/ time$/, '').replace(/^comment$/, 'comments').replace(/^agent$|^user name$|^name$/, 'user').trim();

// Accepts an .xlsx / .xls / .csv file, or text copied from Google Sheets or Excel (tab separated)
export function parseDailyReport(input: Uint8Array | ArrayBuffer | Buffer | string): DailyParseResult {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : Buffer.from(input as ArrayBuffer);
  const wb = XLSX.read(buf, { type: 'buffer', raw: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const none = (warnings: string[]): DailyParseResult => ({ rows: [], missing: [...REQUIRED_HEADERS], extra: [], warnings, optionalFound: [] });
  if (!ws) return none(['The file has no data.']);
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null, blankrows: false });
  const hi = grid.findIndex((r) => r.some((c) => canon(c) === 'user'));
  if (hi < 0) return none(['Could not find the header row (a column named User).']);
  const idx = new Map<string, number>(); grid[hi].forEach((c, i) => { const k = canon(c); if (k && !idx.has(k)) idx.set(k, i); });
  const req = REQUIRED_HEADERS.map((h) => [h, canon(h)] as const);
  const opt = OPTIONAL_COLUMNS.map((c) => ({ ...c, k: canon(c.header) }));
  const missing = req.filter(([, k]) => !idx.has(k)).map(([h]) => h);
  const known = new Set([...req.map(([, k]) => k), ...opt.map((o) => o.k)]);
  const extra = [...idx.keys()].filter((k) => !known.has(k));
  const optionalFound = opt.filter((o) => idx.has(o.k)).map((o) => o.header);
  if (missing.length) return { rows: [], missing, extra, warnings: [], optionalFound };
  const byUser = new Map<string, DailyParsed>(); const warnings: string[] = [];
  const warn = (m: string) => { if (warnings.length < 25) warnings.push(m); };
  grid.slice(hi + 1).forEach((r, n) => {
    const name = String(r[idx.get('user')!] ?? '').trim();
    if (!name || ['total', 'totals', 'grand total', 'all'].includes(name.toLowerCase())) return;
    const line = hi + n + 2;
    const a = r[idx.get('conversations assigned')!], t = r[idx.get(canon(REQUIRED_HEADERS[2]))!];
    const row: DailyParsed = { user_name: name, conversations_assigned: parseCount(a), avg_first_assign_first_response_s: parseDuration(t), comment: null, raw_time: t == null ? null : String(t) };
    if (a != null && String(a).trim() !== '' && row.conversations_assigned == null) warn(`Row ${line} (${name}): "${a}" in Conversations Assigned is not a number`);
    if (t != null && String(t).trim() !== '' && row.avg_first_assign_first_response_s == null) warn(`Row ${line} (${name}): "${t}" is not a recognised duration`);
    for (const o of opt) {
      if (!idx.has(o.k)) continue; const v = r[idx.get(o.k)!]; const blank = v == null || String(v).trim() === '';
      const out = blank ? null : o.kind === 'text' ? String(v).trim().slice(0, 500) : o.kind === 'count' ? parseCount(v) : parseDuration(v);
      if (!blank && out == null) warn(`Row ${line} (${name}): "${v}" in ${o.header} could not be read`);
      (row as any)[o.key] = out;
    }
    if (byUser.has(name.toLowerCase())) warn(`${name} appears more than once; the last row is used`);
    byUser.set(name.toLowerCase(), row);
  });
  return { rows: [...byUser.values()], missing, extra, warnings, optionalFound };
}

/** A Google Sheets link -> the address of its CSV export (the sheet must be shared as "Anyone with the link can view"). */
export function googleSheetCsvUrl(link: string): string | null {
  let u: URL; try { u = new URL(link.trim()); } catch { return null; }
  if (u.protocol !== 'https:' || u.hostname !== 'docs.google.com') return null;
  const m = u.pathname.match(/^\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/); if (!m) return null;
  const gid = u.searchParams.get('gid') ?? u.hash.match(/gid=(\d+)/)?.[1];
  return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gid && /^\d+$/.test(gid) ? `&gid=${gid}` : ''}`;
}
