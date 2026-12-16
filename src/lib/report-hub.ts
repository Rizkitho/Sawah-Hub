import { dayTotals } from './daily-sheet';

/** Everything the Hub itself knows about one person for one day, to set beside the respond.io report. */
export type HubDay = { leads: number; sold: number; noReply: number; valueKwd: number; conversion: number; sheetSubmitted: boolean | null; followUps: number;
  clockIn: string | null; clockOut: string | null; lateMinutes: number | null; shiftLabel: string | null; gap: number | null };
export type FullReportRow = { user_name: string; profile_id: string | null; team?: string | null; conversations_assigned: number | null; conversations_closed?: number | null; unique_contacts_closed?: number | null;
  messages_sent?: number | null; comment: string | null; avg_first_response_s?: number | null; avg_first_assign_first_response_s: number | null; avg_response_s?: number | null; avg_resolution_s?: number | null;
  avg_first_assign_close_s?: number | null; avg_last_assign_close_s?: number | null; max_resolution_s?: number | null; max_first_assign_close_s?: number | null; max_last_assign_close_s?: number | null };

/** The respond.io columns in the order respond.io exports them. */
export const REPORT_COLUMNS: { key: keyof FullReportRow; label: string; kind: 'text' | 'count' | 'duration' }[] = [
  { key: 'team', label: 'Team', kind: 'text' }, { key: 'conversations_assigned', label: 'Conversations Assigned', kind: 'count' },
  { key: 'conversations_closed', label: 'Conversations Closed', kind: 'count' }, { key: 'unique_contacts_closed', label: 'Unique Contacts Closed', kind: 'count' },
  { key: 'messages_sent', label: 'Messages Sent', kind: 'count' }, { key: 'comment', label: 'Comments', kind: 'text' },
  { key: 'avg_first_response_s', label: 'Average First Response', kind: 'duration' }, { key: 'avg_first_assign_first_response_s', label: 'Average First Assignment to First Response', kind: 'duration' },
  { key: 'avg_response_s', label: 'Average Response', kind: 'duration' }, { key: 'avg_resolution_s', label: 'Average Resolution', kind: 'duration' },
  { key: 'avg_first_assign_close_s', label: 'Average First Assignment to Close', kind: 'duration' }, { key: 'avg_last_assign_close_s', label: 'Average Last Assignment to Close', kind: 'duration' },
  { key: 'max_resolution_s', label: 'Max Resolution', kind: 'duration' }, { key: 'max_first_assign_close_s', label: 'Max First Assignment to Close', kind: 'duration' },
  { key: 'max_last_assign_close_s', label: 'Max Last Assignment to Close', kind: 'duration' }];
export const REPORT_SELECT = 'user_name,profile_id,' + REPORT_COLUMNS.map((c) => c.key).join(',');

type Lead = { agent_id: string; status: string | null; sale_amount_kwd?: number | string | null; follow_up_on?: string | null };
type Shift = { id: string; user_id: string; shift_label: string | null; start_at: string };
type Att = { shift_id: string; user_id: string; clocked_in_at: string | null; clocked_out_at: string | null; late_minutes: number | null };

export function hubByPerson(ids: string[], leads: Lead[], sheets: { agent_id: string; submitted_at: string | null }[], shifts: Shift[], att: Att[], assigned: Map<string, number | null>): Map<string, HubDay> {
  const out = new Map<string, HubDay>();
  for (const id of ids) {
    const mine = leads.filter((l) => l.agent_id === id); const t = dayTotals(mine as any); const sheet = sheets.find((s) => s.agent_id === id);
    const sh = shifts.filter((s) => s.user_id === id).sort((a, b) => a.start_at.localeCompare(b.start_at)); const a = att.filter((x) => x.user_id === id && sh.some((s) => s.id === x.shift_id));
    const ins = a.map((x) => x.clocked_in_at).filter(Boolean).sort() as string[]; const outs = a.map((x) => x.clocked_out_at).filter(Boolean).sort() as string[];
    const late = a.reduce((n, x) => n + (x.late_minutes ?? 0), 0); const asg = assigned.get(id) ?? null;
    out.set(id, { leads: t.total, sold: t.sold, noReply: t.noReply, valueKwd: t.value, conversion: t.conversion, sheetSubmitted: sheet ? Boolean(sheet.submitted_at) : mine.length ? false : null,
      followUps: mine.filter((l) => l.follow_up_on).length, clockIn: ins[0] ?? null, clockOut: outs.at(-1) ?? null, lateMinutes: a.length ? late : null,
      shiftLabel: sh.map((s) => s.shift_label).filter(Boolean).join(' + ') || null, gap: asg == null ? null : asg - t.total });
  }
  return out;
}

/** Loads one day's report and the Hub's own figures for every matched person. `sb` is a signed-in Supabase client (RLS applies). */
export async function loadReportDay(sb: any, date: string, zonedToUtc: (d: string, h: number) => string, nextDay: string) {
  const { data: rep } = await sb.from('daily_conversation_reports').select(REPORT_SELECT).eq('report_date', date).order('user_name');
  const rows = (rep ?? []) as FullReportRow[]; const ids = [...new Set(rows.map((r) => r.profile_id).filter(Boolean))] as string[];
  const none = { data: [] as any[] };
  const [{ data: ppl }, leads, sheets, shifts] = await Promise.all([sb.from('profiles').select('id,full_name,department'),
    ids.length ? sb.from('daily_leads').select('agent_id,status,sale_amount_kwd,follow_up_on').eq('work_date', date).in('agent_id', ids) : none,
    ids.length ? sb.from('daily_sheets').select('agent_id,submitted_at').eq('work_date', date).in('agent_id', ids) : none,
    ids.length ? sb.from('shifts').select('id,user_id,shift_label,start_at').in('user_id', ids).gte('start_at', zonedToUtc(date, 0)).lt('start_at', zonedToUtc(nextDay, 0)) : none]);
  const sIds = (shifts.data ?? []).map((s: any) => s.id);
  const att = sIds.length ? (await sb.from('attendance').select('shift_id,user_id,clocked_in_at,clocked_out_at,late_minutes').in('shift_id', sIds)).data ?? [] : [];
  const hub = hubByPerson(ids, leads.data ?? [], sheets.data ?? [], shifts.data ?? [], att, new Map(rows.filter((r) => r.profile_id).map((r) => [r.profile_id as string, r.conversations_assigned])));
  const P = new Map(((ppl ?? []) as { id: string; full_name: string; department: string }[]).map((p) => [p.id, p]));
  return { rows, hub, people: P };
}
