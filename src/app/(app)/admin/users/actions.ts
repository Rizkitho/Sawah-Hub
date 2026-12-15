'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { DEPTS, ROLES } from '@/lib/types';

const back = (k: 'ok' | 'error', m: string) => redirect(`/admin/users?${k}=${encodeURIComponent(m)}`);

export async function createUser(fd: FormData) {
  await requireAdmin();
  const email = String(fd.get('email') ?? '').trim().toLowerCase();
  const password = String(fd.get('password') ?? '');
  const full_name = String(fd.get('full_name') ?? '').trim();
  const role = String(fd.get('role')); const department = String(fd.get('department'));
  if (!email || !full_name) back('error', 'Name and email are required.');
  if (password.length < 8) back('error', 'Temporary password must be at least 8 characters.');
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
  back('ok', 'User updated');
}

export async function resetPassword(fd: FormData) {
  await requireAdmin();
  const id = String(fd.get('id')); const password = String(fd.get('password') ?? '');
  if (password.length < 8) back('error', 'Password must be at least 8 characters.');
  const { error } = await createAdminClient().auth.admin.updateUserById(id, { password });
  if (error) back('error', error.message);
  const supabase = await createClient();
  await supabase.rpc('log_event', { p_action: 'password_reset', p_details: { id } });
  back('ok', 'Password reset');
}
