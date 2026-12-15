import { requireProfile } from '@/lib/auth';
import { fmt } from '@/lib/cases';
import { dayLabel, hm } from '@/lib/roster';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';
import { BreakTimer } from '@/components/BreakTimer';
import { DemoNotice } from '@/components/DemoNotice';
import { Flash } from '@/components/Flash';
import { LiveRefresh } from '@/components/LiveRefresh';
import { cancelBreak, cancelSwap, decideBreak, endBreak, leaderSwap, requestBreak, requestSwap, respondSwap, setSwapSetting } from './actions';

const SW: Record<string, string> = { pending: 'Waiting for colleague', awaiting_leader: 'Waiting for team leader sign-off', completed: 'Completed', declined: 'Declined', rejected: 'Rejected by team leader', cancelled: 'Cancelled' };
const BR: Record<string, string> = { pending: 'Waiting for approval', approved: 'On break', denied: 'Denied', cancelled: 'Cancelled', ended: 'Ended' };

export default async function BreaksSwaps({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const p = await requireProfile();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: breaks and swaps need your Supabase connection." />;
  const sp = await searchParams; const sb = await createClient(); const now = new Date(); const nowIso = now.toISOString(); const isAdmin = p.role === 'admin', isLeader = p.role === 'team_leader';
  const [{ data: ppl }, { data: nowShifts }, { data: myBreaks }, { data: pending }, { data: swaps }, { data: upcoming }, { data: setting }, { data: audit }, { data: ab }] = await Promise.all([
    sb.from('profiles').select('id,full_name,department,role'),
    sb.from('shifts').select('id,user_id,department').lte('start_at', nowIso).gt('end_at', nowIso),
    sb.from('break_requests').select('*').eq('requester_id', p.id).order('created_at', { ascending: false }).limit(8),
    sb.from('break_requests').select('*').eq('status', 'pending').order('created_at'),
    sb.from('shift_swaps').select('*').order('created_at', { ascending: false }).limit(40),
    sb.from('shifts').select('id,user_id,department,shift_label,start_at,end_at').gt('start_at', nowIso).lt('start_at', new Date(+now + 30 * 864e5).toISOString()).order('start_at'),
    sb.from('app_settings').select('value').eq('key', 'swap_requires_leader').maybeSingle(),
    isAdmin ? sb.from('audit_log').select('id,action,details,created_at').like('action', 'shift_swap%').order('created_at', { ascending: false }).limit(15) : Promise.resolve({ data: [] as any[] }),
    sb.rpc('active_breaks')]);
  const P = new Map<string, any>((ppl ?? []).map((x: any) => [x.id, x])); const nm = (id: string) => P.get(id)?.full_name ?? 'Unknown';
  const myNow = (nowShifts ?? []).find((s: any) => s.user_id === p.id); const meOnShift = Boolean(myNow);
  const active = (myBreaks ?? []).find((b: any) => b.status === 'approved' && !b.ended_at); const mine = (myBreaks ?? []).find((b: any) => b.status === 'pending');
  const approvers = (nowShifts ?? []).filter((s: any) => myNow && s.department === myNow.department).map((s: any) => P.get(s.user_id)).filter((x: any) => x?.role === 'team_leader');
  const canDecide = isAdmin || (isLeader && meOnShift);
  const queue = (pending ?? []).filter((b: any) => b.requester_id !== p.id);
  const onBreakNow = (ab ?? []).filter((b: any) => isAdmin || (isLeader && P.get(b.user_id)?.department === p.department) || ['management', 'operations', 'hr'].includes(p.role));
  const shiftIds = [...new Set((swaps ?? []).flatMap((x: any) => [x.requester_shift_id, x.target_shift_id]))];
  const { data: swapShifts } = shiftIds.length ? await sb.from('shifts').select('id,department,shift_label,start_at,end_at').in('id', shiftIds) : { data: [] as any[] };
  const SH = new Map<string, any>((swapShifts ?? []).map((x: any) => [x.id, x])); const lab = (id: string) => { const s = SH.get(id); return s ? `${dayLabel(s.start_at)} ${s.shift_label} ${hm(s.start_at)}-${hm(s.end_at)}` : 'shift'; };
  const myUp = (upcoming ?? []).filter((s: any) => s.user_id === p.id); const myDepts = new Set(myUp.map((s: any) => s.department));
  const others = (upcoming ?? []).filter((s: any) => s.user_id !== p.id && myDepts.has(s.department) && P.get(s.user_id)?.role !== undefined);
  const incoming = (swaps ?? []).filter((x: any) => x.target_id === p.id && x.status === 'pending');
  const signoff = (swaps ?? []).filter((x: any) => x.status === 'awaiting_leader' && x.requester_id !== p.id && x.target_id !== p.id);
  const requireLeader = setting?.value === true;
  const swapRow = (x: any, extra?: React.ReactNode) => (
    <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm"><span className="min-w-60 flex-1"><b>{nm(x.requester_id)}</b> ({lab(x.requester_shift_id)}) with <b>{nm(x.target_id)}</b> ({lab(x.target_shift_id)}){x.note && <span className="text-muted">: {x.note}</span>}</span>
      <span className="rounded border border-line px-2 py-0.5 text-xs">{SW[x.status]}</span>{extra}</li>);
  const idf = (id: string) => <input type="hidden" name="id" value={id} />;
  return (
    <div className="max-w-4xl space-y-6">
      <LiveRefresh tables={['break_requests', 'shift_swaps', 'shifts']} every={60000} />
      <h1 className="text-2xl font-semibold">Breaks and swaps</h1><Flash ok={sp.ok} error={sp.error} />

      <section className="space-y-3 rounded-lg border border-line bg-surface p-4"><h2 className="font-semibold">My break</h2>
        {active ? (<div className="flex flex-wrap items-center gap-4"><span className="rounded bg-warn/20 px-2 py-1 text-sm font-medium">On break for {active.minutes} min</span><BreakTimer startedAt={active.started_at} minutes={active.minutes} />
          <form action={endBreak}>{idf(active.id)}<button className="btn">End break</button></form></div>)
        : mine ? (<div className="space-y-2 text-sm"><p>Your {mine.minutes}-minute break request is <b>waiting for approval</b>.</p>
          <p className="text-muted">{approvers.length ? `Team leader${approvers.length > 1 ? 's' : ''} in shift for your department: ${approvers.map((a: any) => a.full_name).join(', ')}.` : 'No team leader is in shift for your department right now. An admin can approve it.'}</p>
          <form action={cancelBreak}>{idf(mine.id)}<button className="btn-quiet">Cancel request</button></form></div>)
        : meOnShift ? (<form action={requestBreak} className="flex flex-wrap items-end gap-3">
          <label className="text-sm">Duration<select name="minutes" defaultValue="15" className="field mt-1 !w-auto">{[5, 10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} minutes</option>)}</select></label>
          <label className="min-w-60 flex-1 text-sm">Reason<input name="reason" placeholder="e.g. Lunch, prayer, personal" className="field mt-1" /></label><button className="btn">Request break</button>
          <p className="basis-full text-xs text-muted">{approvers.length ? `It goes to ${approvers.map((a: any) => a.full_name).join(', ')} (team leader in shift).` : 'No team leader is in shift for your department right now. An admin can approve it.'}</p></form>)
        : <p className="text-sm text-muted">You can request a break only while you are in shift.</p>}
        {(myBreaks ?? []).length > 0 && <ul className="divide-y divide-line text-sm">{(myBreaks ?? []).map((b: any) => <li key={b.id} className="flex flex-wrap gap-3 py-1.5"><span className="min-w-36">{fmt(b.created_at)}</span><span>{b.minutes} min{b.reason ? `, ${b.reason}` : ''}</span><span className="text-muted">{BR[b.status]}{b.decision_note ? `: ${b.decision_note}` : ''}</span></li>)}</ul>}
      </section>

      {(isLeader || isAdmin || ['management', 'operations', 'hr'].includes(p.role)) && (
        <section className="space-y-3 rounded-lg border border-line bg-surface p-4"><h2 className="font-semibold">Break approvals</h2>
          {isLeader && !meOnShift && <p className="rounded-md border border-warn/40 bg-warn/10 p-2 text-sm">You can approve breaks only while you are in shift.</p>}
          {!queue.length && <p className="text-sm text-muted">No break requests waiting.</p>}
          {queue.map((b: any) => (<form key={b.id} action={decideBreak} className="flex flex-wrap items-center gap-3 border-t border-line pt-3 first:border-0 first:pt-0">{idf(b.id)}
            <span className="min-w-48 flex-1 text-sm"><b>{nm(b.requester_id)}</b> <span className="text-muted capitalize">({b.department})</span>, {b.minutes} min{b.reason ? `, ${b.reason}` : ''}<br /><span className="text-xs text-muted">Requested {fmt(b.created_at)}</span></span>
            {canDecide ? (<><input name="note" placeholder="Note (optional)" className="field !w-48" /><button name="decision" value="approve" className="btn">Approve</button><button name="decision" value="deny" className="btn-quiet">Deny</button></>) : <span className="text-xs text-muted">View only</span>}</form>))}
          {onBreakNow.length > 0 && <div className="border-t border-line pt-3 text-sm"><b>On break now:</b> {onBreakNow.map((b: any) => <span key={b.user_id} className="me-3">{nm(b.user_id)} <BreakTimer startedAt={b.started_at} minutes={b.minutes} /></span>)}</div>}
        </section>)}

      <section className="space-y-3 rounded-lg border border-line bg-surface p-4"><h2 className="font-semibold">Shift swaps</h2>
        <p className="text-sm text-muted">{requireLeader ? 'After your colleague accepts, a team leader must sign off before the roster changes.' : 'When your colleague accepts, the roster changes immediately.'}</p>
        {myUp.length && others.length ? (<form action={requestSwap} className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">My shift<select name="mine" required className="field mt-1" defaultValue="">{<option value="" disabled>Choose</option>}{myUp.map((s: any) => <option key={s.id} value={s.id}>{dayLabel(s.start_at)} {s.shift_label} {hm(s.start_at)}-{hm(s.end_at)} ({s.department})</option>)}</select></label>
          <label className="text-sm">Swap with (same department)<select name="theirs" required className="field mt-1" defaultValue=""><option value="" disabled>Choose a colleague&apos;s shift</option>{others.map((s: any) => <option key={s.id} value={s.id}>{nm(s.user_id)}: {dayLabel(s.start_at)} {s.shift_label} {hm(s.start_at)}-{hm(s.end_at)}</option>)}</select></label>
          <label className="text-sm sm:col-span-2">Note<input name="note" placeholder="Optional message" className="field mt-1" /></label><div><button className="btn">Request swap</button></div></form>)
        : <p className="text-sm text-muted">You need an upcoming shift, and a colleague with an upcoming shift in the same department, to request a swap.</p>}
        {incoming.length > 0 && <div><h3 className="mb-1 text-sm font-medium">Waiting for your answer</h3><ul className="divide-y divide-line">{incoming.map((x: any) => swapRow(x, <form action={respondSwap} className="flex gap-2">{idf(x.id)}<button name="decision" value="accept" className="btn">Accept</button><button name="decision" value="decline" className="btn-quiet">Decline</button></form>))}</ul></div>}
        {signoff.length > 0 && (isAdmin || isLeader) && <div><h3 className="mb-1 text-sm font-medium">Waiting for team leader sign-off</h3><ul className="divide-y divide-line">{signoff.map((x: any) => swapRow(x, <form action={leaderSwap} className="flex gap-2">{idf(x.id)}<button name="decision" value="approve" className="btn">Approve</button><button name="decision" value="reject" className="btn-quiet">Reject</button></form>))}</ul></div>}
        {(swaps ?? []).length > 0 && <div><h3 className="mb-1 text-sm font-medium">Recent swaps</h3><ul className="divide-y divide-line">{(swaps ?? []).slice(0, 12).map((x: any) => swapRow(x, x.requester_id === p.id && ['pending', 'awaiting_leader'].includes(x.status) ? <form action={cancelSwap}>{idf(x.id)}<button className="btn-quiet">Cancel</button></form> : null))}</ul></div>}
      </section>

      {isAdmin && (<section className="space-y-3 rounded-lg border border-line bg-surface p-4"><h2 className="font-semibold">Swap settings and audit log</h2>
        <form action={setSwapSetting} className="flex flex-wrap items-center gap-3"><label className="flex items-center gap-2 text-sm"><input type="checkbox" name="on" defaultChecked={requireLeader} /> Require team leader sign-off before a swap changes the roster</label><button className="btn-quiet">Save</button></form>
        <div className="overflow-x-auto"><table className="w-full text-sm"><tbody>{(audit ?? []).map((a: any) => <tr key={a.id} className="border-t border-line"><td className="whitespace-nowrap p-2">{fmt(a.created_at)}</td><td className="p-2">{a.action.replaceAll('_', ' ')}</td><td className="p-2 text-muted">{a.details?.a_user ? <>{nm(a.details.a_user)} and {nm(a.details.b_user)}</> : a.details?.to ? <>to {nm(a.details.to)}</> : ''}</td></tr>)}{!audit?.length && <tr><td className="p-2 text-muted">No swap activity yet.</td></tr>}</tbody></table></div></section>)}
    </div>
  );
}
