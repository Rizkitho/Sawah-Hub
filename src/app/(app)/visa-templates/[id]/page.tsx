import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { KIND_LABEL, type Item, type Kind } from '@/lib/checklist';
import { canStartCase } from '@/lib/cases';
import { getVisaDocs } from '@/lib/data';
import { canEditVisa } from '@/lib/permissions';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { DemoNotice } from '@/components/DemoNotice';
import { Flash } from '@/components/Flash';
import { Markdown } from '@/components/Markdown';
import { VisaDocs } from '@/components/VisaDocs';
import { TranslateButton } from '@/components/TranslateButton';
import { getLang } from '@/lib/lang';
import { AVAIL_UI, REGION_LABEL, canBook, type Availability, type Region } from '@/lib/visa-template-meta';

const GROUPS: [Kind, string][] = [['document', 'Required documents'], ['photo', 'Photos required'], ['info', 'Client information needed']];
export default async function TemplateDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const p = await requireProfile();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: visa templates need your Supabase connection." />;
  const { id } = await params; const sp = await searchParams;
  const { data: t } = await (await createClient()).from('visa_requirements').select('*').eq('id', id).maybeSingle();
  if (!t) notFound();
  const [docs, lang] = await Promise.all([getVisaDocs(id), getLang()]); const items = t.checklist as Item[];
  const av = AVAIL_UI[(t.availability ?? 'available') as Availability];
  return (
    <div className="max-w-3xl space-y-5">
      <Link href="/visa-templates" className="text-sm text-brand-deep underline">All templates</Link>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">{t.country}: {t.visa_type}</h1>
          <p className="mt-1 text-muted">Applicant nationality: <b className="text-fg">{t.nationality ?? 'Kuwaiti'}</b>{t.processing_time && <> · Processing time: {t.processing_time}</>}</p>
        </div>
        <div className="flex gap-2">
          {canStartCase(p) && t.is_active && canBook(t.availability) && <Link href={`/visa-cases/new?template=${t.id}`} className="btn">Start Client Visa Case</Link>}
          {canEditVisa(p.role, p.department) && <Link href={`/visa-templates/${t.id}/edit`} className="btn-quiet">Edit template</Link>}
        </div>
      </div>
      <Flash ok={sp.ok} />
      <div className="flex flex-wrap gap-2 text-sm">
        <span className={`rounded border px-2 py-0.5 ${av.cls}`}>{av.label}</span>
        {t.region && <span className="rounded border border-line px-2 py-0.5 text-muted">{REGION_LABEL[t.region as Region]}</span>}
      </div>
      {(t.submission_centre || t.appointment_fee || t.embassy_fee) && <dl className="grid gap-3 rounded-lg border border-line bg-surface p-4 text-sm sm:grid-cols-3">
        {[['Submission centre', t.submission_centre], ['Appointment / service fee', t.appointment_fee], ['Embassy / visa fee', t.embassy_fee]].filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd>{v}</dd></div>)}</dl>}
      {!canBook(t.availability) && <p className="rounded-md border border-warn/40 bg-warn/10 p-3 text-sm">{t.availability === 'visa_free' ? `${t.nationality ?? 'Kuwaiti'} nationals do not need a visa here, so there is no case to start.` : t.availability === 'on_arrival' ? `${t.nationality ?? 'Kuwaiti'} nationals get the visa on arrival, so there is no case to start.` : t.availability === 'suspended' ? 'Visa processing for this country is suspended. Cases cannot be started.' : 'Applications go through the embassy directly. The team does not book these appointments, so no case is started.'}</p>}
      <TranslateButton type="visa_template" id={t.id} lang={lang} />
      <section className="space-y-4 rounded-lg border border-line bg-surface p-4">
        {GROUPS.map(([k, title]) => { const L = items.filter((i) => i.kind === k); return L.length ? (
          <div key={k}><h2 className="mb-1 font-medium">{title}</h2>
            <ul className="list-disc space-y-0.5 ps-6 text-sm">{L.map((i, n) => <li key={n}>{i.label}{!i.mandatory && <span className="ms-2 rounded border border-line px-1.5 text-xs text-muted">optional</span>}</li>)}</ul></div>) : null; })}
        {t.photo_specs && <div><h2 className="mb-1 font-medium">Photo specifications</h2><p className="text-sm">{t.photo_specs}</p></div>}
        {t.processing_notes?.trim() && <div><h2 className="mb-1 font-medium">Processing notes</h2><Markdown>{t.processing_notes}</Markdown></div>}
        <p className="text-xs text-muted">{items.length} checklist items. Types: {Object.values(KIND_LABEL).join(', ')}.</p>
      </section>
      <section className="space-y-3"><h2 className="font-medium">Example documents</h2><VisaDocs docs={docs} /></section>
    </div>
  );
}
