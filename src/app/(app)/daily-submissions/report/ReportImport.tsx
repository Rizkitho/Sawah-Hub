'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

const OPTIONAL = ['Team', 'Conversations Closed', 'Unique Contacts Closed', 'Messages Sent', 'Comments', 'Average First Response', 'Average Response', 'Average Resolution', 'Average First Assignment to Close', 'Average Last Assignment to Close', 'Max Resolution', 'Max First Assignment to Close', 'Max Last Assignment to Close'];
type Source = 'file' | 'sheet' | 'paste';

export function ReportImport({ defaultDate }: { defaultDate: string }) {
  const router = useRouter(); const [date, setDate] = useState(defaultDate); const [source, setSource] = useState<Source>('file');
  const [file, setFile] = useState<File | null>(null); const [text, setText] = useState(''); const [link, setLink] = useState('');
  const [res, setRes] = useState<any>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const ready = source === 'file' ? Boolean(file) : source === 'sheet' ? Boolean(link.trim()) : Boolean(text.trim());
  async function send(mode: 'preview' | 'commit') {
    setBusy(true); setErr(''); if (mode === 'preview') setRes(null);
    const fd = new FormData(); fd.set('mode', mode); fd.set('report_date', date);
    if (source === 'file' && file) fd.set('file', file); else if (source === 'sheet') fd.set('sheet_url', link); else fd.set('text', text);
    try {
      const r = await fetch('/api/daily-report/import', { method: 'POST', body: fd }); const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error ?? 'Import failed.'); setRes(j.missing ? j : null); } else if (mode === 'preview') setRes(j); else router.push(`/daily-submissions/report?date=${j.date}&ok=${encodeURIComponent(`Saved ${j.saved} rows for ${j.date}.`)}`);
    } catch { setErr('Could not reach the server.'); }
    setBusy(false);
  }
  const tab = (s: Source, label: string) => <button type="button" role="tab" aria-selected={source === s} onClick={() => { setSource(s); setRes(null); setErr(''); }} className={`rounded-md px-3 py-1.5 text-sm ${source === s ? 'bg-brand text-brand-fg' : 'border border-line'}`}>{label}</button>;
  return (
    <section className="space-y-3 rounded-lg border border-line bg-surface p-4">
      <h2 className="font-semibold">Add a daily report</h2>
      <p className="text-sm text-muted">Required columns: <b>User</b>, <b>Conversations Assigned</b>, <b>Average First Assignment to First Response</b>. Optional columns that are read when present: {OPTIONAL.join(', ')}. Other columns are ignored.</p>
      <label className="block max-w-xs text-sm">Report date<input type="date" value={date} onChange={(e) => { setDate(e.target.value); setRes(null); }} className="field mt-1" /></label>
      <div role="tablist" aria-label="Where the report comes from" className="flex flex-wrap gap-2">{tab('file', 'respond.io export file')}{tab('sheet', 'My Google Sheet link')}{tab('paste', 'Paste cells')}</div>
      {source === 'file' && <label className="block text-sm">Upload the file you exported from respond.io (Reports → Agents → Export), .xlsx or .csv, up to 2 MB<input type="file" accept=".xlsx,.xls,.csv,.tsv,.txt" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setRes(null); }} className="field mt-1" /></label>}
      {source === 'sheet' && <div className="space-y-1"><label className="block text-sm">Google Sheet link<input type="url" value={link} onChange={(e) => { setLink(e.target.value); setRes(null); }} placeholder="https://docs.google.com/spreadsheets/d/…/edit#gid=0" className="field mt-1" /></label>
        <p className="text-xs text-muted">The Hub reads the tab that is open in the link. In Google Sheets choose Share → General access → &quot;Anyone with the link&quot; (Viewer) first.</p></div>}
      {source === 'paste' && <label className="block text-sm">Paste the copied cells, including the header row<textarea value={text} onChange={(e) => { setText(e.target.value); setRes(null); }} rows={5} placeholder={'User\tConversations Assigned\tAverage First Assignment to First Response'} className="field mt-1 font-mono text-xs" /></label>}
      <button onClick={() => send('preview')} disabled={busy || !ready} className="btn">{busy ? 'Reading…' : 'Check'}</button>
      {err && <p role="alert" className="text-sm text-bad">{err}</p>}
      {res?.missing?.length > 0 && <div role="alert" className="rounded-md border border-bad/40 bg-bad/10 p-3 text-sm"><b>These columns are missing:</b><ul className="list-disc ps-5">{res.missing.map((m: string) => <li key={m}>{m}</li>)}</ul></div>}
      {res?.ok && (
        <div className="space-y-3 border-t border-line pt-3">
          <p className="text-sm"><b>{res.rowCount} rows</b> for <b>{res.date}</b>.{res.replacing && <span className="text-warn"> A report already exists for this date and will be replaced.</span>}</p>
          <p className="text-xs text-muted">Optional columns found: {res.optionalFound?.length ? res.optionalFound.join(', ') : 'none'}</p>
          {res.warnings.length > 0 && <div className="rounded-md border border-warn/40 bg-warn/10 p-2 text-sm"><b>Please check:</b><ul className="list-disc ps-5">{res.warnings.map((w: string, i: number) => <li key={i}>{w}</li>)}</ul></div>}
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-xs text-muted">{['User', 'Matched account', 'Assigned', 'First assignment to first response', 'Comment'].map((h) => <th key={h} className="p-1 text-start font-medium">{h}</th>)}</tr></thead>
            <tbody>{res.mapped.map((m: any, i: number) => <tr key={i} className="border-t border-line"><td className="p-1 font-medium">{m.name}</td><td className={`p-1 ${m.matched ? '' : 'text-warn'}`}>{m.matched ? `${m.matched} (${m.department})` : 'Not matched'}</td><td className="p-1">{m.assigned ?? '—'}</td><td className="p-1">{m.response}</td><td className="p-1 text-muted">{m.comment}</td></tr>)}</tbody></table></div>
          <button onClick={() => send('commit')} disabled={busy} className="btn">{busy ? 'Saving…' : `Save ${res.rowCount} rows`}</button>
        </div>)}
    </section>
  );
}
