import { notFound, redirect } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { getVisaDocs } from '@/lib/data';
import { canEditVisa } from '@/lib/permissions';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { ConfirmForm } from '@/components/ConfirmForm';
import { DemoNotice } from '@/components/DemoNotice';
import { DocUploader } from '@/components/DocClient';
import { Flash } from '@/components/Flash';
import { VisaDocs } from '@/components/VisaDocs';
import { deleteTemplate } from '../../actions';
import { TemplateForm } from '../../TemplateForm';

export default async function EditTemplate({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const p = await requireProfile(); if (!canEditVisa(p.role, p.department)) redirect('/visa-templates');
  if (!hasSupabase()) return <DemoNotice text="Demo mode: connect Supabase to edit templates." />;
  const { id } = await params; const sp = await searchParams; const supabase = await createClient();
  const { data: t } = await supabase.from('visa_requirements').select('*').eq('id', id).maybeSingle(); if (!t) notFound();
  const { data: cs } = await supabase.from('visa_requirements').select('country');
  const docs = await getVisaDocs(id);
  return (
    <div className="max-w-3xl space-y-5">
      <h1 className="text-2xl font-semibold">Edit visa template</h1>
      <Flash ok={sp.ok} error={sp.error} />
      <TemplateForm t={t} countries={[...new Set((cs ?? []).map((r: any) => r.country as string))]} />
      <section className="max-w-2xl space-y-3 rounded-lg border border-line bg-surface p-4">
        <h2 className="font-medium">Example documents</h2><DocUploader visaId={t.id} /><VisaDocs docs={docs} editable />
      </section>
      {p.role === 'admin' && (
        <ConfirmForm action={deleteTemplate} message="Delete this template and its example documents? Existing client cases keep their copy of the checklist."><input type="hidden" name="id" value={t.id} /><button className="btn-quiet text-bad">Delete template</button></ConfirmForm>)}
    </div>
  );
}
