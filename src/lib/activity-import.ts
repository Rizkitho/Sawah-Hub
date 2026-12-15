import * as XLSX from 'xlsx';
import { zonedToUtc } from './tz';

// respond.io activity log used to cross-check hub clock-ins: one row per agent for the chosen day.
// Required columns: User, First Activity. Optional: Last Activity. Times are Cairo time (09:05, 09:05:30, 9:05 AM,
// a full date and time, or an Excel time value).
export type ActivityRow = { user_name: string; first_activity_at: string | null; last_activity_at: string | null };
export type ActivityParse = { rows: ActivityRow[]; missing: string[]; warnings: string[] };
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const ALIAS: Record<string, string> = { 'first activity time': 'first activity', 'first active': 'first activity', 'last activity time': 'last activity', 'last active': 'last activity', agent: 'user' };

export function parseTimeCell(v: unknown, date: string): string | null {
  if (v == null || String(v).trim() === '') return null;
  if (typeof v === 'number' && Number.isFinite(v)) {
    const frac = v >= 1 ? v - Math.floor(v) : v; // Excel serial date-time or a time fraction
    if (v >= 1) { const day = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5).toISOString().slice(0, 10); return zonedToUtc(day, Math.round(frac * 86400)); }
    return zonedToUtc(date, Math.round(frac * 86400));
  }
  const s = String(v).trim();
  const full = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i);
  const time = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i);
  const m = full ? { d: full[1], h: +full[2], mi: +full[3], se: +(full[4] ?? 0), ap: full[5] } : time ? { d: date, h: +time[1], mi: +time[2], se: +(time[3] ?? 0), ap: time[4] } : null;
  if (!m || m.mi > 59 || m.se > 59) return null;
  let h = m.h; if (m.ap) { if (h > 12) return null; h = (h % 12) + (/pm/i.test(m.ap) ? 12 : 0); }
  if (h > 23) return null;
  return zonedToUtc(m.d, h * 3600 + m.mi * 60 + m.se);
}

export function parseActivity(input: Uint8Array | string, date: string): ActivityParse {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : Buffer.from(input);
  const wb = XLSX.read(buf, { type: 'buffer', raw: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws) return { rows: [], missing: ['User', 'First Activity'], warnings: ['The file has no data.'] };
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null, blankrows: false });
  const hi = grid.findIndex((r) => r.some((c) => ['user', 'agent'].includes(norm(c))));
  if (hi < 0) return { rows: [], missing: ['User', 'First Activity'], warnings: [] };
  const idx = new Map<string, number>(); grid[hi].forEach((c, i) => { const k = ALIAS[norm(c)] ?? norm(c); if (k && !idx.has(k)) idx.set(k, i); });
  const missing = ['User', 'First Activity'].filter((h) => !idx.has(norm(h)));
  if (missing.length) return { rows: [], missing, warnings: [] };
  const by = new Map<string, ActivityRow>(); const warnings: string[] = [];
  grid.slice(hi + 1).forEach((r, n) => {
    const name = String(r[idx.get('user')!] ?? '').trim(); if (!name || /^(grand )?totals?$/i.test(name)) return;
    const f = r[idx.get('first activity')!], l = idx.has('last activity') ? r[idx.get('last activity')!] : null;
    const row = { user_name: name, first_activity_at: parseTimeCell(f, date), last_activity_at: parseTimeCell(l, date) };
    if (f != null && String(f).trim() !== '' && !row.first_activity_at && warnings.length < 25) warnings.push(`Row ${hi + n + 2} (${name}): "${f}" is not a time`);
    by.set(name.toLowerCase(), row);
  });
  return { rows: [...by.values()], missing, warnings };
}
