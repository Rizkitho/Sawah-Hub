'use client';
import { useTransition } from 'react';
import { setLang } from '@/app/(app)/_shell/actions';
import { t, type Lang } from '@/lib/i18n';

// A full reload, not router.refresh(): text already swapped to Arabic on the page must be re-rendered from scratch.
export function LangToggle({ lang }: { lang: Lang }) {
  const [busy, start] = useTransition();
  const next = lang === 'ar' ? 'en' : 'ar';
  return (
    <button disabled={busy} onClick={() => start(async () => { await setLang(next); window.location.reload(); })} aria-label={t(lang, 'shell.language_label')}
      className="rounded-md px-2.5 py-1.5 text-sm font-medium text-white hover:bg-white/10" lang={next}>{t(lang, 'shell.language')}</button>
  );
}
