import { redirect } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { DEPT_LIST, canManageShifts, dayLabel, hm } from '@/lib/roster';
import { cairoToday } from '@/lib/periods';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { ConfirmForm } from '@/components/ConfirmForm';
import { DemoNotice } from '@/components/DemoNotice';
import { Flash } from '@/components/Flash';
import { createShift, deleteShift } from './actions';

export default async function ManageShifts({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const p = await requireProfile(); if (!canManageShifts(p.role)) redirect('/roster');
  if (!hasSupabase()) return <DemoNotice text="Demo mode: shift management needs your Supabase connection." />;
  const sp = await searchParams; const sb = await createClient();
  const [{ data: ppl }, { data: shifts }] = await Promise.all([
    sb.from('profiles').select('id,full_name,department').eq('is_active', true).order('full_name'),
    sb.from('shifts').select('id,user_id,department,shift_label,shift_date,start_at,end_at').gt('end_at', new Date().toISOString()).order('start_at').limit(200)]);
  const name = new Map((ppl ?? []).map((x: any) => [x.id, x.full_name as string]));
  const depts = p.role === 'team_leader' ? [p.department] : [...DEPT_LIST];
  return (
    <div className="max-w-4xl space-y-5">
      <h1 className="text-2xl font-semibold">Manage shifts</h1><Flash ok={sp.ok} error={sp.error} />
      <form action={createShift} className="grid gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-3">
        <h2 className="font-medium sm:col-span-2 lg:col-span-3">Add shifts {p.role === 'team_leader' && <span className="text-sm font-normal text-muted">(your department only)</span>}</h2>
        <label className="text-sm">Person<select name="user" required className="field mt-1" defaultValue=""><option value="" disabled>Choose</option>{(ppl ?? []).map((x: any) => <option key={x.id} value={x.id}>{x.full_name} ({x.department})</option>)}</select></label>
        <label className="text-sm">Department<select name="department" className="field mt-1 capitalize" defaultValue={depts[0]}>{depts.map((d) => <option key={d}>{d}</option>)}</select></label>
        <label className="text-sm">Shift label<input name="label" list="labels" required placeholder="e.g. Morning" className="field mt-1" /><datalist id="labels">{['Morning', 'Afternoon', 'Evening', 'Night'].map((l) => <option key={l} value={l} />)}</datalist></label>
        <label className="text-sm">Date<input type="date" name="date" defaultValue={cairoToday()} required className="field mt-1" /></label>
        <label className="text-sm">Start (Cairo)<input type="time" name="start" defaultValue="09:00" required className="field mt-1" /></label>
        <label className="text-sm">End (Cairo)<input type="time" name="end" defaultValue="17:00" required className="field mt-1" /></label>
        <label className="text-sm">Repeat for days<input type="number" name="repeat" min={1} max={31} defaultValue={1} className="field mt-1" /></label>
        <p className="self-end text-xs text-muted sm:col-span-2">An end time at or before the start means the shift finishes the next day (overnight).</p>
        <div><button className="btn">Create shift(s)</button></div>
      </form>
      <section className="space-y-2"><h2 className="font-medium">Upcoming and current shifts</h2>
        {!shifts?.length && <p className="text-muted">No shifts scheduled.</p>}
        <div className="overflow-x-auto rounded-lg border border-line bg-surface"><table className="w-full text-sm"><tbody>
          {(shifts ?? []).map((s: any) => (<tr key={s.id} className="border-b border-line last:border-0">
            <td className="p-2 whitespace-nowrap">{dayLabel(s.start_at)}</td><td className="p-2 font-medium">{name.get(s.user_id)}</td><td className="p-2 capitalize">{s.department}</td>
            <td className="p-2">{s.shift_label}, {hm(s.start_at)} to {hm(s.end_at)}</td>
            <td className="p-2 text-end"><ConfirmForm action={deleteShift} message="Delete this shift?"><input type="hidden" name="id" value={s.id} /><button className="text-bad underline">Delete</button></ConfirmForm></td></tr>))}
        </tbody></table></div></section>
    </div>
  );
}
