'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { canEditServices } from '@/lib/permissions';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';

const back = (path: string, k: 'ok' | 'error', m: string): never => redirect(`${path}?${k}=${encodeURIComponent(m)}`);
const s = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();

export async function saveService(fd: FormData) {
  const p = await requireProfile();
  const id = s(fd, 'id'); const page = id ? `/services/${id}/edit` : '/services/new';
  if (!hasSupabase()) back(page, 'error', 'Demo mode: connect Supabase to save changes.');
  if (!canEditServices(p.role)) back('/services', 'error', 'You do not have permission to edit services.');
  const title = s(fd, 'title'); if (!title) back(page, 'error', 'Title is required.');
  const supabase = await createClient();
  let category_id: string | null = s(fd, 'category_id') || null;
  const nc = s(fd, 'new_category');
  if (nc) {
    const { data, error } = await supabase.from('service_categories').upsert({ name: nc }, { onConflict: 'name' }).select('id').single();
    if (error) back(page, 'error', error.message);
    category_id = data!.id;
  }
  const row = { title, category_id, description: s(fd, 'description'), pricing_notes: s(fd, 'pricing_notes'), procedure: s(fd, 'procedure'), is_active: fd.get('is_active') === 'on' };
  const res = id ? await supabase.from('services').update(row).eq('id', id) : await supabase.from('services').insert(row);
  if (res.error) back(page, 'error', res.error.message);
  await supabase.rpc('log_event', { p_action: id ? 'service_updated' : 'service_created', p_details: { title } });
  revalidatePath('/services');
  back('/services', 'ok', id ? 'Service updated' : 'Service created');
}

export async function deleteService(fd: FormData) {
  const p = await requireProfile();
  if (!hasSupabase()) back('/services', 'error', 'Demo mode: connect Supabase to delete.');
  if (!canEditServices(p.role)) back('/services', 'error', 'You do not have permission to delete services.');
  const supabase = await createClient();
  const { error } = await supabase.from('services').delete().eq('id', s(fd, 'id'));
  if (error) back('/services', 'error', error.message);
  await supabase.rpc('log_event', { p_action: 'service_deleted', p_details: { id: s(fd, 'id') } });
  revalidatePath('/services');
  back('/services', 'ok', 'Service deleted');
}
