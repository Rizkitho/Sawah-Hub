import { hasSupabase } from '@/lib/supabase/env';
import { DemoNotice } from '@/components/DemoNotice';
import { requireAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { createUser, resetPassword, updateUser } from './actions';
import { DEPTS, ROLES, type Profile } from '@/lib/types';
import { ROLE_LABEL } from '@/lib/permissions';

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireAdmin();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: user and branding management need your Supabase connection." />;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from('profiles').select('*').order('full_name');
  const users = (data ?? []) as Profile[];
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
        <input name="password" type="text" placeholder="Temporary password (8+ characters)" required minLength={8} className="field" />
        <select name="role" defaultValue="agent" className="field">{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
        <select name="department" defaultValue="sales" className="field">{DEPTS.map((d) => <option key={d} value={d}>{d}</option>)}</select>
        <button className="btn">Create account</button>
      </form>

      <div className="space-y-2">
        {users.map((u) => (
          <div key={u.id} className="rounded-lg border border-line bg-surface p-3">
            <form action={updateUser} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="id" value={u.id} />
              <span className="min-w-40 flex-1 font-medium">{u.full_name || 'Unnamed'}</span>
              <select name="role" defaultValue={u.role} className={sel} aria-label="Role">{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
              <select name="department" defaultValue={u.department} className={sel} aria-label="Department">{DEPTS.map((d) => <option key={d} value={d}>{d}</option>)}</select>
              <input name="respond_agent_name" defaultValue={u.respond_agent_name ?? ''} placeholder="respond.io name" className={`${sel} w-44`} />
              <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="is_active" defaultChecked={u.is_active} /> Active</label>
              <button className="btn-quiet">Save</button>
            </form>
            <form action={resetPassword} className="mt-2 flex gap-2">
              <input type="hidden" name="id" value={u.id} />
              <input name="password" type="text" minLength={8} placeholder="New password" className={`${sel} w-52`} />
              <button className="btn-quiet">Reset password</button>
            </form>
          </div>
        ))}
        {!users.length && <p className="text-muted">No users yet.</p>}
      </div>
    </div>
  );
}
