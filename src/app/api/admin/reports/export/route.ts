import Anthropic from '@anthropic-ai/sdk';
import { NextResponse } from 'next/server';
import { hasSupabase } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';
import { cairoToday } from '@/lib/periods';
import { briefingSnapshot, isTimeframe, reportFilename, reportSheets, resolveRange } from '@/lib/reports';
import { loadReport } from '@/lib/reports-data';
import { workbookBuffer } from '@/lib/reports-xlsx';
import { createGoogleSheet, googleConfigured } from '@/lib/google-sheets';
import { MODEL } from '@/lib/ai/analyze';

export const runtime = 'nodejs'; export const maxDuration = 60;
const err = (error: string, status: number) => NextResponse.json({ error }, { status });

const BRIEF = `You write a short executive briefing for the owner of a travel and visa agency, from a JSON snapshot of staff attendance (hub clock-ins cross-checked with respond.io activity), the visa handover (Sales submits, Visa books appointments, Sales notifies clients) and respond.io chat SLA. Use only the numbers given; do not invent data; say when data is missing. Five to eight short bullet lines in plain English, each starting with "- ": overall picture, punctuality issues by name, handover speed and overdue cases, chat SLA, then two or three concrete actions. No markdown headings.`;

async function briefing(snapshot: unknown): Promise<string | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  try {
    const res = await new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }).messages.create({ model: MODEL, max_tokens: 1200, system: BRIEF, messages: [{ role: 'user', content: JSON.stringify(snapshot) }] });
    if (res.stop_reason === 'refusal') return null;
    return (res.content as any[]).filter((b) => b.type === 'text').map((b) => b.text).join('').trim() || null;
  } catch (e: any) { console.error('report briefing failed', e?.status, e?.message); return null; }
}

// Admin only. format=xlsx (download), google (create a Google Sheet) or json (tabs for copy and paste)
export async function GET(req: Request) {
  if (!hasSupabase()) return err('Supabase is not configured on the server.', 503);
  const sb = await createClient(); const { data: { user } } = await sb.auth.getUser(); if (!user) return err('Please sign in again.', 401);
  const { data: me } = await sb.from('profiles').select('role,is_active').eq('id', user.id).single(); if (me?.role !== 'admin' || !me.is_active) return err('Only the admin can export reports.', 403);
  const u = new URL(req.url); const q = (k: string) => u.searchParams.get(k) ?? undefined;
  const tf = isTimeframe(q('tf')) ? q('tf')! as any : 'this_month'; const format = q('format') ?? 'xlsx';
  const today = cairoToday(); const range = resolveRange(tf, today, q('from'), q('to'));
  const { report } = await loadReport(sb, range, { dept: q('dept'), agent: q('agent') });
  const brief = q('ai') === '1' ? await briefing(briefingSnapshot(report)) : null;
  const sheets = reportSheets(report, brief); const filename = reportFilename(range, today);
  await sb.rpc('log_event', { p_action: 'admin_report_export', p_details: { format, timeframe: range.label, from: range.from, to: range.to, dept: report.filters.dept, agent: report.filters.agent, ai: !!brief } });
  if (format === 'json') return NextResponse.json({ filename, sheets, google: googleConfigured(), ai: brief != null });
  if (format === 'google') {
    if (!googleConfigured()) return err('Google Sheets is not connected. Use “Copy for Google Sheets” instead.', 501);
    try { return NextResponse.json({ url: await createGoogleSheet(filename.replace(/\.xlsx$/, ''), sheets) }); }
    catch (e: any) { console.error('google sheets export failed', e?.message); return err('Google Sheets refused the export. Check the service account settings, or use “Copy for Google Sheets”.', 502); }
  }
  return new NextResponse(new Uint8Array(workbookBuffer(sheets)), { headers: {
    'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': `attachment; filename="${filename}"`, 'cache-control': 'no-store' } });
}
