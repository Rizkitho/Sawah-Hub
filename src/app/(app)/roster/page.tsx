import Link from 'next/link';
import { requireProfile } from '@/lib/auth';
import { DEPT_LIST, canManageShifts, hm, type AttendanceRow, type BreakRow, type ShiftRow } from '@/lib/roster';
import { getLang } from '@/lib/lang';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { cairoToday } from '@/lib/periods';
import { DemoNotice } from '@/components/DemoNotice';
import { RosterBoard } from '@/components/RosterBoard';

export default async function RosterPage({ searchParams }: { searchParams: Promise<{ date?: string; time?: string }> }) {
  const p = await requireProfile();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: the roster needs your Supabase connection." />;
  const sp = await searchParams; const sb = await createClient(); const now = Date.now();
  const lang = await getLang();
  const [{ data: shifts }, { data: ppl }, { data: ab }, { data: att }] = await Promise.all([
    sb.from('shifts').select('id,user_id,department,shift_label,start_at,end_at').lt('start_at', new Date(now + 864e5).toISOString()).gt('end_at', new Date(now - 432e5).toISOString()).order('start_at'),
    sb.from('profiles').select('id,full_name'), sb.rpc('active_breaks'), sb.rpc('live_attendance')]);
  const name = new Map((ppl ?? []).map((x: any) => [x.id, x.full_name as string]));
  const rows: ShiftRow[] = (shifts ?? []).map((s: any) => ({ ...s, name: name.get(s.user_id) ?? 'Unknown' }));
  const okAt = sp.date && sp.time && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) && /^\d{2}:\d{2}$/.test(sp.time);
  const hist: any[] | null = okAt ? (await sb.rpc('roster_at', { p_local: `${sp.date}T${sp.time}` })).data ?? [] : null;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Roster</h1>
        {canManageShifts(p.role) && <Link href="/roster/manage" className="btn">Manage shifts</Link>}</div>
      <RosterBoard shifts={rows} breaks={(ab ?? []) as BreakRow[]} attendance={(att ?? []) as AttendanceRow[]} lang={lang} />
      <section className="space-y-3 rounded-lg border border-line bg-surface p-4">
        <h2 className="font-semibold">Who worked at a given time?</h2>
        <form className="flex flex-wrap items-end gap-3">
          <label className="text-sm">Date<input type="date" name="date" defaultValue={sp.date ?? cairoToday()} required className="field mt-1" /></label>
          <label className="text-sm">Time (Cairo)<input type="time" name="time" defaultValue={sp.time ?? '12:00'} required className="field mt-1" /></label>
          <button className="btn">Look up</button>
        </form>
        {hist && (hist.length ? (
          <div className="space-y-3">{DEPT_LIST.filter((d) => hist.some((h) => h.department === d)).map((d) => (
            <div key={d}><h3 className="text-sm font-medium capitalize text-muted">{d}</h3>
              <ul className="divide-y divide-line text-sm">{hist.filter((h) => h.department === d).map((h) => (
                <li key={h.shift_id} className="flex flex-wrap gap-x-4 py-1.5"><b className="min-w-40">{h.full_name}</b><span>{h.shift_label}, {hm(h.start_at)} to {hm(h.end_at)}</span>
                  {h.was_on_break && <span className="text-warn">On break at that time</span>}{h.original_name && h.original_name !== h.full_name && <span className="text-muted">Swapped in for {h.original_name}</span>}</li>))}</ul></div>))}</div>
        ) : <p className="text-sm text-muted">No one was scheduled at that time.</p>)}
      </section>
    </div>
  );
}
