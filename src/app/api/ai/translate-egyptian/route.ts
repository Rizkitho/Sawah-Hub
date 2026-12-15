import Anthropic from '@anthropic-ai/sdk';
import { NextResponse } from 'next/server';
import { hasSupabase } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { MAX_SOURCE_CHARS, TRANSLATE_MODEL, cacheKey, caseText, isSourceType, serviceText, templateText, translateEgyptian, type SourceType } from '@/lib/ai/translate';

export const runtime = 'nodejs'; export const maxDuration = 60;
const err = (error: string, status: number) => NextResponse.json({ error }, { status });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Reads the source with the signed-in user's own client, so row-level security decides what they may translate.
async function sourceText(sb: Awaited<ReturnType<typeof createClient>>, type: SourceType, id: string): Promise<string | null> {
  if (type === 'visa_template') { const { data } = await sb.from('visa_requirements').select('*').eq('id', id).maybeSingle(); return data ? templateText(data) : null; }
  if (type === 'service') { const { data } = await sb.from('services').select('title,description,pricing_notes,procedure').eq('id', id).maybeSingle(); return data ? serviceText(data) : null; }
  if (type === 'visa_case') {
    const { data: c } = await sb.from('visa_cases').select('*').eq('id', id).maybeSingle(); if (!c) return null;
    const [{ data: items }, { data: log }] = await Promise.all([sb.from('visa_case_items').select('label,kind,info_value,sales_done,visa_done').eq('case_id', id).order('position'),
      sb.from('visa_case_log').select('action,actor_name,detail,created_at').eq('case_id', id).order('created_at', { ascending: false }).limit(15)]);
    return caseText(c, items ?? [], (log ?? []).reverse());
  }
  // announcements and team chat messages; never direct messages
  const { data: m } = await sb.from('messages').select('body,channel_id,channels(type,name)').eq('id', id).maybeSingle();
  const ch = (m as any)?.channels; if (!m || !ch || ch.type === 'dm' || !m.body.trim()) return null;
  return `# Message in ${ch.name ?? ch.type}\n${m.body}`;
}

export async function POST(req: Request) {
  if (!hasSupabase()) return err('Supabase is not configured on the server.', 503);
  const sb = await createClient(); const { data: { user } } = await sb.auth.getUser(); if (!user) return err('Please sign in again.', 401);
  const { data: me } = await sb.from('profiles').select('is_active').eq('id', user.id).single(); if (!me?.is_active) return err('Your account is not active.', 403);
  const body = await req.json().catch(() => ({}));
  if (!isSourceType(body.type) || typeof body.id !== 'string' || !UUID.test(body.id)) return err('Unknown item to translate.', 400);
  const text = await sourceText(sb, body.type, body.id); if (!text) return err('That item was not found or you cannot open it.', 404);
  if (text.length > MAX_SOURCE_CHARS) return err('This item is too long to translate in one go.', 413);
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return err('SUPABASE_SERVICE_ROLE_KEY is not set on the server.', 503);
  const admin = createAdminClient(); const key = cacheKey(body.type, body.id, text);
  const { data: hit } = await admin.from('ai_translations').select('translated').eq('cache_key', key).maybeSingle();
  if (hit) return NextResponse.json({ text: hit.translated, cached: true });
  if (!process.env.ANTHROPIC_API_KEY) return err('ANTHROPIC_API_KEY is not set on the server.', 503);
  try {
    const out = await translateEgyptian(new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }), text);
    await admin.from('ai_translations').upsert({ cache_key: key, source_type: body.type, source_id: body.id, translated: out, model: TRANSLATE_MODEL, created_by: user.id });
    return NextResponse.json({ text: out, cached: false });
  } catch (e: any) {
    if (e?.code === 'refusal') return err('The AI declined to translate this item.', 422);
    if (e instanceof Anthropic.AuthenticationError) return err('The Anthropic API key was rejected.', 502);
    if (e instanceof Anthropic.RateLimitError) return err('The AI service is busy. Try again in a minute.', 429);
    console.error('translate-egyptian failed', e?.status, e?.message);
    return err('The AI service could not translate this right now. Try again in a moment.', 502);
  }
}
