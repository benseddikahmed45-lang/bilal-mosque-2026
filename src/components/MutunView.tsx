import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookText, CheckCircle2, Download, ScrollText, Search } from 'lucide-react';

interface MatnVerse {
  num: number;
  sadr: string;
  ajuz: string;
}

interface MatnSection {
  title: string;
  verses: MatnVerse[];
}

interface MatnBook {
  id: 'tuhfah' | 'jazariyyah';
  title: string;
  author: string;
  totalVerses: number;
  sections: MatnSection[];
}

interface MutunPayload {
  tuhfah: MatnBook;
  jazariyyah: MatnBook;
}

type MatnId = 'tuhfah' | 'jazariyyah';
type MutunFontStyle = 'naskh' | 'cairo' | 'amiri';

const MUTUN_FONT_CLASS: Record<MutunFontStyle, string> = {
  naskh: 'font-mutun-naskh',
  cairo: 'font-mutun-cairo',
  amiri: 'font-mutun-amiri',
};

const MUTUN_CACHE_NAME = 'mosque-bilal-mutun-v1';

function toArabicIndicDigits(n: number): string {
  return String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

function normalizeSearchQuery(s: string): string {
  return s
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ىےی]/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchMutunWithCache(): Promise<MutunPayload> {
  const url = '/quran/mutun.json';
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(MUTUN_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached && !navigator.onLine) {
        return (await cached.json()) as MutunPayload;
      }
      const res = await fetch(url);
      if (res.ok) {
        await cache.put(url, res.clone());
        return (await res.json()) as MutunPayload;
      }
      if (cached) {
        return (await cached.json()) as MutunPayload;
      }
    } catch {
      // Fallback to direct fetch
    }
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as MutunPayload;
}

