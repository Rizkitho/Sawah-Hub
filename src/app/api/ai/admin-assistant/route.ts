import { hasSupabase } from '@/lib/supabase/env';
import { AI_KEY_MISSING, aiClient, aiProvider, isKeyError, isRateLimit, keyErrorText, RATE_LIMIT_TEXT, aiErrorDetail } from '@/lib/ai/provider';
import { NextResponse } from 'next/server';
import { runAssistant } from '@/lib/ai/assistant';
import { cairoToday } from '@/lib/periods';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs'; export const maxDuration = 60;
const err = (error: string, status: number) => NextResponse.json({ error }, { status });
const hits = new Map<string, number[]>();   // best-effort per-instance rate limit

export async function POST(req: Request) {
  if (!hasSupabase()) return err('Supabase is not configured on the server.', 503);
  const sb = await createClient(); const { data: { user } } = await sb.auth.getUser(); if (!user) return err('Please sign in again.', 401);
  const { data: me } = await sb.from('profiles').select('role,is_active').eq('id', user.id).single(); if (me?.role !== 'admin' || !me.is_active) return err('The assistant is private to the admin.', 403);
  const client = aiClient(); if (!client) return err(AI_KEY_MISSING, 503);
  const now = Date.now(); const recent = (hits.get(user.id) ?? []).filter((t) => now - t < 60000); if (recent.length >= 12) return err('Too many questions. Wait a minute.', 429); hits.set(user.id, [...recent, now]);
  const body = await req.json().catch(() => ({})); const raw = Array.isArray(body.messages) ? body.messages.slice(-16) : [];
  const msgs = raw.filter((m: any) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string' && m.content.trim()).map((m: any) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return err('Ask a question first.', 400);
  try {
    const out = await runAssistant(client, sb, msgs, cairoToday(), { fastThinking: aiProvider() === 'gemini' });
    await sb.from('admin_ai_log').insert({ question: msgs[msgs.length - 1].content, answer: out.answer, tools: out.tools });
    return NextResponse.json(out);
  } catch (e: any) { console.error('admin-assistant failed', e?.status, e?.message); return err(isKeyError(e) ? keyErrorText() : isRateLimit(e) ? RATE_LIMIT_TEXT : 'The assistant could not answer right now. Try again in a moment.' + aiErrorDetail(e), 502); }
}
