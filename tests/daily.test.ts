import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { parseDailyReport, DAILY_HEADERS, googleSheetCsvUrl } from '../src/lib/daily-report-import';
import { compareDaily, flagFor, type Person, type ReportRow } from '../src/lib/daily-compare';
let n = 0; const t = (name: string, f: () => void) => Promise.resolve().then(f).then(() => { n++; console.log('PASS', name); }).catch((e) => { console.log('FAIL', name, '\n  ', e.message); process.exitCode = 1; });
const H = [...DAILY_HEADERS, 'Comment'];
const xlsx = (aoa: unknown[][]) => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'S'); return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }); };

(async () => {
  await t('xlsx: four columns, durations as text, serial and units', () => {
    const r = parseDailyReport(xlsx([H, ['sara.ahmed', 120, '00:00:48', 'Busy day'], ['Hassan Ali', '72', '1m 10s', ''], ['Dana', 50, 90 / 86400, null], ['Total', 242, '', '']]));
    assert.deepEqual(r.missing, []); assert.equal(r.rows.length, 3, 'Total skipped');
    assert.equal(r.rows[0].conversations_assigned, 120); assert.equal(r.rows[0].avg_first_assign_first_response_s, 48); assert.equal(r.rows[0].comment, 'Busy day');
    assert.equal(r.rows[1].conversations_assigned, 72); assert.equal(r.rows[1].avg_first_assign_first_response_s, 70); assert.equal(r.rows[1].comment, null); assert.equal(r.rows[2].avg_first_assign_first_response_s, 90);
  });
  await t('csv (Google Sheets "Download as CSV")', () => {
    const r = parseDailyReport(Buffer.from(`User,Conversations Assigned,Average First Assignment to First Response Time,Comment\n"Ahmed, Sara",100,02:30,"Needs follow up, see notes"\nOmar,80,00:01:05,`));
    assert.equal(r.rows.length, 2); assert.equal(r.rows[0].user_name, 'Ahmed, Sara'); assert.equal(r.rows[0].avg_first_assign_first_response_s, 150); assert.equal(r.rows[0].comment, 'Needs follow up, see notes'); assert.equal(r.rows[1].avg_first_assign_first_response_s, 65);
  });
  await t('pasted text copied from Google Sheets or Excel (tab separated)', () => {
    const text = ['User', 'Conversations Assigned', 'Average First Assignment to First Response Time', 'Comment'].join('\t') + '\nsara.ahmed\t120\t00:00:48\tgood\nHassan Ali\t72\t1m 10s\t\n';
    const r = parseDailyReport(text); assert.deepEqual(r.missing, []); assert.equal(r.rows.length, 2); assert.equal(r.rows[0].avg_first_assign_first_response_s, 48); assert.equal(r.rows[1].avg_first_assign_first_response_s, 70);
  });
  await t('headers: stray spaces, case, "Comments" spelling, extra columns, title rows above', () => {
    const r = parseDailyReport(xlsx([['Daily report 14 Dec'], [], [' user ', ' Conversations  Assigned', 'average first assignment to first response time ', 'Comments', 'Shift'], ['Sara', 10, '00:00:10', 'ok', 'AM']]));
    assert.deepEqual(r.missing, []); assert.deepEqual(r.extra, ['shift']); assert.equal(r.rows[0].comment, 'ok');
  });
  await t('missing columns are named', () => {
    const r = parseDailyReport(xlsx([['User', 'Conversations Assigned'], ['A', 1]])); assert.deepEqual(r.missing, ['Average First Assignment to First Response']); assert.equal(r.rows.length, 0);
    assert.ok(parseDailyReport('nothing useful here').missing.length > 0);
  });
  await t('warnings for bad cells and duplicate users (last row wins)', () => {
    const r = parseDailyReport(xlsx([H, ['Sara', 'many', 'soon', ''], ['sara', 5, '00:00:05', 'again']]));
    assert.equal(r.rows.length, 1); assert.equal(r.rows[0].conversations_assigned, 5); assert.ok(r.warnings.some((w) => w.includes('not a number')) && r.warnings.some((w) => w.includes('more than once')));
  });
  const people: Person[] = [{ id: 's1', full_name: 'Sara Ahmed', department: 'sales' }, { id: 's2', full_name: 'Hassan Ali', department: 'sales' }, { id: 's3', full_name: 'Omar Sales', department: 'sales' }, { id: 'v1', full_name: 'Youssef Ali', department: 'visa' }];
  const rr = (name: string, id: string | null, a: number | null, f: number | null, c: string | null = null): ReportRow => ({ user_name: name, profile_id: id, conversations_assigned: a, avg_first_assign_first_response_s: f, comment: c });
  await t('flag: 10% tolerance either way', () => { assert.equal(flagFor(100, 95), 'match'); assert.equal(flagFor(100, 110), 'match'); assert.equal(flagFor(100, 89), 'fewer'); assert.equal(flagFor(100, 111), 'more'); assert.equal(flagFor(100, null), 'no_submission'); assert.equal(flagFor(0, 0), 'match'); assert.equal(flagFor(0, 4), 'more'); });
  await t('compare: team totals vs sales submissions, per agent flags, others, missing', () => {
    const report = [rr('sara.ahmed', 's1', 120, 48, 'busy'), rr('hassan.ali', 's2', 72, 70), rr('omar', 's3', 60, 90), rr('youssef.ali', 'v1', 50, 100), rr('ghost', null, 9, 30)];
    const subs = [{ user_id: 's1', chats_handled: 96, sales_added: 4, notes: 'slow CRM' }, { user_id: 's2', chats_handled: 71, sales_added: 2, notes: '' }, { user_id: 'v1', chats_handled: 40, sales_added: 0, notes: '' }];
    const c = compareDaily(report, subs, people, [rr('sara.ahmed', 's1', 110, 62), rr('hassan.ali', 's2', 80, 60)]);
    assert.equal(c.team.assigned, 252, 'sales team only (visa and unmatched excluded)'); assert.equal(c.team.handled, 167); assert.equal(c.team.diff, -85); assert.equal(c.team.sales, 6);
    assert.equal(Math.round(c.team.coverage! * 1000), 663); assert.deepEqual(c.team.missing, ['Omar Sales']); assert.equal(c.team.submitted, 2); assert.equal(c.team.inReport, 3);
    const by = Object.fromEntries(c.agents.map((a) => [a.name, a])); assert.equal(by['Sara Ahmed'].flag, 'fewer'); assert.equal(by['Sara Ahmed'].diff, -24); assert.equal(by['Hassan Ali'].flag, 'match'); assert.equal(by['Omar Sales'].flag, 'no_submission');
    assert.equal(by['Sara Ahmed'].responseDelta.good, true, 'faster first response than yesterday is good'); assert.equal(by['Hassan Ali'].responseDelta.good, false);
    assert.deepEqual(c.others.map((o) => o.name), ['youssef.ali', 'ghost']); assert.equal(c.others[0].department, 'visa'); assert.equal(c.others[1].matchedTo, null);
    assert.equal(c.team.prevAssigned, 190); assert.equal(c.team.assignedDelta.dir, 'up');
  });
  await t('compare: submitter missing from the report is listed; no previous day is fine', () => {
    const c = compareDaily([rr('sara', 's1', 10, 5)], [{ user_id: 's2', chats_handled: 30, sales_added: 1, notes: 'x' }], people);
    assert.equal(c.agents.find((a) => a.name === 'Hassan Ali')!.flag, 'not_in_report'); assert.equal(c.team.prevAssigned, null); assert.equal(c.team.assignedDelta.dir, 'none');
  });
  await t('all respond.io columns: optional ones are read when present, with or without "Time"', () => {
    const r = parseDailyReport(xlsx([['User', 'Team', 'Conversations Assigned', 'Conversations Closed', 'Unique Contacts Closed', 'Messages Sent', 'Comments', 'Average First Response Time', 'Average First Assignment to First Response', 'Average Response', 'Average Resolution Time', 'Average First Assignment to Close', 'Average Last Assignment to Close', 'Max Resolution', 'Max First Assignment to Close', 'Max Last Assignment to Close Time'],
      ['Karim', 'Sales', 40, 31, 29, 510, 'ok', '00:01:10', '00:00:45', '2m 5s', '1h 2m', '00:30:00', '00:20:00', '5h', '6h', '7h']]));
    assert.deepEqual(r.missing, []); assert.equal(r.optionalFound.length, 13); const k = r.rows[0] as any;
    assert.deepEqual([k.team, k.conversations_closed, k.unique_contacts_closed, k.messages_sent, k.comment], ['Sales', 31, 29, 510, 'ok']);
    assert.deepEqual([k.avg_first_response_s, k.avg_first_assign_first_response_s, k.avg_response_s, k.avg_resolution_s, k.max_last_assign_close_s], [70, 45, 125, 3720, 25200]);
    const only = parseDailyReport('User\tConversations Assigned\tAverage First Assignment to First Response Time\nOmar\t12\t00:00:30');
    assert.deepEqual(only.missing, []); assert.equal(only.rows[0].conversations_assigned, 12); assert.equal(only.optionalFound.length, 0);
  });
  await t('google sheet links become CSV export links; other sites are refused', () => {
    assert.equal(googleSheetCsvUrl('https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/edit#gid=778'), 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/export?format=csv&gid=778');
    assert.equal(googleSheetCsvUrl('https://evil.example.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/edit'), null);
    assert.equal(googleSheetCsvUrl('not a link'), null);
  });
  console.log(`\n${n} passed`);
})();
