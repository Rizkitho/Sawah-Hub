'use server';
import { revalidatePath } from 'next/cache';
import { requireProfile } from '@/lib/auth';
import { back } from '@/lib/flash';
import { addDays, cairoToday, isIsoDate } from '@/lib/periods';
import { createClient } from '@/lib/supabase/server';

export async function saveSubmission(fd: FormData) {
  const p = await requireProfile(); const date = String(fd.get('date') ?? ''); const today = cairoToday();
  const chats = Number(fd.get('chats')), sales = Number(fd.get('sales'));
  if (!isIsoDate(date) || date > today || date < addDays(today, -7)) back('/daily-submissions', 'error', 'Choose a date from the last 7 days.');
  if (!Number.isInteger(chats) || !Number.isInteger(sales) || chats < 0 || sales < 0) back('/daily-submissions', 'error', 'Chats handled and sales added must be whole numbers, 0 or more.');
  const { error } = await (await createClient()).from('daily_submissions').upsert({ user_id: p.id, work_date: date, chats_handled: chats, sales_added: sales, notes: String(fd.get('notes') ?? '').trim(), updated_at: new Date().toISOString() }, { onConflict: 'user_id,work_date' });
  if (error) back('/daily-submissions', 'error', error.message);
  revalidatePath('/daily-submissions'); back(`/daily-submissions?date=${date}`, 'ok', 'Saved. You can edit it again any time within 7 days.');
}
