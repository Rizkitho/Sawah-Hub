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

/** Month-to-date sold vs target per agent, with the pace needed for the rest of the month. */
export function targetProgress(leads: L[], targets: { agent_id: string; target_sales: number }[], agents: { id: string; full_name: string }[], today: string) {
  const month = today.slice(0, 7);
  const dim = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate(); const day = +today.slice(8, 10);
  return agents.map((a) => {
    const target = targets.find((t) => t.agent_id === a.id)?.target_sales ?? null;
    const sold = leads.filter((l) => l.agent_id === a.id && l.status === 'sold' && l.work_date.startsWith(month)).length;
    const expected = target === null ? null : Math.round((target * day) / dim);
    return { id: a.id, name: a.full_name, sold, target, expected, pct: target ? Math.min(100, Math.round((100 * sold) / target)) : null, onPace: expected === null ? null : sold >= expected };
  });
}
