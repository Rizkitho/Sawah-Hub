'use client';
import { useState } from 'react';
import { zip } from 'fflate';

export type DocFile = { url: string; name: string };
const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);

// Builds the .zip in the browser (files can be large; the server would hit its response size limit).
export function DownloadDocs({ files, folder, details }: { files: DocFile[]; folder: string; details: string }) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  if (!files.length) return <p className="text-xs text-muted">No files uploaded yet.</p>;
  async function all() {
    setBusy(true); setErr('');
    try {
      const entries: Record<string, Uint8Array> = { [`${safe(folder)}/Client details.txt`]: new TextEncoder().encode(details) };
      const used = new Set<string>();
      await Promise.all(files.map(async (f) => {
        const r = await fetch(f.url); if (!r.ok) throw new Error(`Could not fetch ${f.name}`);
        let n = safe(f.name); while (used.has(n)) n = n.replace(/(\.[^.]*)?$/, ' (2)$1'); used.add(n);
        entries[`${safe(folder)}/${n}`] = new Uint8Array(await r.arrayBuffer());
      }));
      const data: Uint8Array = await new Promise((ok, no) => zip(entries, { level: 0 }, (e, d) => (e ? no(e) : ok(d))));
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data as BlobPart], { type: 'application/zip' })); a.download = `${safe(folder)}.zip`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e: any) { setErr(e?.message ?? 'Download failed. Try again.'); } finally { setBusy(false); }
  }
  return (
    <div className="space-y-1">
      <button type="button" onClick={all} disabled={busy} className="btn">{busy ? 'Preparing download…' : `Download all documents (${files.length} file${files.length === 1 ? '' : 's'}, .zip)`}</button>
      {err && <p role="alert" className="text-xs text-bad">{err}</p>}
    </div>
  );
}
