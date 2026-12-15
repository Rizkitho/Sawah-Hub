import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { openDm } from './actions';

export async function DmSidebar({ myId, activeId, admin }: { myId: string; activeId?: string; admin: boolean }) {
  const sb = await createClient();
  const [{ data: dms }, { data: unread }, { data: ppl }] = await Promise.all([
    sb.from('channels').select('id,dm_user_a,dm_user_b,last_message_at').eq('type', 'dm').order('last_message_at', { ascending: false, nullsFirst: false }),
    sb.rpc('unread_counts'), sb.from('profiles').select('id,full_name,role,department,is_active').order('full_name')]);
  const name = new Map<string, any>((ppl ?? []).map((x: any) => [x.id, x]));
  const n = new Map<string, number>((unread ?? []).map((u: any) => [u.channel_id, u.n]));
  return (
    <aside className="space-y-4 md:w-72">
      <form action={openDm} className="space-y-2 rounded-lg border border-line bg-surface p-3">
        <label className="block text-sm font-medium" htmlFor="dm-user">New message</label>
        <select id="dm-user" name="user" required defaultValue="" className="field"><option value="" disabled>Choose a person</option>
          {(ppl ?? []).filter((x: any) => x.is_active && x.id !== myId).map((x: any) => <option key={x.id} value={x.id}>{x.full_name} ({x.role.replace('_', ' ')}, {x.department})</option>)}</select>
        <button className="btn w-full">Open conversation</button>
      </form>
      <nav aria-label="Conversations" className="space-y-1">
        {!dms?.length && <p className="text-sm text-muted">No conversations yet.</p>}
        {(dms ?? []).map((d: any) => { const o = name.get(d.dm_user_a === myId ? d.dm_user_b : d.dm_user_a); const c = n.get(d.id) ?? 0;
          return (<Link key={d.id} href={`/direct-messages/${d.id}`} className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm ${d.id === activeId ? 'bg-brand font-semibold text-brand-fg' : 'hover:bg-line/50'}`}>
            <span className="flex-1 truncate">{o?.full_name ?? 'Former user'}</span>{c > 0 && d.id !== activeId && <span className="rounded-full bg-brand px-1.5 text-xs text-brand-fg">{c}</span>}</Link>); })}
      </nav>
      {admin && <Link href="/direct-messages/review" className="block text-xs text-brand-deep underline">Admin review (audited)</Link>}
    </aside>
  );
}
