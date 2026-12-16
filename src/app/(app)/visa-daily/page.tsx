import { Fragment } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { DemoNotice } from '@/components/DemoNotice';
import { Flash } from '@/components/Flash';
import { ConfirmForm } from '@/components/ConfirmForm';
import { addDays, cairoToday, isIsoDate } from '@/lib/periods';
import { kwd } from '@/lib/daily-sheet';
import { CURRENCIES, OUTCOMES, PAYMENT_METHODS, SERVICE_TYPES, n3, visaTotals, type VisaEntry } from '@/lib/visa-daily';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { addVisaEntry, deleteVisaEntry, saveVisaEntry } from './actions';

const UUID = /^[0-9a-f-]{36}$/i;
type P = { id: string; full_name: string; department: string; role: string };

function EntryFields({ e, today, officers, sales, pickOfficer, meId }: { e?: VisaEntry; today: string; officers: P[]; sales: P[]; pickOfficer: boolean; meId: string }) {
  const v = (x: unknown) => (x == null ? '' : String(x));
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className="text-sm">Date<input type="date" name="work_date" required defaultValue={e?.work_date ?? today} className="field mt-1" /></label>
      <label className="text-sm">Visa officer{pickOfficer ? <select name="officer_id" defaultValue={e?.officer_id ?? meId} className="field mt-1">{officers.map((o) => <option key={o.id} value={o.id}>{o.full_name}</option>)}</select>
        : <input disabled value={officers.find((o) => o.id === (e?.officer_id ?? meId))?.full_name ?? 'Me'} className="field mt-1" />}</label>
      <label className="text-sm">Sales agent (who sent the request)<select name="sales_agent_id" defaultValue={e?.sales_agent_id ?? ''} className="field mt-1"><option value="">—</option>{sales.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select></label>
      <label className="text-sm">Client name<input name="client_name" required maxLength={200} defaultValue={e?.client_name} className="field mt-1" /></label>
      <label className="text-sm">Destination<input name="destination" required maxLength={120} defaultValue={e?.destination} className="field mt-1" /></label>
      <label className="text-sm">Service type<select name="service_type" required defaultValue={e?.service_type ?? ''} className="field mt-1"><option value="" disabled>Choose…</option>{Object.entries(SERVICE_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="text-sm">Selling rate<input name="selling_rate" inputMode="decimal" defaultValue={v(e?.selling_rate)} placeholder="25.500" className="field mt-1" /></label>
      <label className="text-sm">Currency<select name="currency" defaultValue={e?.currency ?? 'KWD'} className="field mt-1">{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="text-sm">Net rate<input name="net_rate" inputMode="decimal" defaultValue={v(e?.net_rate)} placeholder="18.000" className="field mt-1" /></label>
      <label className="text-sm">Gross profit (KWD)<input name="gross_profit_kwd" inputMode="decimal" defaultValue={v(e?.gross_profit_kwd)} placeholder="Worked out for KWD rates" className="field mt-1" /></label>
      <label className="text-sm">Payment method<select name="payment_method" required defaultValue={e?.payment_method ?? ''} className="field mt-1"><option value="" disabled>Choose…</option>{Object.entries(PAYMENT_METHODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="text-sm">Appointment date<input type="date" name="appointment_date" defaultValue={e?.appointment_date ?? ''} className="field mt-1" /></label>
      <label className="text-sm">Voucher No.<input name="voucher_no" maxLength={60} defaultValue={e?.voucher_no ?? ''} className="field mt-1" /></label>
      <label className="text-sm">Submitted on<input type="date" name="submitted_on" defaultValue={e?.submitted_on ?? ''} className="field mt-1" /></label>
      <label className="text-sm">Outcome<select name="outcome" defaultValue={e?.outcome ?? ''} className="field mt-1"><option value="">In progress</option>{Object.entries(OUTCOMES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="text-sm sm:col-span-2 lg:col-span-1">Notes<input name="notes" maxLength={1000} defaultValue={e?.notes} className="field mt-1" /></label>
    </div>);
}

export default async function VisaDaily({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; officer?: string; ok?: string; error?: string }> }) {
  const p = await requireProfile();
  const visaTeam = p.department === 'visa' || p.role === 'visa_manager';
  if (!visaTeam && !['admin', 'management', 'operations'].includes(p.role)) redirect('/dashboard');
  if (!hasSupabase()) return <DemoNotice text="Demo mode: the visa daily sheet needs your Supabase connection." />;
  const sp = await searchParams; const today = cairoToday();
  const to = isIsoDate(sp.to) ? sp.to : today; let from = isIsoDate(sp.from) ? sp.from : to; if (from > to) from = to;
  const officer = UUID.test(sp.officer ?? '') ? sp.officer! : '';
  const canAdd = visaTeam || p.role === 'admin'; const runsSheet = ['admin', 'visa_manager'].includes(p.role) || (p.role === 'team_leader' && p.department === 'visa');
  const sb = await createClient();
  let q = sb.from('visa_daily_entries').select('*').gte('work_date', from).lte('work_date', to).order('work_date', { ascending: false }).order('created_at', { ascending: false }).limit(1000);
  if (officer) q = q.eq('officer_id', officer);
  const [{ data: rows }, { data: ppl }] = await Promise.all([q, sb.from('profiles').select('id,full_name,department,role').eq('is_active', true).order('full_name')]);
  const people = (ppl ?? []) as P[]; const names = new Map(people.map((x) => [x.id, x.full_name]));
  const officers = people.filter((x) => x.department === 'visa' || x.role === 'visa_manager' || (x.id === p.id && p.role === 'admin'));
  const sales = people.filter((x) => x.department === 'sales');
  const list = (rows ?? []) as VisaEntry[]; const t = visaTotals(list);
  const keep = <><input type="hidden" name="v_from" value={from} /><input type="hidden" name="v_to" value={to} /><input type="hidden" name="v_officer" value={officer} /></>;
  const qs = new URLSearchParams({ from, to, ...(officer ? { officer } : {}) }).toString();
  const range = from === to ? from : `${from} to ${to}`;
  const Bars = ({ title, m, label }: { title: string; m: Map<string, { count: number; profit: number }>; label: (k: string) => string }) => (
    <div className="rounded-lg border border-line bg-surface p-3"><h3 className="mb-2 text-sm font-semibold">{title}</h3>
      {m.size ? <table className="w-full text-sm"><tbody>{[...m].sort((a, b) => b[1].count - a[1].count).map(([k, x]) => <tr key={k} className="border-t border-line first:border-0"><td className="py-1">{label(k)}</td><td className="py-1 text-end">{x.count}</td><td className="py-1 text-end text-muted">{kwd(Math.round(x.profit * 1000) / 1000)}</td></tr>)}</tbody></table> : <p className="text-sm text-muted">Nothing yet.</p>}</div>);
  return (
    <div className="max-w-7xl space-y-5">
      <div><h1 className="text-2xl font-semibold">Visa daily sheet</h1><p className="text-sm text-muted">Log every piece of visa work as you finish it. Pick a date range to report on it and download it as Excel.</p></div>
      <Flash ok={sp.ok} error={sp.error} />
      <form className="flex flex-wrap items-end gap-3 rounded-lg border border-line bg-surface p-3">
        <label className="text-sm">From<input type="date" name="from" defaultValue={from} className="field mt-1" /></label>
        <label className="text-sm">To<input type="date" name="to" defaultValue={to} className="field mt-1" /></label>
        <label className="text-sm">Visa officer<select name="officer" defaultValue={officer} className="field mt-1"><option value="">All officers</option>{officers.map((o) => <option key={o.id} value={o.id}>{o.full_name}</option>)}</select></label>
        <button className="btn">Show</button>
        <Link href={`/visa-daily?from=${addDays(today, -6)}&to=${today}`} className="btn-quiet">Last 7 days</Link>
        <Link href={`/visa-daily?from=${today.slice(0, 8)}01&to=${today}`} className="btn-quiet">This month</Link>
        <a href={`/api/visa-daily/export?${qs}`} className="btn ms-auto">Download Excel</a>
      </form>
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[['Entries', String(t.count)], ['Gross profit', kwd(t.profit)], ['Approved', String(t.approved)], ['Waiting for embassy', String(t.waiting)], ['In progress', String(t.open)]].map(([k, v]) => (
          <div key={k} className="rounded-lg border border-line bg-surface p-3"><div className="text-xs text-muted">{k}</div><div className="text-2xl font-semibold">{v}</div></div>))}
      </section>
      <section className="grid gap-3 lg:grid-cols-3">
        <Bars title="By service type (entries · profit)" m={t.byService} label={(k) => SERVICE_TYPES[k as keyof typeof SERVICE_TYPES] ?? k} />
        <Bars title="By payment method (entries · profit)" m={t.byPayment} label={(k) => PAYMENT_METHODS[k as keyof typeof PAYMENT_METHODS] ?? k} />
        <Bars title="By visa officer (entries · profit)" m={t.byOfficer} label={(k) => names.get(k) ?? '—'} />
      </section>
      {canAdd && <details open={!list.length} className="rounded-lg border border-line bg-surface p-4"><summary className="cursor-pointer font-semibold">Add an entry</summary>
        <form action={addVisaEntry} className="mt-3 space-y-3">{keep}<EntryFields today={today} officers={officers} sales={sales} pickOfficer={runsSheet} meId={p.id} /><button className="btn">Add entry</button>
          <p className="text-xs text-muted">If the rates are in KWD, gross profit is worked out for you (selling rate minus net rate). For other currencies, write the profit in KWD.</p></form></details>}
      <section className="overflow-x-auto rounded-lg border border-line bg-surface"><h2 className="p-3 font-semibold">Entries for {range} ({list.length})</h2>
        <table className="w-full whitespace-nowrap text-sm"><thead><tr className="text-xs text-muted">{['Date', 'Visa officer', 'Sales agent', 'Client', 'Destination', 'Service', 'Selling', 'Net', 'Profit (KWD)', 'Payment', 'Appointment', 'Voucher', 'Submitted on', 'Outcome', ''].map((h, i) => <th key={i} className="p-2 text-start font-medium">{h}</th>)}</tr></thead>
          <tbody>{list.map((e) => { const mine = e.officer_id === p.id || runsSheet; return (<Fragment key={e.id}>
            <tr id={`entry-${e.id}`} className="border-t border-line align-top"><td className="p-2">{e.work_date}</td><td className="p-2">{names.get(e.officer_id) ?? '—'}</td><td className="p-2">{e.sales_agent_id ? names.get(e.sales_agent_id) ?? '—' : '—'}</td>
              <td className="p-2 font-medium">{e.client_name}</td><td className="p-2">{e.destination}</td><td className="p-2">{SERVICE_TYPES[e.service_type]}</td>
              <td className="p-2">{n3(e.selling_rate) == null ? '—' : `${n3(e.selling_rate)} ${e.currency}`}</td><td className="p-2">{n3(e.net_rate) == null ? '—' : `${n3(e.net_rate)} ${e.currency}`}</td>
              <td className={`p-2 ${(n3(e.gross_profit_kwd) ?? 0) < 0 ? 'text-bad' : ''}`}>{n3(e.gross_profit_kwd) == null ? '—' : kwd(n3(e.gross_profit_kwd)!)}</td><td className="p-2">{PAYMENT_METHODS[e.payment_method]}</td>
              <td className="p-2">{e.appointment_date ?? '—'}</td><td className="p-2">{e.voucher_no ?? '—'}</td><td className="p-2">{e.submitted_on ?? '—'}</td>
              <td className="p-2"><span className={`rounded border px-2 py-0.5 text-xs ${e.outcome === 'approved' ? 'border-ok/40 text-ok' : e.outcome === 'waiting' ? 'border-warn/40 text-warn' : 'border-line text-muted'}`}>{e.outcome ? OUTCOMES[e.outcome] : 'In progress'}</span></td>
              <td className="p-2">{mine && <ConfirmForm action={deleteVisaEntry} message={`Delete the entry for ${e.client_name}?`}>{keep}<input type="hidden" name="id" value={e.id} /><button className="text-xs text-bad underline">Delete</button></ConfirmForm>}</td></tr>
            {mine && <tr><td colSpan={15} className="px-2 pb-2"><details className="whitespace-normal"><summary className="cursor-pointer text-xs text-brand-deep underline">Edit {e.client_name}</summary>
              <form action={saveVisaEntry} className="mt-2 space-y-2 rounded-md border border-line p-3">{keep}<input type="hidden" name="id" value={e.id} /><EntryFields e={e} today={today} officers={officers} sales={sales} pickOfficer={runsSheet} meId={p.id} /><button className="btn">Save</button></form></details></td></tr>}</Fragment>); })}
            {!list.length && <tr><td colSpan={15} className="p-4 text-muted">No entries for {range}.</td></tr>}</tbody></table></section>
    </div>
  );
}
