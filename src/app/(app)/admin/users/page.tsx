import { hasSupabase } from '@/lib/supabase/env';
import { DemoNotice } from '@/components/DemoNotice';
import { requireAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createUser, resetPassword, updateUser } from './actions';
import { DEPTS, ROLES, type Profile } from '@/lib/types';
import { ROLE_LABEL } from '@/lib/permissions';
import { PasswordFields } from '@/components/PasswordFields';

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireAdmin();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: user and branding management need your Supabase connection." />;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from('profiles').select('*').order('full_name');
  const users = (data ?? []) as Profile[];
  // Sign-in emails live in Supabase Auth, not in profiles: show them so the right account is tested after a change.
  const emails = new Map<string, string>();
  try { const { data: au } = await createAdminClient().auth.admin.listUsers({ perPage: 1000 }); for (const u of au?.users ?? []) if (u.email) emails.set(u.id, u.email); } catch { /* emails are a convenience */ }
  const sel = 'field !w-auto';
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Users & roles</h1>
      <p className="text-sm text-muted">The Visa team is Visa Agents (role Agent, department Visa) and the Visa Supervisor (visa_manager). Team leader is not available for Visa.</p>
      {sp.ok && <p role="status" className="rounded-md border border-ok/40 bg-ok/10 p-3 text-sm">{sp.ok}</p>}
      {sp.error && <p role="alert" className="rounded-md border border-bad/40 bg-bad/10 p-3 text-sm">{sp.error}</p>}

      <form action={createUser} className="grid gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-3">
        <h2 className="font-medium sm:col-span-2 lg:col-span-3">Add a team member</h2>
        <input name="full_name" placeholder="Full name" required className="field" />
        <input name="email" type="email" placeholder="Email" required className="field" />
        <div className="sm:col-span-2 lg:col-span-3"><PasswordFields compact label="Temporary password (8+ characters)" /></div>
        <select name="role" defaultValue="agent" className="field">{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
        <select name="department" defaultValue="sales" className="field">{DEPTS.map((d) => <option key={d} value={d}>{d}</option>)}</select>
        <button className="btn">Create account</button>
      </form>

      <div className="space-y-2">
        {users.map((u) => (
          <form key={u.id} action={updateUser} className="space-y-2 rounded-lg border border-line bg-surface p-3">
            <input type="hidden" name="id" value={u.id} />
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-40 flex-1"><span className="block font-medium">{u.full_name || 'Unnamed'}</span>{emails.get(u.id) && <span className="block text-xs text-muted" dir="ltr">Signs in with: {emails.get(u.id)}</span>}</span>
              <select name="role" defaultValue={u.role} className={sel} aria-label="Role">{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
              <select name="department" defaultValue={u.department} className={sel} aria-label="Department">{DEPTS.map((d) => <option key={d} value={d}>{d}</option>)}</select>
              <input name="respond_agent_name" defaultValue={u.respond_agent_name ?? ''} placeholder="respond.io name" className={`${sel} w-44`} />
              <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="is_active" defaultChecked={u.is_active} /> Active</label>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2">
              <span className="text-sm text-muted">Change password:</span>
              <PasswordFields key={`${sp.ok ?? ""}${sp.error ?? ""}`} compact optional />
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn-quiet">Save changes</button>
              <button formAction={resetPassword} className="btn-quiet">Save new password only</button>
            </div>
          </form>
        ))}
        {!users.length && <p className="text-muted">No users yet.</p>}
      </div>
    </div>
  );
}
