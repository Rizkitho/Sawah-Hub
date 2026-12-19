// Turns "Visa Sheet Saudi.xlsx" into visa templates for Saudi nationals (shared by the generator and its tests).
// Requirement text is kept in the sheet's own wording (mostly Arabic); staff can use the Translate button on a template.
import * as XLSX from 'xlsx';

const clean = (s) => String(s ?? '').replace(/\r/g, '').split('\n').map((l) => l.replace(/[ \t\u00a0]+/g, ' ').trim()).filter((l) => l && !/^-{3,}$/.test(l)).join('\n');
const lines = (s) => clean(s).split('\n').filter(Boolean);
const empty = (s) => { const t = clean(s); return !t || /^(-+|0(\.0+)?|non-applicable)$/i.test(t); };
const latin = /[A-Za-z]/;

// Sheet spellings -> the names the Kuwaiti templates use, so one search finds both nationalities.
const NAME = { 'Finaland': 'Finland', 'America': 'United States', 'South Ireland': 'Republic of Ireland', 'Republic of Korea': 'Republic of Korea (South Korea)', 'Dijbouti': 'Djibouti',
  'Africa': 'South Africa', 'Dubai / (UAE)': 'UAE / Dubai', 'Dubai': 'UAE / Dubai', 'PALESTINE': 'Palestine', 'Costa': 'Costa Rica', 'Oman': 'Oman', 'Vatican City': 'Vatican City' };
/** English country names in a sheet cell such as "Austria- النمسا\nEstonia - استونيا" or "بريطانيا - United Kingdom". Lines without English are returned as notes. */
export const ARABIC = {};
export function countryNames(cell) {
  const names = [], notes = [];
  for (const raw of lines(cell)) {
    if (/^\(?(e-arrival card|in riyadh)\)?$/i.test(raw.trim())) { notes.push(raw.replace(/[()]/g, '').trim()); continue; }
    const l = raw.replace(/\(([^)]*)\)/g, (m, x) => (/[\u0600-\u06ff]/.test(x) || /in riyadh/i.test(x) ? (notes.push(x.trim()), '') : m)).trim();
    if (!latin.test(l)) { if (l) notes.push(l); continue; }
    // Keep the English part: drop Arabic words, then the dashes and slashes that joined the two names.
    let en = l.replace(/[\u0600-\u06ff\u0750-\u077f\u0640]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s\-\/]+|[\s\-\/]+$/g, '').replace(/\s*-{1,2}\s*$/, '').trim();
    if (/^Romania\s*\/\s*Liechtenstein$/i.test(en)) { names.push('Romania', 'Liechtenstein'); continue; }
    if (en) { const n = NAME[en] ?? en; names.push(n); const ar = (l.match(/[\u0600-\u06ff][\u0600-\u06ff\s]*[\u0600-\u06ff]/g) ?? []).map((x) => x.trim()).filter((x) => x.length > 2); if (ar.length) ARABIC[n] = [...new Set([...(ARABIC[n] ?? []), ...ar])]; }
  }
  return { names: [...new Set(names)], notes };
}

