'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function ExportBar({ query }: { query: string }) {
  const [ai, setAi] = useState(false); const [msg, setMsg] = useState<string | null>(null);
  return (
    <section className="space-y-3 rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-3">
        <a href={`/api/admin/reports/export?${query}${ai ? '&ai=1' : ''}`} className="btn" onClick={() => setMsg(ai ? 'Preparing the file with the AI briefing; this can take up to a minute.' : null)}>Download Excel (.xlsx)</a>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ai} onChange={(e) => setAi(e.target.checked)} /> Add AI executive briefing</label>
      </div>
      {msg && <p role="status" className="text-sm text-muted">{msg}</p>}
    </section>
  );
}

type Preview = { rows: { name: string; matched: string | null; first: string; last: string }[]; warnings: string[] };
export function ActivityUpload({ today }: { today: string }) {
  const router = useRouter(); const [date, setDate] = useState(today); const [file, setFile] = useState<File | null>(null); const [text, setText] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null); const [msg, setMsg] = useState<{ ok?: string; error?: string }>({}); const [busy, setBusy] = useState(false);
  async function send(mode: 'preview' | 'commit') {
    setBusy(true); setMsg({}); const fd = new FormData(); fd.set('mode', mode); fd.set('activity_date', date); if (file) fd.set('file', file); else fd.set('text', text);
    const r = await fetch('/api/admin/activity-import', { method: 'POST', body: fd }); const j = await r.json().catch(() => ({})); setBusy(false);
    if (!r.ok) return setMsg({ error: j.error ?? 'Upload failed.' });
    if (mode === 'preview') setPreview(j); else { setPreview(null); setFile(null); setText(''); setMsg({ ok: `Saved ${j.saved} agents for ${j.date}.` }); router.refresh(); }
  }
  return (
    <details className="rounded-lg border border-line bg-surface p-4">
      <summary className="cursor-pointer font-semibold">Upload respond.io activity log (for the clock-in cross-check)</summary>
      <div className="mt-3 space-y-3 text-sm">
        <p className="text-muted">One file per day with the columns <b>User</b>, <b>First Activity</b> and (optional) <b>Last Activity</b>, in Cairo time. Uploading the same day again replaces it.</p>
        <div className="flex flex-wrap items-end gap-3">
          <label>Date<input type="date" value={date} onChange={(e) => { setDate(e.target.value); setPreview(null); }} className="field mt-1" /></label>
          <label>File<input type="file" accept=".xlsx,.xls,.csv,.tsv,.txt" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setPreview(null); }} className="field mt-1" /></label>
        </div>
        {!file && <textarea value={text} onChange={(e) => { setText(e.target.value); setPreview(null); }} rows={3} placeholder="…or paste the cells copied from your sheet (with the header row)" className="field" />}
        <div className="flex gap-2"><button className="btn-quiet" disabled={busy} onClick={() => send('preview')}>Check</button>
          {preview && <button className="btn" disabled={busy} onClick={() => send('commit')}>Save {preview.rows.length} rows</button>}</div>
        {msg.error && <p role="alert" className="text-bad">{msg.error}</p>}{msg.ok && <p role="status" className="text-ok">{msg.ok}</p>}
        {preview && <div className="space-y-1">{preview.warnings.map((w) => <p key={w} className="text-xs text-warn">{w}</p>)}
          <table className="w-full text-xs"><thead><tr className="text-muted"><th className="text-start">respond.io user</th><th className="text-start">Matched account</th><th className="text-start">First</th><th className="text-start">Last</th></tr></thead>
            <tbody>{preview.rows.map((r) => <tr key={r.name} className="border-t border-line"><td>{r.name}</td><td className={r.matched ? '' : 'text-warn'}>{r.matched ?? 'Not matched (set the respond.io name in Users & roles)'}</td><td>{r.first}</td><td>{r.last}</td></tr>)}</tbody></table></div>}
      </div>
    </details>
  );
}
