import Link from 'next/link';
import { requireProfile } from '@/lib/auth';
import { addDays, cairoToday, isIsoDate } from '@/lib/periods';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { DemoNotice } from '@/components/DemoNotice';
import { Flash } from '@/components/Flash';
import { blocksSubmit, dayTotals, kwd, missingFields, SERVICES, SERVICE_LABEL, SOURCE_LABEL, STATUSES, STATUS_LABEL, type Lead } from '@/lib/daily-sheet';
import { reopenSheet, saveLead, submitSheet } from './actions';

type SP = { date?: string; agent?: string; ok?: string; error?: string };
const UUID = /^[0-9a-f-]{36}$/i;
const fmtDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });

export default async function DailySheet({ searchParams }: { searchParams: Promise<SP> }) {
  const p = await requireProfile();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: the daily sheet needs your Supabase connection." />;
  const sp = await searchParams; const sb = await createClient(); const today = cairoToday();
  const date = isIsoDate(sp.date) && sp.date <= today ? sp.date : today;
  const isSalesAgent = p.role === 'agent' && p.department === 'sales';
  const oversight = ['admin', 'management', 'operations', 'hr'].includes(p.role) || (p.role === 'team_leader' && p.department === 'sales');
  if (!isSalesAgent && !oversight) return <div className="max-w-xl rounded-lg border border-line bg-surface p-4 text-sm">The daily sheet is for the sales team. Your team leader or the admin can see it.</div>;
  const canManage = ['admin', 'management'].includes(p.role) || p.role === 'team_leader';

  const [{ data: agents }, { data: leadsRaw }, { data: sheets }, { data: tot }] = await Promise.all([
    sb.from('profiles').select('id,full_name').eq('department', 'sales').eq('role', 'agent').eq('is_active', true).order('full_name'),
    sb.from('daily_leads').select('*').eq('work_date', date).order('created_at'),
    sb.from('daily_sheets').select('agent_id,submitted_at').eq('work_date', date),
    sb.rpc('daily_sheet_totals', { p_date: date }),
  ]);
  const leads = (leadsRaw ?? []) as Lead[]; const totals = (tot as any[])?.[0] ?? dayTotals(leads);
  const agent = isSalesAgent ? p.id : UUID.test(sp.agent ?? '') ? sp.agent! : null;
  const name = new Map((agents ?? []).map((a: any) => [a.id, a.full_name as string]));
  const sub = new Map((sheets ?? []).map((s: any) => [s.agent_id, s.submitted_at as string | null]));
  const dates = Array.from({ length: 14 }, (_, i) => addDays(today, -i));
  const link = (q: Partial<SP>) => `/daily-sheet?${new URLSearchParams(Object.entries({ date, ...(agent && !isSalesAgent ? { agent } : {}), ...q }).filter(([, v]) => v) as [string, string][])}`;

  return (
    <div className="max-w-6xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-semibold">Daily sheet</h1><p className="text-sm text-muted">{fmtDate(date)}</p>
          {p.role === 'admin' && <Link href={`/daily-submissions/report?date=${date}`} className="mt-1 inline-block text-sm text-brand-deep underline">Compare with your respond.io report (admin only) →</Link>}</div>
        <form className="flex flex-wrap items-end gap-2">
          <label className="text-sm">Date<select name="date" defaultValue={date} className="field mt-1">{dates.map((d) => <option key={d} value={d}>{d === today ? `Today (${d})` : d}</option>)}</select></label>
          {!isSalesAgent && <label className="text-sm">Agent<select name="agent" defaultValue={agent ?? ''} className="field mt-1"><option value="">All agents</option>{(agents ?? []).map((a: any) => <option key={a.id} value={a.id}>{a.full_name}</option>)}</select></label>}
          <button className="btn-quiet">Show</button>
          {oversight && <a href={`/api/daily-sheet/export?date=${date}`} className="btn">Download Excel</a>}
        </form>
      </div>
      <Flash ok={sp.ok} error={sp.error} />

      <section className="grid gap-3 sm:grid-cols-4" aria-label="Day totals, all sales agents">
        <Stat label="Total leads" value={totals.total_leads ?? totals.total} />
        <Stat label="Sold" value={totals.sold} tone="good" />
        <Stat label="Conversion" value={`${Number(totals.conversion).toFixed(1)}%`} />
        <Stat label="No reply" value={totals.no_reply ?? totals.noReply} tone="bad" />
      </section>

      {agent ? <AgentSheet leads={leads.filter((l) => l.agent_id === agent)} agentId={agent} agentName={name.get(agent) ?? p.full_name} date={date}
        submittedAt={sub.get(agent) ?? null} own={agent === p.id} canManage={canManage} isToday={date === today} />
        : <Overview leads={leads} agents={(agents ?? []) as any[]} sub={sub} link={link} />}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string | number; tone?: 'good' | 'bad' }) {
  return <div className={`rounded-lg border p-3 ${tone === 'good' ? 'border-green-600/40 bg-green-600/10' : tone === 'bad' ? 'border-red-600/40 bg-red-600/10' : 'border-line bg-surface'}`}>
    <div className="text-xs text-muted">{label}</div><div className="text-2xl font-semibold tabular-nums">{value}</div></div>;
}

