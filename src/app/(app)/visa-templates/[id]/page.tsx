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

const GROUPS: [Kind, string][] = [['document', 'Required documents'], ['photo', 'Photos required'], ['info', 'Client information needed']];
export default async function TemplateDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const p = await requireProfile();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: visa templates need your Supabase connection." />;
  const { id } = await params; const sp = await searchParams;
  const { data: t } = await (await createClient()).from('visa_requirements').select('*').eq('id', id).maybeSingle();
  if (!t) notFound();
  const docs = await getVisaDocs(id); const items = t.checklist as Item[];
  return (
    <div className="max-w-3xl space-y-5">
      <Link href="/visa-templates" className="text-sm text-brand-deep underline">All templates</Link>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">{t.country}: {t.visa_type}</h1>
          <p className="mt-1 text-muted">Applicant nationality: <b className="text-fg">Kuwaiti</b>{t.processing_time && <> · Processing time: {t.processing_time}</>}</p>
        </div>
        <div className="flex gap-2">
          {canStartCase(p) && t.is_active && <Link href={`/visa-cases/new?template=${t.id}`} className="btn">Start Client Visa Case</Link>}
          {canEditVisa(p.role, p.department) && <Link href={`/visa-templates/${t.id}/edit`} className="btn-quiet">Edit template</Link>}
        </div>
      </div>
      <Flash ok={sp.ok} />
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
