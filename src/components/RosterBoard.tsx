'use client';
import { useEffect, useState } from 'react';
import { BreakTimer } from './BreakTimer';
import { LiveRefresh } from './LiveRefresh';
import { DEPT_LIST, STATUS_UI, hm, statusFor, type BreakRow, type LiveStatus, type ShiftRow } from '@/lib/roster';

export function RosterBoard({ shifts, breaks }: { shifts: ShiftRow[]; breaks: BreakRow[] }) {
  const [now, setNow] = useState(() => Date.now()); const [dept, setDept] = useState('all');
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);
  const rows = shifts.map((s) => ({ s, st: statusFor(s, breaks, now), br: breaks.find((b) => b.shift_id === s.id) }))
    .filter((r) => dept === 'all' || r.s.department === dept)
    .sort((a, b) => STATUS_UI[a.st].order - STATUS_UI[b.st].order || +new Date(a.s.start_at) - +new Date(b.s.start_at));
  const count = (k: LiveStatus) => rows.filter((r) => r.st === k).length;
  return (
    <section className="space-y-3" aria-label="Live roster">
      <LiveRefresh tables={['shifts', 'break_requests']} every={60000} />
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Department">
        {['all', ...DEPT_LIST].map((d) => <button key={d} role="tab" aria-selected={dept === d} onClick={() => setDept(d)} className={`btn-quiet capitalize ${dept === d ? '!border-brand font-semibold' : ''}`}>{d === 'all' ? 'All departments' : d}</button>)}
      </div>
      <div className="flex flex-wrap gap-3 text-sm">{(Object.keys(STATUS_UI) as LiveStatus[]).map((k) => <span key={k} className="flex items-center gap-2"><i className={`h-2.5 w-2.5 rounded-full ${STATUS_UI[k].dot}`} />{STATUS_UI[k].label}: <b>{count(k)}</b></span>)}</div>
      {!rows.length && <p className="text-muted">No shifts around now{dept !== 'all' ? ` in ${dept}` : ''}.</p>}
      <div className="grid gap-2 md:grid-cols-2">
        {rows.map(({ s, st, br }) => (
          <div key={s.id} className="flex items-center gap-3 rounded-lg border border-line bg-surface p-3">
            <i className={`h-3 w-3 shrink-0 rounded-full ${STATUS_UI[st].dot}`} aria-hidden />
            <div className="min-w-0 flex-1"><div className="truncate font-medium">{s.name}</div>
              <div className="text-xs text-muted capitalize">{s.department}, {s.shift_label}, {hm(s.start_at)} to {hm(s.end_at)}</div></div>
            <div className="text-end text-sm"><div>{STATUS_UI[st].label}</div>{br && <div className="text-xs"><BreakTimer startedAt={br.started_at} minutes={br.minutes} /></div>}</div>
          </div>))}
      </div>
    </section>
  );
}