const OPTIONAL = /(ان وجد|إن وجد|ان وجدت|إن وجدت|إذا|اذا|في حالة|فى حالة|في حاله|لو |اختياري|يفضل)/;
const INFO = /(العنوان|عنوان|رقم الهاتف|رقم الجوال|رقم الموبايل|الموبايل|التليفون|التلفون|الايميل|الإيميل|البريد|الحالة الاجتماعية|المسمى الوظيفي|المسمي الوظيفي|تاريخ السفر|مدة الاقامة|مده الاقامة|مده الاقامه|اسم الام|اسم الاب|اسم الأب|اسم الزوج|اسماء|أسماء|اسم الشركة|اسم الشركه|تاريخ التعيين|اسم الجامعة|اسم الجامعه|الولاية)/;
const PAPER = /(رخصة|سجل تجاري|شهادة|شهاده|كشف|خطاب|صورة من|صوره من|نسخة|تأمين|تامين|حجز|دعوة|ابليكيشن|أبليكيشن|ايليكيشن|ابلكيشن|جواز|البطاقة|الهوية|اقامة|إقامة)/;
export function classify(label, forceInfo = false) {
  const mandatory = !OPTIONAL.test(label);
  let kind = 'document';
  if (/(صورة شخصية|صوره شخصية|صوره شخصيه|صورة شخصيه)/.test(label)) kind = 'photo';
  else if (forceInfo || (INFO.test(label) && !PAPER.test(label))) kind = 'info';
  return { kind, label: label.slice(0, 300), mandatory };
}
const noVisa = (s) => /(لا يحتاج|بدون تأشيرة|بدون تاشيرة|بدون تاشير|بدون فيزا|الدخول بدون)/.test(clean(s));
const centre = (s) => (clean(s).match(/\b(VFS|Almaviva|Capago|TLS|BLS)\b/i)?.[1] ?? '');
// The line of a note that says how long it takes, e.g. "المعاملة لمدة 15 يوم عمل".
const firstLine = (s) => (lines(s).find((l) => /(يوم|أيام|ايام|اسبوع|أسبوع|أسابيع|اسابيع|ساعة|ساعات|days?\b|weeks?\b|hours?\b)/i.test(l)) ?? '').slice(0, 120);
function visaType(note, docs) {
  const t = `${clean(note)} ${clean(docs)}`;
  if (/MDAC|TDAC|بطاق[ةه] (الوصول|وصول)|بطاقه الكترونيه عند الوصول|بطاقة وصول/.test(t)) return 'Electronic arrival card (free)';
  if (/تصريح دخول/.test(t)) return 'Electronic entry permit (ETA)';
  if (/DS-160/.test(t)) return 'Embassy visa (DS-160)';
  if (/عند الوصول/.test(t)) return 'Visa on arrival';
  if (/(الكترون|إلكترون|اونلاين|أونلاين|online|evisa)/i.test(t)) return 'E-visa';
  return 'Embassy visa';
}
function fees(our, embassy) {
  const a = empty(our) ? '' : clean(our).replace(/\n/g, ' · '), b = empty(embassy) ? '' : clean(embassy).replace(/\n/g, ' · ');
  return a && b ? `Our fees: ${a} | Embassy: ${b}` : a || b;
}

