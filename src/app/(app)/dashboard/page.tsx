import Link from 'next/link';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { getLang } from '@/lib/lang';
import { t, tk } from '@/lib/i18n';
import { isVisaTeam } from '@/lib/cases';
import { caseAlert, readSla } from '@/lib/visa-alerts';
import { kuwaitDateTime } from '@/lib/tz';
import { dayLabel, hm } from '@/lib/roster';
import { CaseAlertBadges, alertBorder } from '@/components/CaseAlertBadges';
import { Flash } from '@/components/Flash';
import { RANGES } from '@/lib/dashboard';
import { Insights } from './Insights';

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ range?: string; ok?: string; error?: string }> }) {
  const sp = await searchParams; const range = (RANGES as readonly number[]).includes(Number(sp.range)) ? Number(sp.range) : 14;
  const p = await requireProfile(); const lang = await getLang();
  const head = (
    <div><h1 className="text-2xl font-semibold">{t(lang, 'dash.welcome', { name: p.full_name || '' })}</h1>
      <p className="text-muted">{t(lang, 'dash.signed_in_as', { role: tk(lang, `role.${p.role}`), dept: tk(lang, `dept.${p.department}`) })}</p></div>);
  if (!hasSupabase()) return <div className="space-y-4">{head}</div>;
  const sb = await createClient(); const now = Date.now();
  const [{ data: shifts }, { data: cfg }, cases] = await Promise.all([
    sb.from('shifts').select('id,shift_label,start_at,end_at').eq('user_id', p.id).gt('end_at', new Date(now).toISOString()).lt('start_at', new Date(now + 864e5).toISOString()).order('start_at').limit(2),
    sb.from('app_settings').select('value').eq('key', 'visa_sla').maybeSingle(),
    p.role === 'hr' ? Promise.resolve({ data: [] as any[] }) :
      sb.from('visa_cases').select('id,case_no,client_name,country,visa_type,status,returned_to,created_by,submitted_by,submitted_at,travel_from,booked_at,appointment_at')
        .in('status', ['submitted', 'processing', 'returned', 'booked', 'client_notified']).order('case_no', { ascending: false }).limit(400)]);
  const sla = readSla(cfg?.value); const visa = isVisaTeam(p) || p.role === 'admin';
  // Visa team sees unbooked requests; Sales sees their own appointments to notify and upcoming ones
  const mine = ((cases.data ?? []) as any[]).filter((c) => visa || p.role === 'visa_manager' ? true : (c.submitted_by ?? c.created_by) === p.id)
    .map((c) => ({ ...c, al: caseAlert(c, now, sla) })).filter((c) => c.al.level || c.al.badge)
    .sort((a, b) => (a.al.level === 'red' ? 0 : a.al.level === 'amber' ? 1 : 2) - (b.al.level === 'red' ? 0 : b.al.level === 'amber' ? 1 : 2)).slice(0, 12);
  return (
    <div className="space-y-5">
      {head}
      <Flash ok={sp.ok} error={sp.error} />
      <section className="rounded-lg border border-line bg-surface p-4">
        <h2 className="mb-2 font-semibold">{t(lang, 'dash.my_shift')}</h2>
        {shifts?.length ? <ul className="space-y-1 text-sm">{shifts.map((s: any) => <li key={s.id}><b>{s.shift_label}</b> · {dayLabel(s.start_at)} {hm(s.start_at)} – {hm(s.end_at)}</li>)}</ul>
          : <p className="text-sm text-muted">{t(lang, 'dash.no_shift')}</p>}
      </section>
      {p.role !== 'hr' && <section className="space-y-2">
        <div className="flex items-center justify-between"><h2 className="font-semibold">{t(lang, 'dash.visa_alerts')}</h2><Link href="/visa-cases?view=alerts" className="text-sm text-brand-deep underline">{t(lang, 'dash.open')}</Link></div>
        {!mine.length ? <p className="text-sm text-muted">{t(lang, 'alert.none')}</p> : mine.map((c) => (
          <Link key={c.id} href={`/visa-cases/${c.id}`} className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-surface p-3 hover:border-brand ${alertBorder(c.al)}`}>
            <span className="min-w-40 flex-1 font-medium">{c.client_name} <span className="text-xs font-normal text-muted">VC-{c.case_no} · {c.country}</span></span>
            <span className="text-xs">{tk(lang, `case.${c.status}`)}</span>
            {c.appointment_at && ['booked', 'client_notified'].includes(c.status) && <span className="text-xs">{kuwaitDateTime(c.appointment_at)}</span>}
            <CaseAlertBadges a={c.al} lang={lang} />
          </Link>))}
      </section>}
      <Insights p={p} range={range} />
    </div>
  );
}
