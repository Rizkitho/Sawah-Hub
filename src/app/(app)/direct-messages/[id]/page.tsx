import { notFound } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { ChatRoom, type Msg } from '@/components/ChatRoom';
import { DemoNotice } from '@/components/DemoNotice';
import { DmSidebar } from '../DmSidebar';

export default async function DmThread({ params }: { params: Promise<{ id: string }> }) {
  const p = await requireProfile();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: direct messages need your Supabase connection." />;
  const { id } = await params; const sb = await createClient();
  const { data: ch } = await sb.from('channels').select('id,dm_user_a,dm_user_b').eq('id', id).eq('type', 'dm').maybeSingle();
  if (!ch) notFound(); // RLS: only the two participants can see a DM channel
  const otherId = ch.dm_user_a === p.id ? ch.dm_user_b : ch.dm_user_a;
  const [{ data: rows }, { data: ppl }] = await Promise.all([
    sb.from('messages').select('*').eq('channel_id', id).order('created_at', { ascending: false }).limit(100),
    sb.from('profiles').select('id,full_name,role,department').in('id', [p.id, otherId])]);
  const people = Object.fromEntries((ppl ?? []).map((x: any) => [x.id, { name: x.full_name, role: `${x.role.replace('_', ' ')}, ${x.department}` }]));
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{people[otherId]?.name ?? 'Direct message'}</h1>
      <div className="flex flex-col gap-4 md:flex-row"><DmSidebar myId={p.id} activeId={id} admin={p.role === 'admin'} />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="rounded-md border border-line bg-surface p-2 text-xs text-muted">Private conversation between you and {people[otherId]?.name}. Company policy: admins can open a conversation only through an audited review that requires a written reason.</p>
          <ChatRoom key={id} channelId={id} myId={p.id} initial={((rows ?? []) as Msg[]).reverse()} people={people} canPost placeholder={`Message ${people[otherId]?.name ?? ''}`} /></div></div>
    </div>
  );
}
