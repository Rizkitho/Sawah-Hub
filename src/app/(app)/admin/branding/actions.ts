'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

const HEX = /^#[0-9a-fA-F]{6}$/;
const back = (k: 'ok' | 'error', m: string) => redirect(`/admin/branding?${k}=${encodeURIComponent(m)}`);

export async function saveBranding(fd: FormData) {
  await requireAdmin();
  const supabase = await createClient();
  const company_name = String(fd.get('company_name') ?? '').trim() || 'Sawah';
  const primary_color = String(fd.get('primary_color')); const deep_color = String(fd.get('deep_color'));
  if (!HEX.test(primary_color) || !HEX.test(deep_color)) back('error', 'Colors must be 6-digit hex values.');
  const update: Record<string, string> = { company_name, primary_color, deep_color, updated_at: new Date().toISOString() };

  const file = fd.get('logo') as File | null;
  if (file && file.size > 0) {
    if (!['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp'].includes(file.type)) back('error', 'Logo must be PNG, JPG, SVG or WebP.');
    if (file.size > 4 * 1024 * 1024) back('error', 'Logo must be under 4 MB.');
    const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
    const path = `logo-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('branding').upload(path, file, { contentType: file.type });
    if (error) back('error', error.message);
    update.logo_path = path;
  }
  const { error } = await supabase.from('brand_settings').update(update).eq('id', 1);
  if (error) back('error', error.message);
  await supabase.rpc('log_event', { p_action: 'branding_updated', p_details: { company_name } });
  revalidatePath('/', 'layout');
  back('ok', 'Branding saved');
}
