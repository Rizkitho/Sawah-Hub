'use client';
import { useState } from 'react';
import { listDms, readDm } from './actions';

const when = (d: string | null) => (d ? new Date(d).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'No messages');
export function DmReview() {
  const [reason, setReason] = useState(''); const [rows, setRows] = useState<any[] | null>(null); const [msgs, setMsgs] = useState<any[] | null>(null);
  const [open, setOpen] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const ok = reason.trim().length >= 5;
  async function list() { setBusy(true); setErr(''); setMsgs(null); const r = await listDms(reason); setErr(r.error); setRows(r.error ? null : r.rows); setBusy(false); }
  async function read(id: string) { setBusy(true); setErr(''); const r = await readDm(id, reason); setErr(r.error); if (!r.error) { setMsgs(r.rows); setOpen(id); } setBusy(false); }
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-warn/40 bg-warn/10 p-3 text-sm">Every list and every conversation you open is recorded in the audit log with your reason. Attached files are not accessible here.</div>
      <label className="block text-sm">Reason for review (required, at least 5 characters)<input value={reason} onChange={(e) => setReason(e.target.value)} className="field mt-1" placeholder="e.g. Investigating an escalation about case VC-1004" /></label>
      <button disabled={!ok || busy} onClick={list} className="btn">List conversations</button>
      {err && <p role="alert" className="text-sm text-bad">{err}</p>}
      {rows && !msgs && <div className="space-y-2">{rows.map((r) => (
        <button key={r.id} disabled={busy} onClick={() => read(r.id)} className="flex w-full flex-wrap gap-4 rounded-lg border border-line bg-surface p-3 text-start hover:border-brand"><b className="flex-1">{r.a} and {r.b}</b><span className="text-sm text-muted">Last message: {when(r.last)}</span></button>))}
        {!rows.length && <p className="text-muted">No direct messages exist yet.</p>}</div>}
      {msgs && <div className="space-y-2"><button className="btn-quiet" onClick={() => { setMsgs(null); setOpen(''); }}>Back to list</button>
        <div className="space-y-3 rounded-lg border border-line bg-surface p-3" data-conv={open}>{msgs.map((m) => (
          <div key={m.id} className="text-sm"><div className="text-xs text-muted"><b className="text-fg">{m.who}</b> {when(m.at)}</div><p className="whitespace-pre-wrap">{m.body}</p>
            {m.files.length > 0 && <p className="text-xs text-muted">Attached: {m.files.join(', ')}</p>}</div>))}{!msgs.length && <p className="text-muted">No messages.</p>}</div></div>}
    </div>
  );
}
