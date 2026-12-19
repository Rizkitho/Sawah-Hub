import { SOURCES, SOURCE_LABEL, type Lead } from './daily-sheet';
import { addDays } from './periods';

export type Series = { key: string; label: string; points: { x: string; y: number }[] };
type L = Pick<Lead, 'agent_id' | 'work_date' | 'status' | 'source'>;

export const RANGES = [14, 30, 90] as const;
export const days = (to: string, n: number) => Array.from({ length: n }, (_, i) => addDays(to, i - n + 1));

/** Sold leads per day; one series per agent, or a single team series. */
export function soldByDay(leads: L[], to: string, n: number, agents: { id: string; full_name: string }[] | null): Series[] {
  const ds = days(to, n);
  const count = (f: (l: L) => boolean) => ds.map((x) => ({ x, y: leads.filter((l) => l.work_date === x && l.status === 'sold' && f(l)).length }));
  if (!agents) return [{ key: 'all', label: 'Sold', points: count(() => true) }];
  return agents.map((a) => ({ key: a.id, label: a.full_name, points: count((l) => l.agent_id === a.id) }));
}

/** Conversion % per day (sold / leads), null-free: days with no leads count as 0 leads and are skipped. */
export function conversionByDay(leads: L[], to: string, n: number): { x: string; y: number; leads: number }[] {
  return days(to, n).map((x) => { const d = leads.filter((l) => l.work_date === x); const s = d.filter((l) => l.status === 'sold').length;
    return { x, y: d.length ? Math.round((1000 * s) / d.length) / 10 : 0, leads: d.length }; }).filter((p) => p.leads > 0);
}

/** Leads and sold per channel, largest first. */
export function byChannel(leads: L[]) {
  return SOURCES.map((s) => ({ key: s, label: SOURCE_LABEL[s], leads: leads.filter((l) => l.source === s).length, sold: leads.filter((l) => l.source === s && l.status === 'sold').length }))
    .filter((r) => r.leads > 0).sort((a, b) => b.leads - a.leads);
}

/** Month-to-date sales value (KWD) vs the monthly KWD target per agent, with the pace needed for the rest of the month.
 *  Every agent has the default target (1,500 KWD) unless a different amount is set for that month. */
export const DEFAULT_TARGET_KWD = 1500;
type V = L & { sale_amount_kwd?: number | string | null };
const r3 = (n: number) => Math.round(n * 1000) / 1000;
export function targetProgress(leads: V[], targets: { agent_id: string; target_kwd: number | string | null }[], agents: { id: string; full_name: string }[], today: string, defaultKwd = DEFAULT_TARGET_KWD) {
  const month = today.slice(0, 7);
  const dim = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate(); const day = +today.slice(8, 10);
  return agents.map((a) => {
    const set = targets.find((t) => t.agent_id === a.id)?.target_kwd; const target = set == null || set === '' ? defaultKwd : Number(set);
    const mine = leads.filter((l) => l.agent_id === a.id && l.status === 'sold' && l.work_date.startsWith(month));
    const value = r3(mine.reduce((n, l) => n + (Number(l.sale_amount_kwd) || 0), 0));
    const expected = r3((target * day) / dim); const left = dim - day;
    const perDay = left > 0 ? r3(Math.max(0, target - value) / left) : null;
    // Where the month ends if the agent keeps selling at today's daily average.
    const projected = r3((value / day) * dim);
    return { id: a.id, name: a.full_name, value, sold: mine.length, target, custom: set != null, expected, pct: target ? Math.min(100, Math.round((100 * value) / target)) : 100,
      onPace: value >= expected, perDay, projected, unpriced: mine.filter((l) => l.sale_amount_kwd == null).length };
  });
}

/** Visa daily sheet: work items per day, one series per officer (or a single team series). */
type VE = { officer_id: string; work_date: string; gross_profit_kwd?: number | string | null };
export function visaByDay(rows: VE[], to: string, n: number, officers: { id: string; full_name: string }[] | null): Series[] {
  const ds = days(to, n);
  const count = (f: (r: VE) => boolean) => ds.map((x) => ({ x, y: rows.filter((r) => r.work_date === x && f(r)).length }));
  if (!officers) return [{ key: 'all', label: 'Visa work done', points: count(() => true) }];
  return officers.map((o) => ({ key: o.id, label: o.full_name, points: count((r) => r.officer_id === o.id) }));
}

/** Visa gross profit (KWD) per day. */
export function visaProfitByDay(rows: VE[], to: string, n: number): Series[] {
  return [{ key: 'profit', label: 'Gross profit', points: days(to, n).map((x) => ({ x, y: r3(rows.filter((r) => r.work_date === x).reduce((s, r) => s + (Number(r.gross_profit_kwd) || 0), 0)) })) }];
}

/** Visa cases opened and sent to the Visa team per day (dates are ISO timestamps; the day is taken in Cairo time). */
export function casesByDay(cases: { created_at: string; submitted_at: string | null }[], to: string, n: number, dayOf: (iso: string) => string): Series[] {
  const ds = days(to, n); const opened = cases.map((c) => dayOf(c.created_at)); const sent = cases.filter((c) => c.submitted_at).map((c) => dayOf(c.submitted_at!));
  return [{ key: 'opened', label: 'Cases opened', points: ds.map((x) => ({ x, y: opened.filter((d) => d === x).length })) },
    { key: 'sent', label: 'Sent to Visa team', points: ds.map((x) => ({ x, y: sent.filter((d) => d === x).length })) }];
}
