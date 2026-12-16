import { NextResponse } from 'next/server';
import { hasSupabase } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';
import { addDays, isIsoDate } from '@/lib/periods';
import { zonedToUtc } from '@/lib/tz';
import { hm } from '@/lib/roster';
import { fmtDuration } from '@/lib/durations';
import { loadReportDay, REPORT_COLUMNS } from '@/lib/report-hub';
import { workbookBuffer } from '@/lib/reports-xlsx';

export const runtime = 'nodejs';
const hhmm = (iso: string | null) => (iso ? hm(iso) : '');

// The admin's respond.io report for one day, side by side with the Hub's own figures. Admin only.
export async function GET(req: Request) {
  if (!hasSupabase()) return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });
  const date = new URL(req.url).searchParams.get('date') ?? '';
  if (!isIsoDate(date)) return NextResponse.json({ error: 'Choose a date.' }, { status: 400 });
  const sb = await createClient(); const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });
  const { data: me } = await sb.from('profiles').select('role,is_active').eq('id', user.id).single();
  if (me?.role !== 'admin' || !me.is_active) return NextResponse.json({ error: 'Only the admin can download this report.' }, { status: 403 });
  const { rows, hub, people } = await loadReportDay(sb, date, zonedToUtc, addDays(date, 1));
  const out = rows.map((r) => {
    const p = r.profile_id ? people.get(r.profile_id) : undefined; const h = r.profile_id ? hub.get(r.profile_id) : undefined;
    const o: Record<string, unknown> = { Date: date, User: r.user_name, 'Hub account': p?.full_name ?? 'Not matched', Department: p?.department ?? '' };
    for (const c of REPORT_COLUMNS) { const v = r[c.key]; o[c.label] = v == null ? '' : c.kind === 'duration' ? fmtDuration(Number(v)) : v; }
    Object.assign(o, { 'Hub: leads logged': h?.leads ?? '', 'Hub: assigned minus leads': h?.gap ?? '', 'Hub: sold': h?.sold ?? '', 'Hub: sales (KWD)': h?.valueKwd ?? '',
      'Hub: conversion %': h?.conversion ?? '', 'Hub: no reply': h?.noReply ?? '', 'Hub: follow-ups set': h?.followUps ?? '',
      'Hub: daily sheet': h?.sheetSubmitted == null ? '' : h.sheetSubmitted ? 'Submitted' : 'Not submitted', 'Hub: shift': h?.shiftLabel ?? '',
      'Hub: clocked in': hhmm(h?.clockIn ?? null), 'Hub: clocked out': hhmm(h?.clockOut ?? null), 'Hub: late (min)': h?.lateMinutes ?? '' });
    return o;
  });
  const head = out.length ? Object.keys(out[0]) : ['Date', 'Note'];
  const grid = out.length ? out.map((o) => head.map((k) => (o[k] == null ? null : typeof o[k] === 'number' ? (o[k] as number) : String(o[k])))) : [[date, 'No report saved for this date']];
  const buf = workbookBuffer([{ name: `Report ${date}`, rows: [head, ...grid] }]);
  return new NextResponse(new Uint8Array(buf), { headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'content-disposition': `attachment; filename="sawah-respondio-vs-hub-${date}.xlsx"`, 'cache-control': 'no-store' } });
}
