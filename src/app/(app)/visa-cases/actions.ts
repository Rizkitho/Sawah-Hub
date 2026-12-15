'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

const s = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
const to = (id: string, k: 'ok' | 'error', m: string): never => redirect(`/visa-cases/${id}?${k}=${encodeURIComponent(m)}`);

// Every workflow change is a database function, so the rules hold even outside this app.
async function call(id: string, fn: string, args: Record<string, unknown>, okMsg: string) {
  await requireProfile();
  const { error } = await (await createClient()).rpc(fn, args);
  revalidatePath(`/visa-cases/${id}`);
  if (error) to(id, 'error', error.message);
  to(id, 'ok', okMsg);
}

export async function startCase(fd: FormData) {
  await requireProfile();
  const t = s(fd, 'template'); const back = (m: string) => redirect(`/visa-cases/new?template=${t}&error=${encodeURIComponent(m)}`);
  const { data, error } = await (await createClient()).rpc('start_visa_case', {
    p_template: t, p_name: s(fd, 'name'), p_phone: s(fd, 'phone'), p_address: s(fd, 'address'),
    p_from: s(fd, 'from') || null, p_to: s(fd, 'to') || null, p_passport: s(fd, 'passport') || null });
  if (error) back(error.message);
  revalidatePath('/visa-cases');
  to(data as string, 'ok', 'Case created. Collect the items below, then submit to the Visa team.');
}
export async function submitToVisa(fd: FormData) { await call(s(fd, 'id'), 'submit_to_visa', { p_case: s(fd, 'id'), p_missing_note: s(fd, 'note') || null }, 'Sent to the Visa team.'); }
export async function claimCase(fd: FormData) { await call(s(fd, 'id'), 'claim_case', { p_case: s(fd, 'id') }, 'Processing started. Verify each item below.'); }
export async function finishCase(fd: FormData) {
  const id = s(fd, 'id');
  if (!s(fd, 'date') || !s(fd, 'time')) to(id, 'error', 'Enter the appointment date and time before finishing.');
  await call(id, 'finish_visa_application', { p_case: id, p_date: s(fd, 'date'), p_time: s(fd, 'time'), p_ref: s(fd, 'ref') || null, p_notes: s(fd, 'notes') || null },
    'Appointment saved. The case went back to the Sales agent who submitted it.');
}
export async function markClientNotified(fd: FormData) { await call(s(fd, 'id'), 'mark_client_notified', { p_case: s(fd, 'id') }, 'Marked as client notified.'); }
export async function reviewCase(fd: FormData) {
  const d = s(fd, 'decision');
  await call(s(fd, 'id'), 'review_case', { p_case: s(fd, 'id'), p_decision: d, p_note: s(fd, 'note') || null }, d === 'approve' ? 'Case approved and signed off.' : 'Case returned with your notes.');
}
export async function addNote(fd: FormData) { await call(s(fd, 'id'), 'add_case_note', { p_case: s(fd, 'id'), p_text: s(fd, 'note') }, 'Note added to the log.'); }

export async function tickItem(caseId: string, itemId: string, side: 'sales' | 'visa', done: boolean) {
  await requireProfile();
  const { error } = await (await createClient()).rpc('tick_item', { p_item: itemId, p_side: side, p_done: done });
  revalidatePath(`/visa-cases/${caseId}`); return error ? error.message : null;
}
export async function setItemValue(caseId: string, itemId: string, value: string) {
  await requireProfile();
  const { error } = await (await createClient()).rpc('set_item_value', { p_item: itemId, p_value: value });
  revalidatePath(`/visa-cases/${caseId}`); return error ? error.message : null;
}
