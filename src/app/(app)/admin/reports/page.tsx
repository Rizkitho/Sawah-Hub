import { requireAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { cairoToday } from '@/lib/periods';
import { DEPT_LIST } from '@/lib/roster';
import { FLAG_LABEL, TF_LABEL, TIMEFRAMES, isTimeframe, resolveRange, type Flag } from '@/lib/reports';
import { loadReport } from '@/lib/reports-data';
import { googleConfigured } from '@/lib/google-sheets';
import { cairoTime } from '@/lib/tz';
import { ACTION_LABEL } from '@/lib/cases';
import { DemoNotice } from '@/components/DemoNotice';
import { ActivityUpload, ExportBar } from './ReportTools';

export const maxDuration = 60;
const th = 'p-2 text-start font-medium'; const td = 'p-2';
const Stat = ({ k, v, tone }: { k: string; v: string | number | null; tone?: string }) => <div className="rounded-lg border border-line bg-surface p-3"><div className="text-xs text-muted">{k}</div><div className={`text-xl font-semibold ${tone ?? ''}`}>{v ?? '—'}</div></div>;
const FLAG_CLS: Record<Flag, string> = { verified_late: 'border-bad/50 text-bad', forgot_clock_in: 'border-warn/60 text-warn', idle_after_clock_in: 'border-warn/60 text-warn', no_show: 'border-bad/50 text-bad' };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ tf?: string; from?: string; to?: string; dept?: string; agent?: string }> }) {
  await requireAdmin();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: reports need your Supabase connection." />;
  const sp = await searchParams; const today = cairoToday();
  const tf = isTimeframe(sp.tf) ? sp.tf : 'this_month'; const range = resolveRange(tf, today, sp.from, sp.to);
  const sb = await createClient();
  const { report: r, people } = await loadReport(sb, range, { dept: sp.dept, agent: sp.agent });
  const T = r.totals;
  const query = new URLSearchParams({ tf, from: range.from, to: range.to, dept: sp.dept ?? 'all', agent: sp.agent ?? 'all' }).toString();
  const flagged = r.attendance.filter((a) => a.flags.length);
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold">Reports center</h1><p className="text-sm text-muted">Admin only. {range.label}: {range.from} to {range.to} (Cairo time).</p></div>
      <form className="flex flex-wrap items-end gap-3 rounded-lg border border-line bg-surface p-4 text-sm">
        <label>Timeframe<select name="tf" defaultValue={tf} className="field mt-1">{TIMEFRAMES.map((x) => <option key={x} value={x}>{TF_LABEL[x]}</option>)}</select></label>
        <label>From (custom)<input type="date" name="from" defaultValue={range.from} className="field mt-1" /></label>
        <label>To (custom)<input type="date" name="to" defaultValue={range.to} className="field mt-1" /></label>
        <label>Department<select name="dept" defaultValue={sp.dept ?? 'all'} className="field mt-1"><option value="all">All departments</option>{DEPT_LIST.map((d) => <option key={d} value={d} className="capitalize">{d}</option>)}</select></label>
        <label>Agent<select name="agent" defaultValue={sp.agent ?? 'all'} className="field mt-1"><option value="all">All agents</option>{people.map((p) => <option key={p.id} value={p.id}>{p.full_name} ({p.department})</option>)}</select></label>
        <button className="btn">Show</button>
      </form>
      <ExportBar query={query} google={googleConfigured()} />

      <section className="space-y-3"><h2 className="text-lg font-semibold">Attendance cross-check</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          <Stat k="Shifts" v={T.shifts} /><Stat k="On time" v={T.on_time} tone="text-ok" /><Stat k="Late" v={T.late} tone="text-warn" /><Stat k="Not clocked in" v={T.not_clocked_in} tone="text-bad" />
          <Stat k="Punctuality" v={T.punctuality_pct == null ? null : `${T.punctuality_pct}%`} /><Stat k="Days with activity log" v={T.activity_days} />
          {(Object.keys(FLAG_LABEL) as Flag[]).map((f) => <Stat key={f} k={FLAG_LABEL[f]} v={T.flags[f]} tone={T.flags[f] ? 'text-bad' : ''} />)}
        </div>
        {!T.activity_days && <p className="text-sm text-muted">No respond.io activity log uploaded for these dates, so only hub clock-ins are shown. Upload one below to get Verified Late, Forgot Hub Clock-In and Idle After Clock-In flags.</p>}
        <ActivityUpload today={today} />
        {flagged.length > 0 && <div className="overflow-x-auto rounded-lg border border-line bg-surface"><table className="w-full text-sm">
          <thead className="text-xs text-muted"><tr className="border-b border-line">{['Date', 'Name', 'Shift', 'Clock-in', 'respond.io first', 'Flags'].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
          <tbody>{flagged.slice(0, 200).map((a, i) => <tr key={i} className="border-b border-line last:border-0"><td className={td}>{a.date}</td><td className={td}>{a.name}</td><td className={td}>{cairoTime(a.start_at)}–{cairoTime(a.end_at)}</td>
            <td className={td}>{a.clock_in ? cairoTime(a.clock_in) : '—'}</td><td className={td}>{a.first_activity ? cairoTime(a.first_activity) : '—'}</td>
            <td className={`${td} space-x-1`}>{a.flags.map((f) => <span key={f} className={`rounded border px-1.5 text-xs ${FLAG_CLS[f]}`}>{FLAG_LABEL[f]}</span>)}</td></tr>)}</tbody></table></div>}
      </section>

      <section className="space-y-3"><h2 className="text-lg font-semibold">Sales & Visa output</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          <Stat k="Cases created" v={T.cases_created} /><Stat k="Submitted to Visa" v={T.submitted} /><Stat k="Appointments booked" v={T.booked} /><Stat k="Clients notified" v={T.notified} />
          <Stat k="Avg h to book" v={T.avg_book_h} /><Stat k="Avg h to notify" v={T.avg_notify_h} /><Stat k="Open RED now" v={T.open_red} tone={T.open_red ? 'text-bad' : ''} /><Stat k="Open AMBER now" v={T.open_amber} tone={T.open_amber ? 'text-warn' : ''} />
        </div>
        {r.people.length ? <div className="overflow-x-auto rounded-lg border border-line bg-surface"><table className="w-full text-sm">
          <thead className="text-xs text-muted"><tr className="border-b border-line">{['Name', 'Dept', 'Shifts', 'On time', 'Late', 'Missed', 'Created', 'Submitted', 'Notified', 'Picked up', 'Booked', 'Avg h to book'].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
          <tbody>{r.people.map((p) => <tr key={p.user_id} className="border-b border-line last:border-0"><td className={`${td} font-medium`}>{p.name}</td><td className={`${td} capitalize`}>{p.department}</td>
            <td className={td}>{p.shifts}</td><td className={td}>{p.on_time}</td><td className={td}>{p.late}</td><td className={td}>{p.not_clocked_in}</td>
            <td className={td}>{p.sales.created}</td><td className={td}>{p.sales.submitted}</td><td className={td}>{p.sales.notified}</td><td className={td}>{p.visa.picked_up}</td><td className={td}>{p.visa.booked}</td><td className={td}>{p.visa.avg_book_h ?? '—'}</td></tr>)}</tbody></table></div>
          : <p className="text-sm text-muted">No activity for these filters.</p>}
      </section>

      <section className="space-y-3"><h2 className="text-lg font-semibold">Case timeline</h2>
        {r.timeline.length ? <ol className="ms-1 max-h-[32rem] space-y-2 overflow-y-auto border-s-2 border-line ps-4 text-sm">
          {r.timeline.slice(-300).reverse().map((l, i) => <li key={i}><span className="text-xs text-muted">{l.at}</span> · <b>{ACTION_LABEL[l.action] ?? l.action}</b>{l.case_no && <> · VC-{l.case_no} {l.client}</>} · {l.actor} <span className="text-xs text-muted">{l.role.replace('_', ' ')}</span>{l.detail && <span className="text-muted">: {l.detail}</span>}</li>)}</ol>
          : <p className="text-sm text-muted">No case activity in this timeframe.</p>}
        {r.timeline.length > 300 && <p className="text-xs text-muted">Showing the latest 300 of {r.timeline.length} events. The Excel export has the full ledger.</p>}
      </section>

      <section className="space-y-2"><h2 className="text-lg font-semibold">respond.io SLA</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4"><Stat k="Conversations assigned" v={T.conversations} /><Stat k="Avg first response" v={T.avg_first_response_s == null ? null : `${Math.floor(T.avg_first_response_s / 60)}m ${T.avg_first_response_s % 60}s`} />
          <Stat k="Snoozed chats" v={T.snoozed} /><Stat k="Improper chats" v={T.improper} /></div>
        <p className="text-xs text-muted">From the daily conversation reports and SLA audits. CSAT is not part of the respond.io export, so it is not included.</p>
      </section>
    </div>
  );
}
