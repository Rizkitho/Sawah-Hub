'use server';
import { revalidatePath } from 'next/cache';
import { requireProfile } from '@/lib/auth';
import { back } from '@/lib/flash';
import { isIsoDate } from '@/lib/periods';
import { parseLeadForm } from '@/lib/daily-sheet';
import { createClient } from '@/lib/supabase/server';

const UUID = /^[0-9a-f-]{36}$/i;
const here = (fd: FormData) => { const q = new URLSearchParams(); const d = String(fd.get('date') ?? ''), a = String(fd.get('agent') ?? ''); if (isIsoDate(d)) q.set('date', d); if (UUID.test(a)) q.set('agent', a); return `/daily-sheet?${q}`; };

export async function saveLead(fd: FormData) {
  await requireProfile(); const id = String(fd.get('id') ?? ''); const to = here(fd);
  if (!UUID.test(id)) back(to, 'error', 'Unknown lead.');
  const parsed = parseLeadForm(fd); if (!parsed.ok) back(to, 'error', parsed.error);
  const { data, error } = await (await createClient()).from('daily_leads').update((parsed as any).value).eq('id', id).select('id');
  if (error) back(to, 'error', error.message);
  if (!data?.length) back(to, 'error', 'You cannot edit this lead.');
  revalidatePath('/daily-sheet'); back(`${to}#lead-${id}`, 'ok', 'Lead saved.');
}

export async function submitSheet(fd: FormData) {
  await requireProfile(); const date = String(fd.get('date') ?? ''); const to = here(fd);
  if (!isIsoDate(date)) back(to, 'error', 'Unknown date.');
  const { data, error } = await (await createClient()).rpc('submit_daily_sheet', { p_date: date });
  if (error) back(to, 'error', error.message);
  revalidatePath('/daily-sheet'); revalidatePath('/', 'layout');
  back(to, 'ok', `Daily sheet submitted (${data} lead${data === 1 ? '' : 's'}). You can now clock out.`);
}

export async function reopenSheet(fd: FormData) {
  await requireProfile(); const date = String(fd.get('date') ?? ''), agent = String(fd.get('agent') ?? ''); const to = here(fd);
  if (!isIsoDate(date) || !UUID.test(agent)) back(to, 'error', 'Unknown sheet.');
  const { error } = await (await createClient()).rpc('reopen_daily_sheet', { p_agent: agent, p_date: date });
  if (error) back(to, 'error', error.message);
  revalidatePath('/daily-sheet'); back(to, 'ok', 'Sheet reopened. The agent can edit and submit it again.');
}