function Overview({ leads, agents, sub, link }: { leads: Lead[]; agents: { id: string; full_name: string }[]; sub: Map<string, string | null>; link: (q: Partial<SP>) => string }) {
  return (
    <section className="space-y-4">
      {agents.map((a) => {
        const mine = leads.filter((l) => l.agent_id === a.id); const t = dayTotals(mine); const open = mine.filter(blocksSubmit).length;
        const noReply = mine.filter((l) => l.status === 'no_reply');
        return (
          <div key={a.id} className="overflow-hidden rounded-lg border border-line bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#14284b] px-3 py-2 text-white">
              <Link href={link({ agent: a.id })} className="font-semibold underline-offset-2 hover:underline">{a.full_name}</Link>
              <span className="text-xs">{t.total} leads · {t.sold} sold · {kwd(t.value)} · {t.conversion}% · {t.noReply} no reply · {sub.get(a.id) ? <b className="text-green-300">Submitted</b> : <b className="text-amber-300">Not submitted{open ? ` (${open} incomplete)` : ''}</b>}</span>
            </div>
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="text-xs text-muted">{['Mobile', 'Country', 'Source', 'Request', 'Guests', 'Status', 'Sold', 'Comments'].map((h) => <th key={h} className="p-2 text-start font-medium">{h}</th>)}</tr></thead>
              <tbody>{mine.filter((l) => l.status !== 'no_reply').map((l) => (
                <tr key={l.id} className={`border-t border-line ${blocksSubmit(l) ? 'bg-amber-500/10' : ''}`}>
                  <td className="p-2 tabular-nums">{l.mobile ?? '—'}</td><td className="p-2">{l.country ?? '—'}</td><td className="p-2">{l.source ? SOURCE_LABEL[l.source] : '—'}</td>
                  <td className="p-2">{l.request_details ?? '—'}</td><td className="p-2">{l.guests ?? '—'}</td><td className="p-2">{l.status ? STATUS_LABEL[l.status] : <span className="text-amber-600">empty</span>}</td>
                  <td className="p-2">{l.status === 'sold' ? `${l.sold_services.map((s) => SERVICE_LABEL[s]).join(', ')} ×${l.sold_qty ?? '?'}${l.sale_amount_kwd != null ? ` · ${kwd(Number(l.sale_amount_kwd))}` : ''}` : ''}</td>
                  <td className="p-2 text-muted">{[l.comments, l.missing_reason && `Reason: ${l.missing_reason}`].filter(Boolean).join(' · ')}</td></tr>))}
                {noReply.length > 0 && <tr className="border-t border-line bg-sky-500/10"><td className="p-2 font-medium">No reply</td><td colSpan={7} className="p-2 tabular-nums">{noReply.map((l) => l.mobile ?? '?').join('  ·  ')}</td></tr>}
                {!mine.length && <tr><td colSpan={8} className="p-3 text-muted">No leads imported for this agent on this day.</td></tr>}
              </tbody></table></div>
          </div>);
      })}
      {!agents.length && <p className="text-muted">No active sales agents.</p>}
    </section>
  );
}

