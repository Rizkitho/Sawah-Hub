'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { parseLines } from '@/lib/checklist';
import { canEditVisa } from '@/lib/permissions';
import { isAvailability, isNationality, isRegion } from '@/lib/visa-template-meta';
import { createClient } from '@/lib/supabase/server';

const back = (path: string, k: 'ok' | 'error', m: string): never => redirect(`${path}?${k}=${encodeURIComponent(m)}`);
const s = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();

export async function saveTemplate(fd: FormData) {
  const p = await requireProfile(); const id = s(fd, 'id');
  const page = id ? `/visa-templates/${id}/edit` : '/visa-templates/new';
  if (!canEditVisa(p.role, p.department)) back('/visa-templates', 'error', 'You do not have permission to edit templates.');
  const country = s(fd, 'country'); const visa_type = s(fd, 'visa_type');
  if (!country || !visa_type) back(page, 'error', 'Country and visa type are required.');
  const checklist = [...parseLines(String(fd.get('docs') ?? ''), 'document'), ...parseLines(String(fd.get('photos') ?? ''), 'photo'), ...parseLines(String(fd.get('info') ?? ''), 'info')];
  if (!checklist.length) back(page, 'error', 'Add at least one checklist item.');
  const row = { country, visa_type, processing_time: s(fd, 'processing_time'), photo_specs: s(fd, 'photo_specs'), processing_notes: String(fd.get('processing_notes') ?? ''), checklist, is_active: fd.get('is_active') === 'on',
    nationality: isNationality(s(fd, 'nationality')) ? s(fd, 'nationality') : 'Kuwaiti',
    region: isRegion(s(fd, 'region')) ? s(fd, 'region') : 'other', availability: isAvailability(s(fd, 'availability')) ? s(fd, 'availability') : 'available',
    appointment_fee: s(fd, 'appointment_fee'), embassy_fee: s(fd, 'embassy_fee'), submission_centre: s(fd, 'submission_centre') };
  const supabase = await createClient();
  const res = id ? await supabase.from('visa_requirements').update(row).eq('id', id).select('id').single()
                 : await supabase.from('visa_requirements').insert(row).select('id').single();
  if (res.error) back(page, 'error', res.error.code === '23505' ? 'A template for that nationality, country and visa type already exists.' : res.error.message);
  await supabase.rpc('log_event', { p_action: id ? 'visa_template_updated' : 'visa_template_created', p_details: { country, visa_type } });
  revalidatePath('/visa-templates');
  if (!id) back(`/visa-templates/${res.data!.id}/edit`, 'ok', 'Template created. You can add example documents below.');
  back(`/visa-templates/${id}`, 'ok', 'Template saved');
}

export async function deleteTemplate(fd: FormData) {
  const p = await requireProfile(); const id = s(fd, 'id');
  if (p.role !== 'admin') back('/visa-templates', 'error', 'Only admins can delete templates. You can hide it instead.');
  const supabase = await createClient();
  const { data: docs } = await supabase.from('visa_documents').select('file_path').eq('visa_id', id);
  if (docs?.length) await supabase.storage.from('visa-docs').remove(docs.map((d: { file_path: string }) => d.file_path));
  const { error } = await supabase.from('visa_requirements').delete().eq('id', id);
  if (error) back('/visa-templates', 'error', error.message);
  await supabase.rpc('log_event', { p_action: 'visa_template_deleted', p_details: { id } });
  revalidatePath('/visa-templates');
  back('/visa-templates', 'ok', 'Template deleted');
}
