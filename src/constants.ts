import type { RevisionAmountType } from './types.ts';

export const SURAHS: string[] = [
  'لم يحفظ اليوم',
  'الفاتحة', 'البقرة', 'آل عمران', 'النساء', 'المائدة', 'الأنعام', 'الأعراف', 'الأنفال', 'التوبة', 'يونس',
  'هود', 'يوسف', 'الرعد', 'إبراهيم', 'الحجر', 'النحل', 'الإسراء', 'الكهف', 'مريم', 'طه',
  'الأنبياء', 'الحج', 'المؤمنون', 'النور', 'الفرقان', 'الشعراء', 'النمل', 'القصص', 'العنكبوت', 'الروم',
  'لقمان', 'السجدة', 'الأحزاب', 'سبأ', 'فاطر', 'يس', 'الصافات', 'ص', 'الزمر', 'غافر',
  'فصلت', 'الشورى', 'الزخرف', 'الدخان', 'الجاثية', 'الأحقاف', 'محمد', 'الفتح', 'الحجرات', 'ق',
  'الذاريات', 'الطور', 'النجم', 'القمر', 'الرحمن', 'الواقعة', 'الحديد', 'المجادلة', 'الحشر', 'الممتحنة',
  'الصف', 'الجمعة', 'المنافقون', 'التغابن', 'الطلاق', 'التحريم', 'الملك', 'القلم', 'الحاقة', 'المعارج',
  'نوح', 'الجن', 'المزمل', 'المدثر', 'القيامة', 'الإنسان', 'المرسلات', 'النبأ', 'النازعات', 'عبس',
  'التكوير', 'الانفطار', 'المطففين', 'الانشقاق', 'البروج', 'الطارق', 'الأعلى', 'الغاشية', 'الفجر', 'البلد',
  'الشمس', 'الليل', 'الضحى', 'الشرح', 'التين', 'العلق', 'القدر', 'البينة', 'الزلزلة', 'العاديات',
  'القارعة', 'التكاثر', 'العصر', 'الهمزة', 'الفيل', 'قريش', 'الماعون', 'الكوثر', 'الكافرون', 'النصر',
  'المسد', 'الإخلاص', 'الفلق', 'الناس'
];

export const ALL_SURAHS: string[] = SURAHS.filter((s) => s !== 'لم يحفظ اليوم');

export const ATTENDANCE_OPTIONS = ['حاضر', 'غائب', 'متأخر', 'غياب غير مبرر'] as const;
export const BEHAVIOR_OPTIONS = [
  'ممتاز',
  'جيد جداً',
  'جيد',
  'متوسط',
  'يحتاج متابعة',
] as const;
export const TAJWEED_OPTIONS = ['ممتاز', 'جيد جداً', 'متوسط', 'يحتاج تنبيه'] as const;

export const REVISION_AMOUNT_OPTIONS: Array<{
  value: RevisionAmountType;
  label: string;
}> = [
  { value: 'آيات', label: 'من آية إلى آية' },
  { value: 'ثمن', label: 'ثمن' },
  { value: 'ربع', label: 'ربع' },
  { value: 'نصف حزب', label: 'نصف حزب' },
  { value: 'حزب', label: 'حزب' },
  { value: 'سورة كاملة', label: 'سورة كاملة' },
];

const AYAH_COUNTS_ARRAY = [
  7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135,
  112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85,
  54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13,
  14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42,
  29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11,
  11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6,
];

export const SURAH_AYAH_COUNTS: Record<string, number> = Object.fromEntries(
  ALL_SURAHS.map((name, idx) => [name, AYAH_COUNTS_ARRAY[idx] || 0])
);

export interface QuranHizbRange {
  hizb: number;
  juz: number;
  startSurah: string;
  startAyah: number;
  endSurah: string;
  endAyah: number;
  startGlobal: number;
  endGlobal: number;
}

const SURAH_INDEX_MAP: Record<string, number> = Object.fromEntries(
  ALL_SURAHS.map((name, idx) => [name, idx])
);

const SURAH_START_GLOBAL: number[] = (() => {
  const offsets: number[] = [];
  let running = 1;
  for (let i = 0; i < ALL_SURAHS.length; i += 1) {
    offsets.push(running);
    running += AYAH_COUNTS_ARRAY[i] || 0;
  }
  return offsets;
})();

export const TOTAL_QURAN_AYAHS = AYAH_COUNTS_ARRAY.reduce((a, b) => a + b, 0);

