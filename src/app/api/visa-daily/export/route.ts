import { NextResponse } from 'next/server';
import { hasSupabase } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';
import { isIsoDate } from '@/lib/periods';
import { visaSheetRows, visaTotals, SERVICE_TYPES, PAYMENT_METHODS, type VisaEntry } from '@/lib/visa-daily';
import { workbookBuffer } from '@/lib/reports-xlsx';

export const runtime = 'nodejs';

// Visa daily sheet for a date range. Row-level security limits it to people who may see the visa sheet.
export async function GET(req: Request) {
  if (!hasSupabase()) return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });
  const u = new URL(req.url).searchParams; const from = u.get('from') ?? '', to = u.get('to') ?? '', officer = u.get('officer') ?? '';
  if (!isIsoDate(from) || !isIsoDate(to) || from > to) return NextResponse.json({ error: 'Choose a valid date range.' }, { status: 400 });
  const sb = await createClient(); const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });
  let q = sb.from('visa_daily_entries').select('*').gte('work_date', from).lte('work_date', to).order('work_date').order('created_at').limit(5000);
  if (/^[0-9a-f-]{36}$/i.test(officer)) q = q.eq('officer_id', officer);
  const [{ data: rows, error }, { data: ppl }] = await Promise.all([q, sb.from('profiles').select('id,full_name')]);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const list = (rows ?? []) as VisaEntry[]; const names = new Map((ppl ?? []).map((x: any) => [x.id, x.full_name as string])); const t = visaTotals(list);
  const sum = (title: string, m: Map<string, { count: number; profit: number }>, label: (k: string) => string) => [[title, 'Entries', 'Gross profit (KWD)'], ...[...m].map(([k, x]) => [label(k), x.count, Math.round(x.profit * 1000) / 1000]), []];
  const summary = [['Visa daily sheet', `${from} to ${to}`], ['Entries', t.count], ['Gross profit (KWD)', t.profit], ['Approved', t.approved], ['Waiting for embassy', t.waiting], ['In progress', t.open], [],
    ...sum('Service type', t.byService, (k) => SERVICE_TYPES[k as keyof typeof SERVICE_TYPES] ?? k), ...sum('Payment method', t.byPayment, (k) => PAYMENT_METHODS[k as keyof typeof PAYMENT_METHODS] ?? k), ...sum('Visa officer', t.byOfficer, (k) => names.get(k) ?? '')];
  const buf = workbookBuffer([{ name: 'Entries', rows: visaSheetRows(list, names) }, { name: 'Summary', rows: summary as (string | number | null)[][] }]);
  return new NextResponse(new Uint8Array(buf), { headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'content-disposition': `attachment; filename="sawah-visa-daily-${from}${from === to ? '' : `-to-${to}`}.xlsx"`, 'cache-control': 'no-store' } });
}
