import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { ChatRoom, type Msg, type Person } from '@/components/ChatRoom';
import { DemoNotice } from '@/components/DemoNotice';

const CH: Record<string, { type: string; label: string; desc: string }> = {
  company: { type: 'company', label: '#company', desc: 'General announcements for everyone' },
  sales: { type: 'sales', label: '#sales', desc: 'Sales team hub' },
  'sales-visa': { type: 'sales_visa', label: '#sales-visa', desc: 'Sales & Visa Q&A: ask the visa team, share screenshots and videos' },
};
export default async function ChatPage({ params }: { params: Promise<{ slug: string }> }) {
  const p = await requireProfile(); const { slug } = await params; const meta = CH[slug]; if (!meta) notFound();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: chat needs your Supabase connection." />;
  const sb = await createClient();
  const [{ data: chans }, { data: unread }] = await Promise.all([sb.from('channels').select('id,type').neq('type', 'dm'), sb.rpc('unread_counts')]);
  const byType = new Map<string, string>((chans ?? []).map((c: any) => [c.type, c.id]));
  const id = byType.get(meta.type);
  const badge = (type: string) => (unread ?? []).filter((u: any) => u.channel_type === type).reduce((a: number, u: any) => a + u.n, 0);
  const tabs = (
    <nav className="flex gap-2 overflow-x-auto" aria-label="Channels">
      {Object.entries(CH).filter(([, c]) => byType.has(c.type)).map(([s, c]) => (
        <Link key={s} href={`/chat/${s}`} className={`btn-quiet whitespace-nowrap ${s === slug ? '!border-brand font-semibold' : ''}`}>{c.label}{s !== slug && badge(c.type) > 0 && <span className="ms-2 rounded-full bg-brand px-1.5 text-xs text-brand-fg">{badge(c.type)}</span>}</Link>))}
    </nav>);
  if (!id) return <div className="space-y-4"><h1 className="text-2xl font-semibold">Chat</h1>{tabs}<p className="text-muted">You do not have access to {meta.label}.</p></div>;
  const [{ data: rows }, { data: ppl }, { data: canPost }, { data: cs }] = await Promise.all([
    sb.from('messages').select('*').eq('channel_id', id).order('created_at', { ascending: false }).limit(100),
    sb.from('profiles').select('id,full_name,role,department'),
    sb.rpc('can_post_channel', { cid: id }),
    meta.type === 'company' ? Promise.resolve({ data: [] as any[] }) : sb.from('visa_cases').select('id,case_no,client_name').order('case_no', { ascending: false }).limit(60)]);
  const people: Record<string, Person> = Object.fromEntries((ppl ?? []).map((x: any) => [x.id, { name: x.full_name, role: `${x.role.replace('_', ' ')}, ${x.department}` }]));
  return (
    <div className="space-y-3">
      <div><h1 className="text-2xl font-semibold">{meta.label}</h1><p className="text-sm text-muted">{meta.desc}</p></div>
      {tabs}
      <ChatRoom key={id} channelId={id} myId={p.id} initial={((rows ?? []) as Msg[]).reverse()} people={people} canPost={Boolean(canPost)}
        cases={(cs ?? []).map((c: any) => ({ id: c.id, label: `VC-${c.case_no} ${c.client_name}` }))} placeholder={`Message ${meta.label}`} translate />
    </div>
  );
}
