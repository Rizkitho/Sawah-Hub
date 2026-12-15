import { fmtDuration } from './durations';

export type Metric = {
  profile_id: string | null; user_name: string; team: string | null;
  conversations_assigned: number | null; conversations_closed: number | null; unique_contacts_closed: number | null; messages_sent: number | null; comments: number | null;
  avg_first_response_s: number | null; avg_first_assign_first_response_s: number | null; avg_response_s: number | null; avg_resolution_s: number | null;
  avg_first_assign_close_s: number | null; avg_last_assign_close_s: number | null; max_resolution_s: number | null; max_first_assign_close_s: number | null; max_last_assign_close_s: number | null;
};
type Def = { key: string; label: string; kind: 'count' | 'time' | 'ratio'; agg: 'sum' | 'wavg' | 'max' | 'ratio'; better: 'up' | 'down' | 'neutral' };
export const METRICS: Def[] = [
  { key: 'conversations_assigned', label: 'Conversations assigned', kind: 'count', agg: 'sum', better: 'neutral' },
  { key: 'conversations_closed', label: 'Conversations closed', kind: 'count', agg: 'sum', better: 'up' },
  { key: 'closed_ratio', label: 'Closed / assigned', kind: 'ratio', agg: 'ratio', better: 'up' },
  { key: 'unique_contacts_closed', label: 'Unique contacts closed', kind: 'count', agg: 'sum', better: 'up' },
  { key: 'messages_sent', label: 'Messages sent', kind: 'count', agg: 'sum', better: 'neutral' },
  { key: 'comments', label: 'Comments', kind: 'count', agg: 'sum', better: 'neutral' },
  { key: 'avg_first_response_s', label: 'Avg first response time', kind: 'time', agg: 'wavg', better: 'down' },
  { key: 'avg_first_assign_first_response_s', label: 'Avg first assignment to first response', kind: 'time', agg: 'wavg', better: 'down' },
  { key: 'avg_response_s', label: 'Avg response time', kind: 'time', agg: 'wavg', better: 'down' },
  { key: 'avg_resolution_s', label: 'Avg resolution time', kind: 'time', agg: 'wavg', better: 'down' },
  { key: 'avg_first_assign_close_s', label: 'Avg first assignment to close', kind: 'time', agg: 'wavg', better: 'down' },
  { key: 'avg_last_assign_close_s', label: 'Avg last assignment to close', kind: 'time', agg: 'wavg', better: 'down' },
  { key: 'max_resolution_s', label: 'Max resolution time', kind: 'time', agg: 'max', better: 'down' },
  { key: 'max_first_assign_close_s', label: 'Max first assignment to close', kind: 'time', agg: 'max', better: 'down' },
  { key: 'max_last_assign_close_s', label: 'Max last assignment to close', kind: 'time', agg: 'max', better: 'down' },
];
export const KEY_METRICS = ['conversations_closed', 'closed_ratio', 'avg_first_response_s', 'avg_response_s', 'avg_resolution_s'];
export type Vals = Record<string, number | null>;
const num = (v: unknown) => (v == null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);

export function valuesOf(m: Metric): Vals {
  const o: Vals = {};
  for (const d of METRICS) o[d.key] = d.key === 'closed_ratio' ? (num(m.conversations_assigned) ? (num(m.conversations_closed) ?? 0) / (m.conversations_assigned as number) : null) : num((m as any)[d.key]);
  return o;
}
// Team totals: counts are summed, averages are weighted by conversations assigned (so busy agents count more), maxima are the largest value
export function aggregate(rows: Metric[]): Vals {
  const o: Vals = {};
  for (const d of METRICS) {
    if (d.agg === 'sum') { const v = rows.map((r) => num((r as any)[d.key])).filter((x): x is number => x != null); o[d.key] = v.length ? v.reduce((a, b) => a + b, 0) : null; }
    else if (d.agg === 'max') { const v = rows.map((r) => num((r as any)[d.key])).filter((x): x is number => x != null); o[d.key] = v.length ? Math.max(...v) : null; }
    else if (d.agg === 'wavg') {
      let w = 0, t = 0;
      for (const r of rows) { const x = num((r as any)[d.key]); if (x == null) continue; const wt = Math.max(num(r.conversations_assigned) ?? 0, 1); w += wt; t += x * wt; }
      o[d.key] = w ? t / w : null;
    }
  }
  const a = o.conversations_assigned, c = o.conversations_closed;
  o.closed_ratio = a ? (c ?? 0) / a : null;
  return o;
}
export type Delta = { pct: number | null; dir: 'up' | 'down' | 'flat' | 'none'; good: boolean | null };
export function delta(cur: number | null, prev: number | null, better: Def['better']): Delta {
  if (cur == null || prev == null) return { pct: null, dir: 'none', good: null };
  if (Math.abs(cur - prev) < 1e-9) return { pct: 0, dir: 'flat', good: null };
  const dir = cur > prev ? 'up' : 'down';
  return { pct: prev === 0 ? null : ((cur - prev) / Math.abs(prev)) * 100, dir, good: better === 'neutral' ? null : (better === 'up') === (dir === 'up') };
}
export type Comparison = {
  team: Record<string, { cur: number | null; prev: number | null; delta: Delta }>;
  agents: { key: string; name: string; team: string | null; mapped: boolean; cur: Vals; prev: Vals | null; deltas: Record<string, Delta> }[];
};
const keyOf = (m: Metric) => m.profile_id ?? `n:${m.user_name.trim().toLowerCase()}`;
export function compare(cur: Metric[], prev: Metric[]): Comparison {
  const tc = aggregate(cur), tp = prev.length ? aggregate(prev) : null;
  const team: Comparison['team'] = {};
  for (const d of METRICS) team[d.key] = { cur: tc[d.key], prev: tp ? tp[d.key] : null, delta: delta(tc[d.key], tp ? tp[d.key] : null, d.better) };
  const pm = new Map(prev.map((m) => [keyOf(m), m]));
  const agents = cur.map((m) => {
    const c = valuesOf(m), p = pm.get(keyOf(m)); const pv = p ? valuesOf(p) : null;
    const deltas: Record<string, Delta> = {};
    for (const d of METRICS) deltas[d.key] = delta(c[d.key], pv ? pv[d.key] : null, d.better);
    return { key: keyOf(m), name: m.user_name, team: m.team, mapped: m.profile_id != null, cur: c, prev: pv, deltas };
  });
  return { team, agents };
}
export function fmtVal(key: string, v: number | null | undefined): string {
  if (v == null) return '—';
  const d = METRICS.find((m) => m.key === key);
  if (d?.kind === 'time') return fmtDuration(v);
  if (d?.kind === 'ratio') return `${(v * 100).toFixed(1)}%`;
  return Math.round(v).toLocaleString('en-US');
}
export const fmtPct = (p: number | null) => (p == null ? 'n/a' : `${p > 0 ? '+' : ''}${p.toFixed(1)}%`);
