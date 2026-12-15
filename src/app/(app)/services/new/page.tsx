import { redirect } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { canEditServices } from '@/lib/permissions';
import { getCategories } from '@/lib/data';
import { hasSupabase } from '@/lib/supabase/env';
import { DemoNotice } from '@/components/DemoNotice';
import { Flash } from '@/components/Flash';
import { ServiceForm } from '../ServiceForm';

export default async function NewService({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const p = await requireProfile(); if (!canEditServices(p.role)) redirect('/services');
  const sp = await searchParams;
  return (<div className="space-y-4"><h1 className="text-2xl font-semibold">Add service</h1>{!hasSupabase() && <DemoNotice />}<Flash error={sp.error} /><ServiceForm categories={await getCategories()} /></div>);
}
