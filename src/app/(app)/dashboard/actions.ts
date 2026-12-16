'use server';
import { revalidatePath } from 'next/cache';
import { requireProfile } from '@/lib/auth';
import { back } from '@/lib/flash';
import { isIsoDate } from '@/lib/periods';
import { createClient } from '@/lib/supabase/server';
import { AUTO_KIND_LABEL, validLink } from '@/lib/tasks';

const UUID = /^[0-9a-f-]{36}$/i; const TO = '/dashboard';
const done = (msg: string) => { revalidatePath(TO); back(TO, 'ok', msg); };

export async function createTask(fd: FormData) {
  await requireProfile();
  const title = String(fd.get('title') ?? '').trim(), assignee = String(fd.get('assignee') ?? ''), due = String(fd.get('due_on') ?? '');
  if (!title || title.length > 200) back(TO, 'error', 'Give the task a title (up to 200 characters).');
  if (!UUID.test(assignee)) back(TO, 'error', 'Choose who the task is for.');
  if (due && !isIsoDate(due)) back(TO, 'error', 'Due date is not valid.');
  const link = String(fd.get('link') ?? '').trim(), auto = String(fd.get('auto_kind') ?? '');
  if (link && !validLink(link)) back(TO, 'error', 'Choose a page from the list.');
  if (auto && !(auto in AUTO_KIND_LABEL)) back(TO, 'error', 'Unknown automatic rule.');
  const { error } = await (await createClient()).from('tasks').insert({ title, details: String(fd.get('details') ?? '').trim().slice(0, 2000), assignee_id: assignee, due_on: due || null, link: link || null, auto_kind: auto || null });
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
  const agent = String(fd.get('agent') ?? ''), month = String(fd.get('month') ?? ''), target = Number(String(fd.get('target_kwd') ?? '').replace(/,/g, ''));
  if ((agent !== 'all' && !UUID.test(agent)) || !/^\d{4}-\d{2}$/.test(month)) back(TO, 'error', 'Choose an agent and a month.');
  if (!Number.isFinite(target) || target < 0 || target >= 10_000_000) back(TO, 'error', 'The target must be an amount in KWD, for example 1500.');
  const sb = await createClient(); let ids = [agent];
  if (agent === 'all') { const { data } = await sb.from('profiles').select('id').eq('department', 'sales').eq('role', 'agent').eq('is_active', true); ids = (data ?? []).map((x: any) => x.id); }
  const { error } = await sb.from('sales_targets').upsert(ids.map((id) => ({ agent_id: id, month: `${month}-01`, target_kwd: Math.round(target * 1000) / 1000, updated_at: new Date().toISOString() })));
  if (error) back(TO, 'error', error.message.includes('row-level') ? 'Only the admin, management or the team leader can set targets.' : error.message);
  done(agent === 'all' ? `Target saved for ${ids.length} agents.` : 'Target saved.');
}

export async function closeFollowUp(fd: FormData) {
  await requireProfile(); const id = String(fd.get('id') ?? '');
  if (!UUID.test(id)) back(TO, 'error', 'Unknown follow-up.');
  const { data, error } = await (await createClient()).from('daily_leads').update({ followup_done_at: new Date().toISOString() }).eq('id', id).select('id');
  if (error || !data?.length) back(TO, 'error', error?.message ?? 'You cannot change this follow-up.');
  done('Follow-up marked done.');
}
