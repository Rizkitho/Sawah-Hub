'use client';
import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { setLang } from '@/app/(app)/_shell/actions';
import { t, type Lang } from '@/lib/i18n';

export function LangToggle({ lang }: { lang: Lang }) {
  const [busy, start] = useTransition(); const router = useRouter();
  const next = lang === 'ar' ? 'en' : 'ar';
  return (
    <button disabled={busy} onClick={() => start(async () => { await setLang(next); router.refresh(); })} aria-label={t(lang, 'shell.language_label')}
      className="rounded-md px-2.5 py-1.5 text-sm font-medium text-white hover:bg-white/10" lang={next}>{t(lang, 'shell.language')}</button>
  );
}
