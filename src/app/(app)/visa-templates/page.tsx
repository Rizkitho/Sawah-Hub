import Link from 'next/link';
import { requireProfile } from '@/lib/auth';
import { canEditVisa } from '@/lib/permissions';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import type { Item } from '@/lib/checklist';
import { DemoNotice } from '@/components/DemoNotice';
import { Flash } from '@/components/Flash';
import { AVAIL_UI, REGIONS, REGION_LABEL, type Availability } from '@/lib/visa-template-meta';

export default async function Templates({ searchParams }: { searchParams: Promise<{ q?: string; country?: string; region?: string; ok?: string; error?: string }> }) {
  const p = await requireProfile();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: visa templates need your Supabase connection." />;
  const sp = await searchParams; const edit = canEditVisa(p.role, p.department);
  const supabase = await createClient();
  const { data } = await supabase.from('visa_requirements').select('id,country,visa_type,processing_time,is_active,photo_specs,processing_notes,checklist,region,availability,submission_centre,appointment_fee,embassy_fee,visa_documents(count)').order('country').order('visa_type');
  const all = (data ?? []) as any[];
  const countries = [...new Set(all.map((t) => t.country as string))];
  const q = (sp.q ?? '').toLowerCase().trim();
  const list = all.filter((t) => (!sp.country || t.country === sp.country) && (!sp.region || t.region === sp.region) &&
    (!q || [t.country, t.visa_type, t.processing_notes, t.photo_specs, t.submission_centre, ...(t.checklist as Item[]).map((i) => i.label)].join(' ').toLowerCase().includes(q)));
  const groups = new Map<string, any[]>(); list.forEach((t) => groups.set(t.country, [...(groups.get(t.country) ?? []), t]));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Visa templates <span className="ms-2 rounded border border-line px-2 py-0.5 align-middle text-xs font-normal text-muted">Kuwaiti nationals</span></h1>
        {edit && <Link href="/visa-templates/new" className="btn">Add template</Link>}
      </div>
      <Flash ok={sp.ok} error={sp.error} />
      <form className="flex flex-wrap gap-2" role="search">
        <input name="q" defaultValue={sp.q} placeholder="Search country, visa type or requirement" aria-label="Search templates" className="field !w-auto min-w-64 flex-1" />
        <select name="region" defaultValue={sp.region ?? ''} aria-label="Region" className="field !w-auto"><option value="">All regions</option>{REGIONS.map((r) => <option key={r} value={r}>{REGION_LABEL[r]}</option>)}</select>
        <select name="country" defaultValue={sp.country ?? ''} aria-label="Country" className="field !w-auto"><option value="">All countries</option>{countries.map((c) => <option key={c}>{c}</option>)}</select>
        <button className="btn">Search</button>{(sp.q || sp.country || sp.region) && <Link href="/visa-templates" className="btn-quiet">Clear</Link>}
      </form>
      {!list.length && <p className="text-muted">{sp.q || sp.country || sp.region ? 'No templates match your search.' : edit ? 'No templates yet. Use Add template to create the first one.' : 'No templates have been added yet.'}</p>}
      {[...groups.entries()].map(([country, items]) => (
        <section key={country} className="space-y-2">
          <h2 className="font-medium text-muted">{country}</h2>
          {items.map((t) => (
            <Link key={t.id} href={`/visa-templates/${t.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-line bg-surface p-3 hover:border-brand">
              <span className="min-w-40 flex-1 font-medium">{t.visa_type}</span>
              {t.processing_time && <span className="text-sm text-muted">Processing: {t.processing_time}</span>}
              <span className="text-sm text-muted">{(t.checklist as Item[]).length} checklist items</span>
              {t.availability && t.availability !== 'available' && <span className={`rounded border px-2 py-0.5 text-xs ${AVAIL_UI[t.availability as Availability].cls}`}>{AVAIL_UI[t.availability as Availability].label}</span>}
              {!t.is_active && <span className="rounded border border-line px-2 py-0.5 text-xs text-muted">Hidden</span>}
            </Link>))}
        </section>))}
    </div>
  );
}
