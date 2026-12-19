'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { DEPTS, ROLES } from '@/lib/types';
import { passwordProblem, passwordWorks } from '@/lib/password';

const back = (k: 'ok' | 'error', m: string) => redirect(`/admin/users?${k}=${encodeURIComponent(m)}`);

export async function createUser(fd: FormData) {
  await requireAdmin();
  const email = String(fd.get('email') ?? '').trim().toLowerCase();
  const password = String(fd.get('password') ?? '');
  const problem = passwordProblem(password, String(fd.get('password_confirm') ?? password));
  const full_name = String(fd.get('full_name') ?? '').trim();
  const role = String(fd.get('role')); const department = String(fd.get('department'));
  if (!email || !full_name) back('error', 'Name and email are required.');
  if (problem) back('error', problem);
  if (!ROLES.includes(role as never) || !DEPTS.includes(department as never)) back('error', 'Invalid role or department.');
  if (role === 'team_leader' && department === 'visa') back('error', 'The Visa team has no team leader role. Use Agent or Visa Supervisor (visa_manager).');
  const { error } = await createAdminClient().auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { full_name }, app_metadata: { role, department },
  });
  if (error) back('error', error.message);
  const supabase = await createClient();
  await supabase.rpc('log_event', { p_action: 'user_created', p_details: { email, role, department } });
  revalidatePath('/admin/users');
  back('ok', `Created ${email}`);
}

export async function updateUser(fd: FormData) {
  const me = await requireAdmin();
  const id = String(fd.get('id'));
  const role = String(fd.get('role')); const department = String(fd.get('department'));
  if (role === 'team_leader' && department === 'visa') back('error', 'The Visa team has no team leader role. Use Agent or Visa Supervisor (visa_manager).');
  const is_active = fd.get('is_active') === 'on';
  const respond_agent_name = String(fd.get('respond_agent_name') ?? '').trim() || null;
  if (id === me.id && (role !== 'admin' || !is_active)) back('error', 'You cannot demote or deactivate your own admin account.');
  const supabase = await createClient();
  const { error } = await supabase.from('profiles').update({ role, department, is_active, respond_agent_name }).eq('id', id);
  if (error) back('error', error.message);
  await supabase.rpc('log_event', { p_action: 'user_updated', p_details: { id, role, department, is_active } });
  revalidatePath('/admin/users');
  // A new password typed in the same card is saved too, whichever button was pressed.
  const password = String(fd.get('password') ?? '');
  if (password || String(fd.get('password_confirm') ?? '')) { const r = await setPassword(id, password, String(fd.get('password_confirm') ?? '')); back(r.ok ? 'ok' : 'error', r.ok ? `Details saved. ${r.msg}` : `Details saved. ${r.msg}`); }
  back('ok', 'Details saved. The password was not changed (no new password was typed).');
}

/** Sets a user's password and proves it by signing in with it once. Returns the message to show. */
async function setPassword(id: string, password: string, confirm: string): Promise<{ ok: boolean; msg: string }> {
  const problem = passwordProblem(password, confirm); if (problem) return { ok: false, msg: `Password not changed: ${problem}` };
  const { data, error } = await createAdminClient().auth.admin.updateUserById(id, { password });
  if (error) return { ok: false, msg: `Password not changed: ${error.message}` };
  const supabase = await createClient();
  await supabase.rpc('log_event', { p_action: 'password_reset', p_details: { id } });
  const { data: p } = await supabase.from('profiles').select('full_name').eq('id', id).single();
  const who = p?.full_name || data.user?.email || 'this user'; const email = data.user?.email ?? '';
  // Prove it: sign in once with the new password on a separate, throwaway session.
  const ok = email ? await passwordWorks(email, password) : false;
  return ok ? { ok, msg: `Password changed for ${who}. Checked: they can sign in with it now (${email}).` }
    : { ok, msg: `The password for ${who} was saved, but a test sign-in with it failed. Try again or contact support.` };
}

export async function resetPassword(fd: FormData) {
  await requireAdmin();
  const r = await setPassword(String(fd.get('id')), String(fd.get('password') ?? ''), String(fd.get('password_confirm') ?? ''));
  revalidatePath('/admin/users'); back(r.ok ? 'ok' : 'error', r.msg);
}
