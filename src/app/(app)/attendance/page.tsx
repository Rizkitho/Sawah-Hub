import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { addDays, cairoToday } from '@/lib/periods';
import { zonedToUtc } from '@/lib/tz';
import { getLang } from '@/lib/lang';
import { t, tk } from '@/lib/i18n';
import { DEPT_LIST, hm, punctualityFor, statusFor, type AttendanceRow } from '@/lib/roster';
import { DemoNotice } from '@/components/DemoNotice';
import { LiveRefresh } from '@/components/LiveRefresh';

// Attendance & punctuality. Admin, management, operations and HR see every department; team leaders and the
// Visa supervisor see their own department; everyone else sees their own shifts (row-level security enforces the same).
export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ date?: string; dept?: string }> }) {
  const p = await requireProfile();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: attendance needs your Supabase connection." />;
  const sp = await searchParams; const lang = await getLang(); const sb = await createClient(); const now = Date.now();
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : cairoToday();
  const all = ['admin', 'management', 'operations', 'hr'].includes(p.role);
  const leadDept = p.role === 'visa_manager' ? 'visa' : p.role === 'team_leader' ? p.department : null;
  const dept = all ? (DEPT_LIST as readonly string[]).includes(sp.dept ?? '') ? sp.dept! : 'all' : leadDept ?? p.department;
  let q = sb.from('shifts').select('id,user_id,department,shift_label,start_at,end_at').gte('start_at', zonedToUtc(date, 0)).lt('start_at', zonedToUtc(addDays(date, 1), 0)).order('start_at');
  if (dept !== 'all') q = q.eq('department', dept);
  if (!all && !leadDept) q = q.eq('user_id', p.id);
  const [{ data: shifts }, { data: ppl }] = await Promise.all([q, sb.from('profiles').select('id,full_name')]);
  const ids = (shifts ?? []).map((s: any) => s.id);
  const att = (ids.length ? (await sb.from('attendance').select('shift_id,user_id,clocked_in_at,clocked_out_at,late_minutes,punctuality').in('shift_id', ids)).data ?? [] : []) as AttendanceRow[];
  const name = new Map((ppl ?? []).map((x: any) => [x.id, x.full_name as string]));
  const rows = (shifts ?? []).map((s: any) => ({ s, a: att.find((x) => x.shift_id === s.id), pu: punctualityFor(s, att, now), live: statusFor(s, [], now, att) }));
  const n = (k: string) => rows.filter((r) => r.pu.p === k).length;
  const badge = (k: string, late: number) => k === 'on_time' ? <span className="text-ok">{t(lang, 'att.on_time')}</span> : k === 'late' ? <span className="text-warn">{t(lang, 'att.late', { n: late })}</span>
    : k === 'not_clocked_in' ? <span className="text-bad">{t(lang, 'att.not_clocked_in')}</span> : <span className="text-muted">{t(lang, 'att.upcoming')}</span>;
  return (
    <div className="space-y-5">
      <LiveRefresh tables={['attendance', 'shifts']} every={60000} />
      <h1 className="text-2xl font-semibold">{t(lang, 'att.title')}</h1>
      <form className="flex flex-wrap items-end gap-3">
        <label className="text-sm">{t(lang, 'att.date')}<input type="date" name="date" defaultValue={date} className="field mt-1" /></label>
        {all && <label className="text-sm">{t(lang, 'dept.all')}<select name="dept" defaultValue={dept} className="field mt-1">
          <option value="all">{t(lang, 'dept.all')}</option>{DEPT_LIST.map((d) => <option key={d} value={d}>{tk(lang, `dept.${d}`)}</option>)}</select></label>}
        <button className="btn">{t(lang, 'att.show')}</button>
      </form>
      <p className="text-sm">{t(lang, 'att.summary', { on: n('on_time'), late: n('late'), none: n('not_clocked_in'), online: rows.filter((r) => r.live === 'online' || r.live === 'break').length })}</p>
      {!rows.length ? <p className="text-muted">No shifts scheduled on this day.</p> : (
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full text-sm">
            <thead className="text-start text-xs text-muted"><tr className="border-b border-line">
              {['att.name', 'att.shift', 'att.scheduled', 'att.in', 'att.out', 'att.status', 'att.now'].map((k) => <th key={k} className="p-2 text-start font-medium">{tk(lang, k)}</th>)}</tr></thead>
            <tbody>{rows.map(({ s, a, pu, live }) => (
              <tr key={s.id} className="border-b border-line last:border-0">
                <td className="p-2 font-medium">{name.get(s.user_id) ?? 'Unknown'}<div className="text-xs font-normal text-muted">{tk(lang, `dept.${s.department}`)}</div></td>
                <td className="p-2">{s.shift_label}</td><td className="p-2 whitespace-nowrap">{hm(s.start_at)} – {hm(s.end_at)}</td>
                <td className="p-2">{a ? hm(a.clocked_in_at) : '—'}</td><td className="p-2">{a?.clocked_out_at ? hm(a.clocked_out_at) : '—'}</td>
                <td className="p-2">{badge(pu.p, pu.late)}</td>
                <td className="p-2 text-xs">{live === 'late' ? <span className="text-bad">{t(lang, 'roster.late_min', { n: pu.late })}</span> : tk(lang, `roster.${live}`)}</td>
              </tr>))}</tbody>
          </table>
        </div>)}
    </div>
  );
}