export function toGlobalAyahIndex(surah: string, ayah: number): number | null {
  const idx = SURAH_INDEX_MAP[surah];
  if (idx === undefined) return null;
  const maxAyah = AYAH_COUNTS_ARRAY[idx] || 1;
  const clamped = Math.min(maxAyah, Math.max(1, Math.floor(ayah)));
  return SURAH_START_GLOBAL[idx] + clamped - 1;
}

export function getSurahGlobalSpan(surah: string): {
  startGlobal: number;
  endGlobal: number;
  maxAyah: number;
} | null {
  const idx = SURAH_INDEX_MAP[surah];
  if (idx === undefined) return null;
  const maxAyah = AYAH_COUNTS_ARRAY[idx] || 1;
  const startGlobal = SURAH_START_GLOBAL[idx];
  return { startGlobal, endGlobal: startGlobal + maxAyah - 1, maxAyah };
}

const RAW_QURAN_HIZBS: Array<[number, number, string, number, string, number]> = [
  [1, 1, 'الفاتحة', 1, 'البقرة', 74],
  [2, 1, 'البقرة', 75, 'البقرة', 141],
  [3, 2, 'البقرة', 142, 'البقرة', 202],
  [4, 2, 'البقرة', 203, 'البقرة', 252],
  [5, 3, 'البقرة', 253, 'آل عمران', 14],
  [6, 3, 'آل عمران', 15, 'آل عمران', 92],
  [7, 4, 'آل عمران', 93, 'آل عمران', 170],
  [8, 4, 'آل عمران', 171, 'النساء', 23],
  [9, 5, 'النساء', 24, 'النساء', 87],
  [10, 5, 'النساء', 88, 'النساء', 147],
  [11, 6, 'النساء', 148, 'المائدة', 26],
  [12, 6, 'المائدة', 27, 'المائدة', 81],
  [13, 7, 'المائدة', 82, 'الأنعام', 35],
  [14, 7, 'الأنعام', 36, 'الأنعام', 110],
  [15, 8, 'الأنعام', 111, 'الأنعام', 165],
  [16, 8, 'الأعراف', 1, 'الأعراف', 87],
  [17, 9, 'الأعراف', 88, 'الأعراف', 170],
  [18, 9, 'الأعراف', 171, 'الأنفال', 40],
  [19, 10, 'الأنفال', 41, 'التوبة', 33],
  [20, 10, 'التوبة', 34, 'التوبة', 92],
  [21, 11, 'التوبة', 93, 'يونس', 25],
  [22, 11, 'يونس', 26, 'هود', 5],
  [23, 12, 'هود', 6, 'هود', 83],
  [24, 12, 'هود', 84, 'يوسف', 52],
  [25, 13, 'يوسف', 53, 'الرعد', 18],
  [26, 13, 'الرعد', 19, 'إبراهيم', 52],
  [27, 14, 'الحجر', 1, 'النحل', 50],
  [28, 14, 'النحل', 51, 'النحل', 128],
  [29, 15, 'الإسراء', 1, 'الإسراء', 98],
  [30, 15, 'الإسراء', 99, 'الكهف', 74],
  [31, 16, 'الكهف', 75, 'مريم', 98],
  [32, 16, 'طه', 1, 'طه', 135],
  [33, 17, 'الأنبياء', 1, 'الأنبياء', 112],
  [34, 17, 'الحج', 1, 'الحج', 78],
  [35, 18, 'المؤمنون', 1, 'النور', 20],
  [36, 18, 'النور', 21, 'الفرقان', 20],
  [37, 19, 'الفرقان', 21, 'الشعراء', 110],
  [38, 19, 'الشعراء', 111, 'النمل', 55],
  [39, 20, 'النمل', 56, 'القصص', 50],
  [40, 20, 'القصص', 51, 'العنكبوت', 45],
  [41, 21, 'العنكبوت', 46, 'لقمان', 21],
  [42, 21, 'لقمان', 22, 'الأحزاب', 30],
  [43, 22, 'الأحزاب', 31, 'سبأ', 23],
  [44, 22, 'سبأ', 24, 'يس', 27],
  [45, 23, 'يس', 28, 'الصافات', 144],
  [46, 23, 'الصافات', 145, 'الزمر', 31],
  [47, 24, 'الزمر', 32, 'غافر', 40],
  [48, 24, 'غافر', 41, 'فصلت', 46],
  [49, 25, 'فصلت', 47, 'الزخرف', 23],
  [50, 25, 'الزخرف', 24, 'الجاثية', 37],
  [51, 26, 'الأحقاف', 1, 'الفتح', 17],
  [52, 26, 'الفتح', 18, 'الذاريات', 30],
  [53, 27, 'الذاريات', 31, 'القمر', 55],
  [54, 27, 'الرحمن', 1, 'الحديد', 29],
  [55, 28, 'المجادلة', 1, 'الصف', 14],
  [56, 28, 'الجمعة', 1, 'التحريم', 12],
  [57, 29, 'الملك', 1, 'نوح', 28],
  [58, 29, 'الجن', 1, 'المرسلات', 50],
  [59, 30, 'النبأ', 1, 'الطارق', 17],
  [60, 30, 'الأعلى', 1, 'الناس', 6],
];

