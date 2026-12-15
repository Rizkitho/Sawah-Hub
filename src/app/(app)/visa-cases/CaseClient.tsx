'use client';
import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { setItemValue, tickItem } from './actions';

export function Tick({ caseId, itemId, side, checked, disabled, label }: { caseId: string; itemId: string; side: 'sales' | 'visa'; checked: boolean; disabled: boolean; label: string }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [err, setErr] = useState('');
  return (
    <span>
      <input type="checkbox" checked={checked} disabled={disabled || pending} aria-label={label} className="mt-1"
        onChange={(e) => { const v = e.target.checked; start(async () => { setErr((await tickItem(caseId, itemId, side, v)) ?? ''); router.refresh(); }); }} />
      {err && <span role="alert" className="ms-2 text-xs text-bad">{err}</span>}
    </span>
  );
}

export function InfoValue({ caseId, itemId, value, disabled }: { caseId: string; itemId: string; value: string; disabled: boolean }) {
  const router = useRouter(); const [err, setErr] = useState('');
  return (
    <div>
      <input defaultValue={value} disabled={disabled} placeholder="Enter the client detail" className="field" aria-label="Client detail"
        onBlur={async (e) => { if (e.target.value === value) return; setErr((await setItemValue(caseId, itemId, e.target.value)) ?? ''); router.refresh(); }} />
      {err && <p role="alert" className="mt-1 text-xs text-bad">{err}</p>}
    </div>
  );
}

const OK = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
export function CaseUploader({ caseId, itemId }: { caseId: string; itemId: string }) {
  const router = useRouter(); const ref = useRef<HTMLInputElement>(null); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []); if (!files.length) return;
    setBusy(true); setMsg(''); const sb = createClient(); const errs: string[] = [];
    for (const f of files) {
      if (!OK.includes(f.type)) { errs.push(`${f.name}: unsupported type`); continue; }
      if (f.size > 20 * 1024 * 1024) { errs.push(`${f.name}: larger than 20 MB`); continue; }
      const path = `${caseId}/${crypto.randomUUID()}-${f.name.replace(/[^\w.\-]+/g, '_')}`;
      const up = await sb.storage.from('case-files').upload(path, f, { contentType: f.type });
      if (up.error) { errs.push(`${f.name}: ${up.error.message}`); continue; }
      const r = await sb.rpc('register_case_file', { p_case: caseId, p_item: itemId, p_path: path, p_name: f.name, p_mime: f.type, p_size: f.size });
      if (r.error) { await sb.storage.from('case-files').remove([path]); errs.push(`${f.name}: ${r.error.message}`); }
    }
    setMsg(errs.join(' · ')); setBusy(false); if (ref.current) ref.current.value = ''; router.refresh();
  }
  return (
    <div>
      <input ref={ref} type="file" multiple disabled={busy} onChange={onChange} accept={OK.join(',')} className="field text-xs" aria-label="Attach files" />
      {busy && <p className="mt-1 text-xs text-muted">Uploading…</p>}{msg && <p role="alert" className="mt-1 text-xs text-bad">{msg}</p>}
    </div>
  );
}
