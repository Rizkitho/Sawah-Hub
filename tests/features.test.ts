import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { zonedToUtc, cairoDate } from '../src/lib/tz';
import { caseAlert, DEFAULT_SLA } from '../src/lib/visa-alerts';
import { clockState } from '../src/lib/clock';
import { statusFor, punctualityFor, type AttendanceRow } from '../src/lib/roster';
import { attendanceFlags, buildReport, reportFilename, reportSheets, resolveRange, SHEET_NAMES } from '../src/lib/reports';
import { buildWorkbook } from '../src/lib/reports-xlsx';
import { parseActivity } from '../src/lib/activity-import';
import { missingArabic, t as tr, tk } from '../src/lib/i18n';
import { cacheKey, templateText, TRANSLATE_MODEL } from '../src/lib/ai/translate';
// @ts-expect-error plain .mjs seed helper
import { buildTemplates, classify } from '../scripts/visa-seed-lib.mjs';

let n = 0; const t = (name: string, f: () => void) => Promise.resolve().then(f).then(() => { n++; console.log('PASS', name); }).catch((e) => { console.log('FAIL', name, '\n  ', e.message); process.exitCode = 1; });
const H = 3600e3, MIN = 60e3; const at = (iso: string) => +new Date(iso);
const NOW = at('2026-12-15T10:00:00Z'); // 12:00 Cairo, 13:00 Kuwait
const base = { status: 'submitted', returned_to: null, submitted_at: null as string | null, travel_from: null as string | null, booked_at: null as string | null, appointment_at: null as string | null };