export const QURAN_HIZBS: QuranHizbRange[] = RAW_QURAN_HIZBS.map(
  ([hizb, juz, startSurah, startAyah, endSurah, endAyah]) => ({
    hizb,
    juz,
    startSurah,
    startAyah,
    endSurah,
    endAyah,
    startGlobal: toGlobalAyahIndex(startSurah, startAyah) || 1,
    endGlobal: toGlobalAyahIndex(endSurah, endAyah) || TOTAL_QURAN_AYAHS,
  })
);

export function formatHizbRangeBound(h: QuranHizbRange): string {
  if (h.startSurah === h.endSurah) {
    return `سورة ${h.startSurah} (من آية ${h.startAyah} إلى ${h.endAyah})`;
  }
  return `من سورة ${h.startSurah} آية ${h.startAyah} إلى سورة ${h.endSurah} آية ${h.endAyah}`;
}

export interface SurahHizbOverview {
  surah: string;
  maxAyah: number;
  spannedHizbs: QuranHizbRange[];
  endingHizbs: QuranHizbRange[];
  summaryText: string;
}

export function getSurahHizbOverview(surah: string): SurahHizbOverview | null {
  const span = getSurahGlobalSpan(surah);
  if (!span) return null;
  const spannedHizbs = QURAN_HIZBS.filter(
    (h) => h.endGlobal >= span.startGlobal && h.startGlobal <= span.endGlobal
  );
  const endingHizbs = QURAN_HIZBS.filter(
    (h) => h.endGlobal >= span.startGlobal && h.endGlobal <= span.endGlobal
  );

  let summaryText = '';
  if (spannedHizbs.length === 1 && endingHizbs.length === 1) {
    summaryText = `سورة ${surah} تُتمّ الحزب ${endingHizbs[0].hizb} (${formatHizbRangeBound(endingHizbs[0])})`;
  } else if (spannedHizbs.length > 1) {
    const firstH = spannedHizbs[0].hizb;
    const lastH = spannedHizbs[spannedHizbs.length - 1].hizb;
    if (endingHizbs.length > 0) {
      summaryText = `سورة ${surah} تمتد عبر ${spannedHizbs.length} أحزاب (من الحزب ${firstH} إلى ${lastH}) وتُتمّ ${endingHizbs.length} ${
        endingHizbs.length === 1 ? 'حزب' : endingHizbs.length === 2 ? 'حزبين' : 'أحزاب'
      } (${endingHizbs.map((h) => `الحزب ${h.hizb}`).join('، ')})`;
    } else {
      summaryText = `سورة ${surah} تمتد بين الحزب ${firstH} والحزب ${lastH}`;
    }
  } else if (spannedHizbs.length === 1) {
    summaryText = `سورة ${surah} تقع ضمن الحزب ${spannedHizbs[0].hizb} (ينتهي عند سورة ${spannedHizbs[0].endSurah} آية ${spannedHizbs[0].endAyah})`;
  }

  return {
    surah,
    maxAyah: span.maxAyah,
    spannedHizbs,
    endingHizbs,
    summaryText,
  };
}

export function getErrorScaleGrade(errorsCount: number): {
  label: string;
  tone: 'emerald' | 'teal' | 'amber' | 'red';
} {
  if (errorsCount <= 0) return { label: 'بدون أخطاء (ممتاز)', tone: 'emerald' };
  if (errorsCount <= 2) return { label: 'جيد جداً', tone: 'teal' };
  if (errorsCount <= 4) return { label: 'جيد', tone: 'teal' };
  if (errorsCount <= 6) return { label: 'متوسط', tone: 'amber' };
  return { label: 'يحتاج إعادة ومراجعة', tone: 'red' };
}
