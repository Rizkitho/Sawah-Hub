'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Sheet = { name: string; rows: (string | number | null)[][] };
const tsv = (s: Sheet) => s.rows.map((r) => r.map((c) => String(c ?? '').replace(/[\t\n\r]+/g, ' ')).join('\t')).join('\n');

export function ExportBar({ query, google }: { query: string; google: boolean }) {
  const [ai, setAi] = useState(false); const [busy, setBusy] = useState<string | null>(null); const [msg, setMsg] = useState<string | null>(null);
  const [tabs, setTabs] = useState<Sheet[] | null>(null); const [copied, setCopied] = useState<string | null>(null);
  const qs = `${query}${ai ? '&ai=1' : ''}`;
  async function sendGoogle() {
    setBusy('google'); setMsg(null);
    const r = await fetch(`/api/admin/reports/export?${qs}&format=google`); const j = await r.json().catch(() => ({}));
    setBusy(null);
    if (r.ok && j.url) { window.open(j.url, '_blank', 'noopener'); setMsg('Google Sheet created and shared with you.'); } else { setMsg(j.error ?? 'Google Sheets export failed.'); await loadTabs(); }
  }
  async function loadTabs() {
    setBusy('copy'); const r = await fetch(`/api/admin/reports/export?${qs}&format=json`); const j = await r.json().catch(() => ({})); setBusy(null);
    if (r.ok) setTabs(j.sheets); else setMsg(j.error ?? 'Could not prepare the tabs.');
  }
  async function copy(s: Sheet) { await navigator.clipboard.writeText(tsv(s)); setCopied(s.name); }
  return (
    <section className="space-y-3 rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-3">
        <a href={`/api/admin/reports/export?${qs}&format=xlsx`} className="btn" onClick={() => setMsg(ai ? 'Preparing the file with the AI briefing; this can take up to a minute.' : null)}>Download Excel (.xlsx)</a>
        {google ? <button className="btn-quiet" disabled={!!busy} onClick={sendGoogle}>{busy === 'google' ? 'Sending…' : 'Send to Google Sheets'}</button>
          : <button className="btn-quiet" disabled={!!busy} onClick={loadTabs}>{busy === 'copy' ? 'Preparing…' : 'Open in Google Sheets (copy tabs)'}</button>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ai} onChange={(e) => setAi(e.target.checked)} /> Add AI executive briefing</label>
      </div>
      {msg && <p role="status" className="text-sm text-muted">{msg}</p>}
      {tabs && <div className="space-y-2 text-sm">
        <p>Open a <a href="https://sheets.new" target="_blank" rel="noopener noreferrer" className="text-brand-deep underline">new Google Sheet</a>, then copy each tab and paste it into cell A1 of its own tab.</p>
        <div className="flex flex-wrap gap-2">{tabs.map((s) => <button key={s.name} className="btn-quiet" onClick={() => copy(s)}>{copied === s.name ? `Copied: ${s.name}` : `Copy “${s.name}”`}</button>)}</div>
      </div>}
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