export function buildSaudiTemplates(buf) {
  const wb = XLSX.read(buf, { type: 'buffer' });
  const grid = (name) => XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', blankrows: false }).map((r) => r.map((c) => String(c ?? '')));
  const rows = []; const appFields = {};
  for (const r of grid('Application Information').slice(1)) {
    const k = clean(r[0]); if (!k || /لغير السعودي/.test(k)) continue;
    const key = /امريكا|أمريكا/.test(k) ? 'United States' : /كندا/.test(k) ? 'Canada' : /الصين/.test(k) ? 'China' : /ايرلندا|أيرلندا/.test(k) ? 'Republic of Ireland' : /لندن|بريطانيا/.test(k) ? 'United Kingdom' : null;
    if (key) appFields[key] = lines(r[1]);
  }
  const add = (names, t, extraNotes = []) => {
    for (const country of names) {
      const items = []; const seen = new Set();
      const push = (it) => { const k = it.label.toLowerCase(); if (it.label && !seen.has(k)) { seen.add(k); items.push(it); } };
      (t.docs ?? []).forEach((d) => push(classify(d)));
      if (t.availability === 'available' && appFields[country]) appFields[country].forEach((f) => push({ ...classify(f, true), label: `Form: ${f}`.slice(0, 300) }));
      const notes = [...extraNotes, ...(t.notes ?? [])].filter(Boolean);
      if (names.length > 1) notes.unshift(`Same requirements apply to: ${names.join(', ')}.`);
      rows.push({ country, nationality: 'Saudi', region: t.region, availability: t.availability, visa_type: t.visa_type, processing_time: t.processing_time ?? '',
        appointment_fee: t.appointment_fee ?? '', embassy_fee: t.embassy_fee ?? '', submission_centre: t.submission_centre ?? '',
        photo_specs: items.filter((i) => i.kind === 'photo').map((i) => i.label).join(' · '), processing_notes: [...new Set(notes)].map((n) => (n.includes('\n') ? n : `- ${n}`)).join('\n'), checklist: items });
    }
  };

  // Schengen: one row per country group until the rules block ("الدولة" header). The rules are added to every Schengen template.
  const sch = grid('Schengen visa'); const ruleAt = sch.findIndex((r, i) => i > 0 && !latin.test(r[0]) && /الدولة|الإجراءات|ملاحظات/.test(r[0]));
  const rules = sch.slice(ruleAt).map((r) => [clean(r[0]).replace(/\n/g, ' '), ...r.slice(1).map(clean)].filter(Boolean).join(': ')).filter((x) => x.length > 3).join('\n\n');
  for (const r of sch.slice(1, ruleAt)) {
    const { names, notes } = countryNames(r[0]); if (!names.length) continue;
    const contact = /(يرجى التواصل|يتواصل|التواصل بالسفارة)/.test(clean(r[1]));
    const suspended = notes.some((n) => /غير متاح/.test(n));
    const availability = contact ? 'embassy_only' : suspended ? 'suspended' : 'available';
    add(names, { region: 'schengen', availability, visa_type: 'Schengen short stay (tourist / visit)', appointment_fee: contact ? '' : (empty(r[1]) ? '' : clean(r[1]).replace(/\n/g, ' · ')),
      embassy_fee: contact ? '' : (empty(r[2]) ? '' : clean(r[2])), processing_time: firstLine(r[3]), submission_centre: contact ? 'Embassy' : centre(r[3]) || 'VFS',
      docs: availability === 'embassy_only' ? [] : lines(r[4]), notes: [contact ? 'Contact the embassy: not available through us.' : '', clean(r[3]), availability === 'available' && rules ? `### Schengen booking & application rules (from the sheet)\n${rules}` : ''] }, notes);
  }

  // Other visas: detailed rows, then a list of countries under "visa on arrival" (Afghanistan: contact the embassy).
  const oth = grid('Other Visa'); let list = false; let lastUk = null;
  for (const r of oth.slice(1)) {
    if (!clean(r[0])) { if (lastUk && clean(r[4])) lastUk.notes.push(clean(r[4])); continue; }
    const { names, notes } = countryNames(r[0]); if (!names.length) continue;
    if (/عند الوصول/.test(clean(r[1]))) list = true;
    if (list) {
      const contact = /(يتواصل|التواصل)/.test(clean(r[1]));
      add(names, { region: 'other', availability: contact ? 'embassy_only' : 'on_arrival', visa_type: contact ? 'Embassy visa' : 'Visa on arrival', submission_centre: contact ? 'Embassy' : '',
        notes: [contact ? 'Contact the embassy.' : 'Listed in the Saudi sheet under visa on arrival. Confirm with the airline or embassy before travel.'] }, notes);
      continue;
    }
    if (notes.some((n) => /لغير ?السعودي|لغير الكويتي والسعودي/.test(n)) || /لغير الكويتي والسعودي/.test(r[0])) continue;   // rows for non-Saudis
    const saudi = clean(r[4]); if (!saudi || /^-+$/.test(saudi) || /^غير متاح/.test(saudi)) continue;
    const free = noVisa(saudi) && lines(saudi).length <= 2;
    const t = { region: 'other', availability: free ? 'visa_free' : 'available', visa_type: free ? 'Entry (visa-free)' : visaType(r[3], saudi),
      embassy_fee: free ? '' : fees(r[1], r[2]), processing_time: free ? 'No visa needed' : firstLine(r[3]), submission_centre: '', docs: free ? [] : lines(saudi),
      notes: free ? [saudi, clean(r[3])] : [clean(r[3])] };
    add(names, t, notes.filter((n) => !/السعودي وجنسيات دول الخليج/.test(n)));
    if (names.includes('United Kingdom')) lastUk = t;
  }

  // Gulf: Saudi nationals enter visa-free with their ID card; the notes row applies to all.
  const gulf = grid('Gulf Visa'); const gnote = gulf.filter((r) => /ملاحظات/.test(r[0])).map((r) => clean(r[1])).join('\n');
  for (const r of gulf.slice(1)) {
    if (/ملاحظات/.test(r[0])) continue; const { names, notes } = countryNames(r[0]); if (!names.length) continue;
    const saudi = clean(r[3]); const free = noVisa(saudi);
    add(names, { region: 'gulf', availability: free ? 'visa_free' : 'available', visa_type: free ? 'Entry (visa-free)' : visaType(r[2], saudi), processing_time: free ? 'No visa needed' : firstLine(r[2]),
      embassy_fee: free ? '' : fees(r[1], ''), docs: free ? [lines(saudi).filter((l) => !noVisa(l)).join(' ')].filter(Boolean) : lines(saudi), notes: [free ? saudi.replace(/\n/g, ' ') : '', gnote] }, notes.filter((n) => !/نسبة رفض|الجنسية الصومالية/.test(n)));
  }

  // Countries where Saudis need no visa (the rest of the "Non Saudi Visa" tab is for other nationalities).
  for (const r of grid('Non Saudi Visa').slice(1)) {
    const { names, notes } = countryNames(r[0]); if (!names.length) continue;
    add(names, { region: 'other', availability: 'visa_free', visa_type: 'Entry (visa-free)', processing_time: 'No visa needed',
      notes: ['No visa needed for Saudi nationals (the sheet lists a visa only for other nationalities).'] }, notes);
  }
  // One template per country + visa type: merge duplicates (the sheet lists some countries twice).
  const by = new Map();
  for (const r of rows) { const k = `${r.country.toLowerCase()}|${r.visa_type.toLowerCase()}`; const o = by.get(k); if (!o) by.set(k, r); else if (r.processing_notes && !o.processing_notes.includes(r.processing_notes)) o.processing_notes += `\n${r.processing_notes}`; }
  return [...by.values()];
}

