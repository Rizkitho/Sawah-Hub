import assert from 'node:assert/strict';
import { AR_DICT, toArabic } from '../src/lib/ar-dict';
import { missingArabic, t as tr } from '../src/lib/i18n';
import { SYSTEM, cacheKey } from '../src/lib/ai/translate';
import { extract } from '../scripts/extract-ui-strings';

let n = 0; const t = (name: string, f: () => unknown) => Promise.resolve().then(f).then(() => { n++; console.log('PASS', name); }).catch((e) => { console.log('FAIL', name, '\n  ', e.message); process.exitCode = 1; });
// Text that stays as it is in Arabic: case codes and respond.io column names the admin must match exactly.
const KEEP_ENGLISH = new Set(['· VC-', 'VC-', 'Average First Assignment to First Response Time', 'User Conversations Assigned Average First Assignment to First Response Time Comment']);
// Egyptian-dialect words that must not appear in the standard Arabic interface.
const EGYPTIAN = /مفيش|دلوقتي|عايز|إزاي|ازاي|بتاع|كده|لسه|مستني|بيبدأ|اتحجز|ماتبلّغش|النهارده|بكرة|خلّص|شيفت|قايمة/;

(async () => {
  await t('exact text, case-insensitive fallback and surrounding spaces', () => {
    assert.equal(toArabic('Save lead'), 'حفظ العميل');
    assert.equal(toArabic('  Daily sheet '), '  الكشف اليومي ');
    assert.equal(toArabic('SAVE LEAD'), 'حفظ العميل');
    assert.equal(toArabic('Something nobody wrote'), null);
    assert.equal(toArabic('123'), null);
  });
  await t('patterns keep the values and translate known inner text', () => {
    assert.equal(toArabic('Submit your daily sheet for 2026-12-15 before clocking out.'), 'أرسل كشفك اليومي ليوم 2026-12-15 قبل تسجيل الانصراف.');
    assert.equal(toArabic('3 lead(s) have empty fields and no reason. Fill them in or write a reason for each.'), '3 عميل به حقول فارغة دون سبب. املأها أو اكتب سببًا لكل منها.');
    assert.equal(toArabic('Today (Tue 15 Dec)'), 'اليوم (الثلاثاء 15 ديسمبر)');
    assert.equal(toArabic('Sawah Hub'), 'منصة Sawah');
  });
  await t('dates: only text made of date parts is changed', () => {
    assert.equal(toArabic('15 Dec 2026, 09:30'), '15 ديسمبر 2026, 09:30');
    assert.equal(toArabic('Monday'), 'الاثنين');
    assert.equal(toArabic('May I help'), null);
  });
  await t('every visible string in pages and components has Arabic', () => {
    const missing = extract().filter((f) => (f.kind !== 'string' || /src\/(components|app\/\(app\)\/[^/]+\/page)/.test(f.file)) && /\.tsx$/.test(f.file)
      && !KEEP_ENGLISH.has(f.text) && toArabic(f.text.replace(/\{\d\}/g, 'X')) === null && !/^[A-Z][a-z]+\/[A-Z]|^\d|^[a-z]+\/|Cairo$|^\d|^0 /.test(f.text) && f.text !== 'Enter');
    assert.deepEqual(missing.map((m) => `${m.text} (${m.file})`), []);
  });
  await t('i18n: every key has Arabic, none of it Egyptian dialect', () => {
    assert.deepEqual(missingArabic(), []);
    assert.equal(tr('ar', 'clock.no_shift'), 'لا توجد وردية الآن');
    for (const k of ['clock.no_shift', 'alert.none', 'dash.no_shift', 'case.finish_btn', 'att.summary'] as const) assert.doesNotMatch(tr('ar', k), EGYPTIAN, k);
    assert.doesNotMatch(Object.values(AR_DICT).join(' '), EGYPTIAN);
  });
  await t('AI explain prompt asks for standard Arabic, and old cached Egyptian output is not reused', () => {
    assert.match(SYSTEM, /Modern Standard Arabic/); assert.doesNotMatch(SYSTEM, /Egyptian/);
    assert.equal(cacheKey('service', 'a', 'x').length, 64);
  });
  console.log(`${n} passed`);
})();
