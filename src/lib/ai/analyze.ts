import { KEY_METRICS, METRICS, type Comparison } from '../performance';
import { PREV_LABEL, type PeriodType } from '../periods';

export type AiClient = { messages: { create: (p: any) => Promise<any> } };
export const MODEL = 'claude-sonnet-4-6';
export type Evaluation = {
  summary: string;
  top_performers: { name: string; why: string }[];
  needs_attention: { name: string; issues: string[]; follow_up: string }[];
  team_trends: string[];
  immediate_actions: string[];
};
const r1 = (n: number | null) => (n == null ? null : Math.round(n * 100) / 100);
const pct = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10);

// Numbers are computed by our code first; Claude only interprets this compact snapshot (lower is better for every time metric).
export function buildSnapshot(cmp: Comparison, ctx: { periodType: PeriodType; start: string; prevStart: string | null; sla?: Record<string, { snoozed: number; improper: number }> }) {
  const pick = (v: Record<string, number | null>) => Object.fromEntries(METRICS.map((m) => [m.key, r1(v[m.key])]));
  return {
    period: { type: ctx.periodType, start: ctx.start, compared_with: ctx.prevStart ? `${PREV_LABEL[ctx.periodType]} (${ctx.prevStart})` : 'no earlier period imported' },
    units: 'all *_s fields are seconds; closed_ratio is 0-1; for every time metric LOWER is better',
    team: Object.fromEntries(METRICS.map((m) => [m.key, { now: r1(cmp.team[m.key].cur), before: r1(cmp.team[m.key].prev), change_pct: pct(cmp.team[m.key].delta.pct) }])),
    agents: cmp.agents.map((a) => ({
      name: a.name, team: a.team, matched_to_account: a.mapped, now: pick(a.cur), before: a.prev ? pick(a.prev) : null,
      change_pct: Object.fromEntries(KEY_METRICS.map((k) => [k, pct(a.deltas[k].pct)])),
      sla_audit: ctx.sla?.[a.key] ?? null,
    })),
  };
}
const SYSTEM = `You are a customer-support performance coach for a visa and travel services company. You receive a JSON snapshot of respond.io metrics for one period compared with the previous period.
Rules: use only the numbers provided, never invent data; lower is better for every time metric (a drop in response or resolution time is an improvement); judge closed-to-assigned ratio as higher is better; consider volume before blaming an agent; mention SLA audit counts (snoozed or improperly answered chats) when present; if there is no earlier period, say that trends cannot be judged. Be specific, fair and practical. Write plain sentences without markdown.
Reply with ONLY a JSON object of this exact shape:
{"summary": string, "top_performers": [{"name": string, "why": string}], "needs_attention": [{"name": string, "issues": [string], "follow_up": string}], "team_trends": [string], "immediate_actions": [string]}`;

const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
export function parseEvaluation(text: string): Evaluation {
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('The AI reply was not valid JSON');
  const j = JSON.parse(text.slice(a, b + 1));
  return {
    summary: str(j.summary),
    top_performers: arr(j.top_performers).map((x) => ({ name: str(x?.name), why: str(x?.why) })).filter((x) => x.name),
    needs_attention: arr(j.needs_attention).map((x) => ({ name: str(x?.name), issues: arr(x?.issues).map(str).filter(Boolean), follow_up: str(x?.follow_up) })).filter((x) => x.name),
    team_trends: arr(j.team_trends).map(str).filter(Boolean),
    immediate_actions: arr(j.immediate_actions).map(str).filter(Boolean),
  };
}
export async function analyzeSnapshot(client: AiClient, snapshot: unknown): Promise<Evaluation> {
  const res = await client.messages.create({ model: MODEL, max_tokens: 2500, system: SYSTEM, messages: [{ role: 'user', content: JSON.stringify(snapshot) }] });
  const text = (res.content as any[]).filter((b) => b.type === 'text').map((b) => b.text).join('');
  return parseEvaluation(text);
}
