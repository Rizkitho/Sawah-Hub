// Visa team daily sheet: labels, validation and Excel rows.
export const SERVICE_TYPES = { e_visa: 'E-Visa', travel_insurance: 'Travel Insurance', appointment_booking: 'Appointment Booking', visa_application: 'Visa Application', arrival_card: 'Arrival Card', payment_slip: 'Payment Slip' } as const;
export const PAYMENT_METHODS = { card_1780: 'Company Card 1780', sia_insurance: 'SIA Account (Insurance)', card_9514: 'Company Card 9514', flydubai: 'Fly Dubai account', client_direct: 'Client paid direct', cash: 'Cash', free: 'No charge (free visa or done for free)' } as const;
export const OUTCOMES = { approved: 'Approved', waiting: 'Submitted, waiting for embassy approval' } as const;
export const CURRENCIES = ['KWD', 'USD', 'EUR', 'GBP', 'AED', 'SAR', 'QAR', 'BHD', 'OMR', 'EGP', 'TRY'] as const;
export type VisaEntry = { id: string; work_date: string; officer_id: string; sales_agent_id: string | null; client_name: string; destination: string; service_type: keyof typeof SERVICE_TYPES;
  selling_rate: number | string | null; currency: string; net_rate: number | string | null; gross_profit_kwd: number | string | null; payment_method: keyof typeof PAYMENT_METHODS;
  appointment_date: string | null; voucher_no: string | null; submitted_on: string | null; outcome: keyof typeof OUTCOMES | null; notes: string };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Reads the entry form. Returns the row to save, or the first problem found. */
export function parseVisaEntry(fd: FormData): { ok: true; value: Record<string, unknown> } | { ok: false; error: string } {
  const t = (k: string, max = 200) => String(fd.get(k) ?? '').trim().slice(0, max);
  const num = (k: string): number | null | typeof NaN => { const v = t(k).replace(/,/g, ''); if (!v) return null; const n = Number(v); return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : NaN; };
  const date = (k: string): string | null | false => { const v = t(k); if (!v) return null; return ISO.test(v) ? v : false; };
  const work_date = date('work_date'), appointment_date = date('appointment_date'), submitted_on = date('submitted_on');
  if (!work_date) return { ok: false, error: 'Choose the date.' };
  if (appointment_date === false || submitted_on === false) return { ok: false, error: 'Dates must be real dates.' };
  const client_name = t('client_name'), destination = t('destination', 120);
  if (!client_name) return { ok: false, error: 'Write the client name.' };
  if (!destination) return { ok: false, error: 'Write the destination.' };
  const service_type = t('service_type'), payment_method = t('payment_method'), outcome = t('outcome'), currency = t('currency') || 'KWD';
  if (!(service_type in SERVICE_TYPES)) return { ok: false, error: 'Choose the service type.' };
  if (!(payment_method in PAYMENT_METHODS)) return { ok: false, error: 'Choose the payment method.' };
  if (outcome && !(outcome in OUTCOMES)) return { ok: false, error: 'Unknown outcome.' };
  if (!(CURRENCIES as readonly string[]).includes(currency)) return { ok: false, error: 'Choose a currency from the list.' };
  const selling_rate = num('selling_rate'), net_rate = num('net_rate'), gross = num('gross_profit_kwd');
  if ([selling_rate, net_rate, gross].some((n) => Number.isNaN(n))) return { ok: false, error: 'Rates and profit must be numbers, for example 25.500.' };
  if ((selling_rate ?? 0) < 0 || (net_rate ?? 0) < 0) return { ok: false, error: 'Rates cannot be negative.' };
  if (payment_method !== 'free' && selling_rate == null) return { ok: false, error: 'Write the selling rate (or choose No charge as the payment method).' };
  if (currency !== 'KWD' && gross == null && payment_method !== 'free') return { ok: false, error: `The rates are in ${currency}, so write the gross profit in KWD.` };
  return { ok: true, value: { work_date, appointment_date, submitted_on, client_name, destination, service_type, payment_method, outcome: outcome || null, currency,
    selling_rate, net_rate, gross_profit_kwd: gross, voucher_no: t('voucher_no', 60) || null, notes: t('notes', 1000), sales_agent_id: t('sales_agent_id') || null } };
}

export const n3 = (v: number | string | null | undefined) => (v == null || v === '' ? null : Number(v));
export function visaTotals(rows: Pick<VisaEntry, 'service_type' | 'payment_method' | 'outcome' | 'gross_profit_kwd' | 'officer_id'>[]) {
  const by = <K extends string>(f: (r: (typeof rows)[number]) => K) => { const m = new Map<K, { count: number; profit: number }>(); for (const r of rows) { const k = f(r); const e = m.get(k) ?? { count: 0, profit: 0 }; e.count++; e.profit += n3(r.gross_profit_kwd) ?? 0; m.set(k, e); } return m; };
  const profit = Math.round(rows.reduce((s, r) => s + (n3(r.gross_profit_kwd) ?? 0), 0) * 1000) / 1000;
  return { count: rows.length, profit, approved: rows.filter((r) => r.outcome === 'approved').length, waiting: rows.filter((r) => r.outcome === 'waiting').length,
    open: rows.filter((r) => !r.outcome).length, byService: by((r) => r.service_type), byPayment: by((r) => r.payment_method), byOfficer: by((r) => r.officer_id) };
}

export function visaSheetRows(rows: VisaEntry[], names: Map<string, string>): (string | number | null)[][] {
  const head = ['Date', 'Visa Officer', 'Sales Agent', 'Client Name', 'Destination', 'Service Type', 'Selling Rate', 'Currency', 'Net Rate', 'Gross Profit (KWD)', 'Payment Method', 'Appointment Date', 'Voucher No.', 'Submitted On', 'Outcome', 'Notes'];
  return [head, ...rows.map((r) => [r.work_date, names.get(r.officer_id) ?? '', r.sales_agent_id ? names.get(r.sales_agent_id) ?? '' : '', r.client_name, r.destination, SERVICE_TYPES[r.service_type] ?? r.service_type,
    n3(r.selling_rate), r.currency, n3(r.net_rate), n3(r.gross_profit_kwd), PAYMENT_METHODS[r.payment_method] ?? r.payment_method, r.appointment_date, r.voucher_no, r.submitted_on, r.outcome ? OUTCOMES[r.outcome] : 'In progress', r.notes || null])];
}
