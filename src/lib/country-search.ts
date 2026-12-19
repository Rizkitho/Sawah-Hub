import SHEET_AR from './country-names-ar.json';
// Extra names people type for a country (short forms, old names and Arabic), used by the visa template search.
const ALIASES: Record<string, string[]> = {
  'United Kingdom': ['uk', 'u.k.', 'britain', 'great britain', 'england', 'scotland', 'london', 'المملكة المتحدة', 'بريطانيا', 'انجلترا', 'إنجلترا', 'لندن'],
  'United States': ['usa', 'us', 'u.s.', 'u.s.a.', 'america', 'united states of america', 'الولايات المتحدة', 'امريكا', 'أمريكا', 'أميركا'],
  'UAE / Dubai': ['uae', 'emirates', 'united arab emirates', 'dubai', 'abu dhabi', 'الإمارات', 'الامارات', 'دبي', 'أبوظبي'],
  'Turkey': ['turkiye', 'türkiye', 'istanbul', 'تركيا', 'اسطنبول', 'إسطنبول'],
  'Republic of Korea (South Korea)': ['korea', 'south korea', 'seoul', 'كوريا', 'كوريا الجنوبية'],
  'North Korea': ['dprk', 'كوريا الشمالية'], 'Republic of Ireland': ['ireland', 'eire', 'dublin', 'أيرلندا', 'ايرلندا'],
  'Czech Republic': ['czechia', 'prague', 'التشيك', 'جمهورية التشيك'], 'Netherlands': ['holland', 'dutch', 'amsterdam', 'هولندا'],
  'Saudi Arabia': ['ksa', 'saudi', 'السعودية', 'المملكة العربية السعودية'], 'Russia': ['russian federation', 'moscow', 'روسيا'],
  'Austria': ['النمسا'], 'Azerbaijan': ['baku', 'أذربيجان', 'اذربيجان'], 'Bahrain': ['البحرين'], 'Belgium': ['بلجيكا'], 'Benin': ['بنين'], 'Brazil': ['البرازيل'],
  'Bulgaria': ['بلغاريا'], 'Cambodia': ['كمبوديا'], 'Canada': ['كندا'], 'China': ['الصين'], 'Croatia': ['كرواتيا'], 'Cyprus': ['قبرص'], 'Denmark': ['الدنمارك'],
  'Estonia': ['إستونيا', 'استونيا'], 'Ethiopia': ['إثيوبيا', 'اثيوبيا'], 'Fiji': ['فيجي'], 'Finland': ['فنلندا'], 'France': ['paris', 'فرنسا', 'باريس'], 'Georgia': ['tbilisi', 'جورجيا', 'تبليسي'],
  'Germany': ['deutschland', 'ألمانيا', 'المانيا'], 'Greece': ['اليونان'], 'Guinea': ['غينيا'], 'Hungary': ['المجر', 'هنغاريا'], 'Iceland': ['آيسلندا', 'ايسلندا'], 'India': ['الهند'],
  'Indonesia': ['bali', 'إندونيسيا', 'اندونيسيا', 'بالي'], 'Italy': ['إيطاليا', 'ايطاليا'], 'Japan': ['اليابان'], 'Jordan': ['الأردن', 'الاردن'], 'Kenya': ['كينيا'],
  'Latvia': ['لاتفيا'], 'Liechtenstein': ['ليختنشتاين'], 'Lithuania': ['ليتوانيا'], 'Luxembourg': ['لوكسمبورغ'], 'Malawi': ['مالاوي'], 'Malaysia': ['ماليزيا'], 'Malta': ['مالطا'],
  'Myanmar': ['burma', 'ميانمار'], 'New Zealand': ['nz', 'نيوزيلندا'], 'Nigeria': ['نيجيريا'], 'Norway': ['النرويج'], 'Oman': ['عمان', 'عُمان'], 'Poland': ['بولندا'],
  'Portugal': ['البرتغال'], 'Qatar': ['قطر'], 'Romania': ['رومانيا'], 'Seychelles': ['سيشل'], 'Singapore': ['سنغافورة'], 'Slovakia': ['سلوفاكيا'], 'Slovenia': ['سلوفينيا'],
  'Spain': ['إسبانيا', 'اسبانيا'], 'Sri Lanka': ['سريلانكا'], 'Sweden': ['السويد'], 'Switzerland': ['سويسرا'], 'Taiwan': ['تايوان'], 'Tanzania': ['zanzibar', 'تنزانيا', 'زنجبار'],
  'Thailand': ['bangkok', 'phuket', 'تايلاند', 'بانكوك'], 'Togo': ['توغو'], 'Uganda': ['أوغندا', 'اوغندا'], 'Vietnam': ['viet nam', 'فيتنام'],
};
/** Lower case, no accents, Arabic letter variants unified, spaces squeezed. */
export function norm(s: string): string {
  return s.normalize('NFKD').replace(/[̀-ًͯ-ْ]/g, '').toLowerCase()
    .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
/** Text to search for one template: its own fields plus every other name of its country. */
export function searchText(country: string, fields: (string | null | undefined)[]): string {
  return norm([country, ...(ALIASES[country] ?? []), ...((SHEET_AR as Record<string, string[]>)[country] ?? []), ...fields.filter(Boolean)].join(' '));
}
/** True when every word typed appears in the text (so "schengen france" finds France's Schengen visa). */
export function matches(text: string, query: string): boolean {
  const words = norm(query).split(' ').filter(Boolean);
  const padded = ` ${text} `;
  return words.every((w) => (w.length <= 3 ? padded.includes(` ${w} `) || padded.includes(` ${w}`) : text.includes(w)));
}
