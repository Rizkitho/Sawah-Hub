import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { DemoNotice } from '@/components/DemoNotice';
import { Flash } from '@/components/Flash';
import { compareDaily, type Flag, type ReportRow } from '@/lib/daily-compare';
import { fmtDuration } from '@/lib/durations';
import { fmtPct, type Delta } from '@/lib/performance';
import { addDays, cairoToday, isIsoDate } from '@/lib/periods';
import { zonedToUtc } from '@/lib/tz';
import { hm } from '@/lib/roster';
import { kwd } from '@/lib/daily-sheet';
import { loadReportDay, REPORT_COLUMNS } from '@/lib/report-hub';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { ReportImport } from './ReportImport';

const FLAG: Record<string, { label: string; cls: string }> = {
  match: { label: 'Matches', cls: 'text-ok border-ok/40' }, fewer: { label: 'Handled fewer than assigned', cls: 'text-bad border-bad/40' },
  more: { label: 'Handled more than assigned', cls: 'text-warn border-warn/40' }, no_submission: { label: 'No daily submission', cls: 'text-bad border-bad/40' }, not_in_report: { label: 'Not in the report', cls: 'text-muted border-line' } };
function D({ d }: { d: Delta }) {
  if (d.dir === 'none') return <span className="text-xs text-muted">no earlier report</span>;
  const cls = d.good === true ? 'text-ok' : d.good === false ? 'text-bad' : 'text-muted';
  return <span className={`text-xs font-medium ${cls}`}>{d.dir === 'up' ? '▲' : d.dir === 'down' ? '▼' : '■'} {fmtPct(d.pct)}</span>;
}
export default async function DailyReport({ searchParams }: { searchParams: Promise<{ date?: string; ok?: string; error?: string }> }) {
  await requireAdmin();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: the daily conversation report needs your Supabase connection." />;
  const sp = await searchParams; const sb = await createClient();
  const { data: ds } = await sb.from('daily_conversation_reports').select('report_date').order('report_date', { ascending: false }).limit(500);
  const dates = [...new Set((ds ?? []).map((r: any) => r.report_date as string))];
  const date = isIsoDate(sp.date) ? sp.date : dates[0] ?? cairoToday(); const prevDate = dates.find((d) => d < date);
  const load = async (d?: string) => (d ? ((await sb.from('daily_conversation_reports').select('user_name,profile_id,conversations_assigned,avg_first_assign_first_response_s,comment').eq('report_date', d)).data ?? []) : []) as ReportRow[];
  const [rep, prev, { data: subs }, { data: ppl }] = await Promise.all([load(date), load(prevDate),
    sb.from('daily_submissions').select('user_id,chats_handled,sales_added,notes').eq('work_date', date), sb.from('profiles').select('id,full_name,department')]);
  const c = compareDaily(rep, (subs ?? []) as any, (ppl ?? []) as any, prev);
  const full = rep.length ? await loadReportDay(sb, date, zonedToUtc, addDays(date, 1)) : null;
  const shown = full ? REPORT_COLUMNS.filter((col) => full.rows.some((r) => r[col.key] != null && r[col.key] !== '')) : [];
  const has = rep.length > 0; const t = c.team; const pct = (v: number | null) => (v == null ? '—' : `${(v * 100).toFixed(1)}%`);
  return (
    <div className="max-w-6xl space-y-5">
      <Link href="/daily-submissions" className="text-sm text-brand-deep underline">Daily submissions</Link>
      <h1 className="text-2xl font-semibold">Daily conversation report</h1>
      <p className="text-sm text-muted">Private to you. Add your respond.io report (export file, your Google Sheet link, or pasted cells) and compare it with the sales team’s daily submissions, their daily sheets, sales and clock-ins for the same day.</p>
      <Flash ok={sp.ok} error={sp.error} />
      <form className="flex flex-wrap items-end gap-3 rounded-lg border border-line bg-surface p-3"><label className="text-sm">Report date<input type="date" name="date" defaultValue={date} className="field mt-1" /></label><button className="btn">Show</button>
        {dates.length > 0 && <span className="text-xs text-muted">Reports saved for: {dates.slice(0, 8).map((d) => <Link key={d} href={`/daily-submissions/report?date=${d}`} className="me-2 underline">{d}</Link>)}</span>}</form>
      {!has ? <p className="text-muted">No report has been added for {date} yet. Add one below.</p> : (<>
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[['Assigned (your report)', t.assigned.toLocaleString('en-US'), <D key="a" d={t.assignedDelta} />], ['Handled (sales submissions)', t.handled.toLocaleString('en-US'), <span key="h" className={`text-xs font-medium ${t.diff < 0 ? 'text-bad' : t.diff > 0 ? 'text-warn' : 'text-ok'}`}>{t.diff > 0 ? '+' : ''}{t.diff} vs assigned</span>],
            ['Handled / assigned', pct(t.coverage), <span key="c" className="text-xs text-muted">{t.submitted} of {t.inReport} agents submitted</span>], ['Avg first assignment to first response', fmtDuration(t.firstResponse), <D key="r" d={t.responseDelta} />]].map(([k, v, x], i) => (
            <div key={i} className="rounded-lg border border-line bg-surface p-3"><div className="text-xs text-muted">{k as string}</div><div className="text-2xl font-semibold">{v as string}</div><div>{x as any}</div></div>))}
        </section>
        {t.missing.length > 0 && <p className="rounded-md border border-bad/40 bg-bad/10 p-3 text-sm"><b>No daily submission from:</b> {t.missing.join(', ')}</p>}
        <p className="text-sm text-muted">Sales added by the team: <b className="text-fg">{t.sales}</b>{t.salesPer100 != null && <> ({t.salesPer100.toFixed(1)} per 100 assigned)</>}. “Matches” means handled is within 10% of assigned. Lower first-response time is better.</p>
        <section className="overflow-x-auto rounded-lg border border-line bg-surface"><h2 className="p-3 font-semibold">Sales team, agent by agent</h2>
          <table className="w-full text-sm"><thead><tr className="text-xs text-muted">{['Agent', 'Assigned', 'Handled (submitted)', 'Difference', 'Sales added', 'First assignment to first response', 'Check', 'Your comment', 'Agent notes'].map((h) => <th key={h} className="p-2 text-start font-medium">{h}</th>)}</tr></thead>
            <tbody>{c.agents.map((a) => (
              <tr key={a.key} className="border-t border-line align-top"><td className="p-2 font-medium">{a.name}</td><td className="p-2">{a.assigned ?? '—'}</td><td className="p-2">{a.handled ?? '—'}</td>
                <td className="p-2">{a.diff == null ? '—' : <span className={a.diff < 0 ? 'text-bad' : a.diff > 0 ? 'text-warn' : 'text-ok'}>{a.diff > 0 ? '+' : ''}{a.diff}{a.coverage != null && <span className="text-muted"> ({pct(a.coverage)})</span>}</span>}</td>
                <td className="p-2">{a.sales ?? '—'}</td><td className="p-2"><div>{fmtDuration(a.firstResponse)}</div><D d={a.responseDelta} /></td>
                <td className="p-2"><span className={`rounded border px-2 py-0.5 text-xs ${FLAG[a.flag].cls}`}>{FLAG[a.flag].label}</span></td><td className="p-2 text-muted">{a.comment}</td><td className="p-2 text-muted">{a.notes}</td></tr>))}
              {!c.agents.length && <tr><td colSpan={9} className="p-3 text-muted">No sales-team rows in the report or submissions for this date.</td></tr>}</tbody></table></section>
        {full && <section className="overflow-x-auto rounded-lg border border-line bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-2 p-3"><h2 className="font-semibold">respond.io report beside the Hub, person by person</h2>
            <a href={`/api/daily-report/export?date=${date}`} className="btn">Download Excel</a></div>
          <p className="px-3 pb-2 text-xs text-muted">Left: every column from your report. Right (shaded): what the Hub recorded the same day. “Gap” is conversations assigned minus leads logged on the daily sheet.</p>
          <table className="w-full whitespace-nowrap text-sm"><thead><tr className="text-xs text-muted">
            <th className="sticky start-0 bg-surface p-2 text-start font-medium">User</th>
            {shown.map((col) => <th key={col.key} className="p-2 text-start font-medium">{col.label}</th>)}
            {['Leads logged', 'Gap', 'Sold', 'Sales (KWD)', 'Conversion', 'No reply', 'Daily sheet', 'Shift', 'Clocked in', 'Clocked out', 'Late'].map((h) => <th key={h} className="bg-brand/5 p-2 text-start font-medium">{h}</th>)}</tr></thead>
            <tbody>{full.rows.map((r, i) => { const p = r.profile_id ? full.people.get(r.profile_id) : undefined; const h = r.profile_id ? full.hub.get(r.profile_id) : undefined; return (
              <tr key={i} className="border-t border-line"><td className="sticky start-0 bg-surface p-2"><div className="font-medium">{r.user_name}</div><div className="text-xs text-muted">{p ? `${p.full_name} · ${p.department}` : 'Not matched'}</div></td>
                {shown.map((col) => { const v = r[col.key]; return <td key={col.key} className="p-2">{v == null || v === '' ? '—' : col.kind === 'duration' ? fmtDuration(Number(v)) : String(v)}</td>; })}
                {h ? <>
                  <td className="bg-brand/5 p-2">{h.leads}</td><td className={`bg-brand/5 p-2 ${h.gap == null ? '' : h.gap > 0 ? 'text-bad' : h.gap < 0 ? 'text-warn' : 'text-ok'}`}>{h.gap == null ? '—' : `${h.gap > 0 ? '+' : ''}${h.gap}`}</td>
                  <td className="bg-brand/5 p-2">{h.sold}</td><td className="bg-brand/5 p-2">{kwd(h.valueKwd)}</td><td className="bg-brand/5 p-2">{h.leads ? `${h.conversion}%` : '—'}</td><td className="bg-brand/5 p-2">{h.noReply}</td>
                  <td className={`bg-brand/5 p-2 ${h.sheetSubmitted === false ? 'text-bad' : ''}`}>{h.sheetSubmitted == null ? '—' : h.sheetSubmitted ? 'Submitted' : 'Not submitted'}</td>
                  <td className="bg-brand/5 p-2">{h.shiftLabel ?? 'No shift'}</td><td className="bg-brand/5 p-2">{h.clockIn ? hm(h.clockIn) : '—'}</td><td className="bg-brand/5 p-2">{h.clockOut ? hm(h.clockOut) : '—'}</td>
                  <td className={`bg-brand/5 p-2 ${h.lateMinutes ? 'text-bad' : ''}`}>{h.lateMinutes == null ? '—' : h.lateMinutes ? `${h.lateMinutes} min` : 'On time'}</td></> :
                  <td colSpan={11} className="bg-brand/5 p-2 text-xs text-muted">Not matched to a Hub account. Set the respond.io name on Users &amp; roles.</td>}
              </tr>); })}</tbody></table></section>}
        {c.others.length > 0 && <section className="overflow-x-auto rounded-lg border border-line bg-surface"><h2 className="p-3 font-semibold">Other rows in your report <span className="text-sm font-normal text-muted">(not part of the sales team comparison)</span></h2>
          <table className="w-full text-sm"><tbody>{c.others.map((o, i) => <tr key={i} className="border-t border-line"><td className="p-2 font-medium">{o.name}</td><td className="p-2 text-muted">{o.matchedTo ? `${o.matchedTo} (${o.department})` : 'Not matched to an account. Set the respond.io name on Users & roles.'}</td><td className="p-2">{o.assigned ?? '—'} assigned</td><td className="p-2">{fmtDuration(o.firstResponse)}</td><td className="p-2 text-muted">{o.comment}</td></tr>)}</tbody></table></section>}
      </>)}
      <ReportImport defaultDate={date} />
    </div>
  );
}
