'use client';
import { useEffect, useState, useTransition } from 'react';
import { clockIn, clockOut } from '@/app/(app)/_shell/actions';
import { clockState, type MyShift } from '@/lib/clock';
import type { AttendanceRow } from '@/lib/roster';
import { hm } from '@/lib/roster';
import { t, type Lang } from '@/lib/i18n';

export function ClockButton({ shifts, attendance, lang }: { shifts: MyShift[]; attendance: AttendanceRow[]; lang: Lang }) {
  const [now, setNow] = useState(() => Date.now()); const [busy, start] = useTransition(); const [err, setErr] = useState<string | null>(null);
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(i); }, []);
  const st = clockState(shifts, attendance, now);
  const run = (fn: () => Promise<string | null>) => start(async () => { setErr(await fn()); });
  const btn = 'rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-50';
  const pill = (cls: string, text: string) => <span className={`hidden rounded-full px-2 py-0.5 text-xs md:inline ${cls}`}>{text}</span>;
  return (
    <div className="flex items-center gap-2" aria-live="polite">
      {st.kind === 'none' && pill('bg-white/10 text-white/70', t(lang, 'clock.no_shift'))}
      {st.kind === 'ended' && pill('bg-white/10 text-white/70', t(lang, 'roster.offline'))}
      {st.kind === 'upcoming' && pill('bg-white/10 text-white/80', t(lang, 'clock.starts', { time: hm(st.shift.start_at) }))}
      {st.kind === 'running_late' && pill('bg-bad text-white', t(lang, 'clock.running_late', { n: st.minutes }))}
      {st.kind === 'in_shift' && <>{pill('bg-ok/90 text-white', t(lang, 'roster.online'))}
        {st.att.punctuality === 'late' && pill('bg-warn text-black', t(lang, 'clock.late_badge', { n: st.att.late_minutes }))}</>}
      {st.kind === 'clocked_out' && pill('bg-white/10 text-white/70', t(lang, 'roster.clocked_out'))}
      {((st.kind === 'upcoming' && st.canClockIn) || st.kind === 'running_late') &&
        <button disabled={busy} onClick={() => run(clockIn)} className={`${btn} ${st.kind === 'running_late' ? 'bg-bad text-white' : 'bg-brand text-brand-fg'}`}>{t(lang, 'clock.in')}</button>}
      {st.kind === 'in_shift' && <button disabled={busy} onClick={() => run(clockOut)} className={`${btn} border border-white/30 text-white hover:bg-white/10`} title={t(lang, 'clock.in_since', { time: hm(st.att.clocked_in_at) })}>{t(lang, 'clock.out')}</button>}
      {err && (/daily sheet/i.test(err)
        ? <a href="/daily-sheet" role="alert" className="max-w-56 text-xs text-amber-200 underline">Submit your daily sheet first →</a>
        : <span role="alert" className="max-w-48 truncate text-xs text-red-300" title={err}>{err}</span>)}
    </div>
  );
}
