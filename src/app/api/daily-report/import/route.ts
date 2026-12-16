import { NextResponse } from 'next/server';
import { parseDailyReport, googleSheetCsvUrl } from '@/lib/daily-report-import';
import { fmtDuration } from '@/lib/durations';
import { isIsoDate } from '@/lib/periods';
import { createClient } from '@/lib/supabase/server';
import { hasSupabase } from '@/lib/supabase/env';

export const runtime = 'nodejs'; export const maxDuration = 30;
const err = (error: string, status: number, extra: object = {}) => NextResponse.json({ error, ...extra }, { status });

export async function POST(req: Request) {
  if (!hasSupabase()) return err('Supabase is not configured on the server.', 503);
  const sb = await createClient(); const { data: { user } } = await sb.auth.getUser(); if (!user) return err('Please sign in again.', 401);
  const { data: me } = await sb.from('profiles').select('role,is_active').eq('id', user.id).single(); if (me?.role !== 'admin' || !me.is_active) return err('Only the admin can add the daily conversation report.', 403);
  const fd = await req.formData(); const mode = String(fd.get('mode')); const date = String(fd.get('report_date')); const pasted = String(fd.get('text') ?? ''); const file = fd.get('file'); const sheetUrl = String(fd.get('sheet_url') ?? '').trim();
  if (!isIsoDate(date)) return err('Choose the report date.', 400);
  let input: Uint8Array | string; let name = 'Pasted text';
  if (file instanceof File && file.size > 0) {
    if (file.size > 2 * 1024 * 1024) return err('The file is larger than 2 MB.', 413);
    if (!/\.(xlsx|xls|csv|tsv|txt)$/i.test(file.name)) return err('Upload an .xlsx, .xls or .csv file, or paste the cells instead.', 400);
    input = new Uint8Array(await file.arrayBuffer()); name = file.name.slice(0, 200);
  } else if (sheetUrl) {
    const csv = googleSheetCsvUrl(sheetUrl);
    if (!csv) return err('That is not a Google Sheets link. Copy the address of the sheet from your browser (it starts with https://docs.google.com/spreadsheets/).', 400);
    let res: Response; try { res = await fetch(csv, { redirect: 'follow', signal: AbortSignal.timeout(15_000), cache: 'no-store' }); } catch { return err('Google Sheets did not answer. Try again, or download the sheet as .xlsx and upload it.', 502); }
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || !/text\/csv|text\/plain|application\/octet-stream/.test(type)) return err('Could not open that sheet. In Google Sheets choose Share → General access → "Anyone with the link" (Viewer), then try again.', 400);
    const text = await res.text(); if (text.length > 2_000_000) return err('The sheet is larger than 2 MB.', 413);
    input = text; name = 'Google Sheet ' + new URL(csv).pathname.split('/')[3].slice(0, 12);
  } else if (pasted.trim()) { if (pasted.length > 500_000) return err('The pasted text is too long.', 413); input = pasted; }
  else return err('Choose a file, paste a Google Sheet link, or paste the rows you copied from your sheet.', 400);
  let parsed; try { parsed = parseDailyReport(input); } catch { return err('That could not be read. Is it an Excel or CSV export, or cells copied from a sheet?', 422); }
  if (parsed.missing.length) return err('The data is missing required columns.', 422, { missing: parsed.missing, extra: parsed.extra });
  if (!parsed.rows.length) return err('No agent rows were found.', 422);
  if (parsed.rows.length > 500) return err('More than 500 rows.', 422);
  if (mode === 'commit') {
    const { data, error } = await sb.rpc('commit_daily_report', { p_date: date, p_filename: name, p_rows: parsed.rows });
    if (error) return err(error.message, 400); return NextResponse.json({ ok: true, saved: data, date });
  }
  const { data: ppl } = await sb.from('profiles').select('full_name,respond_agent_name,department');
  const find = (n: string) => { const k = n.trim().toLowerCase(); return (ppl ?? []).find((p: any) => p.respond_agent_name?.trim().toLowerCase() === k) ?? (ppl ?? []).find((p: any) => p.full_name?.trim().toLowerCase() === k); };
  const { count: existing } = await sb.from('daily_conversation_reports').select('id', { count: 'exact', head: true }).eq('report_date', date);
  return NextResponse.json({ ok: true, date, rowCount: parsed.rows.length, extra: parsed.extra, optionalFound: parsed.optionalFound, source: name, warnings: parsed.warnings, replacing: (existing ?? 0) > 0,
    mapped: parsed.rows.map((r) => { const m = find(r.user_name); return { name: r.user_name, matched: m?.full_name ?? null, department: m?.department ?? null, assigned: r.conversations_assigned, response: fmtDuration(r.avg_first_assign_first_response_s), comment: r.comment }; }) });
}
