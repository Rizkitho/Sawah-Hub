'use client';
import { TranslateButton } from './TranslateButton';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

export type Att = { path: string; name: string; mime: string; size: number };
export type Msg = { id: string; channel_id: string; sender_id: string; body: string; created_at: string; attachments: Att[]; case_id: string | null; case_ref: string | null };
export type Person = { name: string; role: string };
type CaseOpt = { id: string; label: string };

const MAX = 50 * 1024 * 1024;
const ACCEPT = 'image/*,video/*,application/pdf,.doc,.docx,.xls,.xlsx,.txt';
const when = (d: string) => new Date(d).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function Attachment({ a, url }: { a: Att; url?: string }) {
  if (!url) return <div className="h-16 w-40 animate-pulse rounded bg-line/60" aria-label={`Loading ${a.name}`} />;
  if (a.mime.startsWith('image/'))
    // eslint-disable-next-line @next/next/no-img-element
    return <a href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt={a.name} loading="lazy" className="max-h-72 max-w-full rounded border border-line bg-white" /></a>;
  if (a.mime.startsWith('video/')) return <video src={url} controls preload="metadata" className="max-h-72 max-w-full rounded border border-line" aria-label={a.name} />;
  return (
    <div className="max-w-full rounded border border-line bg-bg p-2 text-sm">
      <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{a.name}</span><span className="text-xs text-muted">{size(a.size)}</span>
        <a href={url} target="_blank" rel="noopener noreferrer" className="text-brand-deep underline">Open</a></div>
      {a.mime === 'application/pdf' && <details className="mt-2"><summary className="cursor-pointer text-xs text-muted">Preview</summary><iframe src={url} title={a.name} className="mt-2 h-96 w-full max-w-2xl rounded border border-line" /></details>}
    </div>
  );
}

