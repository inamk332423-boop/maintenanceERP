import type { Lang3 } from './types';

/**
 * Demo translator for the prototype: it only knows common field-service words and phrases (English, Arabic, Urdu).
 * Unknown words are kept as written. The real server translates properly (POST /technician/translate, see docs/API.md).
 */
const D: [string, string, string][] = [
  // [English, Arabic, Urdu]
  ['not cooling', 'لا يبرد', 'ٹھنڈا نہیں کر رہا'], ['not working', 'لا يعمل', 'کام نہیں کر رہا'], ['gas leak', 'تسريب غاز', 'گیس لیکیج'], ['water leak', 'تسريب مياه', 'پانی کا رساؤ'],
  ['high pressure', 'ضغط عالٍ', 'ہائی پریشر'], ['low pressure', 'ضغط منخفض', 'لو پریشر'], ['work completed', 'تم إنجاز العمل', 'کام مکمل ہو گیا'], ['visit again', 'زيارة أخرى', 'دوبارہ آنا'],
  ['spare parts', 'قطع غيار', 'اسپیئر پارٹس'], ['spare part', 'قطعة غيار', 'اسپیئر پارٹ'], ['thank you', 'شكرًا', 'شکریہ'], ['fan motor', 'محرك المروحة', 'فین موٹر'],
  ['compressor', 'الضاغط', 'کمپریسر'], ['filter', 'الفلتر', 'فلٹر'], ['filters', 'الفلاتر', 'فلٹرز'], ['dirty', 'متسخ', 'گندا'], ['replace', 'استبدال', 'تبدیل'], ['replaced', 'تم الاستبدال', 'تبدیل کر دیا'],
  ['faulty', 'معطل', 'خراب'], ['worn', 'متآكل', 'گھسا ہوا'], ['good', 'جيد', 'ٹھیک'], ['capacitor', 'المكثف', 'کیپیسیٹر'], ['contactor', 'الكونتاكتور', 'کنٹیکٹر'],
  ['thermostat', 'الثرموستات', 'تھرموسٹیٹ'], ['belt', 'السير', 'بیلٹ'], ['refrigerant', 'غاز التبريد', 'ریفریجرینٹ'], ['pressure', 'الضغط', 'پریشر'], ['noise', 'ضوضاء', 'شور'],
  ['vibration', 'اهتزاز', 'تھرتھراہٹ'], ['electrical', 'كهربائي', 'بجلی'], ['power', 'الكهرباء', 'بجلی'], ['working', 'يعمل', 'کام کر رہا ہے'], ['customer', 'العميل', 'کسٹمر'],
  ['machine', 'الماكينة', 'مشین'], ['unit', 'الوحدة', 'یونٹ'], ['pump', 'المضخة', 'پمپ'], ['seal', 'الحشوة', 'سیل'], ['chiller', 'المبرد', 'چلر'], ['cleaning', 'تنظيف', 'صفائی'],
  ['clean', 'نظيف', 'صاف'], ['needed', 'مطلوب', 'ضرورت ہے'], ['site', 'الموقع', 'سائٹ'], ['today', 'اليوم', 'آج'], ['tomorrow', 'غدًا', 'کل'], ['urgent', 'عاجل', 'فوری'],
  ['please', 'من فضلك', 'براہ مہربانی'], ['satisfied', 'راضٍ', 'مطمئن'], ['quotation', 'عرض سعر', 'کوٹیشن'], ['cold room', 'غرفة التبريد', 'کولڈ روم'], ['not', 'لا', 'نہیں'],
  ['leak', 'تسريب', 'لیکیج'], ['and', 'و', 'اور'], ['broken', 'مكسور', 'ٹوٹا ہوا'], ['new', 'جديد', 'نیا'], ['old', 'قديم', 'پرانا'], ['tripping', 'يفصل', 'ٹرپ ہو رہا ہے'], ['hot', 'ساخن', 'گرم'], ['cold', 'بارد', 'ٹھنڈا'],
];

const idx = { en: 0, ar: 1, ur: 2 } as const;
const strip = (w: string) => w.replace(/^[\s.,;:!?()"'،؛؟۔]+|[\s.,;:!?()"'،؛؟۔]+$/g, '');

/** Converts text into the wanted language. Words it does not know stay as they are. */
export function demoTranslate(text: string, to: Lang3): string {
  const lookup: Record<string, string> = {};
  D.forEach((row) => row.forEach((w) => { lookup[w.toLowerCase()] = row[idx[to]]; }));
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < words.length;) {
    let hit = false;
    for (let n = Math.min(4, words.length - i); n >= 1; n--) {
      const key = strip(words.slice(i, i + n).join(' ')).toLowerCase();
      if (lookup[key]) {
        const tail = words[i + n - 1].match(/[.,;:!?،؛؟۔]+$/)?.[0] ?? '';
        out.push(lookup[key] + tail); i += n; hit = true; break;
      }
    }
    if (!hit) { out.push(words[i]); i++; }
  }
  return out.join(' ');
}

/** True when the text contains Arabic-script letters (Arabic or Urdu). */
export const hasArabicScript = (s: string) => /[؀-ۿݐ-ݿ]/.test(s);
