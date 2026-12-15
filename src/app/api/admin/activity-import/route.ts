import { NextResponse } from 'next/server';
import { parseActivity } from '@/lib/activity-import';
import { cairoTime } from '@/lib/tz';
import { isIsoDate } from '@/lib/periods';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';

export const runtime = 'nodejs'; export const maxDuration = 30;
const err = (error: string, status: number, extra: object = {}) => NextResponse.json({ error, ...extra }, { status });

// respond.io agent activity log for one day (User, First Activity, Last Activity). preview first, then commit.
export async function POST(req: Request) {
  if (!hasSupabase()) return err('Supabase is not configured on the server.', 503);
  const sb = await createClient(); const { data: { user } } = await sb.auth.getUser(); if (!user) return err('Please sign in again.', 401);
  const { data: me } = await sb.from('profiles').select('role,is_active').eq('id', user.id).single(); if (me?.role !== 'admin' || !me.is_active) return err('Only the admin can upload activity logs.', 403);
  const fd = await req.formData(); const mode = String(fd.get('mode')); const date = String(fd.get('activity_date')); const pasted = String(fd.get('text') ?? ''); const file = fd.get('file');
  if (!isIsoDate(date)) return err('Choose the date of the activity log.', 400);
  let input: Uint8Array | string; let name = 'pasted from sheet';
  if (file instanceof File && file.size > 0) {
    if (file.size > 2 * 1024 * 1024) return err('The file is larger than 2 MB.', 413);
    if (!/\.(xlsx|xls|csv|tsv|txt)$/i.test(file.name)) return err('Upload an .xlsx, .xls or .csv file, or paste the cells instead.', 400);
    input = new Uint8Array(await file.arrayBuffer()); name = file.name.slice(0, 200);
  } else if (pasted.trim()) { if (pasted.length > 500_000) return err('The pasted text is too long.', 413); input = pasted; }
  else return err('Choose a file or paste the rows.', 400);
  let parsed; try { parsed = parseActivity(input, date); } catch { return err('That could not be read. Is it an Excel or CSV export?', 422); }
  if (parsed.missing.length) return err(`The data is missing the column(s): ${parsed.missing.join(', ')}.`, 422, { missing: parsed.missing });
  if (!parsed.rows.length) return err('No agent rows were found.', 422);
  if (parsed.rows.length > 500) return err('More than 500 rows.', 422);
  if (mode === 'commit') {
    const { data, error } = await sb.rpc('commit_respond_activity', { p_date: date, p_filename: name, p_rows: parsed.rows });
    if (error) return err(error.message, 400); return NextResponse.json({ ok: true, saved: data, date });
  }
  const { data: ppl } = await sb.from('profiles').select('full_name,respond_agent_name');
  const find = (n: string) => { const k = n.trim().toLowerCase(); return (ppl ?? []).find((p: any) => p.respond_agent_name?.trim().toLowerCase() === k) ?? (ppl ?? []).find((p: any) => p.full_name?.trim().toLowerCase() === k); };
  return NextResponse.json({ ok: true, date, warnings: parsed.warnings,
    rows: parsed.rows.map((r) => ({ name: r.user_name, matched: find(r.user_name)?.full_name ?? null, first: cairoTime(r.first_activity_at), last: cairoTime(r.last_activity_at) })) });
}