function AgentSheet({ leads, agentId, agentName, date, submittedAt, own, canManage, isToday }:
  { leads: Lead[]; agentId: string; agentName: string; date: string; submittedAt: string | null; own: boolean; canManage: boolean; isToday: boolean }) {
  const editable = !submittedAt && (own || canManage); const open = leads.filter(blocksSubmit); const t = dayTotals(leads);
  const noReply = leads.filter((l) => l.status === 'no_reply');
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface p-3">
        <div><div className="font-semibold">{agentName}</div><div className="text-xs text-muted">{t.total} leads · {t.sold} sold · {kwd(t.value)} · {t.conversion}% conversion · {t.noReply} no reply</div></div>
        {submittedAt ? <div className="flex items-center gap-3"><span className="rounded bg-green-600/15 px-2 py-1 text-sm text-green-700">Submitted {new Date(submittedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' })}</span>
          {canManage && <form action={reopenSheet}><input type="hidden" name="date" value={date} /><input type="hidden" name="agent" value={agentId} /><button className="btn-quiet">Reopen</button></form>}</div>
          : own && <form action={submitSheet} className="flex items-center gap-3"><input type="hidden" name="date" value={date} />
            <span className="text-sm text-muted">{open.length ? `${open.length} lead${open.length === 1 ? '' : 's'} still need a value or a reason` : 'Everything is filled in.'}</span>
            <button className="btn" disabled={open.length > 0} title={open.length ? 'Fill every field or give a reason first' : undefined}>Submit daily sheet</button></form>}
      </div>
      {own && !submittedAt && isToday && <p className="text-sm text-muted">Mobile, country, source and request details come from respond.io. Fill in the rest for each lead; if something does not apply or you don&apos;t know it, write a reason. You can&apos;t clock out until this sheet is submitted.</p>}

      {leads.map((l, i) => <LeadCard key={l.id} l={l} n={i + 1} date={date} agentId={agentId} editable={editable} passAgent={!own} />)}
      {!leads.length && <p className="rounded-lg border border-line bg-surface p-4 text-muted">No leads were imported for this day. You can submit an empty sheet.</p>}
      {noReply.length > 0 && <div className="rounded-lg border border-sky-500/40 bg-sky-500/10 p-3 text-sm"><b>No reply</b> ({noReply.length}): <span className="tabular-nums">{noReply.map((l) => l.mobile ?? '?').join('  ·  ')}</span></div>}
    </section>
  );
}

function LeadCard({ l, n, date, agentId, editable, passAgent }: { l: Lead; n: number; date: string; agentId: string; editable: boolean; passAgent: boolean }) {
  const miss = missingFields(l); const blocked = miss.length > 0 && !l.missing_reason.trim();
  const box = 'rounded border border-line px-2 py-1 text-sm';
  return (
    <form id={`lead-${l.id}`} action={saveLead} className={`scroll-mt-20 rounded-lg border bg-surface p-3 ${blocked ? 'border-amber-500' : miss.length ? 'border-sky-500/50' : 'border-line'}`}>
      <input type="hidden" name="id" value={l.id} /><input type="hidden" name="date" value={date} />{passAgent && <input type="hidden" name="agent" value={agentId} />}
      <fieldset disabled={!editable} className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span className="text-xs text-muted">#{n}</span>
          <span title="From respond.io" className="tabular-nums font-medium">{l.mobile ?? 'No number'}</span>
          <span>{l.country ?? 'Country unknown'}</span>
          <span className="rounded bg-black/5 px-1.5 text-xs">{l.source ? SOURCE_LABEL[l.source] : 'Source unknown'}</span>
          <span className="text-muted">{l.request_details ?? 'No request details'}</span>
          {blocked && <span className="ms-auto rounded bg-amber-500/15 px-2 text-xs text-amber-700">Missing: {miss.join(', ')}</span>}
        </div>
        <div className="grid gap-3 sm:grid-cols-[repeat(5,minmax(0,1fr))]">
          <label className="text-sm">Status<select name="status" defaultValue={l.status ?? ''} className="field mt-1"><option value="">Choose…</option>{STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select></label>
          <label className="text-sm">Guests<input type="number" name="guests" min={0} max={99} defaultValue={l.guests ?? ''} className="field mt-1" /></label>
          <label className="text-sm">Sold quantity<input type="number" name="sold_qty" min={0} max={99} defaultValue={l.sold_qty ?? ''} className="field mt-1" /></label>
          <label className="text-sm">Sale amount (KWD)<input type="number" name="sale_amount_kwd" min={0} step="0.001" inputMode="decimal" placeholder="e.g. 125.500" defaultValue={l.sale_amount_kwd ?? ''} className="field mt-1" /></label>
          <label className="text-sm">Follow-up date<input type="date" name="follow_up_on" defaultValue={l.follow_up_on ?? ''} className="field mt-1" /></label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <fieldset className="text-sm"><legend>Services needed</legend><div className="mt-1 flex flex-wrap gap-2">{SERVICES.map((s) => <label key={s} className={box}><input type="checkbox" name="services_needed" value={s} defaultChecked={l.services_needed.includes(s)} /> {SERVICE_LABEL[s]}</label>)}</div></fieldset>
          <fieldset className="text-sm"><legend>Sold (if status is Sold)</legend><div className="mt-1 flex flex-wrap gap-2">{SERVICES.map((s) => <label key={s} className={box}><input type="checkbox" name="sold_services" value={s} defaultChecked={l.sold_services.includes(s)} /> {SERVICE_LABEL[s]}</label>)}</div></fieldset>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Comments &amp; booking info<textarea name="comments" rows={2} defaultValue={l.comments} className="field mt-1" /></label>
          <label className="text-sm">Reason for anything left empty{miss.length > 0 && <span className="text-amber-700"> (required: {miss.join(', ')})</span>}
            <textarea name="missing_reason" rows={2} defaultValue={l.missing_reason} placeholder="e.g. Client didn't say how many guests yet" className="field mt-1" /></label>
        </div>
        {editable && <div className="flex justify-end"><button className="btn-quiet">Save lead</button></div>}
      </fieldset>
    </form>
  );
}