const q = (s) => { if (String(s).includes('$v$')) throw new Error('Text contains the SQL quote marker'); return `$v$${s}$v$`; };
export function toSaudiSql(rows) {
  const vals = rows.map((r) => `  (${[r.country, r.nationality, r.visa_type, r.region, r.availability, r.processing_time, r.appointment_fee, r.embassy_fee, r.submission_centre, r.photo_specs, r.processing_notes].map(q).join(', ')}, ${q(JSON.stringify(r.checklist))}::jsonb)`);
  return `-- ============ Seed: Saudi Nationals visa templates (from Visa Sheet Saudi.xlsx) ============
-- GENERATED by scripts/gen-saudi-visa-seed.mjs from supabase/seed/Visa_Sheet_Saudi.xlsx. Update the sheet and regenerate; do not edit by hand.
-- Safe to re-run: a Saudi template with the same country and visa type is updated in place; Kuwaiti templates are not touched.
insert into visa_requirements(country, nationality, visa_type, region, availability, processing_time, appointment_fee, embassy_fee, submission_centre, photo_specs, processing_notes, checklist)
values
${vals.join(',\n')}
on conflict (nationality, (lower(country)), (lower(visa_type))) do update set
  region = excluded.region, availability = excluded.availability, processing_time = excluded.processing_time,
  appointment_fee = excluded.appointment_fee, embassy_fee = excluded.embassy_fee, submission_centre = excluded.submission_centre,
  photo_specs = excluded.photo_specs, processing_notes = excluded.processing_notes, checklist = excluded.checklist, updated_at = now();
`;
}
