import { NextResponse } from 'next/server';
import { hasSupabase } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';
import { isIsoDate } from '@/lib/periods';
import { sheetRows, type Lead } from '@/lib/daily-sheet';
import { workbookBuffer } from '@/lib/reports-xlsx';

export const runtime = 'nodejs';

// Downloads one day's sales sheet. Row-level security limits it to what the signed-in user may see.
export async function GET(req: Request) {
  if (!hasSupabase()) return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });
  const date = new URL(req.url).searchParams.get('date') ?? '';
  if (!isIsoDate(date)) return NextResponse.json({ error: 'Choose a date.' }, { status: 400 });
  const sb = await createClient(); const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });
  const [{ data: leads }, { data: agents }] = await Promise.all([
    sb.from('daily_leads').select('*').eq('work_date', date).order('created_at'),
    sb.from('profiles').select('id,full_name').eq('department', 'sales').order('full_name'),
  ]);
  const buf = workbookBuffer([{ name: `Daily ${date}`, rows: sheetRows(date, (leads ?? []) as Lead[], agents ?? []) }]);
  return new NextResponse(new Uint8Array(buf), { headers: {
    'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'content-disposition': `attachment; filename="sawah-daily-sheet-${date}.xlsx"`, 'cache-control': 'no-store' } });
}
