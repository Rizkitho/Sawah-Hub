'use client';
import { useEffect, useRef, useState } from 'react';

type M = { role: 'user' | 'assistant'; content: string; tools?: string[] };
const IDEAS = ['Who is in shift right now?', 'Who needs attention this week, and why?', 'Which visa cases are stuck waiting for the Visa team?', 'What problems did agents raise this week?', 'Summarise what the sales team asked the visa team recently.', 'Who took breaks today and who approved them?'];
export function AssistantChat() {
  const [msgs, setMsgs] = useState<M[]>([]); const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs, busy]);
  async function ask(q: string) {
    const question = q.trim(); if (!question || busy) return; const next: M[] = [...msgs, { role: 'user', content: question }];
    setMsgs(next); setText(''); setBusy(true); setErr('');
    try {
      const r = await fetch('/api/ai/admin-assistant', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: next.map(({ role, content }) => ({ role, content })) }) });
      const j = await r.json().catch(() => ({})); if (!r.ok) setErr(j.error ?? (r.status === 504 ? 'The assistant took too long. Try a narrower question.' : 'The assistant failed.')); else setMsgs([...next, { role: 'assistant', content: j.answer, tools: j.tools }]);
    } catch { setErr('Could not reach the server.'); }
    setBusy(false);
  }
  return (
    <div className="flex h-[calc(100vh-15rem)] min-h-96 flex-col rounded-lg border border-line bg-surface">
      <div className="flex-1 space-y-3 overflow-y-auto p-3" role="log" aria-live="polite">
        {!msgs.length && <div className="space-y-2"><p className="text-sm text-muted">Ask about roster, breaks and swaps, daily submissions, inquiries, respond.io metrics, visa cases, services, or the group channels. It cannot see private direct messages and cannot change anything.</p>
          <div className="flex flex-wrap gap-2">{IDEAS.map((i) => <button key={i} onClick={() => ask(i)} className="btn-quiet text-start">{i}</button>)}</div></div>}
        {msgs.map((m, i) => (<div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : ''}`}><div className={`max-w-[88%] rounded-lg px-3 py-2 text-sm ${m.role === 'user' ? 'bg-brand/20' : 'bg-bg'}`}>
          <p className="whitespace-pre-wrap">{m.content}</p>{m.tools && m.tools.length > 0 && <p className="mt-2 text-xs text-muted">Looked at: {[...new Set(m.tools)].map((t) => t.replaceAll('_', ' ')).join(', ')}</p>}</div></div>))}
        {busy && <p className="text-sm text-muted">Looking through the hub…</p>}{err && <p role="alert" className="text-sm text-bad">{err}</p>}<div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); ask(text); }} className="flex gap-2 border-t border-line p-3"><input value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} placeholder="Ask a question about the hub" aria-label="Question" className="field" /><button disabled={busy} className="btn">Ask</button></form>
    </div>
  );
}
