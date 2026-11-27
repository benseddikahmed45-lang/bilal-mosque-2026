import { useState } from 'react';
import { Check, Copy, Download, ExternalLink, Laptop, MonitorDown, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  if (isInstalled) return null;

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const isMobileUA =
    typeof navigator !== 'undefined' &&
    /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent);

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setShowGuide(true);
      }
    } else {
      setShowGuide(true);
    }
  };

  const handleCopyUrl = async () => {
    if (!appUrl || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <>
      {variant === 'card' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full flex items-center justify-between gap-3 p-3 rounded-xl border border-[#b68d40]/50 bg-white hover:bg-[#faf8f3] shadow-sm transition-all cursor-pointer text-right group"
          title="تثبيت التطبيق كأيقونة مستقلة على سطح المكتب أو الهاتف"
        >
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="أيقونة تطبيق مسجد بلال بن رباح"
              className="w-12 h-12 rounded-xl shadow-sm border border-slate-200 shrink-0 group-hover:scale-105 transition-transform"
            />
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 truncate">
                {isInstallable
                  ? 'اضغط لتثبيت التطبيق على سطح المكتب والهاتف'
                  : 'تثبيت أيقونة التطبيق على سطح المكتب'}
              </div>
              <div className="text-xs text-slate-600 mt-0.5 truncate">
                يُفتح في نافذة برنامج مستقل على سطح المكتب ويعمل دون إنترنت
              </div>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0b4f35] group-hover:bg-[#0f6b48] text-white text-xs font-bold shrink-0">
            <Download className="w-3.5 h-3.5" />
            <span>تثبيت</span>
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className={`inline-flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            isInstallable
              ? 'border-[#b68d40]/60 bg-[#b68d40]/15 text-[#7a5a1e] hover:bg-[#b68d40]/25'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
          title="تثبيت التطبيق كأيقونة على سطح المكتب أو الهاتف"
        >
          <img
            src="/pwa-192x192.png"
            alt=""
            className="w-4 h-4 rounded-sm shrink-0 border border-slate-200"
          />
          <span className="sm:hidden">تثبيت</span>
          <span className="hidden sm:inline">
            {isInstallable ? 'تثبيت على سطح المكتب' : 'أيقونة سطح المكتب'}
          </span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-xl bg-white p-5 border border-slate-200 shadow-xl space-y-4 text-right"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <img
                  src="/pwa-192x192.png"
                  alt="أيقونة التطبيق"
                  className="w-9 h-9 rounded-lg border border-slate-200 shrink-0"
                />
                <h3 id="pwa-install-guide-title" className="text-base font-bold text-slate-900">
                  تحويل المنظومة إلى تطبيق على سطح المكتب
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="إغلاق"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInIframe && appUrl && (
              <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 space-y-2.5">
                <p className="text-xs font-semibold text-[#0b4f35] leading-relaxed">
                  أنت تفتح المنظومة حالياً داخل نافذة المعاينة. افتحها في نافذة متصفح مستقلة
                  ليظهر لك زر <strong>التثبيت المباشر على سطح المكتب</strong>:
                </p>
                <div className="flex items-center gap-2">
                  <a
                    href={appUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#0b4f35] hover:bg-[#0f6b48] text-white text-xs font-bold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>فتح في المتصفح للتثبيت</span>
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="inline-flex items-center gap-1 py-2 px-3 rounded-lg bg-white border border-emerald-300 text-[#0b4f35] text-xs font-bold cursor-pointer"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedLink ? 'تم النسخ' : 'نسخ الرابط'}</span>
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-3 text-sm text-slate-700 leading-relaxed">
              {!isMobileUA && (
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex items-center gap-2 font-bold text-[#0b4f35]">
                    <MonitorDown className="w-4 h-4 shrink-0" />
                    <span>تثبيت كبرنامج على سطح المكتب (Windows / Mac)</span>
                  </div>
                  <ol className="text-xs text-slate-700 space-y-1.5 list-decimal list-inside">
                    <li>
                      افتح التطبيق في متصفح <strong>Google Chrome</strong> أو{' '}
                      <strong>Microsoft Edge</strong>.
                    </li>
                    <li>
                      اضغط على أيقونة <strong>تثبيت التطبيق</strong> في شريط العنوان أعلى المتصفح،
                      أو من القائمة (⋮ / ⋯) اختر:
                      <br />
                      • <strong>Edge:</strong> التطبيقات ← تثبيت هذا الموقع كتطبيق ← فعّل{' '}
                      <strong>إنشاء اختصار على سطح المكتب</strong>.
                      <br />
                      • <strong>Chrome:</strong> حفظ ومشاركة ← تثبيت الصفحة كتطبيق (أو إنشاء اختصار
                      مع تفعيل «فتح كنافذة»).
                    </li>
                    <li>
                      ستظهر أيقونة <strong>مسجد بلال</strong> مباشرة على <strong>سطح المكتب</strong>{' '}
                      وتفتح في نافذة مستقلة دون إنترنت.
                    </li>
                  </ol>
                </div>
              )}

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex items-center gap-2 font-bold text-[#0b4f35]">
                  <Smartphone className="w-4 h-4 shrink-0" />
                  <span>على الهاتف (Android / iPhone)</span>
                </div>
                {isIOS ? (
                  <p className="text-xs text-slate-600">
                    ١. افتح التطبيق في متصفح <strong>Safari</strong> ثم اضغط زر{' '}
                    <strong>المشاركة</strong>.
                    <br />
                    ٢. اختر <strong>إضافة إلى الشاشة الرئيسية</strong>.
                  </p>
                ) : (
                  <p className="text-xs text-slate-600">
                    • <strong>أندرويد (Chrome):</strong> القائمة (⋮) ← <strong>تثبيت التطبيق</strong>.
                    <br />• <strong>آيفون (Safari):</strong> زر المشاركة ←{' '}
                    <strong>إضافة إلى الشاشة الرئيسية</strong>.
                  </p>
                )}
              </div>

              {isMobileUA && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex items-center gap-2 font-bold text-[#0b4f35]">
                    <Laptop className="w-4 h-4 shrink-0" />
                    <span>على الحاسوب (سطح المكتب)</span>
                  </div>
                  <p className="text-xs text-slate-600">
                    افتح الرابط في Chrome أو Edge على حاسوبك ثم اضغط أيقونة التثبيت في شريط العنوان
                    لوضع الأيقونة على سطح المكتب.
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 rounded-lg bg-[#0b4f35] hover:bg-[#0f6b48] text-white text-sm font-bold cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        </div>
      )}
    </>
  );
}
