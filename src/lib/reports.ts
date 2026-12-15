// Admin reports center: every number is computed here, in plain functions, so the page, the Excel file and
// Google Sheets always agree. Times are Cairo time unless noted; appointments are Kuwait time.
import { addDays, normalizeStart } from './periods';
import { cairoDate, cairoTime, kuwaitDateTime, zonedToUtc } from './tz';
import { caseAlert, DEFAULT_SLA, type VisaSla } from './visa-alerts';
import type { AttendanceRow } from './roster';

export const TIMEFRAMES = ['today', 'this_week', 'this_month', 'last_month', 'custom'] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];
export const TF_LABEL: Record<Timeframe, string> = { today: 'Today', this_week: 'This Week', this_month: 'This Month', last_month: 'Last Month', custom: 'Custom' };
export const isTimeframe = (v: unknown): v is Timeframe => (TIMEFRAMES as readonly unknown[]).includes(v);
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export type Range = { tf: Timeframe; from: string; to: string; label: string };
export function resolveRange(tf: Timeframe, today: string, from?: string, to?: string): Range {
  if (tf === 'today') return { tf, from: today, to: today, label: TF_LABEL.today };
  if (tf === 'this_week') return { tf, from: normalizeStart('week', today), to: today, label: TF_LABEL.this_week };
  if (tf === 'this_month') return { tf, from: normalizeStart('month', today), to: today, label: TF_LABEL.this_month };
  if (tf === 'last_month') { const first = normalizeStart('month', today); const prevFirst = normalizeStart('month', addDays(first, -1)); return { tf, from: prevFirst, to: addDays(first, -1), label: TF_LABEL.last_month }; }
  let f = from && ISO.test(from) ? from : today, t = to && ISO.test(to) ? to : f;
  if (f > t) [f, t] = [t, f];
  // at most one year in one report
  if (+new Date(t) - +new Date(f) > 366 * 864e5) f = addDays(t, -366);
  return { tf, from: f, to: t, label: `${f} to ${t}` };
}
export const rangeUtc = (r: Range) => ({ start: zonedToUtc(r.from, 0), end: zonedToUtc(addDays(r.to, 1), 0) });
export const reportFilename = (r: Range, today: string) => `Sawah_Performance_Report_${(r.tf === 'custom' ? `${r.from}_to_${r.to}` : TF_LABEL[r.tf]).replace(/\s+/g, '_')}_${today}.xlsx`;

// ---------- inputs ----------
export type Person = { id: string; full_name: string; department: string; role: string; respond_agent_name: string | null };
export type Shift = { id: string; user_id: string; department: string; shift_label: string; start_at: string; end_at: string };
export type Activity = { activity_date: string; user_name: string; profile_id: string | null; first_activity_at: string | null; last_activity_at: string | null };
export type CaseRow = {
  id: string; case_no: number; client_name: string; country: string; visa_type: string; status: string; returned_to: string | null;
  created_by: string; submitted_by: string | null; assigned_visa: string | null; booked_by: string | null; client_notified_by: string | null;
  created_at: string; submitted_at: string | null; claimed_at: string | null; booked_at: string | null; appointment_at: string | null;
  appointment_ref: string | null; client_notified_at: string | null; travel_from: string | null;
};
export type LogRow = { case_id: string; actor_id: string | null; actor_name: string | null; actor_role: string | null; action: string; detail: string; created_at: string };
export type ConvRow = { report_date: string; user_name: string; profile_id: string | null; conversations_assigned: number | null; avg_first_assign_first_response_s: number | null; comment: string | null };
export type SlaRow = { profile_id: string; audit_date: string; snoozed_chats: number; improper_chats: number; note: string | null };
export type ReportInput = {
  range: Range; now: number; people: Person[]; shifts: Shift[]; attendance: AttendanceRow[]; activity: Activity[];
  cases: CaseRow[]; log: LogRow[]; conv: ConvRow[]; sla: SlaRow[];
  dept?: string; agent?: string; graceMinutes?: number; idleMinutes?: number; visaSla?: VisaSla;
};

