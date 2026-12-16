import assert from 'node:assert/strict';
import { blocksSubmit, dayTotals, missingFields, parseLeadForm, sheetRows, type Lead } from '../src/lib/daily-sheet';

let n = 0; const t = (name: string, f: () => unknown) => Promise.resolve().then(f).then(() => { n++; console.log('PASS', name); }).catch((e) => { console.log('FAIL', name, '\n  ', e.message); process.exitCode = 1; });
const lead = (o: Partial<Lead> = {}): Lead => ({ id: 'l', agent_id: 'a', work_date: '2026-12-15', mobile: '******5281', country: 'Kuwait', source: 'respond_io', request_details: 'Cruise',
  status: null, guests: null, services_needed: [], sold_services: [], sold_qty: null, comments: '', follow_up_on: null, missing_reason: '', ...o });

(async () => {
  await t('missing fields match the database rule', () => {
    assert.deepEqual(missingFields(lead()), ['status', 'guests', 'services needed']);
    assert.deepEqual(missingFields(lead({ status: 'sold', guests: 2, services_needed: ['visa'] })), ['sold service', 'sold quantity', 'sale amount (KWD)']);
    assert.deepEqual(missingFields(lead({ status: 'follow_up', guests: 0, services_needed: ['hotel'] })), ['follow-up date']);
    assert.deepEqual(missingFields(lead({ status: 'no_reply', guests: 1, services_needed: ['flight'] })), []);
  });
  await t('a reason unblocks an incomplete lead', () => {
    assert.ok(blocksSubmit(lead())); assert.ok(!blocksSubmit(lead({ missing_reason: 'Client did not answer yet' }))); assert.ok(blocksSubmit(lead({ missing_reason: '   ' })));
  });
  await t('day totals: leads, sold, no reply, conversion', () => {
    assert.deepEqual(dayTotals([lead({ status: 'sold' }), lead({ status: 'no_reply' }), lead()]), { total: 3, sold: 1, noReply: 1, value: 0, conversion: 33.3 });
    assert.deepEqual(dayTotals([]), { total: 0, sold: 0, noReply: 0, value: 0, conversion: 0 });
  });
  await t('form parsing keeps only known values and checks numbers', () => {
    const fd = new FormData(); fd.set('status', 'sold'); fd.set('guests', '3'); fd.set('sold_qty', '1'); ['visa', 'spaceship'].forEach((s) => fd.append('services_needed', s)); fd.append('sold_services', 'package');
    const r = parseLeadForm(fd); assert.ok(r.ok); assert.deepEqual((r as any).value.services_needed, ['visa']); assert.equal((r as any).value.guests, 3);
    const bad = new FormData(); bad.set('guests', '2.5'); assert.equal(parseLeadForm(bad).ok, false);
    const st = new FormData(); st.set('status', 'maybe'); assert.equal(parseLeadForm(st).ok, false);
    const empty = parseLeadForm(new FormData()); assert.ok(empty.ok); assert.equal((empty as any).value.status, null); assert.equal((empty as any).value.guests, null);
  });
  await t('Excel layout: header totals, agent block, no-reply row', () => {
    const rows = sheetRows('2026-12-15', [lead({ status: 'sold', guests: 3, services_needed: ['visa'], sold_services: ['package'], sold_qty: 1 }), lead({ mobile: '******7302', status: 'no_reply' })], [{ id: 'a', full_name: 'Huda' }, { id: 'b', full_name: 'Nobody' }]);
    assert.deepEqual(rows[3], [2, 1, '50%', 1]); assert.deepEqual(rows[6], ['Huda']); assert.equal(rows[7][7], 'Full package'); assert.deepEqual(rows[8], ['No reply', '******7302']);
    assert.ok(!rows.some((r) => r[0] === 'Nobody'));
  });
  console.log(`\n${n} daily sheet tests passed`);
})();
