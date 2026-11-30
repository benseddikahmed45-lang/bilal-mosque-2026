import { useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff, Lock, ShieldCheck, Users, Wifi, WifiOff } from 'lucide-react';
import type { GroupInfo } from '../types.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface LoginViewProps {
  adminConfigured: boolean;
  groups: GroupInfo[];
  isOnline: boolean;
  serverAvailable?: boolean;
  pendingCount: number;
  cachedRoleKeys?: string[];
  loading: boolean;
  errorMsg: string;
  onSetupAdmin: (password: string) => Promise<void>;
  onLogin: (role: string, password: string) => Promise<void>;
  onParentLogin: (guardianName: string, phone: string) => Promise<void>;
}

export function LoginView({
  adminConfigured,
  groups,
  isOnline,
  serverAvailable = true,
  pendingCount,
  cachedRoleKeys = [],
  loading,
  errorMsg,
  onSetupAdmin,
  onLogin,
  onParentLogin,
}: LoginViewProps) {
  const [role, setRole] = useState<string>('admin');
  const [showParentBox, setShowParentBox] = useState(false);
  const isRoleCachedOffline = cachedRoleKeys.includes(role);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [localError, setLocalError] = useState('');

  const handleSetupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError('');
    if (password.trim().length < 4) {
      setLocalError('يرجى إدخال كلمة مرور لا تقل عن 4 أحرف.');
      return;
    }
    if (password.trim() !== confirmPassword.trim()) {
      setLocalError('كلمتا المرور غير متطابقتين.');
      return;
    }
    await onSetupAdmin(password.trim());
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError('');
    if (!password.trim()) {
      setLocalError('يرجى إدخال كلمة المرور أولاً.');
      return;
    }
    await onLogin(role, password.trim());
  };

  const handleParentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError('');
    if (!guardianName.trim() || !parentPhone.trim()) {
      setLocalError('يرجى إدخال اسم ولي الأمر ورقم الهاتف المسجلين.');
      return;
    }
    await onParentLogin(guardianName.trim(), parentPhone.trim());
  };

  const displayError = localError || errorMsg;

  return (
    <div className="min-h-screen flex flex-col justify-between bg-[#f6f8f7] px-4 py-10">
      <div className="max-w-md w-full mx-auto my-auto">
        <div className="text-center mb-8">
          <div className="mx-auto mb-3 w-24 h-24 rounded-2xl overflow-hidden bg-white border-2 border-[#0b4f35]/20 shadow-md p-1">
            <img
              src="/mosque-logo.jpg"
              alt="شعار مسجد بلال بن رباح"
              className="w-full h-full object-contain rounded-xl"
            />
          </div>
          <p className="text-sm font-semibold text-[#0b4f35] mb-1">
            منظومة متابعة تحفيظ القرآن الكريم
          </p>
          <h1 className="font-mosque text-3xl sm:text-4xl font-bold text-slate-900">
            مسجد بلال بن رباح
          </h1>
          <div className="mt-3 flex items-center justify-center gap-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              {!serverAvailable ? (
                <>
                  <Wifi className="w-3.5 h-3.5 text-emerald-700" />
                  <span>وضع مستقل (محلي على الجهاز)</span>
                </>
              ) : isOnline ? (
                <>
                  <Wifi className="w-3.5 h-3.5 text-emerald-700" />
                  <span>متصل بالإدارة</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-amber-700" />
                  <span>وضع دون اتصال</span>
                </>
              )}
            </span>
            {pendingCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-700 font-semibold tabular-nums">
                  {pendingCount} تعديلات محفوظة بانتظار الإرسال
                </span>
              </>
            )}
          </div>
          <div className="mt-4">
            <PWAInstallButton variant="card" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm">
          {!adminConfigured && (isOnline || !serverAvailable) ? (
            <form onSubmit={handleSetupSubmit} className="space-y-5">
              <div className="flex items-start gap-3 pb-4 border-b border-slate-100">
                <div className="w-10 h-10 rounded-lg bg-[#0b4f35]/10 text-[#0b4f35] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    إعداد كلمة مرور الإدارة لأول مرة
                  </h2>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    أنشئ كلمة مرور خاصة بالإدارة العامة لتأمين المنظومة وإدارة الأفواج والطلاب.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  كلمة مرور الإدارة الجديدة
                </label>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="أدخل 4 أحرف على الأقل..."
                    className="w-full px-3.5 py-2.5 pl-10 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#0b4f35] focus:ring-2 focus:ring-[#0b4f35]/15"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  تأكيد كلمة المرور
                </label>
                <input
                  type={showPass ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="أعد كتابة كلمة المرور..."
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#0b4f35] focus:ring-2 focus:ring-[#0b4f35]/15"
                />
              </div>

              {displayError && (
                <p className="text-sm font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {displayError}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-[#0b4f35] hover:bg-[#0f6b48] disabled:opacity-60 text-white font-bold rounded-lg text-sm transition-colors cursor-pointer"
              >
                {loading ? 'جاري الحفظ...' : 'حفظ والدخول للإدارة العامة'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLoginSubmit} className="space-y-5">
              <div className="flex items-center gap-2.5 pb-4 border-b border-slate-100">
                <Lock className="w-5 h-5 text-[#0b4f35]" />
                <h2 className="text-lg font-bold text-slate-900">تسجيل الدخول للمنظومة</h2>
              </div>

              <div>
                <label
                  htmlFor="login-role"
                  className="block text-sm font-semibold text-slate-700 mb-1.5"
                >
                  الحساب / الفوج
                </label>
                <select
                  id="login-role"
                  value={role}
                  onChange={(e) => {
                    setRole(e.target.value);
                    setLocalError('');
                  }}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:border-[#0b4f35] focus:ring-2 focus:ring-[#0b4f35]/15"
                >
                  <option value="admin">الإدارة العامة (تحكم كامل)</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} {g.teacher ? `(${g.teacher})` : ''}
                    </option>
                  ))}
                </select>
                <p className="text-xs mt-1.5 text-slate-500">
                  {isRoleCachedOffline
                    ? 'هذا الحساب مفعّل على هذا الجهاز ويعمل بشكل كامل حتى دون إنترنت.'
                    : 'سجّل الدخول مرة واحدة أثناء الاتصال بالإنترنت لتفعيل العمل دون اتصال على هذا الجهاز.'}
                </p>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-sm font-semibold text-slate-700 mb-1.5"
                >
                  كلمة المرور
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="أدخل كلمة المرور الخاصة بك..."
                    className="w-full px-3.5 py-2.5 pl-10 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#0b4f35] focus:ring-2 focus:ring-[#0b4f35]/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {displayError && !showParentBox && (
                <p className="text-sm font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {displayError}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-[#0b4f35] hover:bg-[#0f6b48] disabled:opacity-60 text-white font-bold rounded-lg text-sm transition-colors cursor-pointer"
              >
                {loading ? 'جاري التحقق...' : 'دخول للمنظومة'}
              </button>
            </form>
          )}
        </div>

        {/* Dedicated Green Parent Portal Box */}
        <div className="mt-4">
          {!showParentBox ? (
            <button
              type="button"
              onClick={() => {
                setShowParentBox(true);
                setLocalError('');
              }}
              className="w-full bg-gradient-to-l from-[#0b4f35] to-[#137a52] hover:from-[#0a452e] hover:to-[#0f6b48] text-white rounded-xl p-4 sm:p-5 shadow-sm hover:shadow-md transition-all flex items-center justify-between gap-3 text-right cursor-pointer border border-emerald-700/30"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5 text-white" />
                </div>
                <div>
                  <p className="text-base font-bold leading-snug">
                    بوابة ولي الأمر (متابعة الأبناء)
                  </p>
                  <p className="text-xs text-emerald-100 mt-0.5">
                    اضغط هنا للدخول بالاسم ورقم الهاتف
                  </p>
                </div>
              </div>
              <span className="px-3 py-1.5 rounded-lg bg-white/15 text-xs font-bold shrink-0">
                دخول
              </span>
            </button>
          ) : (
            <div className="bg-white border-2 border-[#0b4f35] rounded-xl overflow-hidden shadow-sm">
              <div className="bg-[#0b4f35] text-white px-5 py-3.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-5 h-5" />
                  <h2 className="text-base font-bold">دخول ولي الأمر</h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowParentBox(false);
                    setLocalError('');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-bold text-emerald-100 hover:text-white cursor-pointer"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>إغلاق</span>
                </button>
              </div>
              <form onSubmit={handleParentSubmit} className="p-5 space-y-4">
                <div>
                  <label
                    htmlFor="parent-guardian-name"
                    className="block text-sm font-semibold text-slate-700 mb-1.5"
                  >
                    اسم ولي الأمر
                  </label>
                  <input
                    id="parent-guardian-name"
                    type="text"
                    value={guardianName}
                    onChange={(e) => setGuardianName(e.target.value)}
                    placeholder="أدخل اسم الولي كما هو مسجل..."
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#0b4f35] focus:ring-2 focus:ring-[#0b4f35]/15"
                    autoFocus
                  />
                </div>
                <div>
                  <label
                    htmlFor="parent-phone"
                    className="block text-sm font-semibold text-slate-700 mb-1.5"
                  >
                    رقم الهاتف
                  </label>
                  <input
                    id="parent-phone"
                    type="tel"
                    dir="ltr"
                    value={parentPhone}
                    onChange={(e) => setParentPhone(e.target.value)}
                    placeholder="0550000001"
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm text-right focus:outline-none focus:border-[#0b4f35] focus:ring-2 focus:ring-[#0b4f35]/15"
                  />
                </div>
                {displayError && (
                  <p className="text-sm font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {displayError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 bg-[#0b4f35] hover:bg-[#0f6b48] disabled:opacity-60 text-white font-bold rounded-lg text-sm transition-colors cursor-pointer"
                >
                  {loading ? 'جاري البحث...' : 'دخول لمتابعة الأبناء'}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>

      <footer className="text-center text-xs text-slate-500 mt-8">
        جميع التعديلات تُحفظ تلقائياً على جهازك وتُرسل للإدارة عند الاتصال بالإنترنت
      </footer>
    </div>
  );
}