// ---------- outputs ----------
export type Flag = 'verified_late' | 'forgot_clock_in' | 'idle_after_clock_in' | 'no_show';
export const FLAG_LABEL: Record<Flag, string> = {
  verified_late: 'Verified Late', forgot_clock_in: 'Forgot Hub Clock-In', idle_after_clock_in: 'Idle After Clock-In', no_show: 'No clock-in and no respond.io activity',
};
export type AttLine = {
  date: string; user_id: string; name: string; department: string; shift: string; start_at: string; end_at: string;
  clock_in: string | null; clock_out: string | null; late_minutes: number; punctuality: 'on_time' | 'late' | 'not_clocked_in' | 'upcoming';
  first_activity: string | null; last_activity: string | null; activity_known: boolean; flags: Flag[];
};
export type PersonSummary = {
  user_id: string; name: string; department: string; shifts: number; on_time: number; late: number; not_clocked_in: number; avg_late: number | null;
  flags: Record<Flag, number>;
  sales: { created: number; submitted: number; notified: number; avg_notify_h: number | null };
  visa: { picked_up: number; booked: number; avg_book_h: number | null; returned_to_visa: number };
};
export type LedgerLine = {
  case_no: number; client: string; country: string; visa_type: string; status: string; sales_agent: string; visa_agent: string;
  submitted: string; picked_up: string; booked: string; appointment_kw: string; appointment_ref: string; notified: string;
  hours_to_book: number | null; hours_to_notify: number | null; alert: string;
};
export type SlaLine = { date: string; name: string; department: string; assigned: number | null; avg_first_response_s: number | null; snoozed: number; improper: number; comment: string };
export type TimelineLine = { at: string; case_no: number | null; client: string; action: string; actor: string; role: string; detail: string };
export type Report = {
  range: Range; generated_at: string; filters: { dept: string; agent: string };
  attendance: AttLine[]; people: PersonSummary[]; ledger: LedgerLine[]; sla: SlaLine[]; timeline: TimelineLine[];
  totals: {
    shifts: number; on_time: number; late: number; not_clocked_in: number; punctuality_pct: number | null; flags: Record<Flag, number>;
    cases_created: number; submitted: number; booked: number; notified: number; avg_book_h: number | null; avg_notify_h: number | null;
    open_red: number; open_amber: number; conversations: number; avg_first_response_s: number | null; snoozed: number; improper: number;
    activity_days: number;
  };
};

const H = 3600e3, M = 60e3;
const mean = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
const hoursBetween = (a: string | null, b: string | null) => (a && b ? Math.max(0, Math.round(((+new Date(b) - +new Date(a)) / H) * 10) / 10) : null);
const inRange = (iso: string | null, s: number, e: number) => !!iso && +new Date(iso) >= s && +new Date(iso) < e;
const noFlags = (): Record<Flag, number> => ({ verified_late: 0, forgot_clock_in: 0, idle_after_clock_in: 0, no_show: 0 });
const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

// Cross-check one shift against the hub clock-in and the respond.io activity log for that day.
export function attendanceFlags(a: { start_at: string; end_at: string; clock_in: string | null; first_activity: string | null; activity_known: boolean }, now: number, grace = 5, idle = 30): Flag[] {
  if (now < +new Date(a.start_at) + grace * M) return []; // too early to judge
  const start = +new Date(a.start_at), end = +new Date(a.end_at), cin = a.clock_in ? +new Date(a.clock_in) : null;
  const act = a.first_activity ? +new Date(a.first_activity) : null;
  const actInShift = act != null && act >= start - 60 * M && act < end;
  const flags: Flag[] = [];
  if (cin != null) {
    const late = cin > start + grace * M;
    if (late && a.activity_known && (!actInShift || act! > start + grace * M)) flags.push('verified_late');
    if (a.activity_known && (!actInShift || act! - Math.max(cin, start) > idle * M)) flags.push('idle_after_clock_in');
  } else if (a.activity_known && actInShift) {
    flags.push('forgot_clock_in');
    if (act! > start + grace * M) flags.push('verified_late');
  } else if (a.activity_known && now >= end) flags.push('no_show');
  return flags;
}

