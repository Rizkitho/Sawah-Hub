import 'server-only';
import { addDays } from './periods';
import { buildReport, rangeUtc, type Range, type ReportInput } from './reports';
import { readSla } from './visa-alerts';
import type { createClient } from './supabase/server';

type SB = Awaited<ReturnType<typeof createClient>>;
// Loads everything one report needs with the admin's own client (row-level security still applies).
export async function loadReport(sb: SB, range: Range, opts: { dept?: string; agent?: string; now?: number }) {
  const { start, end } = rangeUtc(range); const now = opts.now ?? Date.now();
  const caseCols = 'id,case_no,client_name,country,visa_type,status,returned_to,created_by,submitted_by,assigned_visa,booked_by,client_notified_by,created_at,submitted_at,claimed_at,booked_at,appointment_at,appointment_ref,client_notified_at,travel_from';
  const [people, shifts, activity, log, conv, sla, settings, openCases] = await Promise.all([
    sb.from('profiles').select('id,full_name,department,role,respond_agent_name').order('full_name'),
    sb.from('shifts').select('id,user_id,department,shift_label,start_at,end_at').gte('start_at', start).lt('start_at', end).limit(20000),
    sb.from('respond_activity').select('activity_date,user_name,profile_id,first_activity_at,last_activity_at').gte('activity_date', range.from).lte('activity_date', range.to).limit(20000),
    sb.from('visa_case_log').select('case_id,actor_id,actor_name,actor_role,action,detail,created_at').gte('created_at', start).lt('created_at', end).order('created_at').limit(50000),
    sb.from('daily_conversation_reports').select('report_date,user_name,profile_id,conversations_assigned,avg_first_assign_first_response_s,comment').gte('report_date', range.from).lte('report_date', range.to).limit(20000),
    sb.from('sla_audit').select('profile_id,audit_date,snoozed_chats,improper_chats,note').gte('audit_date', range.from).lte('audit_date', addDays(range.to, 0)).limit(20000),
    sb.from('app_settings').select('key,value').in('key', ['visa_sla', 'late_grace_minutes']),
    sb.from('visa_cases').select(caseCols).not('status', 'in', '(approved,client_notified,collecting)').limit(5000),
  ]);
  const shiftIds = (shifts.data ?? []).map((s: any) => s.id);
  const att: any[] = [];
  for (let i = 0; i < shiftIds.length; i += 300) att.push(...((await sb.from('attendance').select('shift_id,user_id,clocked_in_at,clocked_out_at,late_minutes,punctuality').in('shift_id', shiftIds.slice(i, i + 300))).data ?? []));
  // cases touched in the range plus every open case (for "red/amber now")
  const ids = [...new Set((log.data ?? []).map((l: any) => l.case_id))];
  const touched: any[] = [];
  for (let i = 0; i < ids.length; i += 300) touched.push(...((await sb.from('visa_cases').select(caseCols).in('id', ids.slice(i, i + 300))).data ?? []));
  const created = (await sb.from('visa_cases').select(caseCols).gte('created_at', start).lt('created_at', end).limit(5000)).data ?? [];
  const cases = new Map<string, any>(); [...touched, ...created, ...(openCases.data ?? [])].forEach((c) => cases.set(c.id, c));
  const set = new Map((settings.data ?? []).map((s: any) => [s.key, s.value]));
  const grace = Number(set.get('late_grace_minutes')); 
  const input: ReportInput = {
    range, now, people: (people.data ?? []) as any, shifts: (shifts.data ?? []) as any, attendance: att, activity: (activity.data ?? []) as any,
    cases: [...cases.values()], log: (log.data ?? []) as any, conv: (conv.data ?? []) as any, sla: (sla.data ?? []) as any,
    dept: opts.dept, agent: opts.agent, graceMinutes: Number.isFinite(grace) ? grace : 5, visaSla: readSla(set.get('visa_sla')),
  };
  return { report: buildReport(input), people: input.people };
}
