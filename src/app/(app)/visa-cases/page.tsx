import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { STATUS, canReview, isVisaTeam } from '@/lib/cases';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { getLang } from '@/lib/lang';
import { t, tk } from '@/lib/i18n';
import { caseAlert, readSla } from '@/lib/visa-alerts';
import { kuwaitDateTime } from '@/lib/tz';
import { DemoNotice } from '@/components/DemoNotice';
import { Flash } from '@/components/Flash';
import { LiveRefresh } from '@/components/LiveRefresh';
import { CaseAlertBadges, alertBorder } from '@/components/CaseAlertBadges';

export default async function Cases({ searchParams }: { searchParams: Promise<{ view?: string; q?: string; ok?: string; error?: string }> }) {
  const p = await requireProfile(); if (p.role === 'hr') redirect('/dashboard');
  if (!hasSupabase()) return <DemoNotice text="Demo mode: client visa cases need your Supabase connection." />;
  const sp = await searchParams; const lang = await getLang(); const sb = await createClient();
  const visa = isVisaTeam(p) || p.role === 'admin';
  const view = sp.view ?? (visa ? 'queue' : 'all');
  const tabs = [['all', 'case.all_cases', true], ['alerts', 'case.alerts', true], ['queue', 'case.queue', visa], ['notify', 'case.my_appointments', !isVisaTeam(p) || p.role === 'admin'], ['review', 'case.review', canReview(p)]] as const;
  let q = sb.from('visa_cases').select('id,case_no,client_name,client_phone,country,visa_type,status,returned_to,created_by,submitted_by,submitted_at,travel_from,booked_at,appointment_at,visa_case_items(mandatory,sales_done,visa_done)').order('case_no', { ascending: false }).limit(300);
  if (view === 'queue') q = q.or('status.in.(submitted,processing),and(status.eq.returned,returned_to.eq.visa)');
  if (view === 'review') q = q.in('status', ['pending_review', 'booked', 'client_notified']).is('reviewed_at', null);
  if (view === 'notify') q = q.eq('status', 'booked');
  const [{ data }, { data: cfg }] = await Promise.all([q, sb.from('app_settings').select('value').eq('key', 'visa_sla').maybeSingle()]);
  const sla = readSla(cfg?.value); const now = Date.now(); const s = (sp.q ?? '').toLowerCase().trim();
  let list = ((data ?? []) as any[]).map((c) => ({ ...c, al: caseAlert(c, now, sla) }))
    .filter((c) => !s || [c.client_name, c.client_phone, c.country, c.visa_type, `vc-${c.case_no}`, STATUS[c.status]?.label, tk(lang, `case.${c.status}`)].join(' ').toLowerCase().includes(s));
  if (view === 'notify' && p.role !== 'admin') list = list.filter((c) => (c.submitted_by ?? c.created_by) === p.id);
  if (view === 'alerts') list = list.filter((c) => c.al.level || c.al.badge);
  const rank = (c: any) => (c.al.level === 'red' ? 0 : c.al.level === 'amber' ? 1 : c.al.badge ? 2 : 3);
  if (view !== 'all') list.sort((a, b) => rank(a) - rank(b));
  const prog = (c: any, k: 'sales_done' | 'visa_done') => { const m = c.visa_case_items.filter((i: any) => i.mandatory); return `${m.filter((i: any) => i[k]).length}/${m.length}`; };
  return (
    <div className="space-y-5">
      <LiveRefresh tables={['visa_cases']} every={120000} />
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">{t(lang, 'nav./visa-cases')}</h1>
        <Link href="/visa-templates" className="btn-quiet">Start from a template</Link></div>
      <Flash ok={sp.ok} error={sp.error} />
      <nav className="flex gap-2 overflow-x-auto" aria-label="Case views">
        {tabs.filter((x) => x[2]).map(([k, l]) => <Link key={k} href={`/visa-cases?view=${k}`} className={`btn-quiet whitespace-nowrap ${view === k ? '!border-brand font-semibold' : ''}`}>{t(lang, l)}</Link>)}
      </nav>
      <form className="flex gap-2" role="search"><input type="hidden" name="view" value={view} />
        <input name="q" defaultValue={sp.q} placeholder={t(lang, 'case.search')} aria-label={t(lang, 'case.search')} className="field !w-auto min-w-64 flex-1" /><button className="btn">{t(lang, 'search')}</button></form>
      {!list.length && <p className="text-muted">{sp.q ? 'No cases match your search.' : view === 'alerts' ? t(lang, 'alert.none') : view === 'all' ? 'No cases yet. Open a visa template and click Start Client Visa Case.' : 'Nothing waiting here.'}</p>}
      <div className="space-y-2">
        {list.map((c) => (
          <Link key={c.id} href={`/visa-cases/${c.id}`} className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border bg-surface p-3 hover:border-brand ${alertBorder(c.al)}`}>
            <span className="min-w-44 flex-1 font-medium">{c.client_name} <span className="ms-1 rounded border border-line px-1.5 text-xs font-normal text-muted">VC-{c.case_no}</span></span>
            <span className="text-sm text-muted">{c.country}: {c.visa_type}</span>
            <span className={`rounded border px-2 py-0.5 text-xs ${STATUS[c.status]?.cls ?? ''}`}>{tk(lang, `case.${c.status}`)}</span>
            {c.appointment_at && ['booked', 'client_notified'].includes(c.status) ? <span className="text-sm">{kuwaitDateTime(c.appointment_at)}</span>
              : <span className="text-sm text-muted">Sales {prog(c, 'sales_done')}, Visa {prog(c, 'visa_done')}</span>}
            <CaseAlertBadges a={c.al} lang={lang} />
          </Link>))}
      </div>
    </div>
  );
}
