'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function ImportClient({ required, optional }: { required: string[]; optional: string[] }) {
  const router = useRouter(); const [file, setFile] = useState<File | null>(null); const [type, setType] = useState('day'); const [date, setDate] = useState('');
  const [res, setRes] = useState<any>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function send(mode: 'preview' | 'commit') {
    if (!file || !date) { setErr('Choose a file and a date first.'); return; }
    setBusy(true); setErr(''); if (mode === 'preview') setRes(null);
    const fd = new FormData(); fd.set('file', file); fd.set('mode', mode); fd.set('period_type', type); fd.set('period_date', date);
    try {
      const r = await fetch('/api/performance/import', { method: 'POST', body: fd }); const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error ?? 'Import failed.'); setRes(j.missing ? j : null); }
      else if (mode === 'preview') setRes(j); else router.push(`/performance?type=${type}&date=${j.start}`);
    } catch { setErr('Could not reach the server.'); }
    setBusy(false);
  }
  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-lg border border-line bg-surface p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm">Report period<select value={type} onChange={(e) => { setType(e.target.value); setRes(null); }} className="field mt-1"><option value="day">Day</option><option value="week">Week</option><option value="month">Month</option><option value="year">Year</option></select></label>
          <label className="text-sm">A date in that period<input type="date" value={date} onChange={(e) => { setDate(e.target.value); setRes(null); }} className="field mt-1" /></label>
          <label className="text-sm">File (.xlsx or .csv, up to 4 MB)<input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setRes(null); }} className="field mt-1" /></label></div>
        <p className="text-xs text-muted">Importing the same period again replaces the earlier import, so nothing is counted twice. Weeks start on Monday.</p>
        <button onClick={() => send('preview')} disabled={busy} className="btn">{busy ? 'Reading…' : 'Check file'}</button>
        {err && <p role="alert" className="text-sm text-bad">{err}</p>}
      </section>
      {res?.missing?.length > 0 && <div role="alert" className="rounded-lg border border-bad/40 bg-bad/10 p-3 text-sm"><b>These required columns are missing:</b><ul className="list-disc ps-5">{res.missing.map((m: string) => <li key={m}>{m}</li>)}</ul></div>}
      {res?.ok && (
        <section className="space-y-3 rounded-lg border border-line bg-surface p-4">
          <p className="text-sm"><b>{res.rowCount} agents</b> found for the {type} starting <b>{res.start}</b>. {res.mapped.filter((m: any) => !m.matched).length > 0 ? `${res.mapped.filter((m: any) => !m.matched).length} are not matched to an account yet (set the respond.io name on Users & roles; they will still be stored).` : 'Everyone is matched to an account.'}</p>
          {res.extra.length > 0 && <p className="text-xs text-muted">Ignored extra columns: {res.extra.join(', ')}</p>}
          {res.warnings.length > 0 && <div className="rounded-md border border-warn/40 bg-warn/10 p-2 text-sm"><b>Please check:</b><ul className="list-disc ps-5">{res.warnings.map((w: string, i: number) => <li key={i}>{w}</li>)}</ul></div>}
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-xs text-muted"><th className="p-1 text-start">respond.io user</th><th className="p-1 text-start">Team</th><th className="p-1 text-start">Matched account</th><th className="p-1 text-start">Closed / assigned</th><th className="p-1 text-start">Avg response</th><th className="p-1 text-start">Avg resolution</th></tr></thead>
            <tbody>{res.mapped.map((m: any, i: number) => <tr key={i} className="border-t border-line"><td className="p-1 font-medium">{m.name}</td><td className="p-1">{m.team}</td><td className={`p-1 ${m.matched ? '' : 'text-warn'}`}>{m.matched ?? 'Not matched'}</td><td className="p-1">{m.closed ?? '—'} / {m.assigned ?? '—'}</td><td className="p-1">{m.response}</td><td className="p-1">{m.resolution}</td></tr>)}</tbody></table></div>
          <button onClick={() => send('commit')} disabled={busy} className="btn">{busy ? 'Importing…' : `Import ${res.rowCount} rows`}</button>
        </section>)}
      <section className="rounded-lg border border-line bg-surface p-4 text-sm"><h2 className="mb-1 font-semibold">Expected columns (exact names)</h2>
        <p className="text-muted">{required.join(', ')}.</p><p className="mt-2 text-muted"><b>Optional mentor columns:</b> {optional.join(', ')}. When present they are saved as SLA audit entries dated the start of the period.</p>
        <p className="mt-2 text-muted">Durations can be 00:01:35, 01:35, 1m 35s, 1h 5m, or Excel time cells. They are stored as seconds.</p></section>
    </div>
  );
}
