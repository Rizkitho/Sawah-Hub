import type { CaseAlert } from '@/lib/visa-alerts';
import { tk, type Lang } from '@/lib/i18n';

export const alertBorder = (a: CaseAlert) => (a.level === 'red' ? 'border-bad bg-bad/5' : a.level === 'amber' ? 'border-warn bg-warn/5' : 'border-line');
export function CaseAlertBadges({ a, lang, full }: { a: CaseAlert; lang: Lang; full?: boolean }) {
  const cls = a.level === 'red' ? 'border-bad/60 text-bad' : 'border-warn/60 text-warn';
  return (
    <>
      {a.badge && <span className="rounded bg-brand px-2 py-0.5 text-xs font-semibold text-brand-fg">{tk(lang, `badge.${a.badge}`)}</span>}
      {(full ? a.reasons : a.reasons.slice(0, 1)).map((r) => <span key={r.key} className={`rounded border px-2 py-0.5 text-xs ${cls}`}>{tk(lang, `alert.${r.key}`, { hours: r.hours ?? '', days: r.days ?? '' })}</span>)}
    </>
  );
}
