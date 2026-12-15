import { hasSupabase } from '@/lib/supabase/env';
import { NextResponse } from 'next/server';
import { fmtDuration } from '@/lib/durations';
import { isIsoDate, isPeriod, normalizeStart } from '@/lib/periods';
import { parseWorkbook } from '@/lib/respond-import';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs'; export const maxDuration = 30;
const err = (error: string, status: number, extra: object = {}) => NextResponse.json({ error, ...extra }, { status });

export async function POST(req: Request) {
  if (!hasSupabase()) return err('Supabase is not configured on the server.', 503);
  const sb = await createClient(); const { data: { user } } = await sb.auth.getUser(); if (!user) return err('Please sign in again.', 401);
  const { data: me } = await sb.from('profiles').select('role,is_active').eq('id', user.id).single(); if (me?.role !== 'admin' || !me.is_active) return err('Only admins can import reports.', 403);
  const fd = await req.formData(); const file = fd.get('file'); const mode = String(fd.get('mode')); const type = String(fd.get('period_type')); const date = String(fd.get('period_date'));
  if (!(file instanceof File)) return err('Choose a file.', 400);
  if (file.size > 4 * 1024 * 1024) return err('The file is larger than 4 MB.', 413);
  if (!/\.(xlsx|xls|csv)$/i.test(file.name)) return err('Upload an .xlsx, .xls or .csv file.', 400);
  if (!isPeriod(type) || !isIsoDate(date)) return err('Choose the report period and a date.', 400);
  const start = normalizeStart(type, date);
  let parsed; try { parsed = parseWorkbook(new Uint8Array(await file.arrayBuffer())); } catch { return err('That file could not be read. Is it a valid Excel or CSV export?', 422); }
  if (parsed.missing.length) return err('The file is missing required columns.', 422, { missing: parsed.missing, extra: parsed.extra });
  if (!parsed.rows.length) return err('No agent rows were found in the file.', 422);
  if (parsed.rows.length > 500) return err('The file has more than 500 rows.', 422);
  if (mode === 'commit') {
    const { data, error } = await sb.rpc('commit_respond_import', { p_type: type, p_start: start, p_filename: file.name.slice(0, 200), p_rows: parsed.rows });
    if (error) return err(error.message, 400); return NextResponse.json({ ok: true, batchId: data, start, rowCount: parsed.rows.length });
  }
  const { data: ppl } = await sb.from('profiles').select('full_name,respond_agent_name');
  const find = (n: string) => { const k = n.trim().toLowerCase(); return (ppl ?? []).find((p: any) => p.respond_agent_name?.trim().toLowerCase() === k) ?? (ppl ?? []).find((p: any) => p.full_name?.trim().toLowerCase() === k); };
  return NextResponse.json({ ok: true, start, rowCount: parsed.rows.length, extra: parsed.extra, warnings: parsed.warnings,
    mapped: parsed.rows.map((r) => ({ name: r.user_name, team: r.team, matched: find(r.user_name)?.full_name ?? null, closed: r.conversations_closed, assigned: r.conversations_assigned, response: fmtDuration(r.avg_response_s), resolution: fmtDuration(r.avg_resolution_s) })) });
}
