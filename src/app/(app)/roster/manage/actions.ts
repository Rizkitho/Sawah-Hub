'use server';
import { revalidatePath } from 'next/cache';
import { requireProfile } from '@/lib/auth';
import { back } from '@/lib/flash';
import { addDays, isIsoDate } from '@/lib/periods';
import { DEPT_LIST, canManageShifts } from '@/lib/roster';
import { createClient } from '@/lib/supabase/server';

const s = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
export async function createShift(fd: FormData) {
  const p = await requireProfile(); const P = '/roster/manage';
  if (!canManageShifts(p.role)) back('/roster', 'error', 'You cannot manage shifts.');
  const user = s(fd, 'user'), dept = s(fd, 'department'), date = s(fd, 'date'), label = s(fd, 'label'), st = s(fd, 'start'), en = s(fd, 'end');
  const repeat = Math.min(Math.max(parseInt(s(fd, 'repeat')) || 1, 1), 31);
  if (!user || !label || !isIsoDate(date) || !/^\d{2}:\d{2}$/.test(st) || !/^\d{2}:\d{2}$/.test(en) || !(DEPT_LIST as readonly string[]).includes(dept)) back(P, 'error', 'Fill in every field.');
  if (st === en) back(P, 'error', 'Start and end time cannot be the same.');
  const rows = Array.from({ length: repeat }, (_, i) => ({ user_id: user, department: dept, shift_date: addDays(date, i), shift_label: label, start_time: st, end_time: en }));
  const { error } = await (await createClient()).from('shifts').insert(rows);
  if (error) back(P, 'error', error.message.includes('shifts_no_overlap') ? 'That person already has an overlapping shift in this range. Nothing was saved.' : error.message.includes('row-level') ? 'You can only schedule shifts for your own department.' : error.message);
  revalidatePath('/roster'); back(P, 'ok', repeat > 1 ? `${repeat} shifts created.` : 'Shift created.');
}
export async function deleteShift(fd: FormData) {
  const p = await requireProfile(); if (!canManageShifts(p.role)) back('/roster', 'error', 'You cannot manage shifts.');
  const { error } = await (await createClient()).from('shifts').delete().eq('id', s(fd, 'id'));
  if (error) back('/roster/manage', 'error', error.message);
  revalidatePath('/roster'); back('/roster/manage', 'ok', 'Shift deleted.');
}
