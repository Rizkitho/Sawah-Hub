export type PeriodType = 'day' | 'week' | 'month' | 'year';
export const PERIODS: PeriodType[] = ['day', 'week', 'month', 'year'];
export const PREV_LABEL: Record<PeriodType, string> = { day: 'yesterday', week: 'last week', month: 'last month', year: 'last year' };
const d = (s: string) => new Date(`${s}T00:00:00Z`);
const iso = (x: Date) => x.toISOString().slice(0, 10);
export const isPeriod = (v: unknown): v is PeriodType => PERIODS.includes(v as PeriodType);
export const isIsoDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(+d(s));
// A period is identified by its first day: the day itself, the Monday of the week, the 1st of the month, or 1 January
export function normalizeStart(t: PeriodType, s: string): string {
  const x = d(s);
  if (t === 'week') x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  if (t === 'month') x.setUTCDate(1);
  if (t === 'year') { x.setUTCMonth(0); x.setUTCDate(1); }
  return iso(x);
}
export function prevStart(t: PeriodType, s: string): string {
  const x = d(s);
  if (t === 'day') x.setUTCDate(x.getUTCDate() - 1);
  else if (t === 'week') x.setUTCDate(x.getUTCDate() - 7);
  else if (t === 'month') x.setUTCMonth(x.getUTCMonth() - 1);
  else x.setUTCFullYear(x.getUTCFullYear() - 1);
  return iso(x);
}
export function periodEnd(t: PeriodType, s: string): string {
  const x = d(s);
  if (t === 'week') x.setUTCDate(x.getUTCDate() + 6);
  else if (t === 'month') { x.setUTCMonth(x.getUTCMonth() + 1); x.setUTCDate(0); }
  else if (t === 'year') { x.setUTCFullYear(x.getUTCFullYear() + 1); x.setUTCDate(x.getUTCDate() - 1); }
  return iso(x);
}
export const cairoToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
export const addDays = (s: string, n: number) => { const x = d(s); x.setUTCDate(x.getUTCDate() + n); return iso(x); };
