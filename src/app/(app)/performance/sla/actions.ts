'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { back } from '@/lib/flash';
import { isIsoDate } from '@/lib/periods';
import { createClient } from '@/lib/supabase/server';

const P = '/performance/sla'; const s = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
export async function saveSla(fd: FormData) {
  await requireAdmin(); const date = s(fd, 'date'), sn = Number(s(fd, 'snoozed') || 0), im = Number(s(fd, 'improper') || 0);
  if (!s(fd, 'agent') || !isIsoDate(date) || !Number.isInteger(sn) || !Number.isInteger(im) || sn < 0 || im < 0) back(P, 'error', 'Choose an agent and a date. Counts must be whole numbers.');
  const { error } = await (await createClient()).from('sla_audit').upsert({ profile_id: s(fd, 'agent'), audit_date: date, snoozed_chats: sn, improper_chats: im, note: s(fd, 'note') || null }, { onConflict: 'profile_id,audit_date' });
  if (error) back(P, 'error', error.message); revalidatePath(P); back(P, 'ok', 'SLA audit saved.');
}
export async function deleteSla(fd: FormData) {
  await requireAdmin(); const { error } = await (await createClient()).from('sla_audit').delete().eq('id', s(fd, 'id'));
  if (error) back(P, 'error', error.message); revalidatePath(P); back(P, 'ok', 'Entry deleted.');
}
