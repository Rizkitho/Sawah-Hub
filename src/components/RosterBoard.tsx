'use client';
import { useEffect, useState } from 'react';
import { BreakTimer } from './BreakTimer';
import { LiveRefresh } from './LiveRefresh';
import { DEPT_LIST, STATUS_UI, hm, minutesLate, statusFor, type AttendanceRow, type BreakRow, type LiveStatus, type ShiftRow } from '@/lib/roster';
import { t, tk, type Lang } from '@/lib/i18n';

export function RosterBoard({ shifts, breaks, attendance, lang = 'en' }: { shifts: ShiftRow[]; breaks: BreakRow[]; attendance?: AttendanceRow[]; lang?: Lang }) {
  const [now, setNow] = useState(() => Date.now()); const [dept, setDept] = useState('all');
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);
  const rows = shifts.map((s) => ({ s, st: statusFor(s, breaks, now, attendance), br: breaks.find((b) => b.shift_id === s.id), a: attendance?.find((x) => x.shift_id === s.id) }))
    .filter((r) => dept === 'all' || r.s.department === dept)
    .sort((a, b) => STATUS_UI[a.st].order - STATUS_UI[b.st].order || +new Date(a.s.start_at) - +new Date(b.s.start_at));
  const count = (k: LiveStatus) => rows.filter((r) => r.st === k).length;
  return (
    <section className="space-y-3" aria-label="Live roster">
      <LiveRefresh tables={['shifts', 'break_requests', 'attendance']} every={60000} />
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Department">
        {['all', ...DEPT_LIST].map((d) => <button key={d} role="tab" aria-selected={dept === d} onClick={() => setDept(d)} className={`btn-quiet ${dept === d ? '!border-brand font-semibold' : ''}`}>{tk(lang, `dept.${d}`)}</button>)}
      </div>
      <div className="flex flex-wrap gap-3 text-sm">{(Object.keys(STATUS_UI) as LiveStatus[]).filter((k) => attendance || (k !== 'late' && k !== 'clocked_out')).map((k) => <span key={k} className="flex items-center gap-2"><i className={`h-2.5 w-2.5 rounded-full ${STATUS_UI[k].dot}`} />{tk(lang, STATUS_UI[k].key)}: <b>{count(k)}</b></span>)}</div>
      {!rows.length && <p className="text-muted">No shifts around now.</p>}
      <div className="grid gap-2 md:grid-cols-2">
        {rows.map(({ s, st, br, a }) => (
          <div key={s.id} className={`flex items-center gap-3 rounded-lg border bg-surface p-3 ${st === 'late' ? 'border-bad/50' : 'border-line'}`}>
            <i className={`h-3 w-3 shrink-0 rounded-full ${STATUS_UI[st].dot}`} aria-hidden />
            <div className="min-w-0 flex-1"><div className="truncate font-medium">{s.name}</div>
              <div className="text-xs text-muted">{tk(lang, `dept.${s.department}`)}, {s.shift_label}, {hm(s.start_at)} – {hm(s.end_at)}</div></div>
            <div className="text-end text-sm">
              <div className={st === 'late' ? 'font-medium text-bad' : ''}>{st === 'late' ? t(lang, 'roster.late_min', { n: minutesLate(s, now) }) : tk(lang, STATUS_UI[st].key)}</div>
              {a?.punctuality === 'late' && st !== 'offline' && <span className="rounded border border-warn/50 px-1.5 text-xs text-warn">{t(lang, 'clock.late_badge', { n: a.late_minutes })}</span>}
              {br && <div className="text-xs"><BreakTimer startedAt={br.started_at} minutes={br.minutes} /></div>}</div>
          </div>))}
      </div>
    </section>
  );
}
