import { redirect } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { canEditVisa } from '@/lib/permissions';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { DemoNotice } from '@/components/DemoNotice';
import { Flash } from '@/components/Flash';
import { TemplateForm } from '../TemplateForm';

export default async function NewTemplate({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const p = await requireProfile(); if (!canEditVisa(p.role, p.department)) redirect('/visa-templates');
  if (!hasSupabase()) return <DemoNotice text="Demo mode: connect Supabase to add templates." />;
  const sp = await searchParams;
  const { data } = await (await createClient()).from('visa_requirements').select('country');
  return (<div className="space-y-4"><h1 className="text-2xl font-semibold">Add visa template</h1><Flash error={sp.error} /><TemplateForm countries={[...new Set((data ?? []).map((r: any) => r.country as string))]} /></div>);
}