export function ChatRoom({ channelId, myId, initial, people, canPost, cases, placeholder, translate }: { channelId: string; myId: string; initial: Msg[]; people: Record<string, Person>; canPost: boolean; cases?: CaseOpt[]; placeholder: string; translate?: boolean }) {
  const sb = useMemo(() => createClient(), []);
  const [msgs, setMsgs] = useState<Msg[]>(initial); const [urls, setUrls] = useState<Record<string, string>>({});
  const [text, setText] = useState(''); const [files, setFiles] = useState<File[]>([]); const [caseId, setCaseId] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const end = useRef<HTMLDivElement>(null); const fileIn = useRef<HTMLInputElement>(null);

  useEffect(() => {
    sb.rpc('mark_read', { p_channel: channelId });
    const ch = sb.channel(`room-${channelId}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `channel_id=eq.${channelId}` }, (p) => {
      const m = p.new as Msg; setMsgs((x) => (x.some((y) => y.id === m.id) ? x : [...x, m]));
      if (m.sender_id !== myId) sb.rpc('mark_read', { p_channel: channelId });
    }).subscribe();
    return () => { sb.removeChannel(ch); };
  }, [sb, channelId, myId]);

  useEffect(() => {
    const need = msgs.flatMap((m) => m.attachments).map((a) => a.path).filter((p) => !urls[p]);
    if (!need.length) return;
    sb.storage.from('chat-media').createSignedUrls(need, 3600).then(({ data }) => {
      if (data) setUrls((u) => ({ ...u, ...Object.fromEntries(data.filter((d) => d.signedUrl).map((d) => [d.path as string, d.signedUrl as string])) }));
    });
  }, [msgs, sb, urls]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs.length]);

  const addFiles = (list: FileList | File[]) => {
    const ok: File[] = []; const bad: string[] = [];
    Array.from(list).forEach((f) => (f.size > MAX ? bad.push(`${f.name} is over 50 MB`) : ok.push(f)));
    setErr(bad.join('. ')); setFiles((x) => [...x, ...ok].slice(0, 10));
  };
  async function send(e: React.FormEvent) {
    e.preventDefault(); if (busy) return; const body = text.trim(); if (!body && !files.length) return;
    setBusy(true); setErr(''); const atts: Att[] = [];
    for (const f of files) {
      const path = `${channelId}/${crypto.randomUUID()}-${f.name.replace(/[^\w.\-]+/g, '_')}`;
      const up = await sb.storage.from('chat-media').upload(path, f, { contentType: f.type || 'application/octet-stream' });
      if (up.error) { await sb.storage.from('chat-media').remove(atts.map((a) => a.path)); setErr(`${f.name}: ${up.error.message}`); setBusy(false); return; }
      atts.push({ path, name: f.name, mime: f.type || 'application/octet-stream', size: f.size });
    }
    const { data, error } = await sb.from('messages').insert({ channel_id: channelId, sender_id: myId, body, attachments: atts, case_id: caseId || null }).select('*').single();
    if (error) { await sb.storage.from('chat-media').remove(atts.map((a) => a.path)); setErr(error.message); }
    else { setMsgs((x) => (x.some((y) => y.id === data.id) ? x : [...x, data as Msg])); setText(''); setFiles([]); setCaseId(''); if (fileIn.current) fileIn.current.value = ''; }
    setBusy(false);
  }

  return (
    <div className="flex h-[calc(100vh-14rem)] min-h-96 flex-col rounded-lg border border-line bg-surface">
      <div className="flex-1 space-y-3 overflow-y-auto p-3" role="log" aria-live="polite" aria-label="Messages">
        {!msgs.length && <p className="text-sm text-muted">No messages yet. Say hello.</p>}
        {msgs.map((m) => {
          const mine = m.sender_id === myId; const who = people[m.sender_id];
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : ''}`}>
              <div className={`max-w-[85%] space-y-2 rounded-lg px-3 py-2 text-sm ${mine ? 'bg-brand/20' : 'bg-bg'}`}>
                <div className="flex flex-wrap items-baseline gap-2 text-xs text-muted"><b className="text-fg">{mine ? 'You' : who?.name ?? 'Unknown'}</b>{!mine && who && <span>{who.role}</span>}<span>{when(m.created_at)}</span></div>
                {m.case_ref && m.case_id && <Link href={`/visa-cases/${m.case_id}`} className="inline-block rounded border border-line px-2 py-0.5 text-xs text-brand-deep underline">Case {m.case_ref}</Link>}
                {m.body && <p translate="no" className="whitespace-pre-wrap break-words">{m.body}</p>}
                {translate && m.body && !mine && <TranslateButton type="message" id={m.id} compact />}
                {m.attachments.length > 0 && <div className="flex flex-wrap gap-2">{m.attachments.map((a) => <Attachment key={a.path} a={a} url={urls[a.path]} />)}</div>}
              </div>
            </div>);
        })}
        <div ref={end} />
      </div>
      {canPost ? (
        <form onSubmit={send} className="space-y-2 border-t border-line p-3">
          {files.length > 0 && <div className="flex flex-wrap gap-2">{files.map((f, i) => <span key={i} className="flex items-center gap-1 rounded border border-line px-2 py-0.5 text-xs">{f.name}<button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((x) => x.filter((_, j) => j !== i))} className="text-bad">×</button></span>)}</div>}
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={4000} placeholder={placeholder} aria-label="Message" className="field"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
            onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); addFiles(e.clipboardData.files); } }} />
          <div className="flex flex-wrap items-center gap-2">
            <label className="btn-quiet cursor-pointer">Attach photo, video or file<input ref={fileIn} type="file" multiple accept={ACCEPT} className="sr-only" onChange={(e) => e.target.files && addFiles(e.target.files)} /></label>
            {cases && cases.length > 0 && <select value={caseId} onChange={(e) => setCaseId(e.target.value)} aria-label="Link a client case" className="field !w-auto max-w-56"><option value="">No case linked</option>{cases.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>}
            <button disabled={busy} className="btn ms-auto">{busy ? 'Sending…' : 'Send'}</button>
          </div>
          <p className="text-xs text-muted">Enter to send, Shift+Enter for a new line. You can paste screenshots. Up to 10 files, 50 MB each.</p>
          {err && <p role="alert" className="text-sm text-bad">{err}</p>}
        </form>
      ) : <p className="border-t border-line p-3 text-sm text-muted">You can read this channel but not post in it.</p>}
    </div>
  );
}