export function MutunView() {
  const [activeMatn, setActiveMatn] = useState<MatnId>('tuhfah');
  const [mutunData, setMutunData] = useState<MutunPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string>('');
  const [selectedSectionIdx, setSelectedSectionIdx] = useState<number>(-1);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [fontScale, setFontScale] = useState<number>(24);
  const [fontStyle, setFontStyle] = useState<MutunFontStyle>('naskh');
  const [cachedOffline, setCachedOffline] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    (async () => {
      try {
        const data = await fetchMutunWithCache();
        if (!cancelled) {
          setMutunData(data);
          setCachedOffline(typeof caches !== 'undefined');
        }
      } catch {
        if (!cancelled) {
          setLoadError('تعذر تحميل ملف المتون. تأكد من الاتصال بالإنترنت.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setSelectedSectionIdx(-1);
    setSearchQuery('');
  }, [activeMatn]);

  const handleSaveOffline = useCallback(async () => {
    if (typeof caches === 'undefined') return;
    try {
      const cache = await caches.open(MUTUN_CACHE_NAME);
      const res = await fetch('/quran/mutun.json');
      if (res.ok) {
        await cache.put('/quran/mutun.json', res);
        setCachedOffline(true);
      }
    } catch {
      // Ignore if offline already
    }
  }, []);

  const activeBook = mutunData ? mutunData[activeMatn] : null;

  const filteredSections = useMemo(() => {
    if (!activeBook) return [];
    const q = normalizeSearchQuery(searchQuery);
    return activeBook.sections
      .map((sec, idx) => ({ sec, idx }))
      .filter(({ idx }) => selectedSectionIdx === -1 || idx === selectedSectionIdx)
      .map(({ sec }) => ({
        title: sec.title,
        verses: q
          ? sec.verses.filter(
              (v) =>
                normalizeSearchQuery(v.sadr).includes(q) ||
                normalizeSearchQuery(v.ajuz).includes(q) ||
                String(v.num) === q
            )
          : sec.verses,
      }))
      .filter((s) => s.verses.length > 0);
  }, [activeBook, selectedSectionIdx, searchQuery]);

  return (
    <div className="space-y-5">
      {/* Header & Matn Selector */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">المتون العلمية في التجويد</h1>
            <p className="text-sm text-slate-600 mt-1">
              متن تحفة الأطفال للشيخ سليمان الجمزوري (٦١ بيتاً) · متن المقدمة الجزرية للإمام ابن الجزري (١٠٨ أبيات)
            </p>
          </div>

          {typeof caches !== 'undefined' && (
            <button
              type="button"
              onClick={handleSaveOffline}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer shrink-0 ${
                cachedOffline
                  ? 'bg-emerald-50 border-emerald-200 text-[#0b4f35]'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {cachedOffline ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-[#0b4f35]" />
                  <span>المتون محفوظة للقراءة دون اتصال</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4 text-[#0b4f35]" />
                  <span>حفظ المتون دون اتصال</span>
                </>
              )}
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setActiveMatn('tuhfah')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-colors cursor-pointer ${
              activeMatn === 'tuhfah'
                ? 'bg-[#0b4f35] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <ScrollText className="w-4 h-4" />
            <span>متن تحفة الأطفال (٦١ بيتاً)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveMatn('jazariyyah')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-colors cursor-pointer ${
              activeMatn === 'jazariyyah'
                ? 'bg-[#0b4f35] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <BookText className="w-4 h-4" />
            <span>متن المقدمة الجزرية (١٠٨ أبيات)</span>
          </button>
        </div>
      </div>

      {loadError && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-3 text-sm font-semibold">
          {loadError}
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
          جاري تحميل المتون...
        </div>
      ) : (
        activeBook && (
          <div className="space-y-4">
            {/* Book Toolbar */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="font-mosque text-xl font-bold text-[#0b4f35]">{activeBook.title}</h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {activeBook.author} · عدد الأبيات: {toArabicIndicDigits(activeBook.totalVerses)} بيتاً
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedSectionIdx}
                  onChange={(e) => setSelectedSectionIdx(Number(e.target.value))}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-bold text-slate-800 bg-white focus:outline-none focus:border-[#0b4f35]"
                >
                  <option value={-1}>جميع الأبواب ({activeBook.sections.length})</option>
                  {activeBook.sections.map((sec, idx) => (
                    <option key={sec.title} value={idx}>
                      {sec.title} ({sec.verses.length})
                    </option>
                  ))}
                </select>

                <div className="relative w-full sm:w-auto">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ابحث في الأبيات..."
                    className="pr-8 pl-3 py-2 border border-slate-300 rounded-lg text-xs w-full sm:w-48 focus:outline-none focus:border-[#0b4f35]"
                  />
                </div>

                <select
                  value={fontStyle}
                  onChange={(e) => setFontStyle(e.target.value as MutunFontStyle)}
                  aria-label="نوع الخط"
                  className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-bold text-slate-800 bg-white focus:outline-none focus:border-[#0b4f35]"
                >
                  <option value="naskh">الخط: نسخ واضح</option>
                  <option value="cairo">الخط: حديث واضح</option>
                  <option value="amiri">الخط: أميري</option>
                </select>

                <div className="inline-flex items-center border border-slate-300 rounded-lg overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setFontScale((s) => Math.max(18, s - 2))}
                    className="px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    title="تصغير الخط"
                  >
                    أ-
                  </button>
                  <span className="px-2 text-xs font-bold text-slate-500 border-x border-slate-200 tabular-nums">
                    {fontScale}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFontScale((s) => Math.min(38, s + 2))}
                    className="px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    title="تكبير الخط"
                  >
                    أ+
                  </button>
                </div>
              </div>
            </div>

            {/* Sections */}
            <div className="space-y-4">
              {filteredSections.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
                  لا توجد أبيات مطابقة للبحث.
                </div>
              ) : (
                filteredSections.map((sec) => (
                  <section
                    key={sec.title}
                    className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                  >
                    <div className="bg-[#f4efe4] border-b border-[#e2dfd5] px-5 py-3 flex items-center justify-between">
                      <h3 className="font-mosque text-xl font-bold text-[#0b4f35]">{sec.title}</h3>
                      <span className="text-xs font-semibold text-slate-700 tabular-nums">
                        {toArabicIndicDigits(sec.verses.length)} أبيات
                      </span>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {sec.verses.map((v) => (
                        <div
                          key={v.num}
                          className="px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3.5 hover:bg-slate-50/80"
                        >
                          <div className="w-8 h-8 rounded-full bg-[#f4efe4] border border-[#e5d8ba] text-[#7a5c20] flex items-center justify-center text-xs font-bold shrink-0 tabular-nums">
                            {toArabicIndicDigits(v.num)}
                          </div>

                          <div
                            className={`flex-1 grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-5 ${MUTUN_FONT_CLASS[fontStyle]} text-slate-950`}
                            style={{ fontSize: `${fontScale}px` }}
                          >
                            <div className="text-right">{v.sadr}</div>
                            <div
                              aria-hidden="true"
                              className="hidden md:block text-[#b68d40] text-sm select-none px-1"
                            >
                              ✦
                            </div>
                            <div className="text-right">{v.ajuz}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                ))
              )}
            </div>
          </div>
        )
      )}
    </div>
  );
}
