'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function ReportImport({ defaultDate }: { defaultDate: string }) {
  const router = useRouter(); const [date, setDate] = useState(defaultDate); const [file, setFile] = useState<File | null>(null); const [text, setText] = useState('');
  const [res, setRes] = useState<any>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function send(mode: 'preview' | 'commit') {
    setBusy(true); setErr(''); if (mode === 'preview') setRes(null);
    const fd = new FormData(); fd.set('mode', mode); fd.set('report_date', date); if (file) fd.set('file', file); else fd.set('text', text);
    try {
      const r = await fetch('/api/daily-report/import', { method: 'POST', body: fd }); const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error ?? 'Import failed.'); setRes(j.missing ? j : null); } else if (mode === 'preview') setRes(j); else router.push(`/daily-submissions/report?date=${j.date}&ok=${encodeURIComponent(`Saved ${j.saved} rows for ${j.date}.`)}`);
    } catch { setErr('Could not reach the server.'); }
    setBusy(false);
  }
  return (
    <section className="space-y-3 rounded-lg border border-line bg-surface p-4">
      <h2 className="font-semibold">Add a daily report</h2>
      <p className="text-sm text-muted">Columns needed: <b>User</b>, <b>Conversations Assigned</b>, <b>Average First Assignment to First Response Time</b>, <b>Comment</b>. In Google Sheets use File &gt; Download &gt; Excel or CSV, or select the cells (with the header row), copy and paste them below.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Report date<input type="date" value={date} onChange={(e) => { setDate(e.target.value); setRes(null); }} className="field mt-1" /></label>
        <label className="text-sm">Upload a file (.xlsx or .csv, up to 2 MB)<input type="file" accept=".xlsx,.xls,.csv,.tsv,.txt" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setRes(null); }} className="field mt-1" /></label></div>
      <label className="block text-sm">Or paste the copied cells<textarea value={text} onChange={(e) => { setText(e.target.value); setRes(null); }} rows={5} disabled={Boolean(file)} placeholder={'User\tConversations Assigned\tAverage First Assignment to First Response Time\tComment'} className="field mt-1 font-mono text-xs" /></label>
      {file && <p className="text-xs text-muted">Using the file {file.name}. <button type="button" className="underline" onClick={() => setFile(null)}>Use pasted text instead</button></p>}
      <button onClick={() => send('preview')} disabled={busy || (!file && !text.trim())} className="btn">{busy ? 'Reading…' : 'Check'}</button>
      {err && <p role="alert" className="text-sm text-bad">{err}</p>}
      {res?.missing?.length > 0 && <div role="alert" className="rounded-md border border-bad/40 bg-bad/10 p-3 text-sm"><b>These columns are missing:</b><ul className="list-disc ps-5">{res.missing.map((m: string) => <li key={m}>{m}</li>)}</ul></div>}
      {res?.ok && (
        <div className="space-y-3 border-t border-line pt-3">
          <p className="text-sm"><b>{res.rowCount} rows</b> for <b>{res.date}</b>.{res.replacing && <span className="text-warn"> A report already exists for this date and will be replaced.</span>}</p>
          {res.warnings.length > 0 && <div className="rounded-md border border-warn/40 bg-warn/10 p-2 text-sm"><b>Please check:</b><ul className="list-disc ps-5">{res.warnings.map((w: string, i: number) => <li key={i}>{w}</li>)}</ul></div>}
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-xs text-muted">{['User', 'Matched account', 'Assigned', 'First assignment to first response', 'Comment'].map((h) => <th key={h} className="p-1 text-start font-medium">{h}</th>)}</tr></thead>
            <tbody>{res.mapped.map((m: any, i: number) => <tr key={i} className="border-t border-line"><td className="p-1 font-medium">{m.name}</td><td className={`p-1 ${m.matched ? '' : 'text-warn'}`}>{m.matched ? `${m.matched} (${m.department})` : 'Not matched'}</td><td className="p-1">{m.assigned ?? '—'}</td><td className="p-1">{m.response}</td><td className="p-1 text-muted">{m.comment}</td></tr>)}</tbody></table></div>
          <button onClick={() => send('commit')} disabled={busy} className="btn">{busy ? 'Saving…' : `Save ${res.rowCount} rows`}</button>
        </div>)}
    </section>
  );
}
