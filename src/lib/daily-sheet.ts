// Sales daily sheet: shared labels and rules. `missingFields` mirrors the database's lead_missing()
// so the page can highlight gaps before the agent tries to submit.

export const SERVICES = ['visa', 'flight', 'transfer', 'hotel', 'package', 'other'] as const;
export type Service = (typeof SERVICES)[number];
export const SERVICE_LABEL: Record<Service, string> = { visa: 'Visa', flight: 'Flight', transfer: 'Transfer', hotel: 'Hotel', package: 'Full package', other: 'Other' };

export const SOURCES = ['respond_io', 'whatsapp', 'instagram', 'call_linkus'] as const;
export type Source = (typeof SOURCES)[number];
export const SOURCE_LABEL: Record<Source, string> = { respond_io: 'respond.io', whatsapp: 'WhatsApp', instagram: 'Instagram', call_linkus: 'Call / Linkus' };

export const STATUSES = ['sold', 'not_sold', 'follow_up', 'no_reply'] as const;
export type LeadStatus = (typeof STATUSES)[number];
export const STATUS_LABEL: Record<LeadStatus, string> = { sold: 'Sold', not_sold: 'Not sold', follow_up: 'Follow up', no_reply: 'No reply' };

export type Lead = {
  id: string; agent_id: string; work_date: string;
  mobile: string | null; country: string | null; source: Source | null; request_details: string | null;
  status: LeadStatus | null; guests: number | null; services_needed: Service[]; sold_services: Service[];
  sold_qty: number | null; sale_amount_kwd?: number | string | null; comments: string; follow_up_on: string | null; missing_reason: string;
};

export function missingFields(l: Pick<Lead, 'status' | 'guests' | 'services_needed' | 'sold_services' | 'sold_qty' | 'follow_up_on'> & { sale_amount_kwd?: number | string | null }): string[] {
  const m: string[] = [];
  if (!l.status) m.push('status');
  if (l.guests === null || l.guests === undefined) m.push('guests');
  if (!l.services_needed?.length) m.push('services needed');
  if (l.status === 'sold' && !l.sold_services?.length) m.push('sold service');
  if (l.status === 'sold' && (l.sold_qty === null || l.sold_qty === undefined)) m.push('sold quantity');
  if (l.status === 'sold' && (l.sale_amount_kwd === null || l.sale_amount_kwd === undefined || l.sale_amount_kwd === '')) m.push('sale amount (KWD)');
  if (l.status === 'follow_up' && !l.follow_up_on) m.push('follow-up date');
  return m;
}
/** A lead blocks submission when something is missing and no reason was given. */
export const blocksSubmit = (l: Lead) => missingFields(l).length > 0 && !l.missing_reason.trim();

export const kwd = (n: number) => `${n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 3 })} KWD`;
export function dayTotals(leads: (Pick<Lead, 'status'> & { sale_amount_kwd?: number | string | null })[]) {
  const total = leads.length, sold = leads.filter((l) => l.status === 'sold').length, noReply = leads.filter((l) => l.status === 'no_reply').length;
  const value = Math.round(leads.filter((l) => l.status === 'sold').reduce((n, l) => n + (Number(l.sale_amount_kwd) || 0), 0) * 1000) / 1000;
  return { total, sold, noReply, value, conversion: total ? Math.round((1000 * sold) / total) / 10 : 0 };
}

/** Parses the editable part of a lead from a submitted form. Returns an error message for invalid input. */
export function parseLeadForm(fd: FormData): { ok: true; value: Record<string, unknown> } | { ok: false; error: string } {
  const status = String(fd.get('status') ?? '');
  if (status && !(STATUSES as readonly string[]).includes(status)) return { ok: false, error: 'Unknown status.' };
  const int = (k: string) => { const v = String(fd.get(k) ?? '').trim(); if (!v) return null; const n = Number(v); return Number.isInteger(n) && n >= 0 && n <= 99 ? n : NaN; };
  const guests = int('guests'), soldQty = int('sold_qty');
  if (Number.isNaN(guests) || Number.isNaN(soldQty)) return { ok: false, error: 'Guests and quantity must be whole numbers from 0 to 99.' };
  const list = (k: string) => fd.getAll(k).map(String).filter((s): s is Service => (SERVICES as readonly string[]).includes(s));
  const amt = String(fd.get('sale_amount_kwd') ?? '').trim().replace(/,/g, ''); const amount = amt ? Number(amt) : null;
  if (amount !== null && (!Number.isFinite(amount) || amount < 0 || amount >= 1_000_000)) return { ok: false, error: 'Sale amount must be a number of KWD, for example 125.500.' };
  const fu = String(fd.get('follow_up_on') ?? '').trim();
  if (fu && !/^\d{4}-\d{2}-\d{2}$/.test(fu)) return { ok: false, error: 'Follow-up date is not a valid date.' };
  return { ok: true, value: {
    status: status || null, guests, sold_qty: soldQty, sale_amount_kwd: amount === null ? null : Math.round(amount * 1000) / 1000, services_needed: list('services_needed'), sold_services: list('sold_services'),
    follow_up_on: fu || null, comments: String(fd.get('comments') ?? '').trim().slice(0, 1000), missing_reason: String(fd.get('missing_reason') ?? '').trim().slice(0, 500),
  } };
}

/** Rows for the Excel download, in the same layout as the team's existing daily sheet. */
export function sheetRows(date: string, leads: Lead[], agents: { id: string; full_name: string }[]): (string | number)[][] {
  const t = dayTotals(leads);
  const rows: (string | number)[][] = [
    [`Daily Report ${date}`], ['Date', date],
    ['Total leads', 'Sold deals', 'Conversion %', 'No reply'], [t.total, t.sold, `${t.conversion}%`, t.noReply], [],
    ['Mobile', 'Country', 'Source', 'Request details', 'Guests', 'Services needed', 'Status', 'Sold', 'Sold qty', 'Sale (KWD)', 'Follow-up', 'Comments & booking info', 'Reason for empty fields'],
  ];
  for (const a of agents) {
    const mine = leads.filter((l) => l.agent_id === a.id); if (!mine.length) continue;
    rows.push([a.full_name]);
    for (const l of mine.filter((x) => x.status !== 'no_reply')) rows.push([
      l.mobile ?? '', l.country ?? '', l.source ? SOURCE_LABEL[l.source] : '', l.request_details ?? '', l.guests ?? '',
      l.services_needed.map((s) => SERVICE_LABEL[s]).join(', '), l.status ? STATUS_LABEL[l.status] : '', l.sold_services.map((s) => SERVICE_LABEL[s]).join(', '),
      l.sold_qty ?? '', l.sale_amount_kwd == null ? '' : Number(l.sale_amount_kwd), l.follow_up_on ?? '', l.comments, l.missing_reason]);
    const nr = mine.filter((x) => x.status === 'no_reply'); if (nr.length) rows.push(['No reply', nr.map((l) => l.mobile ?? '?').join('  ')]);
  }
  return rows;
}
