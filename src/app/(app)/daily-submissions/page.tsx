import Link from 'next/link';
import { requireProfile } from '@/lib/auth';
import { DEPT_LIST } from '@/lib/roster';
import { addDays, cairoToday, isIsoDate } from '@/lib/periods';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { DemoNotice } from '@/components/DemoNotice';
import { Flash } from '@/components/Flash';
import { saveSubmission } from './actions';

export default async function Daily({ searchParams }: { searchParams: Promise<{ date?: string; from?: string; to?: string; dept?: string; ok?: string; error?: string }> }) {
  const p = await requireProfile();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: daily submissions need your Supabase connection." />;
  const sp = await searchParams; const sb = await createClient(); const today = cairoToday();
  const date = isIsoDate(sp.date) && sp.date <= today && sp.date >= addDays(today, -7) ? sp.date : today;
  const to = isIsoDate(sp.to) ? sp.to : today; const from = isIsoDate(sp.from) ? sp.from : addDays(to, -6);
  const oversight = ['admin', 'team_leader', 'management', 'operations', 'hr'].includes(p.role);
  const [{ data: mine }, { data: ppl }, { data: all }] = await Promise.all([
    sb.from('daily_submissions').select('work_date,chats_handled,sales_added,notes').eq('user_id', p.id).order('work_date', { ascending: false }).limit(14),
    sb.from('profiles').select('id,full_name,department'),
    oversight ? sb.from('daily_submissions').select('user_id,work_date,chats_handled,sales_added,notes').gte('work_date', from).lte('work_date', to).order('work_date', { ascending: false }).limit(2000) : Promise.resolve({ data: [] as any[] })]);
  const cur = (mine ?? []).find((r: any) => r.work_date === date); const P = new Map<string, any>((ppl ?? []).map((x: any) => [x.id, x]));
  const rows = (all ?? []).filter((r: any) => !sp.dept || P.get(r.user_id)?.department === sp.dept);
  const per = new Map<string, any>(); const dep = new Map<string, any>();
  for (const r of rows) {
    const u = P.get(r.user_id); const a = per.get(r.user_id) ?? { name: u?.full_name ?? 'Unknown', dept: u?.department ?? '', days: 0, chats: 0, sales: 0 }; a.days++; a.chats += r.chats_handled; a.sales += r.sales_added; per.set(r.user_id, a);
    const d = dep.get(u?.department) ?? { chats: 0, sales: 0, agents: new Set() }; d.chats += r.chats_handled; d.sales += r.sales_added; d.agents.add(r.user_id); dep.set(u?.department, d);
  }
  const list = [...per.values()].sort((a, b) => b.chats - a.chats); const tot = list.reduce((a, r) => ({ chats: a.chats + r.chats, sales: a.sales + r.sales }), { chats: 0, sales: 0 });
  const days = Array.from({ length: 8 }, (_, i) => addDays(today, -i));
  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Daily submissions</h1>{p.role === 'admin' && <Link href="/daily-submissions/report" className="btn">Daily conversation report</Link>}</div><Flash ok={sp.ok} error={sp.error} />
      <section className="rounded-lg border border-line bg-surface p-4"><h2 className="mb-3 font-semibold">My daily totals</h2>
        <form action={saveSubmission} className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm">Date<select name="date" defaultValue={date} className="field mt-1">{days.map((d) => <option key={d}>{d}</option>)}</select></label>
          <label className="text-sm">Chats handled<input type="number" name="chats" min={0} step={1} required defaultValue={cur?.chats_handled ?? ''} key={`c${date}`} className="field mt-1" /></label>
          <label className="text-sm">Sales added<input type="number" name="sales" min={0} step={1} required defaultValue={cur?.sales_added ?? ''} key={`s${date}`} className="field mt-1" /></label>
          <label className="text-sm sm:col-span-3">Notes<textarea name="notes" rows={2} defaultValue={cur?.notes ?? ''} key={`n${date}`} placeholder="Anything your team leader should know about this shift" className="field mt-1" /></label>
          <div className="flex items-center gap-3"><button className="btn">{cur ? 'Update' : 'Submit'}</button>{cur && <span className="text-xs text-muted">You already submitted for {date}.</span>}</div>
        </form>
        {(mine ?? []).length > 0 && <table className="mt-4 w-full text-sm"><thead><tr className="text-xs text-muted"><th className="p-1 text-start">Date</th><th className="p-1 text-start">Chats</th><th className="p-1 text-start">Sales</th><th className="p-1 text-start">Notes</th></tr></thead>
          <tbody>{(mine ?? []).map((r: any) => <tr key={r.work_date} className="border-t border-line"><td className="p-1"><Link href={`?date=${r.work_date}`} className="underline">{r.work_date}</Link></td><td className="p-1">{r.chats_handled}</td><td className="p-1">{r.sales_added}</td><td className="p-1 text-muted">{r.notes}</td></tr>)}</tbody></table>}
      </section>
      {oversight && (
        <section className="space-y-4 rounded-lg border border-line bg-surface p-4"><h2 className="font-semibold">{p.role === 'team_leader' ? 'My department' : 'All agents'}: summary</h2>
          <form className="flex flex-wrap items-end gap-3"><label className="text-sm">From<input type="date" name="from" defaultValue={from} className="field mt-1" /></label><label className="text-sm">To<input type="date" name="to" defaultValue={to} className="field mt-1" /></label>
            {p.role !== 'team_leader' && <label className="text-sm">Department<select name="dept" defaultValue={sp.dept ?? ''} className="field mt-1 capitalize"><option value="">All</option>{DEPT_LIST.map((d) => <option key={d}>{d}</option>)}</select></label>}<button className="btn">Apply</button></form>
          <div className="grid gap-3 sm:grid-cols-3"><div className="rounded-md border border-line p-3"><div className="text-xs text-muted">Chats handled</div><div className="text-2xl font-semibold">{tot.chats.toLocaleString('en-US')}</div></div>
            <div className="rounded-md border border-line p-3"><div className="text-xs text-muted">Sales added</div><div className="text-2xl font-semibold">{tot.sales.toLocaleString('en-US')}</div></div>
            <div className="rounded-md border border-line p-3"><div className="text-xs text-muted">Sales per 100 chats</div><div className="text-2xl font-semibold">{tot.chats ? ((tot.sales / tot.chats) * 100).toFixed(1) : '—'}</div></div></div>
          {dep.size > 0 && <div className="flex flex-wrap gap-2 text-sm">{[...dep.entries()].map(([d, v]) => <span key={d} className="rounded border border-line px-2 py-1 capitalize">{d}: {v.chats} chats, {v.sales} sales, {v.agents.size} agents</span>)}</div>}
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-xs text-muted">{['Agent', 'Department', 'Days submitted', 'Chats', 'Sales', 'Chats per day'].map((h) => <th key={h} className="p-2 text-start font-medium">{h}</th>)}</tr></thead>
            <tbody>{list.map((r) => <tr key={r.name} className="border-t border-line"><td className="p-2 font-medium">{r.name}</td><td className="p-2 capitalize">{r.dept}</td><td className="p-2">{r.days}</td><td className="p-2">{r.chats}</td><td className="p-2">{r.sales}</td><td className="p-2">{(r.chats / r.days).toFixed(1)}</td></tr>)}{!list.length && <tr><td colSpan={6} className="p-3 text-muted">No submissions in this range.</td></tr>}</tbody></table></div>
          {rows.filter((r: any) => r.notes).length > 0 && <div><h3 className="mb-1 text-sm font-medium">Latest notes</h3><ul className="space-y-1 text-sm">{rows.filter((r: any) => r.notes).slice(0, 12).map((r: any, i: number) => <li key={i}><b>{P.get(r.user_id)?.full_name}</b> <span className="text-xs text-muted">{r.work_date}</span>: {r.notes}</li>)}</ul></div>}
        </section>)}
    </div>
  );
}
