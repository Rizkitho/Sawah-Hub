// Turns respond.io duration cells into seconds. Handles HH:MM:SS, MM:SS, "2m 35s", "1h 5m", "1d 2h" and Excel serial times (fraction of a day).
export function parseDuration(v: unknown): number | null {
  if (v == null) return null;
  if (v instanceof Date) return Math.round((v.getTime() - Date.UTC(1899, 11, 30)) / 1000);
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? Math.round(v * 86400) : null;
  const s = String(v).trim().toLowerCase();
  if (!s || ['-', '--', 'n/a', 'na', 'null', 'none'].includes(s)) return null;
  if (/[a-z]/.test(s)) {
    const re = /(\d+(?:\.\d+)?)\s*(days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/g;
    let total = 0, hit = false, m: RegExpExecArray | null;
    while ((m = re.exec(s))) { hit = true; const n = parseFloat(m[1]); const u = m[2][0]; total += u === 'd' ? n * 86400 : u === 'h' ? n * 3600 : u === 'm' ? n * 60 : n; }
    return hit ? Math.round(total) : null;
  }
  const parts = s.split(':');
  if (parts.length >= 2 && parts.length <= 3 && parts.every((p) => /^\d+(\.\d+)?$/.test(p))) {
    const n = parts.map(Number);
    return Math.round(parts.length === 3 ? n[0] * 3600 + n[1] * 60 + n[2] : n[0] * 60 + n[1]);
  }
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(parseFloat(s) * 86400);
  return null;
}
export function parseCount(v: unknown): number | null {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v) : null;
  const n = Number(String(v).replace(/[,\s]/g, ''));
  return Number.isFinite(n) && String(v).trim() !== '' ? Math.round(n) : null;
}
export function fmtDuration(sec: number | null | undefined): string {
  if (sec == null) return '—';
  const s = Math.round(sec);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
  return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`;
}
