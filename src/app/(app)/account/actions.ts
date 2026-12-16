'use server';
import { redirect } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { passwordProblem, passwordWorks } from '@/lib/password';

const back = (k: 'ok' | 'error', m: string) => redirect(`/account?${k}=${encodeURIComponent(m)}`);
export async function changeMyPassword(fd: FormData) {
  await requireProfile();
  const sb = await createClient(); const { data: { user } } = await sb.auth.getUser(); if (!user?.email) back('error', 'Please sign in again.');
  const current = String(fd.get('current') ?? ''); const password = String(fd.get('password') ?? '');
  if (!(await passwordWorks(user!.email!, current))) back('error', 'Your current password is not correct.');
  const problem = passwordProblem(password, String(fd.get('password_confirm') ?? '')); if (problem) back('error', problem);
  if (password === current) back('error', 'The new password is the same as the current one.');
  const { error } = await sb.auth.updateUser({ password }); if (error) back('error', `Password not changed: ${error.message}`);
  await sb.rpc('log_event', { p_action: 'password_changed_self', p_details: {} });
  back('ok', 'Your password is changed. Use the new one next time you sign in.');
}
