'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

const OK = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];

// Uploads go straight from the browser to Supabase Storage (avoids Vercel's 4.5 MB request limit); RLS still applies.
export function DocUploader({ visaId }: { visaId: string }) {
  const router = useRouter(); const ref = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []); if (!files.length) return;
    setBusy(true); setMsg(''); const supabase = createClient(); const errors: string[] = [];
    for (const f of files) {
      if (!OK.includes(f.type)) { errors.push(`${f.name}: unsupported type`); continue; }
      if (f.size > 20 * 1024 * 1024) { errors.push(`${f.name}: larger than 20 MB`); continue; }
      const path = `${visaId}/${crypto.randomUUID()}-${f.name.replace(/[^\w.\-]+/g, '_')}`;
      const up = await supabase.storage.from('visa-docs').upload(path, f, { contentType: f.type });
      if (up.error) { errors.push(`${f.name}: ${up.error.message}`); continue; }
      const ins = await supabase.from('visa_documents').insert({ visa_id: visaId, file_path: path, file_name: f.name, mime: f.type, size: f.size });
      if (ins.error) { await supabase.storage.from('visa-docs').remove([path]); errors.push(`${f.name}: ${ins.error.message}`); }
    }
    setMsg(errors.join(' · ')); setBusy(false); if (ref.current) ref.current.value = ''; router.refresh();
  }
  return (
    <div className="space-y-2">
      <label className="block text-sm">Add documents (images, PDF, Word, Excel; up to 20 MB each)
        <input ref={ref} type="file" multiple disabled={busy} onChange={onChange} className="field mt-1" accept={OK.join(',')} /></label>
      {busy && <p className="text-sm text-muted">Uploading…</p>}
      {msg && <p role="alert" className="text-sm text-bad">{msg}</p>}
    </div>
  );
}

export function DocDelete({ id, path }: { id: string; path: string }) {
  const router = useRouter(); const [busy, setBusy] = useState(false);
  async function del() {
    if (!confirm('Delete this document?')) return;
    setBusy(true); const supabase = createClient();
    const r = await supabase.from('visa_documents').delete().eq('id', id);
    if (!r.error) await supabase.storage.from('visa-docs').remove([path]);
    setBusy(false); router.refresh();
  }
  return <button onClick={del} disabled={busy} className="text-bad underline disabled:opacity-50">Delete</button>;
}