(async () => {
  await t('time zones: Cairo and Kuwait wall clock to UTC', () => {
    assert.equal(zonedToUtc('2026-12-15', 9 * 3600), '2026-12-15T07:00:00.000Z');
    assert.equal(zonedToUtc('2026-12-15', 9 * 3600, 'Asia/Kuwait'), '2026-12-15T06:00:00.000Z');
    assert.equal(cairoDate('2026-12-15T22:30:00Z'), '2026-12-16');
  });
  await t('visa alerts: unbooked amber after 24h, red after 48h, red when travel within 7 days', () => {
    assert.equal(caseAlert({ ...base, submitted_at: new Date(NOW - 10 * H).toISOString() }, NOW).level, null);
    assert.equal(caseAlert({ ...base, submitted_at: new Date(NOW - 25 * H).toISOString() }, NOW).level, 'amber');
    assert.equal(caseAlert({ ...base, submitted_at: new Date(NOW - 49 * H).toISOString() }, NOW).reasons[0].key, 'unbooked_overdue');
    const travel = caseAlert({ ...base, submitted_at: new Date(NOW - 2 * H).toISOString(), travel_from: '2026-12-20' }, NOW);
    assert.equal(travel.level, 'red'); assert.deepEqual(travel.reasons[0], { key: 'travel_soon', days: 5 });
    assert.equal(caseAlert({ ...base, status: 'returned', returned_to: 'sales', submitted_at: new Date(NOW - 60 * H).toISOString() }, NOW).level, null, 'with Sales, not unbooked');
  });
  await t('visa alerts: unnotified amber after 4h, red when appointment within 48h; today/tomorrow badges', () => {
    const b = { ...base, status: 'booked' };
    assert.equal(caseAlert({ ...b, booked_at: new Date(NOW - 5 * H).toISOString(), appointment_at: new Date(NOW + 10 * 864e5).toISOString() }, NOW).level, 'amber');
    const soon = caseAlert({ ...b, booked_at: new Date(NOW - 1 * H).toISOString(), appointment_at: '2026-12-16T07:00:00Z' }, NOW);
    assert.equal(soon.level, 'red'); assert.equal(soon.badge, 'tomorrow');
    const done = caseAlert({ ...b, status: 'client_notified', booked_at: new Date(NOW - 9 * H).toISOString(), appointment_at: '2026-12-15T15:00:00Z' }, NOW);
    assert.equal(done.level, null); assert.equal(done.badge, 'today');
    assert.equal(DEFAULT_SLA.notify_amber_hours, 4);
  });
  const shift = { id: 's1', start_at: '2026-12-15T07:00:00Z', end_at: '2026-12-15T15:00:00Z', shift_label: 'Morning' };
  const att = (o: Partial<AttendanceRow> = {}): AttendanceRow => ({ shift_id: 's1', user_id: 'u', clocked_in_at: '2026-12-15T07:20:00Z', clocked_out_at: null, late_minutes: 20, punctuality: 'late', ...o });
  await t('clock: running late, in shift with late badge, upcoming, offline after the end', () => {
    assert.deepEqual(clockState([shift], [], NOW), { kind: 'running_late', shift, minutes: 180 });
    assert.equal(clockState([shift], [att()], NOW).kind, 'in_shift');
    const early = clockState([shift], [], at('2026-12-15T06:30:00Z')); assert.equal(early.kind, 'upcoming'); assert.equal((early as any).canClockIn, true);
    assert.equal((clockState([shift], [], at('2026-12-15T04:00:00Z')) as any).canClockIn, false);
    assert.equal(clockState([shift], [att({ clocked_out_at: '2026-12-15T15:00:00Z' })], at('2026-12-15T16:00:00Z')).kind, 'ended');
    assert.equal(clockState([shift], [], at('2026-12-15T16:00:00Z')).kind, 'ended');
    assert.equal(clockState([], [], NOW).kind, 'none');
  });
  await t('roster: running late without clock-in, schedule-only fallback, punctuality', () => {
    assert.equal(statusFor(shift, [], NOW, []), 'late'); assert.equal(statusFor(shift, [], NOW), 'online');
    assert.equal(statusFor(shift, [], NOW, [att()]), 'online'); assert.equal(statusFor(shift, [{ shift_id: 's1' }], NOW, [att()]), 'break');
    assert.equal(statusFor(shift, [], at('2026-12-15T16:00:00Z'), []), 'offline');
    assert.deepEqual(punctualityFor(shift, [], NOW), { p: 'not_clocked_in', late: 180 });
  });
  await t('report flags: verified late, forgot clock-in, idle after clock-in, no show', () => {
    const s = { start_at: shift.start_at, end_at: shift.end_at };
    assert.deepEqual(attendanceFlags({ ...s, clock_in: '2026-12-15T07:20:00Z', first_activity: '2026-12-15T07:25:00Z', activity_known: true }, NOW), ['verified_late']);
    assert.deepEqual(attendanceFlags({ ...s, clock_in: '2026-12-15T07:20:00Z', first_activity: '2026-12-15T06:55:00Z', activity_known: true }, NOW), [], 'working in respond.io on time: not verified');
    assert.deepEqual(attendanceFlags({ ...s, clock_in: null, first_activity: '2026-12-15T07:01:00Z', activity_known: true }, NOW), ['forgot_clock_in']);
    assert.deepEqual(attendanceFlags({ ...s, clock_in: '2026-12-15T06:58:00Z', first_activity: '2026-12-15T08:10:00Z', activity_known: true }, NOW), ['idle_after_clock_in']);
    assert.deepEqual(attendanceFlags({ ...s, clock_in: null, first_activity: null, activity_known: true }, at('2026-12-15T16:00:00Z')), ['no_show']);
    assert.deepEqual(attendanceFlags({ ...s, clock_in: null, first_activity: null, activity_known: false }, NOW), [], 'no log uploaded: no flags');
  });
  await t('report ranges and file name', () => {
    assert.deepEqual(resolveRange('last_month', '2026-12-15'), { tf: 'last_month', from: '2026-11-01', to: '2026-11-30', label: 'Last Month' });
    assert.equal(resolveRange('this_week', '2026-12-15').from, '2026-12-14');
    assert.equal(resolveRange('custom', '2026-12-15', '2026-12-10', '2026-12-01').from, '2026-12-01');
    assert.equal(reportFilename(resolveRange('this_month', '2026-12-15'), '2026-12-15'), 'Sawah_Performance_Report_This_Month_2026-12-15.xlsx');
  });
  await t('report: builds every section and a 5-tab workbook', () => {
    const people = [{ id: 'u', full_name: 'Sara Sales', department: 'sales', role: 'agent', respond_agent_name: 'sara.s' }, { id: 'v', full_name: 'Victor Visa', department: 'visa', role: 'agent', respond_agent_name: null }];
    const c = { id: 'c1', case_no: 7, client_name: 'Client', country: 'France', visa_type: 'Tourist', status: 'client_notified', returned_to: null, created_by: 'u', submitted_by: 'u', assigned_visa: 'v', booked_by: 'v', client_notified_by: 'u',
      created_at: '2026-12-14T07:00:00Z', submitted_at: '2026-12-14T08:00:00Z', claimed_at: '2026-12-14T09:00:00Z', booked_at: '2026-12-14T20:00:00Z', appointment_at: '2026-12-20T07:00:00Z', appointment_ref: 'VFS1', client_notified_at: '2026-12-14T22:00:00Z', travel_from: null };
    const log = [['case_created', 'u', '07:00'], ['submitted_to_visa', 'u', '08:00'], ['visa_processing_started', 'v', '09:00'], ['appointment_booked', 'v', '20:00'], ['client_notified', 'u', '22:00']]
      .map(([action, actor, hhmm]) => ({ case_id: 'c1', actor_id: actor, actor_name: actor, actor_role: 'agent', action, detail: '', created_at: `2026-12-14T${hhmm}:00Z` }));
    const r = buildReport({ range: resolveRange('this_week', '2026-12-15'), now: NOW, people, shifts: [{ ...shift, user_id: 'u', department: 'sales' }], attendance: [att()],
      activity: [{ activity_date: '2026-12-15', user_name: 'sara.s', profile_id: null, first_activity_at: '2026-12-15T07:30:00Z', last_activity_at: null }],
      cases: [c], log, conv: [{ report_date: '2026-12-14', user_name: 'Sara Sales', profile_id: null, conversations_assigned: 40, avg_first_assign_first_response_s: 75, comment: null }],
      sla: [{ profile_id: 'u', audit_date: '2026-12-14', snoozed_chats: 2, improper_chats: 1, note: null }] });
    assert.deepEqual(r.attendance[0].flags, ['verified_late']);
    assert.equal(r.totals.booked, 1); assert.equal(r.totals.avg_book_h, 12); assert.equal(r.totals.avg_notify_h, 2);
    const sara = r.people.find((p) => p.user_id === 'u')!; assert.equal(sara.sales.submitted, 1); assert.equal(sara.sales.notified, 1); assert.equal(sara.late, 1);
    assert.equal(r.people.find((p) => p.user_id === 'v')!.visa.booked, 1);
    assert.equal(r.ledger[0].hours_to_book, 12); assert.equal(r.sla[0].snoozed, 2); assert.equal(r.timeline.length, 5);
    const visaOnly = buildReport({ range: resolveRange('this_week', '2026-12-15'), now: NOW, people, shifts: [{ ...shift, user_id: 'u', department: 'sales' }], attendance: [], activity: [], cases: [c], log, conv: [], sla: [], dept: 'visa' });
    assert.equal(visaOnly.attendance.length, 0); assert.equal(visaOnly.totals.cases_created, 0); assert.equal(visaOnly.totals.booked, 1);
    const sheets = reportSheets(r, '- Good week'); assert.deepEqual(sheets.map((s) => s.name), [...SHEET_NAMES]);
    const back = XLSX.read(XLSX.write(buildWorkbook(sheets), { type: 'buffer', bookType: 'xlsx' }), { type: 'buffer' });
    assert.deepEqual(back.SheetNames, [...SHEET_NAMES]); assert.ok(sheets[0].rows.some((row) => row[0] === '- Good week'));
  });
  await t('respond.io activity import: csv, times in Cairo, duplicates and totals', () => {
    const r = parseActivity(`User,First Activity,Last Activity\nsara.s,09:05,17:01\nOmar,9:40 AM,2026-12-15 18:00\nsara.s,09:00,17:30\nTotal,,\nBad,lunch,`, '2026-12-15');
    assert.deepEqual(r.missing, []); assert.equal(r.rows.length, 3);
    const sara = r.rows.find((x) => x.user_name === 'sara.s')!; assert.equal(sara.first_activity_at, '2026-12-15T07:00:00.000Z', 'last duplicate wins');
    assert.equal(r.rows.find((x) => x.user_name === 'Omar')!.first_activity_at, '2026-12-15T07:40:00.000Z'); assert.equal(r.warnings.length, 1);
    assert.deepEqual(parseActivity('Name,Time\nx,1', '2026-12-15').missing, ['User', 'First Activity']);
  });
  await t('i18n: every English string has Egyptian Arabic, vars substitute, fallback', () => {
    assert.deepEqual(missingArabic(), []);
    assert.equal(tr('ar', 'clock.running_late', { n: 12 }), 'متأخر: 12 دقيقة'); assert.equal(tr('en', 'clock.running_late', { n: 12 }), 'Running late: 12 min');
    assert.equal(tk('ar', 'case.booked'), 'الميعاد اتحجز: بلّغ العميل'); assert.equal(tk('ar', 'not.a.key'), 'not.a.key');
  });
  await t('translator: cache key follows content; uses claude-haiku-4-5', () => {
    assert.equal(TRANSLATE_MODEL, 'claude-haiku-4-5');
    assert.notEqual(cacheKey('service', 'a', 'x'), cacheKey('service', 'a', 'y')); assert.equal(cacheKey('service', 'a', 'x'), cacheKey('service', 'a', 'x'));
    assert.match(templateText({ country: 'France', visa_type: 'Tourist', checklist: [{ label: 'Passport', kind: 'document', mandatory: true }] }), /France: Tourist[\s\S]*- Passport/);
  });
  await t('Kuwaiti visa seed: 71 templates, each with a checklist; classification', () => {
    const all = buildTemplates(); assert.equal(all.length, 71);
    assert.ok(all.every((x: any) => Array.isArray(x.checklist) && (x.availability !== 'available' || x.checklist.length > 0)));
    assert.equal(classify('Two passport photos (white background)').kind, 'photo');
  });
  console.log(`\n${n} feature tests passed`);
})();
