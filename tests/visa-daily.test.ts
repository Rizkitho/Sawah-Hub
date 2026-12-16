import assert from 'node:assert/strict';
import { parseVisaEntry, visaTotals, visaSheetRows } from '../src/lib/visa-daily';
let n = 0; const t = async (name: string, f: () => void | Promise<void>) => { await f(); n++; console.log('✓', name); };
const fd = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
const base = { work_date: '2026-12-15', client_name: 'Ahmed Ali', destination: 'France', service_type: 'visa_application', payment_method: 'card_1780', currency: 'KWD', selling_rate: '45.500', net_rate: '30' };
(async () => {
  await t('a complete KWD entry is accepted; profit left for the database to work out', () => {
    const r = parseVisaEntry(fd(base)); assert.ok(r.ok); const v = (r as any).value;
    assert.deepEqual([v.selling_rate, v.net_rate, v.gross_profit_kwd, v.outcome, v.currency], [45.5, 30, null, null, 'KWD']);
  });
  await t('required fields and choices are checked', () => {
    assert.equal((parseVisaEntry(fd({ ...base, client_name: ' ' })) as any).error, 'Write the client name.');
    assert.equal((parseVisaEntry(fd({ ...base, service_type: 'passport' })) as any).error, 'Choose the service type.');
    assert.equal((parseVisaEntry(fd({ ...base, payment_method: 'bitcoin' })) as any).error, 'Choose the payment method.');
    assert.equal((parseVisaEntry(fd({ ...base, selling_rate: 'abc' })) as any).error, 'Rates and profit must be numbers, for example 25.500.');
    assert.equal((parseVisaEntry(fd({ ...base, selling_rate: '' })) as any).error, 'Write the selling rate (or choose No charge as the payment method).');
    assert.equal((parseVisaEntry(fd({ ...base, currency: 'EUR' })) as any).error, 'The rates are in EUR, so write the gross profit in KWD.');
    assert.ok(parseVisaEntry(fd({ ...base, currency: 'EUR', gross_profit_kwd: '4.250' })).ok);
    assert.ok(parseVisaEntry(fd({ ...base, payment_method: 'free', selling_rate: '' })).ok);
  });
  await t('totals group entries and profit; Excel rows use readable labels', () => {
    const rows: any[] = [{ id: '1', work_date: '2026-12-15', officer_id: 'a', sales_agent_id: 's', client_name: 'X', destination: 'UK', service_type: 'e_visa', selling_rate: '10', currency: 'KWD', net_rate: '6', gross_profit_kwd: '4', payment_method: 'cash', appointment_date: null, voucher_no: 'V1', submitted_on: null, outcome: 'approved', notes: '' },
      { id: '2', work_date: '2026-12-15', officer_id: 'a', sales_agent_id: null, client_name: 'Y', destination: 'US', service_type: 'e_visa', selling_rate: null, currency: 'KWD', net_rate: null, gross_profit_kwd: '0.5', payment_method: 'free', appointment_date: null, voucher_no: null, submitted_on: null, outcome: null, notes: '' }];
    const s = visaTotals(rows); assert.deepEqual([s.count, s.profit, s.approved, s.open, s.byService.get('e_visa')?.count], [2, 4.5, 1, 1, 2]);
    const x = visaSheetRows(rows, new Map([['a', 'Mona'], ['s', 'Karim']]));
    assert.equal(x[0][9], 'Gross Profit (KWD)'); assert.deepEqual(x[1].slice(0, 6), ['2026-12-15', 'Mona', 'Karim', 'X', 'UK', 'E-Visa']); assert.equal(x[2][14], 'In progress');
  });
  console.log(`\n${n} passed`);
})();
