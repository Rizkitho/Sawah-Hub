import { delta, type Delta } from './performance';

export type ReportRow = { user_name: string; profile_id: string | null; conversations_assigned: number | null; avg_first_assign_first_response_s: number | null; comment: string | null };
export type Person = { id: string; full_name: string; department: string };
export type Sub = { user_id: string; chats_handled: number; sales_added: number; notes: string };
export type Flag = 'match' | 'fewer' | 'more' | 'no_submission';
export const TOLERANCE = 0.1;   // within 10% of assigned counts as matching

export type AgentRow = { key: string; name: string; inReport: boolean; assigned: number | null; handled: number | null; diff: number | null; coverage: number | null; flag: Flag | 'not_in_report'; sales: number | null; firstResponse: number | null; responseDelta: Delta; comment: string | null; notes: string };
export type DailyComparison = {
  team: { assigned: number; handled: number; diff: number; coverage: number | null; sales: number; salesPer100: number | null; firstResponse: number | null; prevAssigned: number | null; prevFirstResponse: number | null; assignedDelta: Delta; responseDelta: Delta; inReport: number; submitted: number; missing: string[] };
  agents: AgentRow[];
  others: { name: string; matchedTo: string | null; department: string | null; assigned: number | null; firstResponse: number | null; comment: string | null }[];
};
export function flagFor(assigned: number | null, handled: number | null): Flag {
  if (handled == null) return 'no_submission';
  if (!assigned) return handled > 0 ? 'more' : 'match';
  const r = (handled - assigned) / assigned;
  return Math.abs(r) <= TOLERANCE ? 'match' : r < 0 ? 'fewer' : 'more';
}
// Compares the admin's report with the department's daily submissions for the same day (default: sales team)
export function compareDaily(report: ReportRow[], subs: Sub[], people: Person[], prev: ReportRow[] = [], dept = 'sales'): DailyComparison {
  const P = new Map(people.map((p) => [p.id, p])); const inDept = (id: string | null) => !!id && P.get(id)?.department === dept;
  const subBy = new Map(subs.filter((s) => inDept(s.user_id)).map((s) => [s.user_id, s]));
  const prevBy = new Map(prev.filter((r) => r.profile_id).map((r) => [r.profile_id as string, r]));
  const agents: AgentRow[] = []; const others: DailyComparison['others'] = []; const seen = new Set<string>();
  for (const r of report) {
    if (inDept(r.profile_id)) {
      const id = r.profile_id as string; seen.add(id); const s = subBy.get(id); const handled = s ? s.chats_handled : null;
      agents.push({ key: id, name: P.get(id)!.full_name, inReport: true, assigned: r.conversations_assigned, handled, diff: handled == null || r.conversations_assigned == null ? null : handled - r.conversations_assigned,
        coverage: handled != null && r.conversations_assigned ? handled / r.conversations_assigned : null, flag: flagFor(r.conversations_assigned, handled), sales: s ? s.sales_added : null,
        firstResponse: r.avg_first_assign_first_response_s, responseDelta: delta(r.avg_first_assign_first_response_s, prevBy.get(id)?.avg_first_assign_first_response_s ?? null, 'down'), comment: r.comment, notes: s?.notes ?? '' });
    } else others.push({ name: r.user_name, matchedTo: r.profile_id ? P.get(r.profile_id)?.full_name ?? null : null, department: r.profile_id ? P.get(r.profile_id)?.department ?? null : null, assigned: r.conversations_assigned, firstResponse: r.avg_first_assign_first_response_s, comment: r.comment });
  }
  for (const [id, s] of subBy) if (!seen.has(id)) agents.push({ key: id, name: P.get(id)!.full_name, inReport: false, assigned: null, handled: s.chats_handled, diff: null, coverage: null, flag: 'not_in_report', sales: s.sales_added, firstResponse: null, responseDelta: delta(null, null, 'down'), comment: null, notes: s.notes });
  agents.sort((a, b) => (b.assigned ?? -1) - (a.assigned ?? -1) || a.name.localeCompare(b.name));
  const rep = agents.filter((a) => a.inReport); const assigned = rep.reduce((t, a) => t + (a.assigned ?? 0), 0);
  const handled = agents.reduce((t, a) => t + (a.handled ?? 0), 0), sales = agents.reduce((t, a) => t + (a.sales ?? 0), 0);
  let w = 0, tw = 0; for (const a of rep) if (a.firstResponse != null) { const wt = Math.max(a.assigned ?? 0, 1); w += wt; tw += a.firstResponse * wt; }
  const firstResponse = w ? tw / w : null;
  const prevDept = prev.filter((r) => inDept(r.profile_id)); const prevAssigned = prevDept.length ? prevDept.reduce((t, r) => t + (r.conversations_assigned ?? 0), 0) : null;
  let pw = 0, ptw = 0; for (const r of prevDept) if (r.avg_first_assign_first_response_s != null) { const wt = Math.max(r.conversations_assigned ?? 0, 1); pw += wt; ptw += r.avg_first_assign_first_response_s * wt; }
  const prevFirstResponse = pw ? ptw / pw : null;
  return { team: { assigned, handled, diff: handled - assigned, coverage: assigned ? handled / assigned : null, sales, salesPer100: assigned ? (sales / assigned) * 100 : null, firstResponse, prevAssigned, prevFirstResponse,
      assignedDelta: delta(prevAssigned == null ? null : assigned, prevAssigned, 'neutral'), responseDelta: delta(firstResponse, prevFirstResponse, 'down'), inReport: rep.length, submitted: subBy.size,
      missing: agents.filter((a) => a.flag === 'no_submission').map((a) => a.name) }, agents, others };
}
