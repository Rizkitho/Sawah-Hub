import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { canStartCase } from '@/lib/cases';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { DemoNotice } from '@/components/DemoNotice';
import { Flash } from '@/components/Flash';
import { startCase } from '../actions';

export default async function NewCase({ searchParams }: { searchParams: Promise<{ template?: string; error?: string }> }) {
  const p = await requireProfile(); if (!canStartCase(p)) redirect('/visa-cases');
  if (!hasSupabase()) return <DemoNotice text="Demo mode: client visa cases need your Supabase connection." />;
  const sp = await searchParams; const supabase = await createClient();
  const { data: t } = sp.template ? await supabase.from('visa_requirements').select('id,country,nationality,visa_type,checklist').eq('id', sp.template).eq('is_active', true).eq('availability', 'available').maybeSingle() : { data: null };
  if (!t) {
    const { data } = await supabase.from('visa_requirements').select('id,country,nationality,visa_type').eq('is_active', true).eq('availability', 'available').order('country').order('nationality');
    return (<div className="max-w-xl space-y-3"><h1 className="text-2xl font-semibold">Start Client Visa Case</h1><p className="text-muted">Choose the country, visa type and the client's nationality:</p>
      {(data ?? []).map((x: any) => <Link key={x.id} href={`/visa-cases/new?template=${x.id}`} className="block rounded-lg border border-line bg-surface p-3 hover:border-brand">{x.country}: {x.visa_type} <span className="ms-2 rounded border border-line px-1.5 text-xs text-muted">{`${x.nationality} nationals`}</span></Link>)}
      {!data?.length && <p className="text-muted">No templates yet. Ask a manager to add one.</p>}</div>);
  }
  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold">Start Client Visa Case</h1>
      <p className="text-muted">{t.country}: {t.visa_type} · {`${t.nationality} nationals.`} {`The ${t.checklist.length} requirements are copied into a live Sales Collection Checklist.`}</p>
      <Flash error={sp.error} />
      <form action={startCase} className="space-y-4 rounded-lg border border-line bg-surface p-4">
        <input type="hidden" name="template" value={t.id} />
        <label className="block text-sm">Client full name<input name="name" required className="field mt-1" /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">Phone<input name="phone" required placeholder="+965 …" className="field mt-1" /></label>
          <label className="block text-sm">Passport number<input name="passport" className="field mt-1" /></label></div>
        <label className="block text-sm">Full residential address in Kuwait<textarea name="address" required rows={2} className="field mt-1" /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">Travel from<input type="date" name="from" className="field mt-1" /></label>
          <label className="block text-sm">Travel to<input type="date" name="to" className="field mt-1" /></label></div>
        <div className="flex gap-2"><button className="btn">Create case</button><Link href={`/visa-templates/${t.id}`} className="btn-quiet">Cancel</Link></div>
      </form>
    </div>
  );
}
