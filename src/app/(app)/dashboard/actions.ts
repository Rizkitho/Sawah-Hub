'use server';
import { revalidatePath } from 'next/cache';
import { requireProfile } from '@/lib/auth';
import { back } from '@/lib/flash';
import { isIsoDate } from '@/lib/periods';
import { createClient } from '@/lib/supabase/server';

const UUID = /^[0-9a-f-]{36}$/i; const TO = '/dashboard';
const done = (msg: string) => { revalidatePath(TO); back(TO, 'ok', msg); };

export async function createTask(fd: FormData) {
  await requireProfile();
  const title = String(fd.get('title') ?? '').trim(), assignee = String(fd.get('assignee') ?? ''), due = String(fd.get('due_on') ?? '');
  if (!title || title.length > 200) back(TO, 'error', 'Give the task a title (up to 200 characters).');
  if (!UUID.test(assignee)) back(TO, 'error', 'Choose who the task is for.');
  if (due && !isIsoDate(due)) back(TO, 'error', 'Due date is not valid.');
  const { error } = await (await createClient()).from('tasks').insert({ title, details: String(fd.get('details') ?? '').trim().slice(0, 2000), assignee_id: assignee, due_on: due || null });
  if (error) back(TO, 'error', error.message.includes('row-level') ? 'You can only assign tasks to people in your team.' : error.message);
  done('Task assigned.');
}

export async function setTaskStatus(fd: FormData) {
  await requireProfile(); const id = String(fd.get('id') ?? ''), status = String(fd.get('status') ?? '');
  if (!UUID.test(id) || !['open', 'done'].includes(status)) back(TO, 'error', 'Unknown task.');
  const { data, error } = await (await createClient()).from('tasks').update({ status }).eq('id', id).select('id');
  if (error || !data?.length) back(TO, 'error', error?.message ?? 'You cannot change this task.');
  done(status === 'done' ? 'Task done.' : 'Task reopened.');
}

export async function deleteTask(fd: FormData) {
  await requireProfile(); const id = String(fd.get('id') ?? '');
  const { data, error } = await (await createClient()).from('tasks').delete().eq('id', id).select('id');
  if (error || !data?.length) back(TO, 'error', error?.message ?? 'You cannot delete this task.');
  done('Task removed.');
}

export async function setTarget(fd: FormData) {
  await requireProfile();
  const agent = String(fd.get('agent') ?? ''), month = String(fd.get('month') ?? ''), target = Number(fd.get('target_sales'));
  if (!UUID.test(agent) || !/^\d{4}-\d{2}$/.test(month)) back(TO, 'error', 'Choose an agent and a month.');
  if (!Number.isInteger(target) || target < 0 || target > 9999) back(TO, 'error', 'The target must be a whole number of sales.');
  const { error } = await (await createClient()).from('sales_targets').upsert({ agent_id: agent, month: `${month}-01`, target_sales: target, updated_at: new Date().toISOString() });
  if (error) back(TO, 'error', error.message.includes('row-level') ? 'Only the admin, management or the team leader can set targets.' : error.message);
  done('Target saved.');
}

export async function closeFollowUp(fd: FormData) {
  await requireProfile(); const id = String(fd.get('id') ?? '');
  if (!UUID.test(id)) back(TO, 'error', 'Unknown follow-up.');
  const { data, error } = await (await createClient()).from('daily_leads').update({ followup_done_at: new Date().toISOString() }).eq('id', id).select('id');
  if (error || !data?.length) back(TO, 'error', error?.message ?? 'You cannot change this follow-up.');
  done('Follow-up marked done.');
}
