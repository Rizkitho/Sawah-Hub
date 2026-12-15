// Highlights for unbooked requests, unnotified appointments and upcoming appointments.
// Pure functions so the same rules drive the case list, the case page, the dashboard and the admin report.
export type VisaSla = {
  unbooked_amber_hours: number; unbooked_red_hours: number; travel_red_days: number;
  notify_amber_hours: number; notify_red_appointment_hours: number;
};
export const DEFAULT_SLA: VisaSla = { unbooked_amber_hours: 24, unbooked_red_hours: 48, travel_red_days: 7, notify_amber_hours: 4, notify_red_appointment_hours: 48 };
export const readSla = (v: unknown): VisaSla => {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const n = (k: keyof VisaSla) => (typeof o[k] === 'number' && (o[k] as number) >= 0 ? (o[k] as number) : DEFAULT_SLA[k]);
  return { unbooked_amber_hours: n('unbooked_amber_hours'), unbooked_red_hours: n('unbooked_red_hours'), travel_red_days: n('travel_red_days'), notify_amber_hours: n('notify_amber_hours'), notify_red_appointment_hours: n('notify_red_appointment_hours') };
};

export type AlertCase = {
  status: string; returned_to: string | null; submitted_at: string | null; travel_from: string | null;
  booked_at: string | null; appointment_at: string | null;
};
export type Level = 'red' | 'amber' | null;
export type ReasonKey = 'unbooked_overdue' | 'unbooked_waiting' | 'travel_soon' | 'unnotified_waiting' | 'appointment_soon_unnotified';
export type CaseAlert = { level: Level; reasons: { key: ReasonKey; hours?: number; days?: number }[]; badge: 'today' | 'tomorrow' | null };

const H = 3600e3;
// Calendar date in Kuwait (appointments happen there)
export const kuwaitDate = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuwait' }).format(new Date(ms));
const dayDiff = (a: string, b: string) => Math.round((+new Date(`${a}T00:00:00Z`) - +new Date(`${b}T00:00:00Z`)) / 864e5);

export const isUnbooked = (c: AlertCase) => c.status === 'submitted' || c.status === 'processing' || (c.status === 'returned' && c.returned_to === 'visa');

export function caseAlert(c: AlertCase, now: number, sla: VisaSla = DEFAULT_SLA): CaseAlert {
  const reasons: CaseAlert['reasons'] = []; let level: Level = null;
  const up = (l: Exclude<Level, null>) => { if (l === 'red' || level === null) level = l; };
  if (isUnbooked(c) && c.submitted_at) {
    const h = (now - +new Date(c.submitted_at)) / H;
    if (h > sla.unbooked_red_hours) { up('red'); reasons.push({ key: 'unbooked_overdue', hours: Math.floor(h) }); }
    else if (h > sla.unbooked_amber_hours) { up('amber'); reasons.push({ key: 'unbooked_waiting', hours: Math.floor(h) }); }
    if (c.travel_from) {
      const d = dayDiff(c.travel_from, kuwaitDate(now));
      if (d <= sla.travel_red_days) { up('red'); reasons.push({ key: 'travel_soon', days: d }); }
    }
  }
  if (c.status === 'booked' && c.booked_at) {
    const h = (now - +new Date(c.booked_at)) / H;
    const untilAppt = c.appointment_at ? (+new Date(c.appointment_at) - now) / H : Infinity;
    if (untilAppt <= sla.notify_red_appointment_hours) { up('red'); reasons.push({ key: 'appointment_soon_unnotified', hours: Math.max(0, Math.floor(untilAppt)) }); }
    if (h > sla.notify_amber_hours) { up('amber'); reasons.push({ key: 'unnotified_waiting', hours: Math.floor(h) }); }
  }
  let badge: CaseAlert['badge'] = null;
  if (c.appointment_at && (c.status === 'booked' || c.status === 'client_notified')) {
    const d = dayDiff(kuwaitDate(+new Date(c.appointment_at)), kuwaitDate(now));
    badge = d === 0 ? 'today' : d === 1 ? 'tomorrow' : null;
  }
  return { level, reasons, badge };
}
