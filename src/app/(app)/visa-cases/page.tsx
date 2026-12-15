import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { STATUS, canReview, isVisaTeam } from '@/lib/cases';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { DemoNotice } from '@/components/DemoNotice';
import { Flash } from '@/components/Flash';

export default async function Cases({ searchParams }: { searchParams: Promise<{ view?: string; q?: string; ok?: string; error?: string }> }) {
  const p = await requireProfile(); if (p.role === 'hr') redirect('/dashboard');
  if (!hasSupabase()) return <DemoNotice text="Demo mode: client visa cases need your Supabase connection." />;
  const sp = await searchParams; const view = sp.view ?? 'all';
  const tabs = [['all', 'All cases', true], ['queue', 'Visa team queue', isVisaTeam(p) || p.role === 'admin'], ['review', 'Manager review', canReview(p)]] as const;
  let q = (await createClient()).from('visa_cases').select('id,case_no,client_name,client_phone,country,visa_type,status,returned_to,created_by,visa_case_items(mandatory,sales_done,visa_done)').order('case_no', { ascending: false }).limit(300);
  if (view === 'queue') q = q.or('status.in.(submitted,processing),and(status.eq.returned,returned_to.eq.visa)');
  if (view === 'review') q = q.eq('status', 'pending_review');
  const { data } = await q; const s = (sp.q ?? '').toLowerCase().trim();
  const list = ((data ?? []) as any[]).filter((c) => !s || [c.client_name, c.client_phone, c.country, c.visa_type, `vc-${c.case_no}`, STATUS[c.status]?.label].join(' ').toLowerCase().includes(s));
  const prog = (c: any, k: 'sales_done' | 'visa_done') => { const m = c.visa_case_items.filter((i: any) => i.mandatory); return `${m.filter((i: any) => i[k]).length}/${m.length}`; };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Client visa cases</h1>
        <Link href="/visa-templates" className="btn-quiet">Start from a template</Link></div>
      <Flash ok={sp.ok} error={sp.error} />
      <nav className="flex gap-2 overflow-x-auto" aria-label="Case views">
        {tabs.filter((t) => t[2]).map(([k, l]) => <Link key={k} href={`/visa-cases?view=${k}`} className={`btn-quiet whitespace-nowrap ${view === k ? '!border-brand font-semibold' : ''}`}>{l}</Link>)}
      </nav>
      <form className="flex gap-2" role="search"><input type="hidden" name="view" value={view} />
        <input name="q" defaultValue={sp.q} placeholder="Search client, phone, country or case number" aria-label="Search cases" className="field !w-auto min-w-64 flex-1" /><button className="btn">Search</button></form>
      {!list.length && <p className="text-muted">{sp.q ? 'No cases match your search.' : view === 'all' ? 'No cases yet. Open a visa template and click Start Client Visa Case.' : 'Nothing waiting here.'}</p>}
      <div className="space-y-2">
        {list.map((c) => (
          <Link key={c.id} href={`/visa-cases/${c.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-line bg-surface p-3 hover:border-brand">
            <span className="min-w-44 flex-1 font-medium">{c.client_name} <span className="ms-1 rounded border border-line px-1.5 text-xs font-normal text-muted">VC-{c.case_no}</span></span>
            <span className="text-sm text-muted">{c.country}: {c.visa_type}</span>
            <span className={`rounded border px-2 py-0.5 text-xs ${STATUS[c.status].cls}`}>{STATUS[c.status].label}</span>
            <span className="text-sm text-muted">Sales {prog(c, 'sales_done')}, Visa {prog(c, 'visa_done')}</span>
          </Link>))}
      </div>
    </div>
  );
}
