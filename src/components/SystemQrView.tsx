import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, ExternalLink, Link2, Printer, QrCode, RotateCcw } from 'lucide-react';

export function SystemQrView() {
  const defaultUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://mosque-bilal.local';

  const [systemUrl, setSystemUrl] = useState(defaultUrl);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const cleanUrl = systemUrl.trim() || defaultUrl;

  useEffect(() => {
    let cancelled = false;
    setErrorMsg('');
    QRCode.toDataURL(cleanUrl, {
      width: 640,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: {
        dark: '#0b4f35',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setErrorMsg('تعذر توليد رمز QR، يرجى التحقق من صحة الرابط.');
      });
    return () => {
      cancelled = true;
    };
  }, [cleanUrl]);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(cleanUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadCard = async () => {
    if (!qrDataUrl) return;
    setDownloading(true);
    try {
      const width = 1000;
      const height = 1320;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Background
      ctx.fillStyle = '#f6f8f7';
      ctx.fillRect(0, 0, width, height);

      // Card surface
      const pad = 48;
      const cardW = width - pad * 2;
      const cardH = height - pad * 2;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(pad, pad, cardW, cardH, 36);
      ctx.fill();

      // Outer gold border
      ctx.strokeStyle = '#b68d40';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.roundRect(pad + 18, pad + 18, cardW - 36, cardH - 36, 26);
      ctx.stroke();

      // Top emerald header band
      const headerH = 260;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(pad + 18, pad + 18, cardW - 36, headerH, [24, 24, 0, 0]);
      ctx.clip();
      const grad = ctx.createLinearGradient(pad, pad, width - pad, pad + headerH);
      grad.addColorStop(0, '#083b27');
      grad.addColorStop(0.5, '#0b4f35');
      grad.addColorStop(1, '#0f6b48');
      ctx.fillStyle = grad;
      ctx.fillRect(pad + 18, pad + 18, cardW - 36, headerH);
      ctx.restore();

      // Load mosque logo
      const loadImage = (src: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = src;
        });

      try {
        const logo = await loadImage('/mosque-logo.jpg');
        const logoSize = 156;
        const logoX = width / 2 - logoSize / 2;
        const logoY = pad + headerH - logoSize / 2;

        // White circle behind logo
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(width / 2, pad + headerH, logoSize / 2 + 12, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#b68d40';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(width / 2, pad + headerH, logoSize / 2 + 12, 0, Math.PI * 2);
        ctx.stroke();

        ctx.save();
        ctx.beginPath();
        ctx.arc(width / 2, pad + headerH, logoSize / 2, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(logo, logoX, logoY, logoSize, logoSize);
        ctx.restore();
      } catch {
        // Ignore if logo fails to load
      }

      // Header text
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f3d999';
      ctx.font = 'bold 26px Cairo, sans-serif';
      ctx.fillText('المنظومة الإلكترونية لمتابعة الحفظ والمراجعة', width / 2, pad + 92);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 46px Amiri, Cairo, serif';
      ctx.fillText('مسجد بلال بن رباح', width / 2, pad + 158);

      // URL pill above QR code
      const pillY = 445;
      const pillW = 740;
      const pillH = 74;
      const pillX = width / 2 - pillW / 2;

      ctx.fillStyle = '#f1f6f3';
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, pillW, pillH, 18);
      ctx.fill();

      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, pillW, pillH, 18);
      ctx.stroke();

      ctx.fillStyle = '#0b4f35';
      ctx.font = 'bold 28px monospace';
      const displayUrl =
        cleanUrl.length > 42 ? `${cleanUrl.slice(0, 39)}...` : cleanUrl;
      ctx.fillText(displayUrl, width / 2, pillY + 47);

      // QR Code container
      const qrImg = await loadImage(qrDataUrl);
      const qrBoxSize = 510;
      const qrBoxX = width / 2 - qrBoxSize / 2;
      const qrBoxY = 555;

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 28);
      ctx.fill();

      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 28);
      ctx.stroke();

      const qrSize = 450;
      ctx.drawImage(
        qrImg,
        width / 2 - qrSize / 2,
        qrBoxY + (qrBoxSize - qrSize) / 2,
        qrSize,
        qrSize
      );

      // Footer instructions
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 30px Cairo, sans-serif';
      ctx.fillText('امسح رمز الاستجابة السريعة (QR) للدخول إلى المنظومة', width / 2, 1140);

      ctx.fillStyle = '#64748b';
      ctx.font = '600 22px Cairo, sans-serif';
      ctx.fillText('بوابة المعلمين • الإدارة • متابعة أولياء الأمور', width / 2, 1190);

      const link = document.createElement('a');
      link.download = 'mosque-bilal-qr-card.png';
      link.href = canvas.toDataURL('image/png');
      link.click();
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Control bar - hidden on print */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 no-print">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="flex-1 space-y-2">
            <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
              <QrCode className="w-5 h-5 text-[#0b4f35]" />
              <h2>إعدادات بطاقة QR للمنظومة</h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-600">
              يمكنك طباعة البطاقة أو تحميلها كصورة احترافية جاهزة للتعليق أو المشاركة مع المعلمين وأولياء الأمور.
            </p>
            <div className="pt-1">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                رابط المنظومة المعروض فوق الرمز
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[220px]">
                  <Link2 className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="url"
                    dir="ltr"
                    value={systemUrl}
                    onChange={(e) => setSystemUrl(e.target.value)}
                    placeholder={defaultUrl}
                    className="w-full pr-9 pl-3 py-2 border border-slate-300 rounded-lg text-sm font-mono text-left focus:outline-none focus:border-[#0b4f35]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setSystemUrl(defaultUrl)}
                  title="استعادة الرابط الحالي"
                  className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>الرابط الحالي</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#0b4f35]" />
                      <span className="text-[#0b4f35]">تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>نسخ الرابط</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 px-4 py-2.5 border border-[#0b4f35] text-[#0b4f35] hover:bg-[#0b4f35]/5 rounded-lg text-sm font-bold cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة البطاقة</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadCard}
              disabled={!qrDataUrl || downloading}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0b4f35] hover:bg-[#0f6b48] disabled:opacity-50 text-white rounded-lg text-sm font-bold cursor-pointer shadow-sm"
            >
              <Download className="w-4 h-4" />
              <span>{downloading ? 'جاري التجهيز...' : 'تحميل البطاقة (PNG)'}</span>
            </button>
          </div>
        </div>
        {errorMsg && <p className="mt-2 text-xs font-semibold text-red-600">{errorMsg}</p>}
      </div>

      {/* Printable Professional Card */}
      <div className="flex justify-center py-2 print:py-0">
        <div
          className="w-full max-w-[540px] bg-white rounded-3xl shadow-lg border-2 border-[#b68d40]/50 p-3 sm:p-4 print:shadow-none print:max-w-[560px]"
          style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
        >
          <div className="rounded-2xl border-2 border-[#b68d40] overflow-hidden bg-white">
            {/* Header with Logo */}
            <div
              className="relative px-6 pt-7 pb-14 text-center text-white"
              style={{
                background: 'linear-gradient(135deg, #083b27 0%, #0b4f35 55%, #0f6b48 100%)',
              }}
            >
              <p className="text-xs sm:text-sm font-semibold text-[#f3d999] tracking-wide mb-1">
                المنظومة الإلكترونية لمتابعة الحفظ والمراجعة
              </p>
              <h1 className="font-mosque text-2xl sm:text-3xl font-bold text-white">
                مسجد بلال بن رباح
              </h1>

              {/* Mosque Logo overlapping bottom edge */}
              <div className="absolute left-1/2 -translate-x-1/2 -bottom-11 w-22 h-22 sm:w-24 sm:h-24 rounded-full bg-white p-1.5 border-[3px] border-[#b68d40] shadow-md">
                <img
                  src="/mosque-logo.jpg"
                  alt="شعار منظومة مسجد بلال بن رباح"
                  className="w-full h-full rounded-full object-cover"
                />
              </div>
            </div>

            {/* Body: System Link ABOVE QR Code */}
            <div className="pt-15 pb-7 px-5 sm:px-8 flex flex-col items-center text-center">
              {/* System Link above QR */}
              <div className="w-full mb-5">
                <span className="inline-block text-[11px] font-bold text-slate-500 mb-1.5">
                  رابط الدخول المباشر للمنظومة
                </span>
                <a
                  href={cleanUrl}
                  target="_blank"
                  rel="noreferrer"
                  dir="ltr"
                  className="flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-xl bg-[#f1f6f3] border border-[#0b4f35]/20 text-[#0b4f35] font-mono text-xs sm:text-sm font-bold break-all hover:bg-[#e5efe9] transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-75 no-print" />
                  <span>{cleanUrl}</span>
                </a>
              </div>

              {/* QR Code Box */}
              <div className="p-4 bg-white rounded-2xl border-2 border-slate-200 shadow-inner">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="رمز QR للدخول إلى منظومة مسجد بلال بن رباح"
                    className="w-56 h-56 sm:w-64 sm:h-64 object-contain"
                  />
                ) : (
                  <div className="w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center text-xs text-slate-400">
                    جاري إنشاء رمز QR...
                  </div>
                )}
              </div>

              {/* Footer note */}
              <div className="mt-5 space-y-1">
                <p className="text-sm sm:text-base font-bold text-slate-900">
                  امسح رمز الاستجابة السريعة (QR) للوصول السريع
                </p>
                <p className="text-xs font-semibold text-slate-500">
                  بوابة المعلمين • الإدارة العامة • متابعة أولياء الأمور
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
