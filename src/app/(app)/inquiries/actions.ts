'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { back } from '@/lib/flash';
import { createClient } from '@/lib/supabase/server';

const s = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
export async function createInquiry(fd: FormData) {
  await requireProfile(); const kind = s(fd, 'kind'), audience = s(fd, 'audience'), subject = s(fd, 'subject'), body = s(fd, 'body');
  if (!['problem', 'question'].includes(kind) || !['team_leader', 'management'].includes(audience)) back('/inquiries/new', 'error', 'Choose a type and who to send it to.');
  if (subject.length < 3 || !body) back('/inquiries/new', 'error', 'Add a subject (3+ characters) and describe the problem or question.');
  const { data, error } = await (await createClient()).from('inquiries').insert({ kind, audience, subject, body }).select('id').single();
  if (error) back('/inquiries/new', 'error', error.message);
  revalidatePath('/inquiries'); redirect(`/inquiries/${data!.id}?ok=${encodeURIComponent('Sent. You will see replies in this thread.')}`);
}
export async function replyInquiry(fd: FormData) {
  await requireProfile(); const id = s(fd, 'id'), body = s(fd, 'body'); const P = `/inquiries/${id}`;
  if (!body) back(P, 'error', 'Write a reply first.');
  const { error } = await (await createClient()).from('inquiry_messages').insert({ inquiry_id: id, body });
  if (error) back(P, 'error', error.message); revalidatePath(P); back(P, 'ok', 'Reply sent.');
}
export async function setStatus(fd: FormData) {
  await requireProfile(); const id = s(fd, 'id'), P = `/inquiries/${id}`;
  const { error } = await (await createClient()).rpc('set_inquiry_status', { p_id: id, p_status: s(fd, 'status') });
  if (error) back(P, 'error', error.message); revalidatePath(P); back(P, 'ok', 'Status updated.');
}
