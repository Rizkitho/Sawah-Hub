import { requireProfile } from '@/lib/auth';
import { ConfirmForm } from '@/components/ConfirmForm';
import { DemoNotice } from '@/components/DemoNotice';
import { Flash } from '@/components/Flash';
import { PerfTabs } from '@/components/PerfTabs';
import { cairoToday } from '@/lib/periods';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { deleteSla, saveSla } from './actions';

export default async function SlaPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const p = await requireProfile();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: SLA audit needs your Supabase connection." />;
  const sp = await searchParams; const sb = await createClient(); const admin = p.role === 'admin';
  const [{ data: rows }, { data: ppl }] = await Promise.all([sb.from('sla_audit').select('*').order('audit_date', { ascending: false }).limit(150), sb.from('profiles').select('id,full_name,department').eq('is_active', true).order('full_name')]);
  const nm = new Map((ppl ?? []).map((x: any) => [x.id, x.full_name as string]));
  return (
    <div className="max-w-4xl space-y-5"><h1 className="text-2xl font-semibold">SLA audit</h1><PerfTabs active="sla" admin={admin} /><Flash ok={sp.ok} error={sp.error} />
      <p className="text-sm text-muted">Mentor checks per agent per day: chats left snoozed and chats answered improperly, with notes. {admin ? 'Entries can also arrive with the respond.io import.' : 'You can see entries for you or your department.'}</p>
      {admin && (<form action={saveSla} className="grid gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-4">
        <label className="text-sm sm:col-span-2">Agent<select name="agent" required defaultValue="" className="field mt-1"><option value="" disabled>Choose</option>{(ppl ?? []).map((x: any) => <option key={x.id} value={x.id}>{x.full_name} ({x.department})</option>)}</select></label>
        <label className="text-sm">Date<input type="date" name="date" defaultValue={cairoToday()} required className="field mt-1" /></label>
        <div className="grid grid-cols-2 gap-2"><label className="text-sm">Snoozed<input type="number" name="snoozed" min={0} defaultValue={0} className="field mt-1" /></label><label className="text-sm">Improper<input type="number" name="improper" min={0} defaultValue={0} className="field mt-1" /></label></div>
        <label className="text-sm sm:col-span-4">Mentor note<textarea name="note" rows={2} className="field mt-1" placeholder="What you found and what the agent should do differently" /></label><div><button className="btn">Save</button></div></form>)}
      <div className="overflow-x-auto rounded-lg border border-line bg-surface"><table className="w-full text-sm"><thead><tr className="text-xs text-muted">{['Date', 'Agent', 'Snoozed', 'Improper', 'Note', ''].map((h) => <th key={h} className="p-2 text-start font-medium">{h}</th>)}</tr></thead>
        <tbody>{(rows ?? []).map((r: any) => <tr key={r.id} className="border-t border-line align-top"><td className="p-2 whitespace-nowrap">{r.audit_date}</td><td className="p-2 font-medium">{nm.get(r.profile_id)}</td><td className="p-2">{r.snoozed_chats}</td><td className="p-2">{r.improper_chats}</td><td className="p-2 text-muted">{r.note}</td>
          <td className="p-2 text-end">{admin && <ConfirmForm action={deleteSla} message="Delete this audit entry?"><input type="hidden" name="id" value={r.id} /><button className="text-bad underline">Delete</button></ConfirmForm>}</td></tr>)}
          {!rows?.length && <tr><td colSpan={6} className="p-3 text-muted">No SLA audit entries yet.</td></tr>}</tbody></table></div>
    </div>
  );
}
