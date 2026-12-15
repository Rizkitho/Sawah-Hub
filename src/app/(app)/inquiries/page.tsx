import Link from 'next/link';
import { requireProfile } from '@/lib/auth';
import { fmt } from '@/lib/cases';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { DemoNotice } from '@/components/DemoNotice';
import { Flash } from '@/components/Flash';
import { LiveRefresh } from '@/components/LiveRefresh';

const STATUS_UI: Record<string, string> = { open: 'text-blue-600 border-blue-600/40', in_progress: 'text-amber-600 border-amber-600/40', resolved: 'text-ok border-ok/40' };
export default async function Inquiries({ searchParams }: { searchParams: Promise<{ tab?: string; status?: string; ok?: string; error?: string }> }) {
  const p = await requireProfile();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: inquiries need your Supabase connection." />;
  const sp = await searchParams; const sb = await createClient(); const responder = ['admin', 'team_leader', 'management'].includes(p.role);
  const tab = responder && sp.tab === 'inbox' ? 'inbox' : 'mine';
  const [{ data }, { data: ppl }] = await Promise.all([
    sb.from('inquiries').select('id,kind,audience,subject,status,department,author_id,created_at,updated_at,inquiry_messages(count)').order('updated_at', { ascending: false }).limit(200),
    sb.from('profiles').select('id,full_name')]);
  const nm = new Map((ppl ?? []).map((x: any) => [x.id, x.full_name as string]));
  const rows = (data ?? []).filter((i: any) => (tab === 'mine' ? i.author_id === p.id : i.author_id !== p.id) && (!sp.status || i.status === sp.status));
  const open = (data ?? []).filter((i: any) => i.author_id !== p.id && i.status !== 'resolved').length;
  return (
    <div className="max-w-4xl space-y-5">
      <LiveRefresh tables={['inquiries', 'inquiry_messages']} />
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Inquiries</h1><Link href="/inquiries/new" className="btn">New inquiry</Link></div>
      <Flash ok={sp.ok} error={sp.error} />
      <nav className="flex flex-wrap gap-2" aria-label="Inquiry views">
        <Link href="/inquiries" className={`btn-quiet ${tab === 'mine' ? '!border-brand font-semibold' : ''}`}>My inquiries</Link>
        {responder && <Link href="/inquiries?tab=inbox" className={`btn-quiet ${tab === 'inbox' ? '!border-brand font-semibold' : ''}`}>Inbox{open > 0 && <span className="ms-2 rounded-full bg-brand px-1.5 text-xs text-brand-fg">{open}</span>}</Link>}
        <span className="mx-2 self-center text-muted">|</span>
        {['', 'open', 'in_progress', 'resolved'].map((s) => <Link key={s} href={`/inquiries?${tab === 'inbox' ? 'tab=inbox&' : ''}${s ? `status=${s}` : ''}`} className={`btn-quiet ${(sp.status ?? '') === s ? '!border-brand font-semibold' : ''}`}>{s ? s.replace('_', ' ') : 'All'}</Link>)}
      </nav>
      {!rows.length && <p className="text-muted">{tab === 'inbox' ? 'Nothing in your inbox.' : 'You have not sent any inquiries yet.'}</p>}
      <div className="space-y-2">{rows.map((i: any) => (
        <Link key={i.id} href={`/inquiries/${i.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-line bg-surface p-3 hover:border-brand">
          <span className="min-w-52 flex-1"><b>{i.subject}</b><span className="block text-xs text-muted">{i.kind === 'problem' ? 'Problem' : 'Question'} to {i.audience === 'management' ? 'management' : 'team leader'}{tab === 'inbox' && `, from ${nm.get(i.author_id)}`}</span></span>
          <span className={`rounded border px-2 py-0.5 text-xs ${STATUS_UI[i.status]}`}>{i.status.replace('_', ' ')}</span>
          <span className="text-xs text-muted">{i.inquiry_messages?.[0]?.count ?? 0} replies, {fmt(i.updated_at)}</span></Link>))}</div>
    </div>
  );
}
