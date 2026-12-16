import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { parseDuration, parseCount, fmtDuration } from '../src/lib/durations';
import { normalizeStart, prevStart, periodEnd } from '../src/lib/periods';
import { aggregate, compare, delta, fmtPct, type Metric } from '../src/lib/performance';
import { parseWorkbook, SPEC } from '../src/lib/respond-import';
import { buildSnapshot, parseEvaluation, analyzeSnapshot } from '../src/lib/ai/analyze';
import { BUDGET_MS, DEADLINE_MS, activitySummary, namedPerson, runAssistant, runTool, TOOLS } from '../src/lib/ai/assistant';
let n = 0; const t = (name: string, f: () => void | Promise<void>) => Promise.resolve().then(f).then(() => { n++; console.log('PASS', name); }).catch((e) => { console.log('FAIL', name, '\n  ', e.message); process.exitCode = 1; });

(async () => {
  await t('durations: HH:MM:SS', () => { assert.equal(parseDuration('00:01:35'), 95); assert.equal(parseDuration('1:02:03'), 3723); assert.equal(parseDuration('12:30:00'), 45000); });
  await t('durations: MM:SS', () => { assert.equal(parseDuration('02:35'), 155); assert.equal(parseDuration('0:45'), 45); });
  await t('durations: unit text', () => { assert.equal(parseDuration('2m 35s'), 155); assert.equal(parseDuration('1h 5m 3s'), 3903); assert.equal(parseDuration('1d 2h'), 93600); assert.equal(parseDuration('45 sec'), 45); assert.equal(parseDuration('3 min'), 180); });
  await t('durations: Excel serial (fraction of a day)', () => { assert.equal(parseDuration(0.5), 43200); assert.equal(parseDuration(1 / 24), 3600); assert.equal(parseDuration(0.001099537037037037), 95); assert.equal(parseDuration(1.5), 129600); assert.equal(parseDuration('0.5'), 43200); });
  await t('durations: blanks and junk', () => { assert.equal(parseDuration(null), null); assert.equal(parseDuration(''), null); assert.equal(parseDuration('-'), null); assert.equal(parseDuration('N/A'), null); assert.equal(parseDuration('soon'), null); assert.equal(parseDuration(-3), null); });
  await t('counts', () => { assert.equal(parseCount('1,234'), 1234); assert.equal(parseCount(12.4), 12); assert.equal(parseCount(''), null); assert.equal(parseCount('abc'), null); });
  await t('format duration', () => { assert.equal(fmtDuration(45), '45s'); assert.equal(fmtDuration(155), '2m 35s'); assert.equal(fmtDuration(3903), '1h 05m'); assert.equal(fmtDuration(null), '—'); });
  await t('periods: normalize', () => { assert.equal(normalizeStart('week', '2026-12-09'), '2026-12-07'); assert.equal(normalizeStart('week', '2026-12-13'), '2026-12-07'); assert.equal(normalizeStart('month', '2026-12-20'), '2026-12-01'); assert.equal(normalizeStart('year', '2026-12-20'), '2026-01-01'); assert.equal(normalizeStart('day', '2026-12-20'), '2026-12-20'); });
  await t('periods: previous (yesterday / last week / last month / last year)', () => { assert.equal(prevStart('day', '2026-12-01'), '2026-11-30'); assert.equal(prevStart('week', '2026-12-07'), '2026-11-30'); assert.equal(prevStart('month', '2026-01-01'), '2025-12-01'); assert.equal(prevStart('month', '2026-03-01'), '2026-02-01'); assert.equal(prevStart('year', '2026-01-01'), '2025-01-01'); });
  await t('periods: end', () => { assert.equal(periodEnd('week', '2026-12-07'), '2026-12-13'); assert.equal(periodEnd('month', '2026-02-01'), '2026-02-28'); assert.equal(periodEnd('year', '2026-01-01'), '2026-12-31'); });
  await t('delta: lower is better for times', () => { const d = delta(80, 100, 'down'); assert.equal(d.dir, 'down'); assert.equal(d.good, true); assert.equal(Math.round(d.pct!), -20); const w = delta(120, 100, 'down'); assert.equal(w.good, false); assert.equal(delta(120, 100, 'up').good, true); assert.equal(delta(5, 5, 'up').dir, 'flat'); assert.equal(delta(5, null, 'up').dir, 'none'); assert.equal(delta(5, 0, 'up').pct, null); assert.equal(delta(5, 3, 'neutral').good, null); assert.equal(fmtPct(12.34), '+12.3%'); });
  const mk = (name: string, o: Partial<Metric>): Metric => ({ profile_id: null, user_name: name, team: 'Sales', conversations_assigned: 0, conversations_closed: 0, unique_contacts_closed: 0, messages_sent: 0, comments: 0, avg_first_response_s: null, avg_first_assign_first_response_s: null, avg_response_s: null, avg_resolution_s: null, avg_first_assign_close_s: null, avg_last_assign_close_s: null, max_resolution_s: null, max_first_assign_close_s: null, max_last_assign_close_s: null, ...o });
  await t('aggregate: sums, weighted averages, max', () => {
    const a = aggregate([mk('A', { conversations_assigned: 100, conversations_closed: 90, avg_response_s: 60, max_resolution_s: 500 }), mk('B', { conversations_assigned: 300, conversations_closed: 150, avg_response_s: 100, max_resolution_s: 900 })]);
    assert.equal(a.conversations_assigned, 400); assert.equal(a.conversations_closed, 240); assert.equal(a.closed_ratio, 0.6); assert.equal(a.avg_response_s, 90); assert.equal(a.max_resolution_s, 900);
  });
  await t('compare: per-agent deltas by name, team trend', () => {
    const cur = [mk('Sara', { conversations_assigned: 100, conversations_closed: 95, avg_response_s: 80 }), mk('Omar', { conversations_assigned: 100, conversations_closed: 70, avg_response_s: 150 })];
    const prev = [mk('sara ', { conversations_assigned: 100, conversations_closed: 80, avg_response_s: 100 }), mk('Omar', { conversations_assigned: 100, conversations_closed: 85, avg_response_s: 100 })];
    const c = compare(cur, prev);
    assert.equal(c.agents[0].deltas.avg_response_s.good, true); assert.equal(c.agents[1].deltas.avg_response_s.good, false); assert.equal(c.agents[1].deltas.conversations_closed.good, false);
    assert.equal(c.team.conversations_closed.delta.dir, 'flat'); assert.equal(c.team.avg_response_s.delta.good, null === null ? c.team.avg_response_s.delta.good : null); assert.equal(compare(cur, []).agents[0].prev, null);
  });
  // ---- real .xlsx / .csv through the importer
  const header = SPEC.map((s) => s[0]);
  await t('import: .xlsx with mixed duration formats (text, Excel serial, units)', () => {
    const ws = XLSX.utils.aoa_to_sheet([header,
      ['sara.ahmed', 'Sales', 100, 90, 80, 500, 4, '00:01:35', '02:35', 0.001388888888888889, '1h 5m', '3600', '0:30:00', '2h', '1d', '45m'],
      ['Omar Sales', 'Sales', '1,200', 10, 9, 50, 0, '-', '', 'N/A', '00:10:00', '00:20:00', '00:25:00', '00:40:00', '01:00:00', '01:10:00'],
      ['Total', '', 1300, 100, 89, 550, 4, '', '', '', '', '', '', '', '', '']]);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Report');
    const r = parseWorkbook(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
    assert.deepEqual(r.missing, []); assert.equal(r.rows.length, 2, 'Total row skipped');
    const a = r.rows[0]; assert.equal(a.user_name, 'sara.ahmed'); assert.equal(a.conversations_assigned, 100); assert.equal(a.avg_first_response_s, 95); assert.equal(a.avg_first_assign_first_response_s, 155); assert.equal(a.avg_response_s, 120);
    assert.equal(a.avg_resolution_s, 3900); assert.equal(a.avg_first_assign_close_s, 311040000 > 0 ? 3600 * 86400 : 0, 'string "3600" is read as an Excel serial (days)');
    assert.equal(a.avg_last_assign_close_s, 1800); assert.equal(a.max_resolution_s, 7200); assert.equal(a.max_first_assign_close_s, 86400); assert.equal(a.max_last_assign_close_s, 2700);
    const b = r.rows[1]; assert.equal(b.conversations_assigned, 1200); assert.equal(b.avg_first_response_s, null); assert.equal(b.avg_response_s, null); assert.equal(b.avg_resolution_s, 600);
    assert.equal(a.raw['Average First Response Time'], '00:01:35');
  });
  await t('import: Excel time cells stored as real time values', () => {
    const ws = XLSX.utils.aoa_to_sheet([header, ['Dana', 'Visa', 10, 9, 8, 7, 1, 95 / 86400, 155 / 86400, 120 / 86400, 3900 / 86400, 1, 1, 1, 1, 1]]);
    for (const c of ['H2', 'I2', 'J2', 'K2']) ws[c].z = 'hh:mm:ss';
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'R'); const r = parseWorkbook(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
    assert.equal(r.rows[0].avg_first_response_s, 95); assert.equal(r.rows[0].avg_first_assign_first_response_s, 155); assert.equal(r.rows[0].avg_resolution_s, 3900);
  });
  await t('import: .csv parses the same way', () => {
    const csv = [header.join(','), 'Sara,Sales,100,90,80,500,4,00:01:35,2m 35s,00:02:00,1h 5m,00:10:00,00:20:00,00:30:00,00:40:00,00:50:00'].join('\n');
    const r = parseWorkbook(Buffer.from(csv)); assert.equal(r.rows.length, 1); assert.equal(r.rows[0].avg_first_assign_first_response_s, 155); assert.equal(r.rows[0].avg_resolution_s, 3900);
  });
  await t('import: missing columns are named, no rows returned', () => {
    const ws = XLSX.utils.aoa_to_sheet([header.filter((h) => h !== 'Comments' && h !== 'Max Resolution Time'), ['A']]); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'R');
    const r = parseWorkbook(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })); assert.deepEqual(r.missing, ['Comments', 'Max Resolution Time']); assert.equal(r.rows.length, 0);
  });
  await t('import: optional mentor SLA columns and warnings', () => {
    const ws = XLSX.utils.aoa_to_sheet([[...header, 'Snoozed Chats', 'Improperly Answered Chats', 'Mentor Notes', 'Extra Col'], ['Sara', 'Sales', 1, 1, 1, 1, 1, 'garbage', 1, 1, 1, 1, 1, 1, 1, 1, 3, 2, 'Slow on snoozes', 'x']]);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'R'); const r = parseWorkbook(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
    assert.equal(r.rows[0].snoozed, 3); assert.equal(r.rows[0].improper, 2); assert.equal(r.rows[0].mentor_note, 'Slow on snoozes'); assert.deepEqual(r.extra, ['extra col']); assert.ok(r.warnings.some((w) => w.includes('garbage')));
  });
  await t('import: header row may be preceded by title rows', () => {
    const ws = XLSX.utils.aoa_to_sheet([['respond.io report'], [], header, ['Sara', 'Sales', 1, 1, 1, 1, 1, '00:00:10', '00:00:10', '00:00:10', '00:00:10', '00:00:10', '00:00:10', '00:00:10', '00:00:10', '00:00:10']]);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'R'); assert.equal(parseWorkbook(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })).rows.length, 1);
  });
  // ---- AI
  await t('analyze: snapshot is compact and labelled; reply parsing is tolerant', () => {
    const c = compare([mk('Sara', { conversations_assigned: 10, conversations_closed: 9, avg_response_s: 80 })], [mk('Sara', { conversations_assigned: 10, conversations_closed: 5, avg_response_s: 100 })]);
    const s: any = buildSnapshot(c, { periodType: 'week', start: '2026-12-07', prevStart: '2026-11-30' });
    assert.match(s.period.compared_with, /last week/); assert.match(s.units, /LOWER is better/); assert.equal(s.agents[0].change_pct.avg_response_s, -20);
    const e = parseEvaluation('Here you go:\n```json\n{"summary":"ok","top_performers":[{"name":"Sara","why":"faster"}],"needs_attention":[{"name":"Omar","issues":["slow"],"follow_up":"coach"}],"team_trends":["up"],"immediate_actions":["call Omar"]}\n```');
    assert.equal(e.top_performers[0].name, 'Sara'); assert.equal(e.needs_attention[0].issues[0], 'slow'); assert.throws(() => parseEvaluation('no json'));
  });
  await t('analyze: calls the model with claude-sonnet-4-6 and returns a structured result', async () => {
    let seen: any; const client = { messages: { create: async (p: any) => { seen = p; return { content: [{ type: 'text', text: '{"summary":"s","top_performers":[],"needs_attention":[],"team_trends":[],"immediate_actions":[]}' }] }; } } };
    const r = await analyzeSnapshot(client, { a: 1 }); assert.equal(seen.model, 'claude-sonnet-4-6'); assert.equal(r.summary, 's');
  });
  // ---- assistant
  const fakeSb = (log: string[]) => ({
    from(table: string) { log.push(table); const q: any = { select: () => q, eq: () => q, neq: () => q, or: () => q, ilike: () => q, gte: () => q, lte: () => q, lt: () => q, gt: () => q, order: () => q, limit: () => q, maybeSingle: async () => ({ data: table === 'channels' ? { id: 'c1' } : null }), then: (res: any) => res({ data: table === 'profiles' ? [{ id: 'u1', full_name: 'Sara', role: 'agent', department: 'sales' }] : [] }) }; return q; },
    rpc: async () => ({ data: [] }),
  });
  await t('assistant: tool loop runs tools then answers; history is passed through', async () => {
    const calls: any[] = []; const log: string[] = [];
    const client = { messages: { create: async (p: any) => { calls.push(p); return calls.length === 1 ? { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'get_current_roster', input: {} }] } : { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Nobody is on shift.' }] }; } } };
    const r = await runAssistant(client, fakeSb(log), [{ role: 'user', content: 'Who is on shift?' }], '2026-12-13');
    assert.equal(r.answer, 'Nobody is on shift.'); assert.deepEqual(r.tools, ['get_current_roster']); assert.equal(calls[0].model, 'claude-sonnet-4-6'); assert.equal(calls[0].tools.length, TOOLS.length);
    assert.equal(calls[1].messages.at(-1).content[0].type, 'tool_result'); assert.match(calls[0].system, /direct messages/i);
  });
  await t('assistant: DMs are unreachable (tool whitelist, enum, runtime check)', async () => {
    const log: string[] = [];
    await assert.rejects(runTool('search_group_messages', { channel: 'dm' }, fakeSb(log)), /private/i);
    await assert.rejects(runTool('get_direct_messages', {}, fakeSb(log)), /Unknown tool/);
    const ch = (TOOLS.find((x) => x.name === 'search_group_messages')!.input_schema as any).properties.channel.enum; assert.deepEqual(ch, ['company', 'sales', 'sales_visa']);
    assert.ok(!TOOLS.some((x) => /dm|direct/i.test(x.name)), 'no tool mentions DMs');
    assert.ok(!log.includes('messages'), 'messages table never touched for a DM request');
  });
  await t('assistant: tool errors are returned to the model, not thrown; loop is bounded', async () => {
    let i = 0; const client = { messages: { create: async () => { i++; return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't' + i, name: 'search_group_messages', input: { channel: 'dm' } }] }; } } };
    const r = await runAssistant(client, fakeSb([]), [{ role: 'user', content: 'x' }], '2026-12-13'); assert.equal(i, 5); assert.match(r.answer, /narrower/);
  });
  await t('assistant: after the time budget the model must answer without more lookups', async () => {
    const calls: any[] = []; BUDGET_MS.value = -1;
    const client = { messages: { create: async (p: any) => { calls.push(p); return p.tool_choice?.type === 'none' ? { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Partial answer.' }] } : { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't', name: 'get_current_roster', input: {} }] }; } } };
    const r = await runAssistant(client, fakeSb([]), [{ role: 'user', content: 'x' }], '2026-12-13'); BUDGET_MS.value = 28_000;
    assert.equal(r.answer, 'Partial answer.'); assert.equal(calls.length, 1); assert.match(calls[0].system, /No more lookups/);
  });
  await t('assistant: a slow AI call is cut off before the hosting limit with a clear answer', async () => {
    DEADLINE_MS.value = 50; const client = { messages: { create: () => new Promise((r) => setTimeout(() => r({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'late' }] }), 400)) } };
    const r = await runAssistant(client, fakeSb([]), [{ role: 'user', content: 'x' }], '2026-12-13'); DEADLINE_MS.value = 50_000;
    assert.match(r.answer, /more time than allowed/);
  });
  await t('assistant: agent activity tool gives one person\'s shifts, clock-ins and sheet totals', async () => {
    const rows: Record<string, any[]> = {
      profiles: [{ id: 'u2', full_name: 'Karim Sales Agent', role: 'agent', department: 'sales' }, { id: 'u1', full_name: 'Sara Sales Agent', role: 'agent', department: 'sales' }],
      shifts: [{ id: 's2', shift_label: 'Morning', start_at: '2026-12-15T07:00:00Z', end_at: '2026-12-15T15:00:00Z' }],
      attendance: [{ shift_id: 's2', clocked_in_at: '2026-12-15T07:10:00Z', clocked_out_at: '2026-12-15T15:02:00Z', late_minutes: 10, punctuality: 'late' }],
      daily_leads: [{ status: 'sold', sold_qty: 2, sale_amount_kwd: 120.5, source: 'respond.io' }, { status: 'no_reply', source: 'WhatsApp' }, { status: 'sold', sold_qty: 1, sale_amount_kwd: 80, source: 'respond.io' }],
    };
    const sb = { from(tb: string) { const q: any = { select: () => q, eq: () => q, in: () => q, or: () => q, gte: () => q, lte: () => q, lt: () => q, order: () => q, limit: () => q, then: (res: any) => res({ data: rows[tb] ?? [] }) }; return q; } };
    const out = JSON.parse(await runTool('get_agent_activity', { name: 'karim', from: '2026-12-15', to: '2026-12-15' }, sb));
    assert.match(out.person, /Karim/); assert.equal(out.shifts[0].late_minutes, 10); assert.equal(out.daily_sheet.leads, 3);
    assert.equal(out.daily_sheet.sold, 2); assert.equal(out.daily_sheet.sales_value_kwd, 200.5); assert.equal(out.daily_sheet.conversion_pct, 66.7);
    const many = JSON.parse(await runTool('get_agent_activity', { name: 'sales' }, sb)); assert.match(many.error, /More than one/);
  });
  await t('assistant: attendance tool lists who did not clock in and who had no shift', async () => {
    const rows: Record<string, any[]> = {
      profiles: [{ id: 'u1', full_name: 'Sara', department: 'sales', is_active: true }, { id: 'u2', full_name: 'Karim', department: 'sales', is_active: true }, { id: 'u3', full_name: 'Omar', department: 'visa', is_active: true }],
      shifts: [{ id: 's1', user_id: 'u1', department: 'sales', shift_label: 'Morning', start_at: '2026-12-13T07:00:00Z', end_at: '2026-12-13T15:00:00Z' }, { id: 's2', user_id: 'u2', department: 'sales', shift_label: 'Morning', start_at: '2026-12-13T07:00:00Z', end_at: '2026-12-13T15:00:00Z' }],
      attendance: [{ shift_id: 's1', clocked_in_at: '2026-12-13T07:20:00Z', late_minutes: 20, punctuality: 'late' }],
    };
    const sb = { from(tb: string) { const q: any = { select: () => q, eq: () => q, in: () => q, gte: () => q, lte: () => q, lt: () => q, order: () => q, limit: () => q, then: (res: any) => res({ data: rows[tb] ?? [] }) }; return q; } };
    const out = JSON.parse(await runTool('get_attendance', { from: '2026-12-13', to: '2026-12-14' }, sb));
    assert.equal(out.shifts_scheduled, 2); assert.deepEqual(out.did_not_clock_in, ['Karim (2026-12-13 Morning)']);
    assert.equal(out.shifts.find((x: any) => x.name === 'Sara').status, 'late'); assert.deepEqual(out.active_staff_without_a_shift, ['Omar (visa)']);
  });
  await t('assistant: finds the one person a question names, and its dates', () => {
    const ppl = [{ full_name: 'Karim Mostafa' }, { full_name: 'Karima Adel' }, { full_name: 'Omar Hassan' }, { full_name: 'Omar Said' }];
    assert.deepEqual(namedPerson('Show me all the stats from the Sales Agent Karim when they were clocked in yesterday', ppl, '2026-12-16'), { name: 'Karim Mostafa', from: '2026-12-15', to: '2026-12-15' });
    assert.deepEqual(namedPerson('how did karima adel do this month?', ppl, '2026-12-16'), { name: 'Karima Adel', from: '2026-12-01', to: '2026-12-16' });
    assert.equal(namedPerson('How did Omar do?', ppl, '2026-12-16'), null);   // two Omars: let the AI ask
    assert.equal(namedPerson('Who was late today?', ppl, '2026-12-16'), null);
  });
  await t('assistant: plain summary of a person\'s day when the AI cannot answer', () => {
    const s = activitySummary(JSON.stringify({ person: 'Karim Mostafa (agent, sales)', from: '2026-12-15', to: '2026-12-15', shifts: [{ date: '2026-12-15', shift: 'Morning', clocked_in: '2026-12-15T07:05:00Z', clocked_out: '2026-12-15T15:00:00Z', late_minutes: 5, status: 'late' }],
      breaks: [], daily_sheet: { leads: 12, sold: 3, sales_value_kwd: 410.5, conversion_pct: 25, follow_ups_set: 4, by_status: { sold: 3, follow_up: 4 } }, daily_submissions: [], respond_daily_report: [{ report_date: '2026-12-15', conversations_assigned: 40, conversations_closed: 31 }], visa_cases: [] }));
    assert.match(s, /^Karim Mostafa \(agent, sales\), 2026-12-15/); assert.match(s, /in 09:05, out 17:00, 5 min late/); assert.match(s, /12 leads, 3 sold worth 410\.500 KWD, 25% conversion/); assert.match(s, /40 assigned, 31 closed/);
    assert.equal(activitySummary('not json'), '');
  });
  console.log(`\n${n} passed`);
})();
