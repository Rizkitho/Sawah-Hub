'use client';
import { useState } from 'react';
import { Languages } from 'lucide-react';
import { Markdown } from './Markdown';
import { t, type Lang } from '@/lib/i18n';

// One click: explain this item in Egyptian Arabic (cached on the server, so repeat clicks are free).
export function TranslateButton({ type, id, lang = 'en', compact }: { type: 'visa_template' | 'visa_case' | 'service' | 'message'; id: string; lang?: Lang; compact?: boolean }) {
  const [state, setState] = useState<{ busy?: boolean; text?: string; error?: string; open?: boolean }>({});
  async function go() {
    if (state.text) return setState((s) => ({ ...s, open: !s.open }));
    setState({ busy: true });
    try {
      const r = await fetch('/api/ai/translate-egyptian', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type, id }) });
      const j = await r.json().catch(() => ({}));
      setState(r.ok ? { text: j.text, open: true } : { error: j.error ?? 'Translation failed.' });
    } catch { setState({ error: 'Network error. Try again.' }); }
  }
  return (
    <div className={compact ? 'inline-block' : 'w-full'}>
      <button type="button" onClick={go} disabled={state.busy} aria-expanded={!!state.open} className="btn-quiet inline-flex items-center gap-1.5 text-sm" lang="ar">
        <Languages size={15} aria-hidden />{state.busy ? '…' : t(lang, 'case.translate')}</button>
      {state.error && <p role="alert" className="mt-1 text-xs text-bad">{state.error}</p>}
      {state.open && state.text && <div dir="rtl" lang="ar" className="mt-2 rounded-md border border-brand/40 bg-brand/5 p-3 text-start text-sm leading-7"><Markdown>{state.text}</Markdown></div>}
    </div>
  );
}