export function buildReport(inp: ReportInput): Report {
  const { range, now } = inp; const grace = inp.graceMinutes ?? 5, idle = inp.idleMinutes ?? 30; const slaCfg = inp.visaSla ?? DEFAULT_SLA;
  const u = rangeUtc(range); const start = +new Date(u.start), end = +new Date(u.end);
  const dept = inp.dept && inp.dept !== 'all' ? inp.dept : 'all', agent = inp.agent && inp.agent !== 'all' ? inp.agent : 'all';
  const byId = new Map(inp.people.map((p) => [p.id, p]));
  const keep = (uid: string | null | undefined) => !!uid && (agent === 'all' || uid === agent) && (dept === 'all' || byId.get(uid)?.department === dept);
  const nm = (uid: string | null | undefined) => (uid ? byId.get(uid)?.full_name ?? 'Unknown' : '');

  // respond.io activity: by profile (matched at import) or by name, per Cairo date
  const actDates = new Set(inp.activity.map((a) => a.activity_date));
  const actFor = (p: Person, date: string) => inp.activity.find((a) => a.activity_date === date && (a.profile_id === p.id || (!a.profile_id && [norm(p.respond_agent_name), norm(p.full_name)].includes(norm(a.user_name)))));

  const attendance: AttLine[] = inp.shifts.filter((s) => keep(s.user_id) && inRange(s.start_at, start, end)).sort((a, b) => +new Date(a.start_at) - +new Date(b.start_at)).map((s) => {
    const p = byId.get(s.user_id); const date = cairoDate(s.start_at); const a = inp.attendance.find((x) => x.shift_id === s.id);
    const act = p ? actFor(p, date) : undefined; const known = actDates.has(date);
    const punctuality = a ? a.punctuality : now < +new Date(s.start_at) ? 'upcoming' as const : 'not_clocked_in' as const;
    const late_minutes = a ? a.late_minutes : punctuality === 'not_clocked_in' ? Math.max(0, Math.floor((Math.min(now, +new Date(s.end_at)) - +new Date(s.start_at)) / M)) : 0;
    const line = { date, user_id: s.user_id, name: p?.full_name ?? 'Unknown', department: s.department, shift: s.shift_label, start_at: s.start_at, end_at: s.end_at,
      clock_in: a?.clocked_in_at ?? null, clock_out: a?.clocked_out_at ?? null, late_minutes, punctuality,
      first_activity: act?.first_activity_at ?? null, last_activity: act?.last_activity_at ?? null, activity_known: known, flags: [] as Flag[] };
    line.flags = attendanceFlags(line, now, grace, idle);
    return line;
  });

  const logIn = inp.log.filter((l) => inRange(l.created_at, start, end));
  const caseById = new Map(inp.cases.map((c) => [c.id, c]));
  // a case is in the ledger when it was created, submitted, booked or notified in the range, or had any logged action in it
  const touched = new Set(logIn.map((l) => l.case_id));
  const ledgerCases = inp.cases.filter((c) => (touched.has(c.id) || [c.created_at, c.submitted_at, c.booked_at, c.client_notified_at].some((x) => inRange(x, start, end)))
    && (agent === 'all' && dept === 'all' ? true : keep(c.submitted_by ?? c.created_by) || keep(c.booked_by) || keep(c.assigned_visa)));
  const ledger: LedgerLine[] = ledgerCases.sort((a, b) => b.case_no - a.case_no).map((c) => {
    const al = caseAlert(c, now, slaCfg);
    return { case_no: c.case_no, client: c.client_name, country: c.country, visa_type: c.visa_type, status: c.status,
      sales_agent: nm(c.submitted_by ?? c.created_by), visa_agent: nm(c.booked_by ?? c.assigned_visa),
      submitted: fmtC(c.submitted_at), picked_up: fmtC(c.claimed_at), booked: fmtC(c.booked_at), appointment_kw: c.appointment_at ? kuwaitDateTime(c.appointment_at) : '',
      appointment_ref: c.appointment_ref ?? '', notified: fmtC(c.client_notified_at),
      hours_to_book: hoursBetween(c.submitted_at, c.booked_at), hours_to_notify: hoursBetween(c.booked_at, c.client_notified_at),
      alert: al.level ? `${al.level.toUpperCase()}: ${al.reasons.map((r) => r.key.replace(/_/g, ' ')).join(', ')}` : al.badge ? `Appointment ${al.badge}` : '' };
  });

  const people: PersonSummary[] = inp.people.filter((p) => keep(p.id)).map((p) => {
    const mine = attendance.filter((a) => a.user_id === p.id && a.punctuality !== 'upcoming');
    const flags = noFlags(); mine.forEach((a) => a.flags.forEach((f) => flags[f]++));
    const acts = (a: string) => logIn.filter((l) => l.actor_id === p.id && l.action === a);
    const booked = acts('appointment_booked').map((l) => caseById.get(l.case_id)).filter(Boolean) as CaseRow[];
    const notified = acts('client_notified').map((l) => caseById.get(l.case_id)).filter(Boolean) as CaseRow[];
    const lateOnes = mine.filter((a) => a.punctuality === 'late');
    return {
      user_id: p.id, name: p.full_name, department: p.department, shifts: mine.length,
      on_time: mine.filter((a) => a.punctuality === 'on_time').length, late: lateOnes.length, not_clocked_in: mine.filter((a) => a.punctuality === 'not_clocked_in').length,
      avg_late: mean(lateOnes.map((a) => a.late_minutes)), flags,
      sales: { created: acts('case_created').length, submitted: acts('submitted_to_visa').length, notified: notified.length,
        avg_notify_h: mean(notified.map((c) => hoursBetween(c.booked_at, c.client_notified_at)).filter((x): x is number => x != null)) },
      visa: { picked_up: acts('visa_processing_started').length, booked: booked.length,
        avg_book_h: mean(booked.map((c) => hoursBetween(c.submitted_at, c.booked_at)).filter((x): x is number => x != null)),
        returned_to_visa: logIn.filter((l) => l.action === 'return_visa' && caseById.get(l.case_id)?.booked_by === p.id).length },
    };
  }).filter((x) => x.shifts || x.sales.created || x.sales.submitted || x.sales.notified || x.visa.picked_up || x.visa.booked || agent !== 'all')
    .sort((a, b) => a.department.localeCompare(b.department) || a.name.localeCompare(b.name));

  const sla: SlaLine[] = [];
  const convIn = inp.conv.filter((r) => r.report_date >= range.from && r.report_date <= range.to);
  const pid = (r: ConvRow) => r.profile_id ?? inp.people.find((p) => [norm(p.respond_agent_name), norm(p.full_name)].includes(norm(r.user_name)))?.id ?? null;
  for (const r of convIn) {
    const id = pid(r); if ((dept !== 'all' || agent !== 'all') && !keep(id)) continue;
    const a = inp.sla.find((x) => x.profile_id === id && x.audit_date === r.report_date);
    sla.push({ date: r.report_date, name: id ? nm(id) : r.user_name, department: id ? byId.get(id)?.department ?? '' : '', assigned: r.conversations_assigned,
      avg_first_response_s: r.avg_first_assign_first_response_s, snoozed: a?.snoozed_chats ?? 0, improper: a?.improper_chats ?? 0, comment: [r.comment, a?.note].filter(Boolean).join(' · ') });
  }
  for (const a of inp.sla.filter((x) => x.audit_date >= range.from && x.audit_date <= range.to && keep(x.profile_id)))
    if (!sla.some((l) => l.date === a.audit_date && l.name === nm(a.profile_id)))
      sla.push({ date: a.audit_date, name: nm(a.profile_id), department: byId.get(a.profile_id)?.department ?? '', assigned: null, avg_first_response_s: null, snoozed: a.snoozed_chats, improper: a.improper_chats, comment: a.note ?? '' });
  sla.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));

  const timeline: TimelineLine[] = logIn.filter((l) => agent === 'all' && dept === 'all' ? true : keep(l.actor_id) || ledgerCases.some((c) => c.id === l.case_id))
    .sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at))
    .map((l) => { const c = caseById.get(l.case_id); return { at: fmtC(l.created_at), case_no: c?.case_no ?? null, client: c?.client_name ?? '', action: l.action, actor: l.actor_name ?? '', role: l.actor_role ?? '', detail: l.detail }; });

  const judged = attendance.filter((a) => a.punctuality !== 'upcoming');
  const flags = noFlags(); judged.forEach((a) => a.flags.forEach((f) => flags[f]++));
  const count = (act: string) => logIn.filter((l) => l.action === act && (agent === 'all' && dept === 'all' ? true : keep(l.actor_id))).length;
  const openNow = inp.cases.filter((c) => agent === 'all' && dept === 'all' ? true : keep(c.submitted_by ?? c.created_by) || keep(c.booked_by) || keep(c.assigned_visa)).map((c) => caseAlert(c, now, slaCfg));
  const respSecs = sla.map((s) => s.avg_first_response_s).filter((x): x is number => x != null);
  const onTime = judged.filter((a) => a.punctuality === 'on_time').length;
  return {
    range, generated_at: new Date(now).toISOString(), filters: { dept, agent: agent === 'all' ? 'all' : nm(agent) },
    attendance, people, ledger, sla, timeline,
    totals: {
      shifts: judged.length, on_time: onTime, late: judged.filter((a) => a.punctuality === 'late').length, not_clocked_in: judged.filter((a) => a.punctuality === 'not_clocked_in').length,
      punctuality_pct: judged.length ? Math.round((onTime / judged.length) * 1000) / 10 : null, flags,
      cases_created: count('case_created'), submitted: count('submitted_to_visa'), booked: count('appointment_booked'), notified: count('client_notified'),
      avg_book_h: mean(ledgerCases.filter((c) => inRange(c.booked_at, start, end)).map((c) => hoursBetween(c.submitted_at, c.booked_at)).filter((x): x is number => x != null)),
      avg_notify_h: mean(ledgerCases.filter((c) => inRange(c.client_notified_at, start, end)).map((c) => hoursBetween(c.booked_at, c.client_notified_at)).filter((x): x is number => x != null)),
      open_red: openNow.filter((a) => a.level === 'red').length, open_amber: openNow.filter((a) => a.level === 'amber').length,
      conversations: sla.reduce((a, s) => a + (s.assigned ?? 0), 0), avg_first_response_s: respSecs.length ? Math.round(respSecs.reduce((a, b) => a + b, 0) / respSecs.length) : null,
      snoozed: sla.reduce((a, s) => a + s.snoozed, 0), improper: sla.reduce((a, s) => a + s.improper, 0),
      activity_days: [...actDates].filter((d) => d >= range.from && d <= range.to).length,
    },
  };
}
function fmtC(iso: string | null) { return iso ? `${cairoDate(iso)} ${cairoTime(iso)}` : ''; }
const mmss = (s: number | null) => (s == null ? '' : `${Math.floor(s / 60)}m ${String(Math.round(s % 60)).padStart(2, '0')}s`);

