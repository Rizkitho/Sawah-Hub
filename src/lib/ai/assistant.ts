import { compare, fmtVal, METRICS, type Metric } from '../performance';
import { normalizeStart, prevStart, isPeriod, isIsoDate, addDays, cairoToday } from '../periods';
import { statusFor } from '../roster';
import { MODEL, type AiClient } from './analyze';

// Read-only, whitelisted tools. DMs are never reachable: messages can only be searched in the three group channels.
export const GROUP_CHANNELS = ['company', 'sales', 'sales_visa'] as const;
const clean = (q: unknown) => String(q ?? '').replace(/[,()%*\\"']/g, ' ').trim().slice(0, 80);
const lim = (n: unknown, d: number, max: number) => Math.min(Math.max(Number(n) || d, 1), max);
const cap = (o: unknown) => { const s = JSON.stringify(o); return s.length > 14000 ? s.slice(0, 14000) + '…[truncated: narrow the question]' : s; };

export const TOOLS = [
  { name: 'get_current_roster', description: 'Who is in shift right now, on break, upcoming or offline (shift ended), grouped by department. Times are Cairo time.', input_schema: { type: 'object', properties: {} } },
  { name: 'get_roster_at', description: 'Who was scheduled and working at a given Cairo local date and time, and on which shift.', input_schema: { type: 'object', properties: { local_datetime: { type: 'string', description: 'YYYY-MM-DDTHH:mm in Cairo time' } }, required: ['local_datetime'] } },
  { name: 'get_break_and_swap_history', description: 'Recent break requests (status, minutes, who approved) and shift swaps.', input_schema: { type: 'object', properties: { days: { type: 'number' } } } },
  { name: 'get_daily_submissions', description: 'Daily agent submissions (chats handled, sales added, notes) between two dates, aggregated per agent.', input_schema: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' } } } },
  { name: 'get_inquiries', description: 'Problems and questions employees sent to team leaders or management, with status and reply counts.', input_schema: { type: 'object', properties: { status: { type: 'string', enum: ['open', 'in_progress', 'resolved'] } } } },
  { name: 'get_respond_metrics', description: 'respond.io SLA metrics for a Day, Week, Month or Year period compared with yesterday, last week, last month or last year. Includes per-agent changes.', input_schema: { type: 'object', properties: { period_type: { type: 'string', enum: ['day', 'week', 'month', 'year'] }, date: { type: 'string', description: 'any date inside the period, YYYY-MM-DD' } }, required: ['period_type', 'date'] } },
  { name: 'get_attendance', description: 'Clock-in records between two Cairo dates: every scheduled shift with who clocked in, when, minutes late, and who did not clock in at all. Also lists active staff who had no shift in the range. Use this for any question about clocking in, lateness, absence or punctuality.', input_schema: { type: 'object', properties: { from: { type: 'string', description: 'YYYY-MM-DD' }, to: { type: 'string', description: 'YYYY-MM-DD' } } } },
  { name: 'get_agent_activity', description: 'Everything about ONE employee between two Cairo dates in a single lookup: shifts with clock-in/out and lateness, breaks, sales daily-sheet totals (leads by status, source, sold, sales value in KWD), daily submissions, respond.io daily report figures, visa cases they created or processed. Use this first for any question about a named person\'s stats, work or day.', input_schema: { type: 'object', properties: { name: { type: 'string', description: 'part of the person\'s name, e.g. Karim' }, from: { type: 'string', description: 'YYYY-MM-DD' }, to: { type: 'string', description: 'YYYY-MM-DD' } }, required: ['name'] } },
  { name: 'get_daily_sheets', description: 'Sales daily sheets between two dates: per agent per day, leads, sold, no reply, follow-ups, incomplete leads, and whether the sheet was submitted.', input_schema: { type: 'object', properties: { from: { type: 'string', description: 'YYYY-MM-DD' }, to: { type: 'string', description: 'YYYY-MM-DD' } } } },
  { name: 'get_sla_notes', description: 'Mentor SLA audit entries: snoozed chats, improperly answered chats and mentor notes.', input_schema: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' } } } },
  { name: 'get_visa_cases', description: 'Client visa cases (Kuwaiti or Saudi nationals) with status and checklist progress.', input_schema: { type: 'object', properties: { status: { type: 'string', enum: ['collecting', 'submitted', 'processing', 'pending_review', 'returned', 'approved'] }, query: { type: 'string' } } } },
  { name: 'get_case_log', description: 'The full activity log of one visa case by its case number (the digits after VC-).', input_schema: { type: 'object', properties: { case_no: { type: 'number' } }, required: ['case_no'] } },
  { name: 'search_services_and_visa_templates', description: 'Search the services directory and the visa templates (each is for Kuwaiti or Saudi nationals).', input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  { name: 'search_group_messages', description: 'Search recent messages in one of the group channels: company, sales or sales_visa. Private direct messages are not available.', input_schema: { type: 'object', properties: { channel: { type: 'string', enum: [...GROUP_CHANNELS] }, query: { type: 'string' }, days: { type: 'number' } }, required: ['channel'] } },
];

const iso = (ms: number) => new Date(ms).toISOString();
async function names(sb: any): Promise<Map<string, any>> {
  const { data } = await sb.from('profiles').select('id,full_name,role,department');
  return new Map((data ?? []).map((p: any) => [p.id, p]));
}
export async function runTool(name: string, input: any, sb: any): Promise<string> {
  const P = await names(sb); const nm = (id: string) => P.get(id)?.full_name ?? 'Unknown';
  switch (name) {
    case 'get_current_roster': {
      const now = Date.now();
      const { data: sh } = await sb.from('shifts').select('id,user_id,department,shift_label,start_at,end_at').lt('start_at', iso(now + 864e5)).gt('end_at', iso(now - 432e5)).order('start_at');
      const { data: br } = await sb.rpc('active_breaks');
      const out: Record<string, any[]> = {};
      for (const s of sh ?? []) (out[s.department] ??= []).push({ name: nm(s.user_id), shift: s.shift_label, start: s.start_at, end: s.end_at, status: statusFor(s, br ?? [], now) });
      return cap({ now: new Date(now).toISOString(), by_department: out });
    }
    case 'get_roster_at': {
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(input.local_datetime))) throw new Error('local_datetime must be YYYY-MM-DDTHH:mm');
      const { data, error } = await sb.rpc('roster_at', { p_local: input.local_datetime }); if (error) throw new Error(error.message);
      return cap(data);
    }
    case 'get_break_and_swap_history': {
      const since = iso(Date.now() - lim(input.days, 7, 90) * 864e5);
      const { data: b } = await sb.from('break_requests').select('requester_id,department,minutes,reason,status,decided_by,created_at,started_at,ended_at').gte('created_at', since).order('created_at', { ascending: false }).limit(60);
      const { data: s } = await sb.from('shift_swaps').select('requester_id,target_id,status,created_at,completed_at,note').gte('created_at', since).order('created_at', { ascending: false }).limit(40);
      return cap({ breaks: (b ?? []).map((x: any) => ({ ...x, requester: nm(x.requester_id), decided_by: x.decided_by ? nm(x.decided_by) : null })), swaps: (s ?? []).map((x: any) => ({ ...x, requester: nm(x.requester_id), target: nm(x.target_id) })) });
    }
    case 'get_daily_submissions': {
      const to = isIsoDate(input.to) ? input.to : cairoToday(), from = isIsoDate(input.from) ? input.from : addDays(to, -6);
      const { data } = await sb.from('daily_submissions').select('user_id,work_date,chats_handled,sales_added,notes').gte('work_date', from).lte('work_date', to).order('work_date', { ascending: false }).limit(400);
      const agg = new Map<string, any>();
      for (const r of data ?? []) { const a = agg.get(r.user_id) ?? { name: nm(r.user_id), department: P.get(r.user_id)?.department, days: 0, chats: 0, sales: 0 }; a.days++; a.chats += r.chats_handled; a.sales += r.sales_added; agg.set(r.user_id, a); }
      return cap({ from, to, per_agent: [...agg.values()], recent_notes: (data ?? []).filter((r: any) => r.notes).slice(0, 15).map((r: any) => ({ who: nm(r.user_id), date: r.work_date, notes: r.notes })) });
    }
    case 'get_inquiries': {
      let q = sb.from('inquiries').select('id,kind,audience,department,subject,body,status,author_id,created_at,updated_at,inquiry_messages(count)').order('updated_at', { ascending: false }).limit(40);
      if (['open', 'in_progress', 'resolved'].includes(input.status)) q = q.eq('status', input.status);
      const { data } = await q; return cap((data ?? []).map((i: any) => ({ ...i, author: nm(i.author_id), replies: i.inquiry_messages?.[0]?.count ?? 0, inquiry_messages: undefined })));
    }
    case 'get_respond_metrics': {
      if (!isPeriod(input.period_type) || !isIsoDate(input.date)) throw new Error('period_type and date (YYYY-MM-DD) are required');
      const start = normalizeStart(input.period_type, input.date), prev = prevStart(input.period_type, start);
      const load = async (s: string) => { const { data: b } = await sb.from('import_batches').select('id').eq('period_type', input.period_type).eq('period_start', s).maybeSingle(); if (!b) return null; const { data } = await sb.from('respond_metrics').select('*').eq('batch_id', b.id); return (data ?? []) as Metric[]; };
      const cur = await load(start); if (!cur) return cap({ error: `No ${input.period_type} report imported for ${start}` });
      const c = compare(cur, (await load(prev)) ?? []);
      const fmt = (v: any) => Object.fromEntries(METRICS.map((m) => [m.label, fmtVal(m.key, v[m.key])]));
      return cap({ period_start: start, compared_with_start: prev, team: Object.fromEntries(METRICS.map((m) => [m.label, { now: fmtVal(m.key, c.team[m.key].cur), before: fmtVal(m.key, c.team[m.key].prev), change_pct: c.team[m.key].delta.pct == null ? null : Math.round(c.team[m.key].delta.pct! * 10) / 10 }])), agents: c.agents.map((a) => ({ name: a.name, team: a.team, now: fmt(a.cur), before: a.prev ? fmt(a.prev) : null })), note: 'For time metrics lower is better.' });
    }
    case 'get_attendance': {
      const to = isIsoDate(input.to) ? input.to : cairoToday(), from = isIsoDate(input.from) ? input.from : addDays(to, -1);
      // Cairo is UTC+2/+3: widen by a day on each side, then keep shifts whose Cairo start date is in range.
      const { data: sh } = await sb.from('shifts').select('id,user_id,department,shift_label,start_at,end_at').gte('start_at', `${addDays(from, -1)}T00:00:00Z`).lt('start_at', `${addDays(to, 1)}T23:59:59Z`).order('start_at').limit(600);
      const day = (t: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(t));
      const shifts = (sh ?? []).filter((x: any) => day(x.start_at) >= from && day(x.start_at) <= to);
      const ids = shifts.map((x: any) => x.id);
      const { data: at } = ids.length ? await sb.from('attendance').select('shift_id,clocked_in_at,clocked_out_at,late_minutes,punctuality').in('shift_id', ids) : { data: [] };
      const byShift = new Map((at ?? []).map((a: any) => [a.shift_id, a])); const now = Date.now();
      const rows = shifts.map((x: any) => { const a: any = byShift.get(x.id); return { name: nm(x.user_id), department: x.department, date: day(x.start_at), shift: x.shift_label, start: x.start_at, end: x.end_at,
        clocked_in: a?.clocked_in_at ?? null, clocked_out: a?.clocked_out_at ?? null, late_minutes: a?.late_minutes ?? null,
        status: a ? a.punctuality : Date.parse(x.start_at) > now ? 'not_started_yet' : 'did_not_clock_in' }; });
      const withShift = new Set(shifts.map((x: any) => x.user_id));
      const { data: act } = await sb.from('profiles').select('id,full_name,department').eq('is_active', true);
      return cap({ from, to, shifts_scheduled: rows.length, did_not_clock_in: rows.filter((r: any) => r.status === 'did_not_clock_in').map((r: any) => `${r.name} (${r.date} ${r.shift})`),
        shifts: rows, active_staff_without_a_shift: (act ?? []).filter((p: any) => !withShift.has(p.id)).map((p: any) => `${p.full_name} (${p.department})`) });
    }
    case 'get_agent_activity': {
      const q = clean(input.name).toLowerCase(); if (!q) throw new Error('name is required');
      const to = isIsoDate(input.to) ? input.to : cairoToday(), from = isIsoDate(input.from) ? input.from : to;
      const people = [...P.values()].filter((p: any) => String(p.full_name ?? '').toLowerCase().includes(q));
      if (!people.length) return cap({ error: `No employee matches "${input.name}"`, employees: [...P.values()].map((p: any) => p.full_name) });
      if (people.length > 1) return cap({ error: 'More than one employee matches; ask which one', matches: people.map((p: any) => `${p.full_name} (${p.role}, ${p.department})`) });
      const me: any = people[0]; const id = me.id;
      const day = (t: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(t));
      const [sh, leads, subs, dcr, cases, br] = await Promise.all([
        sb.from('shifts').select('id,shift_label,start_at,end_at').eq('user_id', id).gte('start_at', `${addDays(from, -1)}T00:00:00Z`).lt('start_at', `${addDays(to, 1)}T23:59:59Z`).order('start_at'),
        sb.from('daily_leads').select('*').eq('agent_id', id).gte('work_date', from).lte('work_date', to).limit(2000),
        sb.from('daily_submissions').select('work_date,chats_handled,sales_added,notes').eq('user_id', id).gte('work_date', from).lte('work_date', to),
        sb.from('daily_conversation_reports').select('*').eq('profile_id', id).gte('report_date', from).lte('report_date', to),
        sb.from('visa_cases').select('case_no,client_name,country,status,created_by,assigned_visa,created_at,submitted_at,appointment_at').or(`created_by.eq.${id},assigned_visa.eq.${id}`).gte('updated_at', `${addDays(from, -1)}T00:00:00Z`).limit(50),
        sb.from('break_requests').select('minutes,reason,status,started_at,ended_at,created_at').eq('requester_id', id).gte('created_at', `${addDays(from, -1)}T00:00:00Z`).lte('created_at', `${addDays(to, 1)}T23:59:59Z`),
      ]);
      const shifts = (sh.data ?? []).filter((x: any) => day(x.start_at) >= from && day(x.start_at) <= to);
      const { data: at } = shifts.length ? await sb.from('attendance').select('shift_id,clocked_in_at,clocked_out_at,late_minutes,punctuality').in('shift_id', shifts.map((x: any) => x.id)) : { data: [] };
      const A = new Map((at ?? []).map((a: any) => [a.shift_id, a])); const now = Date.now();
      const L: any[] = leads.data ?? []; const by = (k: string) => L.reduce((m: any, l: any) => { const v = l[k] ?? 'not set'; m[v] = (m[v] ?? 0) + 1; return m; }, {});
      const sold = L.filter((l) => l.status === 'sold');
      const value = sold.reduce((n, l) => n + (Number(l.sale_amount_kwd) || 0), 0);
      const { data: sheets } = await sb.from('daily_sheets').select('work_date,submitted_at').eq('agent_id', id).gte('work_date', from).lte('work_date', to);
      return cap({ person: `${me.full_name} (${me.role}, ${me.department})`, from, to,
        shifts: shifts.map((x: any) => { const a: any = A.get(x.id); return { date: day(x.start_at), shift: x.shift_label, start: x.start_at, end: x.end_at, clocked_in: a?.clocked_in_at ?? null, clocked_out: a?.clocked_out_at ?? null, late_minutes: a?.late_minutes ?? null, status: a ? a.punctuality : Date.parse(x.start_at) > now ? 'not_started_yet' : 'did_not_clock_in' }; }),
        breaks: br.data ?? [],
        daily_sheet: { leads: L.length, by_status: by('status'), by_source: by('source'), sold: sold.length, sold_quantity: sold.reduce((n, l) => n + (l.sold_qty ?? 0), 0), sales_value_kwd: Math.round(value * 1000) / 1000, conversion_pct: L.length ? Math.round((sold.length / L.length) * 1000) / 10 : null, follow_ups_set: L.filter((l) => l.follow_up_on).length, sheets: sheets ?? [] },
        daily_submissions: subs.data ?? [], respond_daily_report: (dcr.data ?? []).map((r: any) => ({ ...r, id: undefined, profile_id: undefined, uploaded_by: undefined })),
        visa_cases: (cases.data ?? []).map((c: any) => ({ case: `VC-${c.case_no}`, client: c.client_name, country: c.country, status: c.status, role: c.created_by === id ? 'sales agent' : 'visa agent', created: c.created_at, appointment: c.appointment_at })) });
    }
    case 'get_daily_sheets': {
      const to = isIsoDate(input.to) ? input.to : cairoToday(), from = isIsoDate(input.from) ? input.from : addDays(to, -6);
      const { data: leads } = await sb.from('daily_leads').select('agent_id,work_date,status,follow_up_on,missing_reason,guests,sold_qty,country,source').gte('work_date', from).lte('work_date', to).limit(5000);
      const { data: sheets } = await sb.from('daily_sheets').select('agent_id,work_date,submitted_at').gte('work_date', from).lte('work_date', to);
      const sub = new Map((sheets ?? []).map((x: any) => [`${x.agent_id}|${x.work_date}`, x.submitted_at]));
      const agg = new Map<string, any>();
      for (const l of leads ?? []) { const k = `${l.agent_id}|${l.work_date}`; const a = agg.get(k) ?? { agent: nm(l.agent_id), date: l.work_date, leads: 0, sold: 0, not_sold: 0, follow_up: 0, no_reply: 0, no_status_yet: 0, submitted: !!sub.get(k) };
        a.leads++; if (l.status) a[l.status]++; else a.no_status_yet++; agg.set(k, a); }
      return cap({ from, to, per_agent_day: [...agg.values()].sort((a, b) => (a.date < b.date ? 1 : -1)) });
    }
    case 'get_sla_notes': {
      const to = isIsoDate(input.to) ? input.to : cairoToday(), from = isIsoDate(input.from) ? input.from : addDays(to, -29);
      const { data } = await sb.from('sla_audit').select('profile_id,audit_date,snoozed_chats,improper_chats,note').gte('audit_date', from).lte('audit_date', to).order('audit_date', { ascending: false }).limit(100);
      return cap({ from, to, entries: (data ?? []).map((r: any) => ({ ...r, agent: nm(r.profile_id) })) });
    }
    case 'get_visa_cases': {
      let q = sb.from('visa_cases').select('id,case_no,client_name,country,visa_type,status,returned_to,created_by,assigned_visa,created_at,updated_at,visa_case_items(mandatory,sales_done,visa_done)').order('case_no', { ascending: false }).limit(40);
      if (input.status) q = q.eq('status', input.status);
      const s = clean(input.query); if (s) q = q.or(`client_name.ilike.%${s}%,country.ilike.%${s}%,visa_type.ilike.%${s}%`);
      const { data } = await q;
      return cap((data ?? []).map((c: any) => { const m = c.visa_case_items.filter((i: any) => i.mandatory); return { case: `VC-${c.case_no}`, client: c.client_name, country: c.country, type: c.visa_type, status: c.status, returned_to: c.returned_to, sales_agent: nm(c.created_by), visa_agent: c.assigned_visa ? nm(c.assigned_visa) : null, required_collected: `${m.filter((i: any) => i.sales_done).length}/${m.length}`, required_verified: `${m.filter((i: any) => i.visa_done).length}/${m.length}`, updated: c.updated_at }; }));
    }
    case 'get_case_log': {
      const { data: c } = await sb.from('visa_cases').select('id,case_no,client_name,status').eq('case_no', Number(input.case_no)).maybeSingle();
      if (!c) return cap({ error: 'Case not found' });
      const { data } = await sb.from('visa_case_log').select('actor_name,actor_role,action,detail,created_at').eq('case_id', c.id).order('created_at').order('id');
      return cap({ case: `VC-${c.case_no}`, client: c.client_name, status: c.status, log: data });
    }
    case 'search_services_and_visa_templates': {
      const s = clean(input.query); if (!s) throw new Error('query is required');
      const { data: sv } = await sb.from('services').select('title,description,pricing_notes,procedure').or(`title.ilike.%${s}%,description.ilike.%${s}%,pricing_notes.ilike.%${s}%,procedure.ilike.%${s}%`).limit(8);
      const { data: vt } = await sb.from('visa_requirements').select('nationality,country,visa_type,processing_time,photo_specs,processing_notes,checklist').or(`country.ilike.%${s}%,visa_type.ilike.%${s}%,processing_notes.ilike.%${s}%`).limit(8);
      return cap({ services: sv, visa_templates: vt });
    }
    case 'search_group_messages': {
      if (!(GROUP_CHANNELS as readonly string[]).includes(input.channel)) throw new Error('Only the company, sales and sales_visa channels can be searched. Direct messages are private.');
      const { data: ch } = await sb.from('channels').select('id').eq('type', input.channel).maybeSingle(); if (!ch) return cap({ error: 'Channel not found' });
      let q = sb.from('messages').select('sender_id,body,created_at,case_ref,attachments').eq('channel_id', ch.id).gte('created_at', iso(Date.now() - lim(input.days, 7, 60) * 864e5)).order('created_at', { ascending: false }).limit(40);
      const s = clean(input.query); if (s) q = q.ilike('body', `%${s}%`);
      const { data } = await q; return cap((data ?? []).map((m: any) => ({ who: nm(m.sender_id), at: m.created_at, text: m.body, case: m.case_ref, attachments: (m.attachments ?? []).map((a: any) => a.name) })));
    }
    default: throw new Error(`Unknown tool: ${name}`);
  }
}
export const assistantSystem = (today: string) => `You are the private operations assistant for the admin of Sawah, a visa and travel services company whose clients are Kuwaiti and Saudi nationals. Today is ${today} (Cairo time, UTC+2/+3).
You can only read data through the provided tools. You cannot change anything. Private direct messages between employees are off limits and not available to you; if asked about them, say so plainly.
Always use the tools to get facts before answering, using as few lookups as possible (one wide date range beats several narrow ones; for a named person use get_agent_activity); never guess numbers or names. "Yesterday" is ${addDays(today, -1)}. If data is missing or a tool returns nothing, say so. For respond.io time metrics lower is better. Be concise and practical: lead with the answer, then the key numbers or names. Plain text, short lists are fine.`;

// The route has 60 s on Vercel. Lookups stop after BUDGET_MS; every AI call is cut off at the overall DEADLINE_MS so the
// route always answers in time, with what was found so far if the final call is too slow.
export const BUDGET_MS = { value: 28_000 }; export const DEADLINE_MS = { value: 50_000 };
const timeout = <T,>(p: Promise<T>, ms: number) => new Promise<T>((ok, no) => { const t = setTimeout(() => no(Object.assign(new Error('AI call timed out'), { timedOut: true })), Math.max(ms, 1)); p.then((v) => { clearTimeout(t); ok(v); }, (e) => { clearTimeout(t); no(e); }); });
/** Finds the one active employee the question names (full name or first name), and the dates it asks about. */
export function namedPerson(question: string, people: { full_name: string }[], today: string): { name: string; from: string; to: string } | null {
  const q = ` ${question.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
  const has = (w: string) => w.length >= 3 && q.includes(` ${w.toLowerCase()} `);
  let hits = people.filter((p) => has(p.full_name));
  if (!hits.length) hits = people.filter((p) => has(p.full_name.split(/\s+/)[0] ?? ''));
  if (hits.length !== 1) return null;
  const y = addDays(today, -1);
  const d = /\byesterday\b|أمس|امس/.test(q) ? [y, y] : /\btoday\b|اليوم/.test(q) ? [today, today] : /this month|الشهر/.test(q) ? [today.slice(0, 8) + '01', today]
    : /last month/.test(q) ? [addDays(today.slice(0, 8) + '01', -1).slice(0, 8) + '01', addDays(today.slice(0, 8) + '01', -1)] : /\bweek\b|أسبوع|اسبوع/.test(q) ? [addDays(today, -6), today] : [addDays(today, -6), today];
  return { name: hits[0].full_name, from: d[0], to: d[1] };
}

/** Plain-text summary of get_agent_activity output, used when the AI cannot answer in time. */
export function activitySummary(json: string): string {
  let a: any; try { a = JSON.parse(json); } catch { return ''; }
  if (!a?.person) return '';
  const t = (x: string | null) => (x ? new Date(x).toLocaleTimeString('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' }) : '—');
  const ds = a.daily_sheet ?? {}; const lines = [`${a.person}, ${a.from === a.to ? a.from : `${a.from} to ${a.to}`}`];
  lines.push(a.shifts?.length ? `Shifts: ${a.shifts.map((x: any) => `${x.date} ${x.shift ?? ''} in ${t(x.clocked_in)}, out ${t(x.clocked_out)}${x.late_minutes ? `, ${x.late_minutes} min late` : ''} (${String(x.status ?? '').replace(/_/g, ' ')})`).join('; ')}` : 'Shifts: none scheduled');
  if (a.breaks?.length) lines.push(`Breaks: ${a.breaks.length} (${a.breaks.reduce((n: number, b: any) => n + (b.minutes ?? 0), 0)} min requested)`);
  lines.push(`Daily sheet: ${ds.leads ?? 0} leads, ${ds.sold ?? 0} sold${ds.sales_value_kwd ? ` worth ${Number(ds.sales_value_kwd).toFixed(3)} KWD` : ''}${ds.conversion_pct != null ? `, ${ds.conversion_pct}% conversion` : ''}, ${ds.follow_ups_set ?? 0} follow-ups set`);
  if (ds.by_status && Object.keys(ds.by_status).length) lines.push(`By status: ${Object.entries(ds.by_status).map(([k, v]) => `${k.replace(/_/g, ' ')} ${v}`).join(', ')}`);
  if (a.daily_submissions?.length) lines.push(`Daily submissions: ${a.daily_submissions.map((x: any) => `${x.work_date}: ${x.chats_handled} chats, ${x.sales_added} sales`).join('; ')}`);
  if (a.respond_daily_report?.length) lines.push(`respond.io report: ${a.respond_daily_report.map((x: any) => `${x.report_date}: ${x.conversations_assigned ?? '—'} assigned${x.conversations_closed != null ? `, ${x.conversations_closed} closed` : ''}`).join('; ')}`);
  if (a.visa_cases?.length) lines.push(`Visa cases: ${a.visa_cases.length}`);
  return lines.map((l, k) => (k ? `- ${l}` : l)).join('\n');
}

export async function runAssistant(client: AiClient, sb: any, history: { role: 'user' | 'assistant'; content: string }[], today: string, opts: { fastThinking?: boolean } = {}) {
  const msgs: any[] = history.map((m) => ({ role: m.role, content: m.content })); const used: string[] = []; const t0 = Date.now();
  // A question about one named person: look their day up now, so the AI only has to write the answer.
  let pre = ''; const lastQ = [...history].reverse().find((m) => m.role === 'user')?.content ?? '';
  try {
    const { data: ppl } = await sb.from('profiles').select('full_name').eq('is_active', true);
    const who = namedPerson(lastQ, (ppl ?? []) as { full_name: string }[], today);
    if (who) {
      pre = await runTool('get_agent_activity', who, sb); used.push('get_agent_activity');
      const k = msgs.length - 1 - [...msgs].reverse().findIndex((m) => m.role === 'user');
      msgs[k] = { role: 'user', content: `${lastQ}\n\n[The Hub already looked this up: get_agent_activity(${JSON.stringify(who)}) returned:\n${pre}\nAnswer from this. Use another tool only if the question needs something it does not cover.]` };
    }
  } catch (e) { console.log('assistant prefetch failed', String((e as any)?.message ?? e).slice(0, 120)); }
  const direct = () => { const sum = pre ? activitySummary(pre) : ''; return sum ? `The AI is slow right now, so here are the figures straight from the Hub:\n${sum}` : ''; };
  const late = () => direct() || `That question needed more time than allowed.${used.length ? ` I looked at: ${[...new Set(used)].join(', ')}.` : ''} Try a narrower question, for example one person and one day.`;
  for (let i = 0; i < 5; i++) {
    const last = i === 4 || Date.now() - t0 > BUDGET_MS.value;
    let res: any;
    try {
      res = await timeout(client.messages.create({ model: MODEL, max_tokens: 1800, ...(opts.fastThinking ? { fast_thinking: true } : {}), system: assistantSystem(today) + (last ? '\nNo more lookups are possible now: answer from the data you already have, and say what you could not check.' : ''), tools: TOOLS, ...(last ? { tool_choice: { type: 'none' } } : {}), messages: msgs }), DEADLINE_MS.value - (Date.now() - t0));
    } catch (e: any) { if (e?.timedOut) return { answer: late(), tools: used }; if (direct()) { console.log('assistant ai failed, answered from data', String(e?.status ?? ''), String(e?.message ?? '').slice(0, 120)); return { answer: direct(), tools: used }; } throw e; }
    console.log('assistant round', i, 'ms', Date.now() - t0, res.stop_reason);
    if (res.stop_reason !== 'tool_use') return { answer: (res.content as any[]).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim() || 'I have no answer for that.', tools: used };
    msgs.push({ role: 'assistant', content: res.content });
    const calls = (res.content as any[]).filter((b) => b.type === 'tool_use'); used.push(...calls.map((b) => b.name));
    const outs = await Promise.all(calls.map(async (b) => { try { return await runTool(b.name, b.input ?? {}, sb); } catch (e: any) { return `Error: ${e.message}`; } }));
    msgs.push({ role: 'user', content: calls.map((b, k) => ({ type: 'tool_result', tool_use_id: b.id, content: outs[k] })) });
  }
  return { answer: late(), tools: used };
}
