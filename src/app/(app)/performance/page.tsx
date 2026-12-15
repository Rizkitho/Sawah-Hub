import Link from 'next/link';
import { requireProfile } from '@/lib/auth';
import { AiPanel } from '@/components/AiPanel';
import { DemoNotice } from '@/components/DemoNotice';
import { PerfTabs } from '@/components/PerfTabs';
import { fmt } from '@/lib/cases';
import { compare, fmtPct, fmtVal, METRICS, type Delta, type Metric } from '@/lib/performance';
import { PERIODS, PREV_LABEL, type PeriodType, cairoToday, isIsoDate, isPeriod, normalizeStart, periodEnd, prevStart } from '@/lib/periods';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';

function D({ d }: { d: Delta }) {
  if (d.dir === 'none') return <span className="text-xs text-muted">no earlier data</span>;
  const cls = d.good === true ? 'text-ok' : d.good === false ? 'text-bad' : 'text-muted';
  return <span className={`text-xs font-medium ${cls}`}>{d.dir === 'up' ? '▲' : d.dir === 'down' ? '▼' : '■'} {fmtPct(d.pct)}</span>;
}
export default async function Performance({ searchParams }: { searchParams: Promise<{ type?: string; date?: string }> }) {
  const p = await requireProfile();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: performance needs your Supabase connection." />;
  const sp = await searchParams; const sb = await createClient(); const admin = p.role === 'admin';
  const { data: batches } = await sb.from('import_batches').select('id,period_type,period_start,period_end,filename,row_count,created_at').order('period_start', { ascending: false }).limit(300);
  if (!batches?.length) return (<div className="space-y-4"><h1 className="text-2xl font-semibold">Performance</h1><PerfTabs active="overview" admin={admin} /><p className="text-muted">No respond.io report has been imported yet.{admin && <> <Link href="/performance/import" className="underline">Import the first one</Link>.</>}</p></div>);
  const type: PeriodType = isPeriod(sp.type) ? sp.type : (batches[0].period_type as PeriodType);
  const dateIn = isIsoDate(sp.date) ? sp.date : batches.find((b: any) => b.period_type === type)?.period_start ?? cairoToday();
  const start = normalizeStart(type, dateIn), pstart = prevStart(type, start);
  const cur = batches.find((b: any) => b.period_type === type && b.period_start === start), prev = batches.find((b: any) => b.period_type === type && b.period_start === pstart);
  const avail = batches.filter((b: any) => b.period_type === type).slice(0, 12);
  const controls = (
    <form className="flex flex-wrap items-end gap-3 rounded-lg border border-line bg-surface p-3">
      <label className="text-sm">Compare<select name="type" defaultValue={type} className="field mt-1 !w-auto capitalize">{PERIODS.map((t) => <option key={t} value={t}>{t} vs {PREV_LABEL[t]}</option>)}</select></label>
      <label className="text-sm">Any date in the period<input type="date" name="date" defaultValue={start} className="field mt-1" /></label><button className="btn">Show</button>
    </form>);
  const head = <><h1 className="text-2xl font-semibold">Performance</h1><PerfTabs active="overview" admin={admin} />{controls}</>;
  if (!cur) return (<div className="space-y-4">{head}<p className="text-muted">No {type} report has been imported for the period starting {start}.</p>
    {avail.length > 0 && <p className="text-sm">Imported {type} periods: {avail.map((b: any) => <Link key={b.id} href={`/performance?type=${type}&date=${b.period_start}`} className="me-3 underline">{b.period_start}</Link>)}</p>}</div>);
  const [{ data: curRows }, { data: prevRows }, { data: sla }, { data: ev }] = await Promise.all([
    sb.from('respond_metrics').select('*').eq('batch_id', cur.id), prev ? sb.from('respond_metrics').select('*').eq('batch_id', prev.id) : Promise.resolve({ data: [] as any[] }),
    sb.from('sla_audit').select('profile_id,snoozed_chats,improper_chats').gte('audit_date', start).lte('audit_date', periodEnd(type, start)),
    sb.from('ai_evaluations').select('result,created_at').eq('batch_id', cur.id).order('created_at', { ascending: false }).limit(1).maybeSingle()]);
  const cmp = compare((curRows ?? []) as Metric[], (prevRows ?? []) as Metric[]);
  const slaBy = new Map<string, { s: number; i: number }>(); for (const r of sla ?? []) { const a = slaBy.get(r.profile_id) ?? { s: 0, i: 0 }; a.s += r.snoozed_chats; a.i += r.improper_chats; slaBy.set(r.profile_id, a); }
  const sorted = [...cmp.agents].sort((a, b) => (b.cur.conversations_closed ?? 0) - (a.cur.conversations_closed ?? 0));
  const idOf = (k: string) => (k.startsWith('n:') ? '' : k); const scope = p.role === 'agent' ? 'You' : p.role === 'team_leader' ? 'Your department' : 'Team';
  const cell = (a: any, k: string) => <td className="p-2 align-top"><div>{fmtVal(k, a.cur[k])}</div><D d={a.deltas[k]} /></td>;
  return (
    <div className="space-y-5">{head}
      <p className="text-sm text-muted">Showing {type} starting {start} ({cur.filename ?? 'import'}, {cur.row_count} rows), compared with {prev ? `${PREV_LABEL[type]} (${pstart})` : `${PREV_LABEL[type]}: not imported`}. For time metrics, lower is better, so a falling time shows in green.</p>
      {p.role !== 'agent' && (<section className="overflow-x-auto rounded-lg border border-line bg-surface"><h2 className="p-3 font-semibold">{scope} totals</h2>
        <table className="w-full text-sm"><thead><tr className="text-xs text-muted"><th className="p-2 text-start font-medium">Metric</th><th className="p-2 text-start font-medium">This {type}</th><th className="p-2 text-start font-medium capitalize">{PREV_LABEL[type]}</th><th className="p-2 text-start font-medium">Change</th></tr></thead>
          <tbody>{METRICS.map((m) => <tr key={m.key} className="border-t border-line"><td className="p-2">{m.label}</td><td className="p-2 font-medium">{fmtVal(m.key, cmp.team[m.key].cur)}</td><td className="p-2 text-muted">{fmtVal(m.key, cmp.team[m.key].prev)}</td><td className="p-2"><D d={cmp.team[m.key].delta} /></td></tr>)}</tbody></table>
        <p className="px-3 pb-3 text-xs text-muted">Counts are totals. Average times are weighted by conversations assigned. Max times show the single worst value.</p></section>)}
      <section className="overflow-x-auto rounded-lg border border-line bg-surface"><h2 className="p-3 font-semibold">{p.role === 'agent' ? 'Your numbers' : 'By agent'}</h2>
        <table className="w-full text-sm"><thead><tr className="text-xs text-muted">{['Agent', 'Closed', 'Closed / assigned', 'First response', 'Avg response', 'Avg resolution', 'Snoozed', 'Improper'].map((h) => <th key={h} className="p-2 text-start font-medium">{h}</th>)}</tr></thead>
          <tbody>{sorted.map((a) => { const s = slaBy.get(idOf(a.key)); return (
            <tr key={a.key} className="border-t border-line"><td className="p-2 align-top"><div className="font-medium">{a.name}</div><div className="text-xs text-muted">{a.team}{!a.mapped && ' · not matched to an account'}</div></td>
              {cell(a, 'conversations_closed')}{cell(a, 'closed_ratio')}{cell(a, 'avg_first_response_s')}{cell(a, 'avg_response_s')}{cell(a, 'avg_resolution_s')}
              <td className="p-2 align-top">{s?.s ?? '—'}</td><td className="p-2 align-top">{s?.i ?? '—'}</td></tr>); })}</tbody></table></section>
      {['admin', 'management', 'operations'].includes(p.role) && <AiPanel periodType={type} start={start} canRun={admin} saved={(ev?.result as any) ?? null} savedAt={ev ? fmt(ev.created_at) : null} />}
    </div>
  );
}
