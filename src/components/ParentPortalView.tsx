import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookMarked,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  LogOut,
  MessageSquareText,
  ShieldCheck,
  User,
} from 'lucide-react';
import type {
  AuthUser,
  DailyRecord,
  GroupInfo,
  ParentNote,
  RevisionRecord,
  Student,
} from '../types.ts';
import { formatRevisionEntryText, isAbsentAttendance } from '../lib/offlineStore.ts';
import { StudentAvatar } from './StudentAvatar.tsx';

interface ParentPortalViewProps {
  currentUser: AuthUser;
  groups: GroupInfo[];
  students: Student[];
  records: DailyRecord[];
  revisions: RevisionRecord[];
  parentNotes?: ParentNote[];
  initialShowWelcome?: boolean;
  onWelcomeDone?: () => void;
  onLogout: () => void;
}

export function ParentPortalView({
  currentUser,
  groups,
  students,
  records,
  revisions,
  parentNotes = [],
  initialShowWelcome = false,
  onWelcomeDone,
  onLogout,
}: ParentPortalViewProps) {
  const [showWelcome, setShowWelcome] = useState(initialShowWelcome);
  const [secondsLeft, setSecondsLeft] = useState(10);

  useEffect(() => {
    if (!showWelcome) return;
    if (secondsLeft <= 0) {
      setShowWelcome(false);
      onWelcomeDone?.();
      return;
    }
    const timer = window.setTimeout(() => {
      setSecondsLeft((s) => s - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [showWelcome, secondsLeft, onWelcomeDone]);
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    () => students[0]?.id || ''
  );

  const activeStudent = useMemo(
    () => students.find((s) => s.id === selectedStudentId) || students[0] || null,
    [students, selectedStudentId]
  );

  const groupMap = useMemo(() => {
    const map = new Map<string, GroupInfo>();
    for (const g of groups) map.set(g.id, g);
    return map;
  }, [groups]);

  const studentRecords = useMemo(() => {
    if (!activeStudent) return [];
    return records
      .filter((r) => r.studentId === activeStudent.id)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [records, activeStudent]);

  const studentRevisions = useMemo(() => {
    if (!activeStudent) return [];
    return revisions
      .filter((r) => r.studentId === activeStudent.id)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [revisions, activeStudent]);

  const studentDirectNotes = useMemo(() => {
    if (!activeStudent) return [];
    return parentNotes
      .filter((n) => n.studentId === activeStudent.id)
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [parentNotes, activeStudent]);

  const stats = useMemo(() => {
    let presentDays = 0;
    let lateDays = 0;
    let absentDays = 0;
    let unexcusedDays = 0;
    let hifzSessions = 0;
    let totalErrors = 0;
    const completedSurahs = new Set<string>();

    for (const r of studentRecords) {
      if (r.attendance === 'حاضر') presentDays += 1;
      else if (r.attendance === 'متأخر') lateDays += 1;
      else if (r.attendance === 'غائب') absentDays += 1;
      else if (r.attendance === 'غياب غير مبرر' || r.attendance === 'غياب مبرر') unexcusedDays += 1;

      for (const h of r.hifzList || []) {
        if (h.surah && h.surah !== 'لم يحفظ اليوم') {
          hifzSessions += 1;
          if (typeof h.errorsCount === 'number') totalErrors += h.errorsCount;
          if (h.surahCompleted) completedSurahs.add(h.surah);
        }
      }
    }

    const latestBehavior = studentRecords.find((r) => !isAbsentAttendance(r.attendance))?.behavior;
    const teacherNotes = studentRecords.filter((r) => r.notes && r.notes.trim().length > 0);

    return {
      presentDays,
      lateDays,
      absentDays,
      unexcusedDays,
      hifzSessions,
      totalErrors,
      completedSurahs: Array.from(completedSurahs),
      latestBehavior,
      teacherNotes,
    };
  }, [studentRecords]);

  const activeGroup = activeStudent ? groupMap.get(activeStudent.groupId) : undefined;

  if (showWelcome) {
    const progressPct = Math.round(((10 - secondsLeft) / 10) * 100);
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#0b4f35] via-[#0e6041] to-[#083926] text-white flex flex-col items-center justify-center px-4 py-8">
        <div className="max-w-2xl w-full bg-white/10 backdrop-blur-md border border-white/20 rounded-3xl p-6 sm:p-10 shadow-2xl text-center space-y-6">
          <div className="mx-auto w-28 h-28 sm:w-32 sm:h-32 rounded-2xl bg-white p-1.5 shadow-lg border-2 border-[#d4af37]/70 overflow-hidden">
            <img
              src="/mosque-logo.jpg"
              alt="شعار مسجد بلال بن رباح"
              className="w-full h-full object-contain rounded-xl"
            />
          </div>

          <div className="space-y-4">
            <h1 className="font-mosque text-2xl sm:text-3xl font-bold text-[#f7e3a1] leading-snug">
              مرحباً بكم في المنصة الرقمية لمسجد بلال بن رباح
            </h1>

            <p className="text-base sm:text-lg font-bold text-emerald-100">
              نحييكم بتحية الإسلام: السلام عليكم ورحمة الله تعالى وبركاته
            </p>

            <p className="text-sm sm:text-base text-white/95 leading-loose">
              ويسعدنا انضمامكم إلينا في هذه المساحة التفاعلية المخصصة لمتابعة المسيرة القرآنية
              والتربوية لأبنائكم، هدفنا أن نكون جسر تواصل دائم بين المسجد والأسرة لنواكب معاً
              خطواتهم نحو حفظ كتاب الله وتنشئتهم على القيم النبيلة.
            </p>

            <p className="font-mosque text-lg sm:text-xl font-bold text-[#f7e3a1] pt-1">
              نسأل الله أن يبارك فيهم ويجعلهم من أهل القرآن وخاصته.
            </p>
          </div>

          <div className="pt-2 space-y-3">
            <div className="w-full max-w-xs mx-auto bg-white/15 rounded-full h-2 overflow-hidden">
              <div
                className="bg-[#f7e3a1] h-full transition-all duration-1000 ease-linear"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <span className="text-xs text-emerald-100 tabular-nums">
                سيتم الدخول تلقائياً خلال {secondsLeft} ثوانٍ...
              </span>
              <button
                type="button"
                onClick={() => {
                  setShowWelcome(false);
                  onWelcomeDone?.();
                }}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-white text-[#0b4f35] hover:bg-emerald-50 font-bold text-sm shadow transition-colors cursor-pointer"
              >
                <span>دخول الآن</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f6f8f7] text-slate-900 flex flex-col">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/mosque-logo.jpg"
              alt="شعار مسجد بلال بن رباح"
              className="w-10 h-10 rounded-xl object-contain border border-slate-200 bg-white p-0.5 shrink-0"
            />
            <div className="min-w-0">
              <h1 className="font-mosque text-xl sm:text-2xl font-bold text-[#0b4f35] truncate">
                مسجد بلال بن رباح
              </h1>
              <p className="text-xs text-slate-500 truncate">
                بوابة ولي الأمر: {currentUser.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>خروج</span>
          </button>
        </div>
      </header>

      <main className="max-w-5xl w-full mx-auto px-4 py-6 space-y-6 flex-1">
        {students.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            لا يوجد طلاب مسجلون لهذا الحساب حالياً.
          </div>
        ) : (
          <>
            {students.length > 1 && (
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs font-bold text-slate-500 mb-2.5">
                  الأبناء المسجلون ({students.length}) — اختر الابن لعرض تفاصيله:
                </p>
                <div className="flex flex-wrap gap-2">
                  {students.map((st) => {
                    const grp = groupMap.get(st.groupId);
                    const isSelected = activeStudent?.id === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setSelectedStudentId(st.id)}
                        className={`flex items-center gap-2.5 px-3.5 py-2 rounded-lg border text-right transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#0b4f35] text-white border-[#0b4f35]'
                            : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <User className="w-4 h-4 shrink-0" />
                        <div>
                          <p className="text-sm font-bold leading-tight">{st.name}</p>
                          <p
                            className={`text-[11px] ${
                              isSelected ? 'text-emerald-100' : 'text-slate-500'
                            }`}
                          >
                            {grp?.name || 'فوج غير محدد'}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeStudent && (
              <>
                <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <StudentAvatar
                      name={activeStudent.name}
                      photo={activeStudent.photo}
                      size="md"
                    />
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">
                        {activeStudent.name}
                      </h2>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {activeGroup?.name || 'فوج غير محدد'}
                        {activeGroup?.teacher ? ` · المعلم: ${activeGroup.teacher}` : ''}
                      </p>
                    </div>
                  </div>
                  {stats.latestBehavior && (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold self-start sm:self-center">
                      <ShieldCheck className="w-4 h-4" />
                      <span>آخر تقييم سلوك: {stats.latestBehavior}</span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="bg-white border border-slate-200 rounded-xl p-4">
                    <p className="text-xs font-semibold text-slate-500">أيام الحضور</p>
                    <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
                      {stats.presentDays}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      تأخر: {stats.lateDays} يوم
                    </p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-4">
                    <p className="text-xs font-semibold text-slate-500">أيام الغياب</p>
                    <p className="text-2xl font-bold text-red-700 mt-1 tabular-nums">
                      {stats.absentDays + stats.unexcusedDays}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      غائب: {stats.absentDays} · غير مبرر: {stats.unexcusedDays}
                    </p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-4">
                    <p className="text-xs font-semibold text-slate-500">حصص الحفظ</p>
                    <p className="text-2xl font-bold text-[#0b4f35] mt-1 tabular-nums">
                      {stats.hifzSessions}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      سور مكتملة: {stats.completedSurahs.length}
                    </p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-4">
                    <p className="text-xs font-semibold text-slate-500">أخطاء الحفظ</p>
                    <p className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
                      {stats.totalErrors}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      إجمالي الأخطاء المسجلة
                    </p>
                  </div>
                </div>

                {/* Teacher personal notes for the student */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-center gap-2 text-slate-900">
                    <MessageSquareText className="w-4 h-4 text-[#0b4f35]" />
                    <h3 className="text-sm font-bold">
                      ملاحظات المعلم الخاصة بالطالب
                    </h3>
                  </div>

                  {studentDirectNotes.length > 0 && (
                    <div className="space-y-2">
                      {studentDirectNotes.map((n) => (
                        <div
                          key={n.id}
                          className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-950 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs text-emerald-800 font-bold">
                            <span>رسالة من: {n.senderName}</span>
                            <span className="tabular-nums font-normal">
                              {new Date(n.createdAt).toLocaleDateString('ar-DZ')}
                            </span>
                          </div>
                          <p className="leading-relaxed">{n.message}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {activeStudent.notes && activeStudent.notes.trim() ? (
                    <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-950 leading-relaxed">
                      <p className="text-xs font-bold text-amber-800 mb-1">
                        ملاحظة ملف الطالب:
                      </p>
                      <p>{activeStudent.notes}</p>
                    </div>
                  ) : null}

                  {stats.teacherNotes.length > 0 ? (
                    <div className="space-y-2">
                      {stats.teacherNotes.map((r) => (
                        <div
                          key={r.id}
                          className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <p>{r.notes}</p>
                          <span className="text-xs font-semibold text-slate-500 shrink-0 tabular-nums">
                            {r.date}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    studentDirectNotes.length === 0 &&
                    !activeStudent.notes?.trim() && (
                      <p className="text-xs text-slate-500">
                        لا توجد ملاحظات مسجلة من المعلم حتى الآن.
                      </p>
                    )
                  )}
                </div>

                {/* Attendance & Behavior log */}
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center gap-2">
                    <CalendarDays className="w-4 h-4 text-[#0b4f35]" />
                    <h3 className="text-sm font-bold text-slate-800">
                      سجل الحضور والغياب والسلوك ({studentRecords.length})
                    </h3>
                  </div>
                  {studentRecords.length === 0 ? (
                    <p className="p-6 text-center text-sm text-slate-500">
                      لا توجد سجلات يومية مسجلة بعد.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-right">
                        <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="py-2.5 px-4">التاريخ</th>
                            <th className="py-2.5 px-4">الحضور</th>
                            <th className="py-2.5 px-4">السلوك</th>
                            <th className="py-2.5 px-4">الحفظ وأخطاء الحفظ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {studentRecords.map((r) => {
                            const hifzItems = (r.hifzList || []).filter(
                              (h) => h.surah && h.surah !== 'لم يحفظ اليوم'
                            );
                            const isAbs = isAbsentAttendance(r.attendance);
                            return (
                              <tr key={r.id} className="hover:bg-slate-50/70">
                                <td className="py-3 px-4 font-semibold tabular-nums whitespace-nowrap">
                                  {r.date}
                                </td>
                                <td className="py-3 px-4 whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold ${
                                      r.attendance === 'حاضر'
                                        ? 'bg-emerald-50 text-emerald-800'
                                        : r.attendance === 'متأخر'
                                        ? 'bg-amber-50 text-amber-800'
                                        : 'bg-red-50 text-red-800'
                                    }`}
                                  >
                                    {isAbs ? (
                                      <AlertCircle className="w-3 h-3" />
                                    ) : (
                                      <CheckCircle2 className="w-3 h-3" />
                                    )}
                                    {r.attendance}
                                  </span>
                                </td>
                                <td className="py-3 px-4 whitespace-nowrap">
                                  {isAbs ? (
                                    <span className="text-xs text-slate-400">—</span>
                                  ) : (
                                    <span className="text-xs font-bold text-slate-700">
                                      {r.behavior}
                                    </span>
                                  )}
                                </td>
                                <td className="py-3 px-4">
                                  {hifzItems.length === 0 ? (
                                    <span className="text-xs text-slate-400">لم يسجل حفظ</span>
                                  ) : (
                                    <div className="space-y-1">
                                      {hifzItems.map((h, idx) => (
                                        <div
                                          key={idx}
                                          className="flex flex-wrap items-center gap-1.5 text-xs"
                                        >
                                          <BookOpen className="w-3.5 h-3.5 text-[#0b4f35] shrink-0" />
                                          <span className="font-bold text-slate-800">
                                            سورة {h.surah}
                                          </span>
                                          {(h.fromAyah || h.toAyah) && (
                                            <span className="text-slate-600">
                                              (من آية {h.fromAyah || 1} إلى {h.toAyah || 'نهايتها'})
                                            </span>
                                          )}
                                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                                            {h.tajweed}
                                          </span>
                                          {typeof h.errorsCount === 'number' && (
                                            <span
                                              className={`px-1.5 py-0.5 rounded font-bold ${
                                                h.errorsCount === 0
                                                  ? 'bg-emerald-50 text-emerald-700'
                                                  : 'bg-amber-50 text-amber-800'
                                              }`}
                                            >
                                              الأخطاء: {h.errorsCount}
                                            </span>
                                          )}
                                          {h.surahCompleted && (
                                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                                              أتم السورة
                                            </span>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Revision log */}
                {studentRevisions.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center gap-2">
                      <BookMarked className="w-4 h-4 text-[#0b4f35]" />
                      <h3 className="text-sm font-bold text-slate-800">
                        سجل المراجعة ({studentRevisions.length})
                      </h3>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {studentRevisions.map((rev) => (
                        <div key={rev.id} className="p-4 space-y-1.5">
                          <div className="flex items-center justify-between text-xs text-slate-500">
                            <span className="font-bold text-slate-700 tabular-nums">
                              {rev.date}
                            </span>
                            {rev.notes && <span>{rev.notes}</span>}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {rev.entries.map((entry, i) => (
                              <span
                                key={i}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800"
                              >
                                {formatRevisionEntryText(entry)} · {entry.tajweed}
                                {typeof entry.errorsCount === 'number' && (
                                  <span className="text-amber-700 font-bold">
                                    ({entry.errorsCount} أخطاء)
                                  </span>
                                )}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
