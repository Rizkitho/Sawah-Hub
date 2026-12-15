import { requireProfile } from '@/lib/auth';
import { ROLE_LABEL } from '@/lib/permissions';
export default async function Dashboard() {
  const p = await requireProfile();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Welcome, {p.full_name || 'there'}</h1>
      <p className="text-muted">You are signed in as {ROLE_LABEL[p.role]} in {p.department}. Your shift, approvals and KPIs will appear here as later phases ship.</p>
      <section className="rounded-lg border border-line bg-surface p-4">
        <h2 className="font-medium">Phase 1 is live</h2>
        <p className="mt-1 text-sm text-muted">Sign-in, roles, branding and night mode are active. Use the sidebar to manage users and branding (admin only).</p>
      </section>
    </div>
  );
}
