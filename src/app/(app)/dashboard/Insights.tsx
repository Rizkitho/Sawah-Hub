import Link from 'next/link';
import type { Profile } from '@/lib/types';
import { addDays, cairoToday } from '@/lib/periods';
import { createClient } from '@/lib/supabase/server';
import { dayTotals, kwd, SOURCE_LABEL, type Lead } from '@/lib/daily-sheet';
import { NAV } from '@/lib/permissions';
import { LiveRefresh } from '@/components/LiveRefresh';
import { AUTO_KIND_LABEL, taskHref } from '@/lib/tasks';
import { byChannel, casesByDay, conversionByDay, DEFAULT_TARGET_KWD, RANGES, soldByDay, targetProgress, visaByDay, visaProfitByDay } from '@/lib/dashboard';
import { SERVICE_TYPES, visaTotals } from '@/lib/visa-daily';
import { cairoDate } from '@/lib/tz';
import { BarList, LineChart, TargetBar } from '@/components/Charts';
import { closeFollowUp, createTask, deleteTask, setTarget, setTaskStatus } from './actions';

const short = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const card = 'rounded-lg border border-line bg-surface p-4';

export async function Insights({ p, range }: { p: Profile; range: number }) {
  const sb = await createClient(); const today = cairoToday();
  const salesAgent = p.role === 'agent' && p.department === 'sales';
  const salesView = salesAgent || ['admin', 'management', 'operations', 'hr'].includes(p.role) || (p.role === 'team_leader' && p.department === 'sales');
  const assigns = ['admin', 'management', 'team_leader'].includes(p.role);
  const setsTargets = ['admin', 'management'].includes(p.role) || (p.role === 'team_leader' && p.department === 'sales');
  const visaView = ['admin', 'management'].includes(p.role);
  const from = addDays(today, -(range - 1)); const monthStart = `${today.slice(0, 7)}-01`; const since = from < monthStart ? from : monthStart;

  const [{ data: leadsRaw }, { data: agents }, { data: targets }, { data: tasks }, { data: follow }, { data: people }, { data: defCfg }] = await Promise.all([
    salesView ? sb.from('daily_leads').select('agent_id,work_date,status,source,sale_amount_kwd').gte('work_date', since).lte('work_date', today).limit(20000) : Promise.resolve({ data: [] as any[] }),
    sb.from('profiles').select('id,full_name').eq('department', 'sales').eq('role', 'agent').eq('is_active', true).order('full_name'),
    salesView ? sb.from('sales_targets').select('agent_id,target_kwd').eq('month', monthStart) : Promise.resolve({ data: [] as any[] }),
    sb.from('tasks').select('id,title,details,assignee_id,created_by,due_on,status,done_at,link,auto_kind').or(`status.eq.open,done_at.gte.${addDays(today, -7)}`).order('status').order('due_on', { ascending: true, nullsFirst: false }).limit(60),
    salesView ? sb.from('daily_leads').select('id,agent_id,mobile,country,request_details,source,follow_up_on,comments').eq('status', 'follow_up').is('followup_done_at', null).lte('follow_up_on', addDays(today, 7)).order('follow_up_on').limit(40) : Promise.resolve({ data: [] as any[] }),
    assigns ? sb.from('profiles').select('id,full_name,department').eq('is_active', true).order('full_name') : Promise.resolve({ data: [] as any[] }),
    sb.from('app_settings').select('value').eq('key', 'sales_target_kwd').maybeSingle(),
  ]);
  const [{ data: vRaw }, { data: vCases }, { data: officersRaw }] = visaView ? await Promise.all([
    sb.from('visa_daily_entries').select('officer_id,work_date,service_type,payment_method,outcome,gross_profit_kwd').gte('work_date', from).lte('work_date', today).limit(20000),
    sb.from('visa_cases').select('created_at,submitted_at').or(`created_at.gte.${from},submitted_at.gte.${from}`).limit(20000),
    sb.from('profiles').select('id,full_name,department,role').eq('is_active', true).or('department.eq.visa,role.eq.visa_manager').order('full_name'),
  ]) : [{ data: [] as any[] }, { data: [] as any[] }, { data: [] as any[] }];
  const vRows = (vRaw ?? []) as any[]; const vt = visaTotals(vRows); const officers = (officersRaw ?? []) as { id: string; full_name: string }[];
  const caseSeries = casesByDay((vCases ?? []) as any[], today, range, cairoDate);
  const vName = new Map(officers.map((o) => [o.id, o.full_name]));
  const defaultKwd = Number(defCfg?.value) > 0 ? Number(defCfg!.value) : DEFAULT_TARGET_KWD;
  const all = (leadsRaw ?? []) as (Pick<Lead, 'agent_id' | 'work_date' | 'status' | 'source'> & { sale_amount_kwd: number | null })[];
  const inRange = all.filter((l) => l.work_date >= from);
  const team = (agents ?? []) as { id: string; full_name: string }[];
  const shown = salesAgent ? team.filter((a) => a.id === p.id) : team;
  const name = new Map<string, string>([...((people ?? []) as any[]), ...team].map((x: any) => [x.id, x.full_name]));
  const tot = dayTotals(inRange); const prog = targetProgress(all, (targets ?? []) as any[], shown, today, defaultKwd);
  const perAgent = !salesAgent && team.length >= 2 && team.length <= 3;
  const assignable = ((people ?? []) as any[]).filter((x) => x.id !== p.id && (p.role !== 'team_leader' || x.department === p.department));
  const myTasks = ((tasks ?? []) as any[]); const openTasks = myTasks.filter((t) => t.status === 'open');

  return (
    <div className="space-y-5">
      <LiveRefresh tables={['tasks']} />
      {salesView && <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{salesAgent ? 'My sales' : 'Sales team'}</h2>
          <nav className="flex gap-1 text-sm" aria-label="Time range">{RANGES.map((r) => <Link key={r} href={`/dashboard?range=${r}`} className={`rounded px-2 py-1 ${r === range ? 'bg-[#14284b] text-white' : 'border border-line'}`}>{`Last ${r} days`}</Link>)}</nav>
        </div>
        <section className="grid gap-3 sm:grid-cols-4">
          {[['Leads', tot.total], ['Sold', `${tot.sold} · ${kwd(tot.value)}`], ['Conversion', `${tot.conversion}%`], ['No reply', tot.noReply]].map(([l, v]) =>
            <div key={l as string} className={card}><div className="text-xs text-muted">{l}</div><div className="text-2xl font-semibold tabular-nums">{v}</div></div>)}
        </section>
        <section className={card}><h3 className="mb-2 font-semibold">Sales history: sold per day</h3>
          <LineChart label="Sold per day" series={soldByDay(inRange, today, range, perAgent ? team : null)} /></section>
        <div className="grid gap-5 lg:grid-cols-2">
          <section className={card}><h3 className="mb-2 font-semibold">Conversion rate per day</h3>
            <LineChart label="Conversion per day" unit="%" height={180} width={480} series={[{ key: 'conv', label: 'Conversion', points: conversionByDay(inRange, today, range) }]} /></section>
          <section className={card}><h3 className="mb-2 font-semibold">Leads by channel</h3>
            <BarList label="Leads by channel" rows={byChannel(inRange).map((c) => ({ key: c.key, label: c.label, value: c.leads, note: `${c.sold} sold (${c.leads ? Math.round((100 * c.sold) / c.leads) : 0}%)` }))} /></section>
        </div>
        <section className={card}>
          <h3 className="font-semibold">Plans: {new Date(`${monthStart}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })} sales targets</h3>
          <p className="mb-3 text-xs text-muted">{`Each sales agent aims for ${kwd(defaultKwd)} of sales a month. The black line shows where they should be by today.`}</p>
          <ul className="space-y-4">{prog.map((g) => (
            <li key={g.id} className="grid items-center gap-2 text-sm sm:grid-cols-[10rem_1fr_17rem]">
              <span className="font-medium">{g.name}</span>
              <TargetBar sold={g.value} target={g.target} expected={g.expected} />
              <span className="tabular-nums">{kwd(g.value)} / {kwd(g.target)}{g.custom && <span className="text-muted"> (set)</span>} · {g.onPace ? <span className="text-green-700">✓ on pace</span> : <span className="text-amber-700">⚠ behind ({kwd(Math.round(g.expected))} by today)</span>}
                <span className="block text-xs text-muted">{g.value >= g.target ? 'Target reached' : g.perDay !== null ? `Needs ${kwd(Math.ceil(g.perDay))} a day to reach it` : 'Last day of the month'} · {`On track for ${kwd(Math.round(g.projected))}`}{g.unpriced > 0 && <b className="text-amber-700">{` · ${g.unpriced} sale(s) without an amount`}</b>}</span></span>
            </li>))}
            {!prog.length && <li className="text-muted">No sales agents.</li>}
          </ul>
          {setsTargets && team.length > 0 && <form action={setTarget} className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-3 text-sm">
            <label>Agent<select name="agent" className="field mt-1"><option value="all">All sales agents</option>{team.map((a) => <option key={a.id} value={a.id}>{a.full_name}</option>)}</select></label>
            <label>Month<input type="month" name="month" defaultValue={today.slice(0, 7)} className="field mt-1" /></label>
            <label>Target (KWD)<input type="number" name="target_kwd" min={0} step="0.001" defaultValue={defaultKwd} required className="field mt-1 w-32" /></label>
            <button className="btn-quiet">Save target</button></form>}
        </section>
      </>}

      {visaView && <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Visa team</h2>
          {!salesView && <nav className="flex gap-1 text-sm" aria-label="Time range">{RANGES.map((r) => <Link key={r} href={`/dashboard?range=${r}`} className={`rounded px-2 py-1 ${r === range ? 'bg-[#14284b] text-white' : 'border border-line'}`}>{`Last ${r} days`}</Link>)}</nav>}
          <Link href="/visa-daily" className="text-sm text-brand-deep underline">Open the Visa Daily sheet</Link>
        </div>
        <section className="grid gap-3 sm:grid-cols-4">
          {[['Visa work done', vt.count], ['Gross profit', kwd(vt.profit)], ['Approved', vt.approved], ['Waiting for embassy', vt.waiting]].map(([l, v]) =>
            <div key={l as string} className={card}><div className="text-xs text-muted">{l}</div><div className="text-2xl font-semibold tabular-nums">{v}</div></div>)}
        </section>
        <section className={card}><h3 className="mb-2 font-semibold">Visa history: work done per day</h3>
          <LineChart label="Visa work done per day" series={visaByDay(vRows, today, range, officers.length >= 2 && officers.length <= 3 ? officers : null)} /></section>
        <div className="grid gap-5 lg:grid-cols-2">
          <section className={card}><h3 className="mb-2 font-semibold">Visa gross profit per day (KWD)</h3>
            <LineChart label="Visa gross profit per day" height={180} width={480} series={visaProfitByDay(vRows, today, range)} /></section>
          <section className={card}><h3 className="mb-2 font-semibold">Visa cases per day</h3>
            <LineChart label="Visa cases per day" height={180} width={480} series={caseSeries} /></section>
          <section className={card}><h3 className="mb-2 font-semibold">Visa work by service</h3>
            <BarList label="Visa work by service" rows={[...vt.byService].sort((a, b) => b[1].count - a[1].count).map(([k, v]) => ({ key: k, label: SERVICE_TYPES[k as keyof typeof SERVICE_TYPES] ?? k, value: v.count, note: kwd(Math.round(v.profit * 1000) / 1000) }))} />
            {!vt.count && <p className="text-sm text-muted">No visa work in this period.</p>}</section>
          <section className={card}><h3 className="mb-2 font-semibold">Visa work by officer</h3>
            <BarList label="Visa work by officer" rows={[...vt.byOfficer].sort((a, b) => b[1].count - a[1].count).map(([k, v]) => ({ key: k, label: vName.get(k) ?? name.get(k) ?? 'Former staff', value: v.count, note: kwd(Math.round(v.profit * 1000) / 1000) }))} />
            {!vt.count && <p className="text-sm text-muted">No visa work in this period.</p>}</section>
        </div>
      </>}

      <div className={`grid gap-5 ${salesView ? 'lg:grid-cols-2' : ''}`}>
        <section className={card}>
          <h3 className="mb-2 font-semibold">Tasks <span className="text-sm font-normal text-muted">({openTasks.length} open)</span></h3>
          <ul className="space-y-2">{myTasks.map((t) => {
            const overdue = t.status === 'open' && t.due_on && t.due_on < today;
            return (
              <li key={t.id} className={`flex items-start gap-2 rounded border p-2 text-sm ${overdue ? 'border-red-500/50 bg-red-500/5' : 'border-line'}`}>
                <form action={setTaskStatus}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="status" value={t.status === 'done' ? 'open' : 'done'} />
                  <button aria-label={t.status === 'done' ? 'Mark as not done' : 'Mark as done'} className={`mt-0.5 h-4 w-4 rounded border ${t.status === 'done' ? 'border-green-700 bg-green-700 text-[10px] leading-3 text-white' : 'border-gray-500'}`}>{t.status === 'done' ? '✓' : ''}</button></form>
                <div className="min-w-0 flex-1">
                  <div className={t.status === 'done' ? 'text-muted line-through' : 'font-medium'}>{t.title}</div>
                  <div className="text-xs text-muted">{t.assignee_id === p.id ? `From ${name.get(t.created_by) ?? 'your manager'}` : `For ${name.get(t.assignee_id) ?? 'someone'}`}{t.due_on && ` · due ${short(t.due_on)}`}{overdue && <b className="text-red-700"> · overdue</b>}</div>
                  {t.details && <div className="text-xs">{t.details}</div>}
                  {t.status === 'done' ? <div className="text-xs text-green-700">✓ Finished {t.done_at ? new Date(t.done_at).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}{t.assignee_id !== p.id && ` by ${name.get(t.assignee_id) ?? ''}`}</div>
                    : t.auto_kind && <div className="text-xs text-muted">{`Ticks itself when: ${AUTO_KIND_LABEL[t.auto_kind as keyof typeof AUTO_KIND_LABEL]}`}</div>}
                </div>
                {t.status === 'open' && taskHref(t) && t.assignee_id === p.id && <Link href={taskHref(t)!} className="btn !px-2 !py-0.5 whitespace-nowrap text-xs">Go to page →</Link>}
                {assigns && t.created_by === p.id && <form action={deleteTask}><input type="hidden" name="id" value={t.id} /><button className="text-xs text-muted underline">Remove</button></form>}
              </li>); })}
            {!myTasks.length && <li className="text-sm text-muted">No tasks.</li>}
          </ul>
          {assigns && assignable.length > 0 && <form action={createTask} className="mt-3 grid gap-2 border-t border-line pt-3 text-sm sm:grid-cols-2">
            <input name="title" required maxLength={200} placeholder="New task" className="field sm:col-span-2" />
            <select name="assignee" className="field" aria-label="Assign to">{assignable.map((x: any) => <option key={x.id} value={x.id}>{x.full_name} ({x.department})</option>)}</select>
            <input type="date" name="due_on" aria-label="Due date" className="field" />
            <input name="details" placeholder="Details (optional)" className="field sm:col-span-2" />
            <select name="link" aria-label="Page the task opens" className="field" defaultValue=""><option value="">Opens page: none</option>{NAV.filter((n) => n.href !== '/dashboard').map((n) => <option key={n.href} value={n.href}>{`Opens page: ${n.label}`}</option>)}</select>
            <select name="auto_kind" aria-label="Done automatically when" className="field" defaultValue=""><option value="">Ticked by the person</option>{Object.entries(AUTO_KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{`Ticks itself when: ${l}`}</option>)}</select>
            <button className="btn-quiet sm:col-span-2 sm:justify-self-start">Assign task</button></form>}
        </section>

        {salesView && <section className={card}>
          <h3 id="follow-ups" className="mb-2 scroll-mt-20 font-semibold">Client follow-ups due <span className="text-sm font-normal text-muted">(next 7 days and overdue)</span></h3>
          <ul className="space-y-2">{((follow ?? []) as any[]).map((f) => {
            const overdue = f.follow_up_on < today, isToday = f.follow_up_on === today;
            return (
              <li key={f.id} className={`flex items-start gap-2 rounded border p-2 text-sm ${overdue ? 'border-red-500/50 bg-red-500/5' : isToday ? 'border-amber-500/60' : 'border-line'}`}>
                <div className="min-w-0 flex-1">
                  <div className="font-medium tabular-nums">{f.mobile ?? 'No number'} · {f.request_details ?? f.country}</div>
                  <div className="text-xs text-muted">{overdue ? <b className="text-red-700">Overdue since {short(f.follow_up_on)}</b> : isToday ? <b className="text-amber-700">Today</b> : short(f.follow_up_on)}
                    {!salesAgent && ` · ${name.get(f.agent_id) ?? ''}`}{f.source && ` · ${SOURCE_LABEL[f.source as keyof typeof SOURCE_LABEL]}`}{f.comments && ` · ${f.comments}`}</div>
                </div>
                {(salesAgent ? f.agent_id === p.id : setsTargets) && <form action={closeFollowUp}><input type="hidden" name="id" value={f.id} /><button className="btn-quiet !py-0.5 text-xs">Done</button></form>}
              </li>); })}
            {!(follow ?? []).length && <li className="text-sm text-muted">Nothing due. Set a follow-up date on a lead in the daily sheet.</li>}
          </ul>
        </section>}
      </div>
    </div>
  );
}
