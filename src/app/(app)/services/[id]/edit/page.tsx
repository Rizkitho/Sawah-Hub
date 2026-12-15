import { notFound, redirect } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { canEditServices } from '@/lib/permissions';
import { getCategories, getService } from '@/lib/data';
import { hasSupabase } from '@/lib/supabase/env';
import { DemoNotice } from '@/components/DemoNotice';
import { Flash } from '@/components/Flash';
import { ServiceForm } from '../../ServiceForm';

export default async function EditService({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const p = await requireProfile(); if (!canEditServices(p.role)) redirect('/services');
  const { id } = await params; const sp = await searchParams;
  const service = await getService(id); if (!service) notFound();
  return (<div className="space-y-4"><h1 className="text-2xl font-semibold">Edit service</h1>{!hasSupabase() && <DemoNotice />}<Flash error={sp.error} /><ServiceForm service={service} categories={await getCategories()} /></div>);
}
