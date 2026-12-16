import assert from 'node:assert/strict';
import { byChannel, conversionByDay, days, soldByDay, targetProgress } from '../src/lib/dashboard';

let n = 0; const t = (name: string, f: () => unknown) => Promise.resolve().then(f).then(() => { n++; console.log('PASS', name); }).catch((e) => { console.log('FAIL', name, '\n  ', e.message); process.exitCode = 1; });
const L = (agent_id: string, work_date: string, status: any, source: any = 'respond_io') => ({ agent_id, work_date, status, source });
const leads = [L('a', '2026-12-14', 'sold'), L('a', '2026-12-15', 'sold', 'whatsapp'), L('b', '2026-12-15', 'no_reply'), L('b', '2026-12-15', 'sold', 'instagram'), L('b', '2026-12-01', 'sold')];

(async () => {
  await t('days: ends on the given day', () => { assert.deepEqual(days('2026-12-15', 3), ['2026-12-13', '2026-12-14', '2026-12-15']); });
  await t('sold per day: team series and per-agent series', () => {
    assert.deepEqual(soldByDay(leads, '2026-12-15', 2, null)[0].points.map((p) => p.y), [1, 2]);
    const s = soldByDay(leads, '2026-12-15', 2, [{ id: 'a', full_name: 'A' }, { id: 'b', full_name: 'B' }]);
    assert.deepEqual(s.map((x) => x.points.map((p) => p.y)), [[1, 1], [0, 1]]);
  });
  await t('conversion per day skips days without leads', () => {
    assert.deepEqual(conversionByDay(leads, '2026-12-15', 3).map((p) => [p.x, p.y]), [['2026-12-14', 100], ['2026-12-15', 66.7]]);
  });
  await t('channels sorted by leads with sold counts', () => {
    const c = byChannel(leads); assert.equal(c[0].key, 'respond_io'); assert.equal(c[0].leads, 3); assert.equal(c.find((x) => x.key === 'whatsapp')!.sold, 1); assert.ok(!c.some((x) => x.key === 'call_linkus'));
  });
  await t('targets: month-to-date sold, pace and missing targets', () => {
    const priced = leads.map((l, i) => ({ ...l, sale_amount_kwd: l.status === 'sold' ? [100, 250.5, null, 400, 60][i] : null }));
    const g = targetProgress(priced, [{ agent_id: 'b', target_kwd: 3100 }], [{ id: 'a', full_name: 'A' }, { id: 'b', full_name: 'B' }], '2026-12-15');
    assert.deepEqual([g[0].value, g[0].target, g[0].custom, g[0].expected, g[0].onPace], [350.5, 1500, false, 725.806, false]);
    assert.deepEqual([g[0].perDay, g[0].projected, g[0].pct], [71.844, 724.367, 23]);
    assert.deepEqual([g[1].value, g[1].target, g[1].expected, g[1].sold], [460, 3100, 1500, 2]);
  });
  console.log(`\n${n} dashboard tests passed`);
})();
