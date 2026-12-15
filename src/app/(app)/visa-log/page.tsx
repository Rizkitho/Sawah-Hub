import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { ACTION_LABEL, fmt } from '@/lib/cases';
import { clean } from '@/lib/data';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { DemoNotice } from '@/components/DemoNotice';

export default async function VisaLog({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const p = await requireProfile();
  if (!['admin', 'visa_manager', 'team_leader', 'management', 'operations'].includes(p.role)) redirect('/dashboard');
  if (!hasSupabase()) return <DemoNotice text="Demo mode: the visa operations log needs your Supabase connection." />;
  const sp = await searchParams; const s = clean(sp.q);
  let q = (await createClient()).from('visa_case_log').select('id,case_id,actor_name,actor_role,action,detail,created_at,visa_cases(case_no,client_name)').order('created_at', { ascending: false }).order('id', { ascending: false }).limit(300);
  if (s) q = q.or(`actor_name.ilike.%${s}%,detail.ilike.%${s}%,action.ilike.%${s.replace(/\s+/g, '_')}%`);
  const { data } = await q;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Visa operations log</h1>
      <p className="text-sm text-muted">Every action by Sales, the Visa team and the Visa manager, newest first. This log is permanent and cannot be edited or deleted. Showing up to 300 entries.</p>
      <form className="flex gap-2" role="search"><input name="q" defaultValue={sp.q} placeholder="Search person, action or detail" aria-label="Search log" className="field !w-auto min-w-64 flex-1" /><button className="btn">Search</button>{sp.q && <Link href="/visa-log" className="btn-quiet">Clear</Link>}</form>
      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full text-start text-sm">
          <thead><tr className="border-b border-line text-xs text-muted">{['When', 'Case', 'Who', 'Action', 'Detail'].map((h) => <th key={h} className="p-2 text-start font-medium">{h}</th>)}</tr></thead>
          <tbody>{(data ?? []).map((l: any) => (
            <tr key={l.id} className="border-b border-line align-top last:border-0">
              <td className="whitespace-nowrap p-2">{fmt(l.created_at)}</td>
              <td className="p-2">{l.visa_cases ? <Link href={`/visa-cases/${l.case_id}`} className="text-brand-deep underline">VC-{l.visa_cases.case_no}</Link> : '—'} {l.visa_cases?.client_name}</td>
              <td className="p-2">{l.actor_name} <span className="rounded border border-line px-1.5 text-xs text-muted">{l.actor_role.replace('_', ' ')}</span></td>
              <td className="p-2">{ACTION_LABEL[l.action] ?? l.action}</td><td className="p-2 text-muted">{l.detail}</td></tr>))}
            {!data?.length && <tr><td colSpan={5} className="p-4 text-muted">No log entries found.</td></tr>}</tbody>
        </table>
      </div>
    </div>
  );
}
