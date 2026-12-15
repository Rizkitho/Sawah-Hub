import { hasSupabase } from '@/lib/supabase/env';
import { AI_KEY_MISSING, aiClient, isKeyError, isRateLimit, keyErrorText, RATE_LIMIT_TEXT, aiErrorDetail, modelFor } from '@/lib/ai/provider';
import { NextResponse } from 'next/server';
import { analyzeSnapshot, buildSnapshot } from '@/lib/ai/analyze';
import { compare, type Metric } from '@/lib/performance';
import { isIsoDate, isPeriod, normalizeStart, periodEnd, prevStart } from '@/lib/periods';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs'; export const maxDuration = 60;
const err = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  if (!hasSupabase()) return err('Supabase is not configured on the server.', 503);
  const sb = await createClient(); const { data: { user } } = await sb.auth.getUser(); if (!user) return err('Please sign in again.', 401);
  const { data: me } = await sb.from('profiles').select('role,is_active').eq('id', user.id).single(); if (me?.role !== 'admin' || !me.is_active) return err('Only admins can run the AI analysis.', 403);
  const client = aiClient(); if (!client) return err(AI_KEY_MISSING, 503);
  const body = await req.json().catch(() => ({})); if (!isPeriod(body.period_type) || !isIsoDate(body.period_start)) return err('Choose a period type and start date.', 400);
  const start = normalizeStart(body.period_type, body.period_start), pstart = prevStart(body.period_type, start);
  const batch = async (s: string) => (await sb.from('import_batches').select('id').eq('period_type', body.period_type).eq('period_start', s).maybeSingle()).data;
  const cur = await batch(start); if (!cur) return err('No report has been imported for that period.', 404); const prev = await batch(pstart);
  const rows = async (id?: string) => (id ? ((await sb.from('respond_metrics').select('*').eq('batch_id', id)).data ?? []) : []) as Metric[];
  const [c, p] = [await rows(cur.id), await rows(prev?.id)];
  const { data: sla } = await sb.from('sla_audit').select('profile_id,snoozed_chats,improper_chats').gte('audit_date', start).lte('audit_date', periodEnd(body.period_type, start));
  const slaBy: Record<string, { snoozed: number; improper: number }> = {}; for (const r of sla ?? []) { const a = (slaBy[r.profile_id] ??= { snoozed: 0, improper: 0 }); a.snoozed += r.snoozed_chats; a.improper += r.improper_chats; }
  const snapshot = buildSnapshot(compare(c, p), { periodType: body.period_type, start, prevStart: prev ? pstart : null, sla: slaBy });
  try {
    const result = await analyzeSnapshot(client, snapshot);
    const { error } = await sb.from('ai_evaluations').insert({ batch_id: cur.id, compare_batch_id: prev?.id ?? null, period_type: body.period_type, result, snapshot, model: modelFor('main') });
    if (error) return err(error.message, 500); return NextResponse.json({ ok: true, result });
  } catch (e: any) { console.error('analyze-report failed', e?.status, e?.message); return err(isKeyError(e) ? keyErrorText() : isRateLimit(e) ? RATE_LIMIT_TEXT : 'The AI service could not complete the analysis. Try again in a moment.' + aiErrorDetail(e), 502); }
}
