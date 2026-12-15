import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { fmt } from '@/lib/cases';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { DemoNotice } from '@/components/DemoNotice';
import { Flash } from '@/components/Flash';
import { LiveRefresh } from '@/components/LiveRefresh';
import { replyInquiry, setStatus } from '../actions';

export default async function InquiryThread({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const p = await requireProfile();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: inquiries need your Supabase connection." />;
  const { id } = await params; const sp = await searchParams; const sb = await createClient();
  const { data: i } = await sb.from('inquiries').select('*').eq('id', id).maybeSingle(); if (!i) notFound();
  const [{ data: msgs }, { data: ppl }] = await Promise.all([sb.from('inquiry_messages').select('*').eq('inquiry_id', id).order('created_at'), sb.from('profiles').select('id,full_name,role')]);
  const P = new Map<string, any>((ppl ?? []).map((x: any) => [x.id, x]));
  const responder = p.role === 'admin' || (i.audience === 'team_leader' && p.role === 'team_leader') || (i.audience === 'management' && p.role === 'management');
  const options = responder ? ['open', 'in_progress', 'resolved'] : i.author_id === p.id ? ['open', 'resolved'] : [];
  return (
    <div className="max-w-3xl space-y-4">
      <LiveRefresh tables={['inquiry_messages', 'inquiries']} />
      <Link href="/inquiries" className="text-sm text-brand-deep underline">All inquiries</Link>
      <div className="flex flex-wrap items-start justify-between gap-2"><div><h1 className="text-2xl font-semibold">{i.subject}</h1>
        <p className="text-sm text-muted">{i.kind === 'problem' ? 'Problem' : 'Question'} from {P.get(i.author_id)?.full_name} ({i.department}) to {i.audience === 'management' ? 'management' : 'the team leader'}, {fmt(i.created_at)}</p></div>
        {options.length > 0 && <form action={setStatus} className="flex items-center gap-2"><input type="hidden" name="id" value={id} /><label className="sr-only" htmlFor="st">Status</label><select id="st" name="status" defaultValue={i.status} className="field !w-auto">{options.map((o) => <option key={o} value={o}>{o.replace('_', ' ')}</option>)}</select><button className="btn-quiet">Update status</button></form>}</div>
      <Flash ok={sp.ok} error={sp.error} />
      <div className="rounded-lg border border-line bg-surface p-4"><p className="whitespace-pre-wrap text-sm">{i.body}</p></div>
      <section aria-label="Replies" className="space-y-3">{(msgs ?? []).map((m: any) => (
        <div key={m.id} className={`rounded-lg border border-line p-3 text-sm ${m.author_id === i.author_id ? 'bg-surface' : 'bg-brand/10'}`}>
          <div className="mb-1 text-xs text-muted"><b className="text-fg">{P.get(m.author_id)?.full_name}</b> <span className="capitalize">{P.get(m.author_id)?.role?.replace('_', ' ')}</span> {fmt(m.created_at)}</div><p className="whitespace-pre-wrap">{m.body}</p></div>))}</section>
      <form action={replyInquiry} className="space-y-2 rounded-lg border border-line bg-surface p-3"><input type="hidden" name="id" value={id} />
        <label className="text-sm font-medium" htmlFor="rb">Reply</label><textarea id="rb" name="body" required rows={3} className="field" /><button className="btn">Send reply</button></form>
    </div>
  );
}
