'use server';
import { revalidatePath } from 'next/cache';
import { requireProfile } from '@/lib/auth';
import { back } from '@/lib/flash';
import { isIsoDate } from '@/lib/periods';
import { parseVisaEntry } from '@/lib/visa-daily';
import { createClient } from '@/lib/supabase/server';

const UUID = /^[0-9a-f-]{36}$/i;
const here = (fd: FormData) => { const q = new URLSearchParams(); for (const k of ['from', 'to']) { const v = String(fd.get(`v_${k}`) ?? ''); if (isIsoDate(v)) q.set(k, v); } const o = String(fd.get('v_officer') ?? ''); if (UUID.test(o)) q.set('officer', o); return `/visa-daily?${q}`; };
const officerOf = (fd: FormData, me: string) => { const o = String(fd.get('officer_id') ?? ''); return UUID.test(o) ? o : me; };

export async function addVisaEntry(fd: FormData) {
  const p = await requireProfile(); const to = here(fd);
  const parsed = parseVisaEntry(fd); if (!parsed.ok) back(to, 'error', parsed.error);
  const { error } = await (await createClient()).from('visa_daily_entries').insert({ ...(parsed as any).value, officer_id: officerOf(fd, p.id), created_by: p.id });
  if (error) back(to, 'error', error.code === '42501' ? 'You cannot add entries for this officer.' : error.message);
  revalidatePath('/visa-daily'); back(to, 'ok', 'Entry added.');
}

export async function saveVisaEntry(fd: FormData) {
  const p = await requireProfile(); const to = here(fd); const id = String(fd.get('id') ?? '');
  if (!UUID.test(id)) back(to, 'error', 'Unknown entry.');
  const parsed = parseVisaEntry(fd); if (!parsed.ok) back(to, 'error', parsed.error);
  const { data, error } = await (await createClient()).from('visa_daily_entries').update({ ...(parsed as any).value, officer_id: officerOf(fd, p.id) }).eq('id', id).select('id');
  if (error) back(to, 'error', error.message);
  if (!data?.length) back(to, 'error', 'You cannot edit this entry.');
  revalidatePath('/visa-daily'); back(to, 'ok', 'Entry saved.');
}

export async function deleteVisaEntry(fd: FormData) {
  await requireProfile(); const to = here(fd); const id = String(fd.get('id') ?? '');
  if (!UUID.test(id)) back(to, 'error', 'Unknown entry.');
  const { data, error } = await (await createClient()).from('visa_daily_entries').delete().eq('id', id).select('id');
  if (error) back(to, 'error', error.message);
  if (!data?.length) back(to, 'error', 'You cannot delete this entry.');
  revalidatePath('/visa-daily'); back(to, 'ok', 'Entry deleted.');
}