// ---------- spreadsheet tabs (arrays of rows) shared by the Excel export and Google Sheets ----------
export type Sheet = { name: string; rows: (string | number | null)[][] };
export const SHEET_NAMES = ['Executive Summary', 'Punctuality & Attendance', 'Sales & Visa Performance', 'Visa Cases Ledger', 'Respond_io SLA Breakdown'] as const;
export function reportSheets(r: Report, briefing?: string | null): Sheet[] {
  const T = r.totals;
  const summary: Sheet['rows'] = [
    ['Sawah Hub performance report'], ['Timeframe', r.range.label], ['Dates (Cairo)', `${r.range.from} to ${r.range.to}`],
    ['Department', r.filters.dept === 'all' ? 'All departments' : r.filters.dept], ['Agent', r.filters.agent === 'all' ? 'All agents' : r.filters.agent],
    ['Generated', fmtC(r.generated_at)], [],
    ['Attendance'], ['Shifts judged', T.shifts], ['On time', T.on_time], ['Late', T.late], ['Not clocked in', T.not_clocked_in], ['Punctuality %', T.punctuality_pct],
    ...(Object.keys(FLAG_LABEL) as Flag[]).map((f) => [FLAG_LABEL[f], T.flags[f]]),
    ['Days with a respond.io activity log', T.activity_days], [],
    ['Visa handover'], ['Cases created', T.cases_created], ['Submitted to Visa', T.submitted], ['Appointments booked', T.booked], ['Clients notified', T.notified],
    ['Avg hours submit → booked', T.avg_book_h], ['Avg hours booked → client notified', T.avg_notify_h], ['Open cases RED now', T.open_red], ['Open cases AMBER now', T.open_amber], [],
    ['respond.io'], ['Conversations assigned', T.conversations], ['Avg first response (daily reports)', mmss(T.avg_first_response_s)], ['Snoozed chats (SLA audit)', T.snoozed], ['Improperly answered chats', T.improper],
    ['CSAT', 'Not in the respond.io export, so not included'],
  ];
  if (briefing) summary.push([], ['AI briefing'], ...briefing.split('\n').filter((l) => l.trim()).map((l) => [l]));
  return [
    { name: SHEET_NAMES[0], rows: summary },
    { name: SHEET_NAMES[1], rows: [['Date', 'Name', 'Department', 'Shift', 'Scheduled start', 'Scheduled end', 'Hub clock-in', 'Hub clock-out', 'Late (min)', 'Punctuality', 'respond.io first activity', 'respond.io last activity', 'Flags'],
      ...r.attendance.map((a) => [a.date, a.name, a.department, a.shift, cairoTime(a.start_at), cairoTime(a.end_at), cairoTime(a.clock_in), cairoTime(a.clock_out), a.late_minutes,
        a.punctuality.replace(/_/g, ' '), a.activity_known ? cairoTime(a.first_activity) || 'no activity' : 'no log', a.activity_known ? cairoTime(a.last_activity) : '', a.flags.map((f) => FLAG_LABEL[f]).join(', ')])] },
    { name: SHEET_NAMES[2], rows: [['Name', 'Department', 'Shifts', 'On time', 'Late', 'Not clocked in', 'Avg late (min)', ...(Object.keys(FLAG_LABEL) as Flag[]).map((f) => FLAG_LABEL[f]),
      'Cases created', 'Submitted to Visa', 'Clients notified', 'Avg h to notify', 'Requests picked up', 'Appointments booked', 'Avg h submit → booked', 'Returned to Visa'],
      ...r.people.map((p) => [p.name, p.department, p.shifts, p.on_time, p.late, p.not_clocked_in, p.avg_late, ...(Object.keys(FLAG_LABEL) as Flag[]).map((f) => p.flags[f]),
        p.sales.created, p.sales.submitted, p.sales.notified, p.sales.avg_notify_h, p.visa.picked_up, p.visa.booked, p.visa.avg_book_h, p.visa.returned_to_visa])] },
    { name: SHEET_NAMES[3], rows: [['Case', 'Client', 'Country', 'Visa type', 'Status', 'Sales agent', 'Visa agent', 'Submitted', 'Picked up', 'Booked', 'Appointment (Kuwait)', 'Reference', 'Client notified', 'Hours to book', 'Hours to notify', 'Alert now'],
      ...r.ledger.map((l) => [`VC-${l.case_no}`, l.client, l.country, l.visa_type, l.status.replace(/_/g, ' '), l.sales_agent, l.visa_agent, l.submitted, l.picked_up, l.booked, l.appointment_kw, l.appointment_ref, l.notified, l.hours_to_book, l.hours_to_notify, l.alert])] },
    { name: SHEET_NAMES[4], rows: [['Date', 'Agent', 'Department', 'Conversations assigned', 'Avg first response', 'Avg first response (s)', 'Snoozed chats', 'Improper chats', 'Comment'],
      ...r.sla.map((s) => [s.date, s.name, s.department, s.assigned, mmss(s.avg_first_response_s), s.avg_first_response_s == null ? null : Math.round(s.avg_first_response_s), s.snoozed, s.improper, s.comment])] },
  ];
}

// Compact numbers for the optional AI briefing (no client names or phone numbers leave the server)
export function briefingSnapshot(r: Report) {
  return { timeframe: r.range.label, from: r.range.from, to: r.range.to, filters: r.filters, totals: r.totals,
    people: r.people.map((p) => ({ name: p.name, department: p.department, shifts: p.shifts, on_time: p.on_time, late: p.late, not_clocked_in: p.not_clocked_in, avg_late: p.avg_late, flags: p.flags, sales: p.sales, visa: p.visa })) };
}
