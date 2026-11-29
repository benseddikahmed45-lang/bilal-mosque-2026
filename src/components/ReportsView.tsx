import { useEffect, useMemo, useState } from 'react';
import { Copy, Edit3, MessageCircle, Printer, RefreshCw, Send, Trash2, X } from 'lucide-react';
import type {
  AuthUser,
  BehaviorStatus,
  DailyRecord,
  GroupInfo,
  RevisionRecord,
  Student,
  SyncLogEntry,
} from '../types.ts';
import { BEHAVIOR_OPTIONS } from '../constants.ts';
import {
  buildGuardianMessage,
  buildStudentPeriodMessage,
  buildSurahAndHizbGuardianMessage,
  calculateAge,
  computeCompletedRevisionHizbs,
  computeCompletedRevisionSurahs,
  computeCompletedSurahs,
  computeStudentPeriodSummary,
  formatRevisionEntryText,
  isEntrySurahCompleted,
  isRevisionEntrySurahCompleted,
  normalizePhone,
} from '../lib/offlineStore.ts';
import { StudentAvatar } from './StudentAvatar.tsx';

interface ReportsViewProps {
  currentUser: AuthUser;
  groups: GroupInfo[];
  students: Student[];
  records: DailyRecord[];
  revisions: RevisionRecord[];
  syncLogs: SyncLogEntry[];
  isOnline?: boolean;
  isSyncing?: boolean;
  onRefreshSync?: () => void;
  onDeleteRecordsRange?: (fromDate: string, toDate: string, groupId: string) => void;
  onEditStudentProfile: (student: Student) => void;
}

function isPresentRecord(r: DailyRecord): boolean {
  return r.attendance === 'حاضر' || r.attendance === 'متأخر';
}

function isAbsentRecord(r: DailyRecord): boolean {
  return r.attendance === 'غائب' || r.attendance === 'غياب غير مبرر' || r.attendance === 'غياب مبرر';
}

function formatBehaviorLabel(b: BehaviorStatus): string {
  return b === 'يحتاج متابعة' ? 'تنبيه: يحتاج متابعة' : b;
}

export function ReportsView({
  currentUser,
  groups,
  students,
  records,
  revisions,
  syncLogs,
  isOnline = true,
  isSyncing = false,
  onRefreshSync,
  onDeleteRecordsRange,
  onEditStudentProfile,
}: ReportsViewProps) {
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const [period, setPeriod] = useState('1');
  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState(todayStr);
  const [groupFilter, setGroupFilter] = useState<string>(() =>
    currentUser.role === 'group' ? currentUser.groupId || 'all' : 'all'
  );
  const [studentFilter, setStudentFilter] = useState<string>('all');
  const [copiedId, setCopiedId] = useState('');
  const [confirmDeleteRange, setConfirmDeleteRange] = useState(false);
  const [deletedRangeMsg, setDeletedRangeMsg] = useState('');

  const isAdmin = currentUser.role === 'admin';
  const effectiveGroup = isAdmin ? groupFilter : currentUser.groupId || '__none__';

  const availableStudentsForGroup = useMemo(() => {
    if (effectiveGroup === 'all') return students;
    return students.filter((s) => s.groupId === effectiveGroup);
  }, [students, effectiveGroup]);

  useEffect(() => {
    if (
      studentFilter !== 'all' &&
      !availableStudentsForGroup.some((s) => s.id === studentFilter)
    ) {
      setStudentFilter('all');
    }
  }, [availableStudentsForGroup, studentFilter]);

  const handlePeriodChange = (daysVal: string) => {
    setPeriod(daysVal);
    if (daysVal !== 'custom') {
      const end = new Date();
      const start = new Date();
      start.setDate(end.getDate() - (parseInt(daysVal, 10) - 1));
      setEndDate(end.toISOString().split('T')[0]);
      setStartDate(start.toISOString().split('T')[0]);
    }
  };

  const selectedStudentObj = useMemo(
    () =>
      studentFilter !== 'all'
        ? availableStudentsForGroup.find((s) => s.id === studentFilter) || null
        : null,
    [availableStudentsForGroup, studentFilter]
  );

  const filteredRecords = useMemo(() => {
    return records
      .filter((r) => {
        const inDate = r.date >= startDate && r.date <= endDate;
        const inGroup = effectiveGroup === 'all' || r.groupId === effectiveGroup;
        const inStudent = studentFilter === 'all' || r.studentId === studentFilter;
        return inDate && inGroup && inStudent;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [records, startDate, endDate, effectiveGroup, studentFilter]);

  const filteredRevisions = useMemo(() => {
    return revisions
      .filter((r) => {
        const inDate = r.date >= startDate && r.date <= endDate;
        const inGroup = effectiveGroup === 'all' || r.groupId === effectiveGroup;
        const inStudent = studentFilter === 'all' || r.studentId === studentFilter;
        return inDate && inGroup && inStudent && r.entries.length > 0;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [revisions, startDate, endDate, effectiveGroup, studentFilter]);

  const combinedRows = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        date: string;
        studentId: string;
        groupId: string;
        record?: DailyRecord;
        revision?: RevisionRecord;
      }
    >();

    for (const rec of filteredRecords) {
      map.set(rec.id, {
        key: rec.id,
        date: rec.date,
        studentId: rec.studentId,
        groupId: rec.groupId,
        record: rec,
      });
    }

    for (const rev of filteredRevisions) {
      const existing = map.get(rev.id);
      if (existing) {
        existing.revision = rev;
      } else {
        map.set(rev.id, {
          key: rev.id,
          date: rev.date,
          studentId: rev.studentId,
          groupId: rev.groupId,
          revision: rev,
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [filteredRecords, filteredRevisions]);

  const stats = useMemo(() => {
    const presentRecords = filteredRecords.filter(isPresentRecord);
    const absentRecords = filteredRecords.filter(isAbsentRecord);

    let totalHifzEntries = 0;
    const presentAndMemorized: DailyRecord[] = [];
    const presentNoHifz: DailyRecord[] = [];

    for (const r of presentRecords) {
      const valid = (r.hifzList || []).filter(
        (item) => item.surah && item.surah !== 'لم يحفظ اليوم'
      );
      if (valid.length > 0) {
        totalHifzEntries += valid.length;
        presentAndMemorized.push(r);
      } else {
        presentNoHifz.push(r);
      }
    }

    const behaviorCounts: Record<BehaviorStatus, number> = {
      ممتاز: 0,
      'جيد جداً': 0,
      جيد: 0,
      متوسط: 0,
      'يحتاج متابعة': 0,
    };
    const behaviorAlertRecords: DailyRecord[] = [];

    for (const r of presentRecords) {
      if (r.behavior in behaviorCounts) {
        behaviorCounts[r.behavior] += 1;
      }
      if (r.behavior === 'يحتاج متابعة') {
        behaviorAlertRecords.push(r);
      }
    }

    const totalRevisionEntries = filteredRevisions.reduce(
      (acc, r) => acc + r.entries.length,
      0
    );
    const totalRevisionErrors = filteredRevisions.reduce(
      (acc, r) =>
        acc +
        r.entries.reduce(
          (sum, e) =>
            sum +
            (typeof e.errorsCount === 'number' && Number.isFinite(e.errorsCount)
              ? Math.max(0, Math.floor(e.errorsCount))
              : 0),
          0
        ),
      0
    );

    return {
      presentRecords,
      absentRecords,
      totalHifzEntries,
      presentAndMemorized,
      presentNoHifz,
      behaviorCounts,
      behaviorAlertRecords,
      totalRevisionEntries,
      totalRevisionErrors,
    };
  }, [filteredRecords, filteredRevisions]);

  const getStudent = (id: string) => students.find((s) => s.id === id);
  const getGroupName = (id: string) => groups.find((g) => g.id === id)?.name || '-';

  const scopeAllRecords = useMemo(() => {
    const studentIds = new Set(availableStudentsForGroup.map((s) => s.id));
    return records.filter((r) => {
      const inStudent =
        studentFilter === 'all' ? studentIds.has(r.studentId) : r.studentId === studentFilter;
      return inStudent && r.date <= endDate;
    });
  }, [records, availableStudentsForGroup, studentFilter, endDate]);

  const scopeAllRevisions = useMemo(() => {
    const studentIds = new Set(availableStudentsForGroup.map((s) => s.id));
    return revisions.filter((r) => {
      const inStudent =
        studentFilter === 'all' ? studentIds.has(r.studentId) : r.studentId === studentFilter;
      return inStudent && r.date <= endDate && r.entries.length > 0;
    });
  }, [revisions, availableStudentsForGroup, studentFilter, endDate]);

  const completedSurahsInPeriod = useMemo(
    () => computeCompletedSurahs(scopeAllRecords, startDate, endDate),
    [scopeAllRecords, startDate, endDate]
  );

  const completedRevisionSurahsInPeriod = useMemo(
    () => computeCompletedRevisionSurahs(scopeAllRevisions, startDate, endDate),
    [scopeAllRevisions, startDate, endDate]
  );

  const completedRevisionHizbsInPeriod = useMemo(
    () => computeCompletedRevisionHizbs(scopeAllRevisions, startDate, endDate),
    [scopeAllRevisions, startDate, endDate]
  );

  const selectedStudentPeriodMessage = useMemo(() => {
    if (!selectedStudentObj) return '';
    return buildStudentPeriodMessage({
      studentName: selectedStudentObj.name,
      startDate,
      endDate,
      periodMode: period,
      records: filteredRecords.filter((r) => r.studentId === selectedStudentObj.id),
      allStudentRecords: scopeAllRecords.filter((r) => r.studentId === selectedStudentObj.id),
      allStudentRevisions: scopeAllRevisions.filter((r) => r.studentId === selectedStudentObj.id),
    });
  }, [
    selectedStudentObj,
    startDate,
    endDate,
    period,
    filteredRecords,
    scopeAllRecords,
    scopeAllRevisions,
  ]);

  const groupStudentsPeriodSummaries = useMemo(() => {
    if (selectedStudentObj) return [];
    return availableStudentsForGroup
      .map((st) => {
        const stRecords = filteredRecords.filter((r) => r.studentId === st.id);
        const stRevisions = filteredRevisions.filter((r) => r.studentId === st.id);
        const stAllRecords = scopeAllRecords.filter((r) => r.studentId === st.id);
        const stAllRevisions = scopeAllRevisions.filter((r) => r.studentId === st.id);
        const summary = computeStudentPeriodSummary(
          stRecords,
          stAllRecords,
          startDate,
          endDate,
          stAllRevisions
        );
        const msg = buildStudentPeriodMessage({
          studentName: st.name,
          startDate,
          endDate,
          periodMode: period,
          records: stRecords,
          allStudentRecords: stAllRecords,
          allStudentRevisions: stAllRevisions,
        });
        return {
          student: st,
          recordCount: stRecords.length,
          revisionCount: stRevisions.length,
          summary,
          msg,
        };
      })
      .filter((item) => item.recordCount > 0 || item.revisionCount > 0);
  }, [
    selectedStudentObj,
    availableStudentsForGroup,
    filteredRecords,
    filteredRevisions,
    scopeAllRecords,
    scopeAllRevisions,
    startDate,
    endDate,
    period,
  ]);

  const surahAndHizbGuardianSummaries = useMemo(() => {
    const targetStudents = selectedStudentObj
      ? [selectedStudentObj]
      : availableStudentsForGroup;
    return targetStudents
      .map((st) => {
        const hifzSurahs = completedSurahsInPeriod.filter((c) => c.studentId === st.id);
        const revSurahs = completedRevisionSurahsInPeriod.filter((c) => c.studentId === st.id);
        const revHizbs = completedRevisionHizbsInPeriod.filter((h) => h.studentId === st.id);
        const msg = buildSurahAndHizbGuardianMessage({
          studentName: st.name,
          startDate,
          endDate,
          periodMode: period,
          completedHifzSurahs: hifzSurahs,
          completedRevisionSurahs: revSurahs,
          completedRevisionHizbs: revHizbs,
        });
        return {
          student: st,
          hifzSurahs,
          revSurahs,
          revHizbs,
          msg,
          totalCount: hifzSurahs.length + revSurahs.length + revHizbs.length,
        };
      })
      .filter((item) => item.totalCount > 0);
  }, [
    selectedStudentObj,
    availableStudentsForGroup,
    completedSurahsInPeriod,
    completedRevisionSurahsInPeriod,
    completedRevisionHizbsInPeriod,
    startDate,
    endDate,
    period,
  ]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(''), 1800);
    } catch {
      // Clipboard fallback ignored silently
    }
  };

  return (
    <div className="space-y-6">
      <div className="print-only text-center pb-4 border-b-2 border-slate-900 mb-6">
        <h2 className="text-2xl font-bold">
          {isAdmin
            ? 'مسجد بلال بن رباح - تقرير جميع الأفواج'
            : `مسجد بلال بن رباح - تقرير ${getGroupName(effectiveGroup)}`}
        </h2>
        <p className="text-sm text-slate-600 mt-1 tabular-nums">
          الفترة من {startDate} إلى {endDate}
          {selectedStudentObj ? ` · الطالب: ${selectedStudentObj.name}` : ''}
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 no-print">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {isAdmin ? 'التقارير الشاملة لجميع الأفواج' : 'تقارير الفوج والمتابعة'}
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              {isAdmin
                ? 'استخراج نتائج الحضور والحفظ والمراجعة والسلوك لجميع الأفواج أو لفوج وطالب محدد.'
                : 'استخراج نتائج طلاب فوجك وإرسال تقارير المتابعة لأولياء الأمور عبر واتساب أو SMS.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onRefreshSync && (
              <button
                type="button"
                onClick={onRefreshSync}
                disabled={!isOnline || isSyncing}
                className="inline-flex items-center gap-2 px-3.5 py-2 border border-[#0b4f35] text-[#0b4f35] hover:bg-[#0b4f35] hover:text-white disabled:opacity-50 font-bold rounded-lg text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? 'جاري التحديث...' : 'تحديث بيانات الأفواج'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#b68d40] hover:bg-[#9f7934] text-white font-bold rounded-lg text-sm cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة / حفظ PDF</span>
            </button>

            {isAdmin && onDeleteRecordsRange && (
              confirmDeleteRange ? (
                <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                  <span className="text-xs font-bold text-red-800">
                    حذف تقارير ({startDate} ← {endDate})؟
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteRecordsRange(startDate, endDate, groupFilter);
                      setConfirmDeleteRange(false);
                      setDeletedRangeMsg(`تم حذف تقارير الفترة (${startDate} إلى ${endDate}).`);
                      window.setTimeout(() => setDeletedRangeMsg(''), 3500);
                    }}
                    className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white rounded text-xs font-bold cursor-pointer"
                  >
                    تأكيد الحذف
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteRange(false)}
                    className="px-2 py-1 border border-slate-300 bg-white text-slate-700 rounded text-xs font-semibold cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteRange(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-bold rounded-lg text-sm cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>حذف تقارير هذه الفترة</span>
                </button>
              )
            )}
          </div>
        </div>
        {deletedRangeMsg && (
          <p className="mt-3 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            {deletedRangeMsg}
          </p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 pt-5">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              الفترة الزمنية
            </label>
            <select
              value={period}
              onChange={(e) => handlePeriodChange(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:border-[#0b4f35]"
            >
              <option value="1">تقرير يومي (اليوم المحدد)</option>
              <option value="7">تقرير أسبوعي (7 أيام)</option>
              <option value="30">تقرير شهري (30 يوماً)</option>
              <option value="90">تقرير 3 أشهر</option>
              <option value="180">تقرير 6 أشهر</option>
              <option value="270">تقرير 9 أشهر</option>
              <option value="365">تقرير عام كامل (365 يوماً)</option>
              <option value="custom">فترة مخصصة</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              من تاريخ
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setPeriod('custom');
                setStartDate(e.target.value);
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm tabular-nums bg-white focus:outline-none focus:border-[#0b4f35]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              إلى تاريخ
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setPeriod('custom');
                setEndDate(e.target.value);
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm tabular-nums bg-white focus:outline-none focus:border-[#0b4f35]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              الفوج
            </label>
            {isAdmin ? (
              <select
                value={effectiveGroup}
                onChange={(e) => {
                  setGroupFilter(e.target.value);
                  setStudentFilter('all');
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:border-[#0b4f35]"
              >
                <option value="all">جميع الأفواج</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            ) : (
              <div className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-slate-50 font-semibold text-slate-800 truncate">
                {getGroupName(effectiveGroup) !== '-'
                  ? getGroupName(effectiveGroup)
                  : currentUser.name}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              الطالب (اختياري)
            </label>
            <select
              value={studentFilter}
              onChange={(e) => setStudentFilter(e.target.value)}
              className="w-full px-3 py-2 border border-[#0b4f35]/40 rounded-lg text-sm font-semibold bg-white focus:outline-none focus:border-[#0b4f35]"
            >
              <option value="all">جميع طلاب الفوج ({availableStudentsForGroup.length})</option>
              {availableStudentsForGroup.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {selectedStudentObj && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <StudentAvatar
              name={selectedStudentObj.name}
              photo={selectedStudentObj.photo}
              size="lg"
            />
            <div>
              <p className="text-xs font-semibold text-[#0b4f35]">تقرير فردي خاص بالطالب</p>
              <h3 className="text-xl font-bold text-slate-900 mt-0.5">
                {selectedStudentObj.name}
              </h3>
              <div className="text-xs sm:text-sm text-slate-600 mt-1 flex flex-wrap items-center gap-2 tabular-nums">
                <span>{getGroupName(selectedStudentObj.groupId)}</span>
                {(selectedStudentObj.age !== '' || calculateAge(selectedStudentObj.dob) !== '') && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      العمر: {selectedStudentObj.age !== '' ? selectedStudentObj.age : calculateAge(selectedStudentObj.dob)} سنة
                    </span>
                  </>
                )}
                {selectedStudentObj.guardian && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>الولي: {selectedStudentObj.guardian}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
            <button
              type="button"
              onClick={() => onEditStudentProfile(selectedStudentObj)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 rounded-lg text-xs font-semibold cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5 text-[#0b4f35]" />
              <span>تعديل الملف الشخصي</span>
            </button>
            <button
              type="button"
              onClick={() => setStudentFilter('all')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>عرض جميع الطلاب</span>
            </button>
          </div>
        </div>
      )}

      {selectedStudentObj && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4 no-print">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-[#0b4f35]">
                إرسال متابعة الفترة لولي الأمر (واتساب / SMS)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                ملخص الحضور والسلوك والغياب (دون الغياب المبرر) والتأخر ومقدار الحفظ من {startDate} إلى {endDate}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {normalizePhone(selectedStudentObj.phone || '') ? (
                <>
                  <a
                    href={`https://wa.me/${normalizePhone(selectedStudentObj.phone)}?text=${encodeURIComponent(selectedStudentPeriodMessage)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0b4f35] hover:bg-[#0f6b48] text-white rounded-lg text-xs font-bold"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>إرسال عبر واتساب</span>
                  </a>
                  <a
                    href={`sms:${normalizePhone(selectedStudentObj.phone)}?body=${encodeURIComponent(selectedStudentPeriodMessage)}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-sky-700 hover:bg-sky-800 text-white rounded-lg text-xs font-bold"
                  >
                    <Send className="w-4 h-4" />
                    <span>إرسال عبر SMS</span>
                  </a>
                </>
              ) : (
                <span className="text-xs text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg">
                  أضف رقم هاتف الولي لتفعيل الإرسال المباشر
                </span>
              )}
              <button
                type="button"
                onClick={() => handleCopy('period_selected', selectedStudentPeriodMessage)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-bold cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedId === 'period_selected' ? 'تم نسخ الرسالة' : 'نسخ الرسالة'}</span>
              </button>
            </div>
          </div>

          <pre className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs sm:text-sm text-slate-800 whitespace-pre-wrap font-sans leading-relaxed">
            {selectedStudentPeriodMessage}
          </pre>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-semibold text-slate-500">حاضر وحافظ (الحفاظون)</p>
          <p className="text-2xl font-bold text-[#0b4f35] mt-1 tabular-nums">
            {stats.presentAndMemorized.length}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {stats.totalHifzEntries} مقدار حفظ مسجل
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-semibold text-slate-500">حاضر ولم يحفظ</p>
          <p className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
            {stats.presentNoHifz.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">حصة حضور دون حفظ</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-semibold text-slate-500">تنبيهات الغياب</p>
          <p className="text-2xl font-bold text-red-700 mt-1 tabular-nums">
            {stats.absentRecords.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">مرات الغياب في الفترة</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-semibold text-slate-500">السلوك (للحاضرين فقط)</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {stats.presentRecords.length}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {stats.behaviorAlertRecords.length > 0
              ? `${stats.behaviorAlertRecords.length} تنبيه يحتاج متابعة`
              : 'تقييمات الحاضرين'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 col-span-2 lg:col-span-1">
          <p className="text-xs font-semibold text-slate-500">المراجعة (المراجعون)</p>
          <p className="text-2xl font-bold text-[#b68d40] mt-1 tabular-nums">
            {filteredRevisions.length}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {stats.totalRevisionEntries} مقدار · {stats.totalRevisionErrors} أخطاء
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-base font-bold text-[#0b4f35]">
              خانة الحفاظون (حاضر وحافظ)
            </h3>
            <span className="text-xs font-semibold text-slate-500 tabular-nums">
              {stats.presentAndMemorized.length} سجل
            </span>
          </div>
          {stats.presentAndMemorized.length === 0 ? (
            <p className="text-sm text-slate-500 mt-4">لا توجد سجلات حفظ في هذه الفترة.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-sm max-h-72 overflow-y-auto">
              {stats.presentAndMemorized.map((r) => {
                const stName = getStudent(r.studentId)?.name || 'طالب محذوف';
                const surahs = (r.hifzList || [])
                  .filter((i) => i.surah && i.surah !== 'لم يحفظ اليوم')
                  .map((i) => {
                    const range =
                      i.fromAyah || i.toAyah
                        ? ` (${i.fromAyah || 1}-${i.toAyah || 'نهايتها'})`
                        : '';
                    const errs =
                      typeof i.errorsCount === 'number' && i.errorsCount > 0
                        ? ` · ${i.errorsCount} أخطاء`
                        : ' · ٠ أخطاء';
                    const done = isEntrySurahCompleted(i) ? ' [تمت]' : '';
                    return `سورة ${i.surah}${range}${errs}${done}`;
                  })
                  .join(' | ');
                return (
                  <li
                    key={r.id}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                  >
                    <span className="font-bold text-slate-900">{stName}</span>
                    <span className="text-xs text-[#0b4f35] font-semibold tabular-nums">
                      {surahs} · {r.date}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-base font-bold text-[#b68d40]">
              خانة المراجعة (المراجعون)
            </h3>
            <span className="text-xs font-semibold text-slate-500 tabular-nums">
              {filteredRevisions.length} سجل
            </span>
          </div>
          {filteredRevisions.length === 0 ? (
            <p className="text-sm text-slate-500 mt-4">لا توجد سجلات مراجعة في هذه الفترة.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-sm max-h-72 overflow-y-auto">
              {filteredRevisions.map((rev) => {
                const stName = getStudent(rev.studentId)?.name || 'طالب محذوف';
                const revSummary = rev.entries
                  .map((entry) => {
                    const err =
                      typeof entry.errorsCount === 'number' &&
                      Number.isFinite(entry.errorsCount)
                        ? Math.max(0, Math.floor(entry.errorsCount))
                        : 0;
                    const errLabel = err === 0 ? '٠ أخطاء' : `${err} أخطاء`;
                    return `${formatRevisionEntryText(entry)} · ${errLabel}`;
                  })
                  .join(' | ');
                return (
                  <li
                    key={rev.id}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                  >
                    <span className="font-bold text-slate-900">{stName}</span>
                    <span className="text-xs text-[#8f6c2b] font-semibold tabular-nums">
                      {revSummary} · {rev.date}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-base font-bold text-amber-800">
              حاضر ولم يحفظ (عدم الحفظ)
            </h3>
            <span className="text-xs font-semibold text-slate-500 tabular-nums">
              {stats.presentNoHifz.length} سجل
            </span>
          </div>
          {stats.presentNoHifz.length === 0 ? (
            <p className="text-sm text-slate-500 mt-4">
              جميع الحاضرين أتموا الحفظ في هذه الفترة.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-sm max-h-72 overflow-y-auto">
              {stats.presentNoHifz.map((r) => {
                const stName = getStudent(r.studentId)?.name || 'طالب محذوف';
                return (
                  <li
                    key={r.id}
                    className="py-2.5 flex items-center justify-between gap-2"
                  >
                    <span className="font-semibold text-slate-900">{stName}</span>
                    <span className="text-xs text-amber-800 tabular-nums">
                      {r.attendance} بدون حفظ · {r.date}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-base font-bold text-red-700">
              تنبيهات الغياب وحدها
            </h3>
            <span className="text-xs font-semibold text-slate-500 tabular-nums">
              {stats.absentRecords.length} سجل
            </span>
          </div>
          {stats.absentRecords.length === 0 ? (
            <p className="text-sm text-slate-500 mt-4">
              لا توجد حالات غياب مسجلة في هذه الفترة.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-sm max-h-72 overflow-y-auto">
              {stats.absentRecords.map((r) => {
                const stName = getStudent(r.studentId)?.name || 'طالب محذوف';
                return (
                  <li
                    key={r.id}
                    className="py-2.5 flex items-center justify-between gap-2"
                  >
                    <span className="font-semibold text-slate-900">{stName}</span>
                    <span className="text-xs text-red-700 font-semibold tabular-nums">
                      {r.attendance} · {r.date}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="text-base font-bold text-slate-900">
            السلوك والالتزام (للحاضرين فقط)
          </h3>
          <span className="text-xs font-semibold text-slate-500 tabular-nums">
            {stats.presentRecords.length} سجل حضور
          </span>
        </div>

        {stats.presentRecords.length === 0 ? (
          <p className="text-sm text-slate-500 mt-4">
            لا توجد سجلات حضور لتقييم السلوك في هذه الفترة.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
              {BEHAVIOR_OPTIONS.map((opt) => {
                const count = stats.behaviorCounts[opt] || 0;
                const isAlert = opt === 'يحتاج متابعة';
                return (
                  <div
                    key={opt}
                    className={`p-2.5 rounded-lg border ${
                      isAlert && count > 0
                        ? 'bg-red-50 border-red-200'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div
                      className={`text-xs font-semibold ${
                        isAlert && count > 0 ? 'text-red-700' : 'text-slate-600'
                      }`}
                    >
                      {formatBehaviorLabel(opt)}
                    </div>
                    <div
                      className={`text-lg font-bold mt-1 tabular-nums ${
                        isAlert && count > 0 ? 'text-red-700' : 'text-slate-900'
                      }`}
                    >
                      {count}
                    </div>
                  </div>
                );
              })}
            </div>

            {stats.behaviorAlertRecords.length > 0 && (
              <div className="pt-3 border-t border-slate-100">
                <p className="text-xs font-bold text-red-700 mb-2">
                  تنبيهات سلوك الحاضرين (يحتاج متابعة):
                </p>
                <ul className="divide-y divide-slate-100 text-sm max-h-40 overflow-y-auto">
                  {stats.behaviorAlertRecords.map((r) => {
                    const stName = getStudent(r.studentId)?.name || 'طالب محذوف';
                    return (
                      <li
                        key={r.id}
                        className="py-2 flex items-center justify-between gap-2"
                      >
                        <span className="font-semibold text-slate-900">{stName}</span>
                        <span className="text-xs text-red-700 tabular-nums">
                          {r.date} {r.notes ? `· ${r.notes}` : ''}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-[#0b4f35]">
              السور المنتهية وإجمالي أخطائها في الفترة
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              يُجمع تلقائياً مجموع الأخطاء المسجلة في جميع حصص السورة عند إتمام حفظها.
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-500 tabular-nums">
            {completedSurahsInPeriod.length} سورة مكتملة
          </span>
        </div>

        {completedSurahsInPeriod.length === 0 ? (
          <p className="text-sm text-slate-500 mt-4">
            لم تُسجّل سورة مكتملة في هذه الفترة الزمنية.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-right border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                  <th className="py-2.5 px-3 whitespace-nowrap">الطالب</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">السورة المنتهية</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">تاريخ الإتمام</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">عدد الحصص</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">إجمالي الأخطاء في هذه السورة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {completedSurahsInPeriod.map((c, idx) => (
                  <tr key={`${c.studentId}_${c.surah}_${c.completedDate}_${idx}`}>
                    <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                      {getStudent(c.studentId)?.name || 'طالب محذوف'}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-[#0b4f35] whitespace-nowrap">
                      سورة {c.surah}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums text-slate-600 whitespace-nowrap">
                      {c.completedDate}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums text-slate-600 whitespace-nowrap">
                      {c.sessionsCount}{' '}
                      {c.sessionsCount === 1 ? 'حصة' : c.sessionsCount === 2 ? 'حصتان' : 'حصص'}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                      <span
                        className={`font-bold ${
                          c.totalErrors === 0
                            ? 'text-emerald-700'
                            : c.totalErrors <= 3
                            ? 'text-[#0b4f35]'
                            : c.totalErrors <= 6
                            ? 'text-amber-700'
                            : 'text-red-700'
                        }`}
                      >
                        {c.totalErrors === 0 ? 'بدون أخطاء (٠)' : `${c.totalErrors} أخطاء`}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-[#0b4f35]">
                السور المنتهية في المراجعة وإجمالي أخطائها
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                تُجمع تلقائياً أخطاء جميع حصص مراجعة السورة عند إتمامها.
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-500 tabular-nums">
              {completedRevisionSurahsInPeriod.length} سورة مكتملة
            </span>
          </div>

          {completedRevisionSurahsInPeriod.length === 0 ? (
            <p className="text-sm text-slate-500 mt-4">
              لم تُسجّل سورة مراجعة مكتملة في هذه الفترة الزمنية.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-right border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                    <th className="py-2.5 px-3 whitespace-nowrap">الطالب</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">السورة</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">تاريخ الإتمام</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">الحصص</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">إجمالي أخطاء السورة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {completedRevisionSurahsInPeriod.map((c, idx) => (
                    <tr key={`${c.studentId}_${c.surah}_${c.completedDate}_${idx}`}>
                      <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                        {getStudent(c.studentId)?.name || 'طالب محذوف'}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-[#0b4f35] whitespace-nowrap">
                        سورة {c.surah}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums text-slate-600 whitespace-nowrap">
                        {c.completedDate}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums text-slate-600 whitespace-nowrap">
                        {c.sessionsCount}{' '}
                        {c.sessionsCount === 1 ? 'حصة' : c.sessionsCount === 2 ? 'حصتان' : 'حصص'}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                        <span
                          className={`font-bold ${
                            c.totalErrors === 0
                              ? 'text-emerald-700'
                              : c.totalErrors <= 3
                              ? 'text-[#0b4f35]'
                              : c.totalErrors <= 6
                              ? 'text-amber-700'
                              : 'text-red-700'
                          }`}
                        >
                          {c.totalErrors === 0 ? 'بدون أخطاء (٠)' : `${c.totalErrors} أخطاء`}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-[#b68d40]">
                الأحزاب المنتهية في المراجعة وإجمالي أخطائها
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                تُجمع أخطاء المراجعة تلقائياً عند بلوغ الحزب (8 أثمان أو حزب كامل).
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-500 tabular-nums">
              {completedRevisionHizbsInPeriod.length} حزب مكتمل
            </span>
          </div>

          {completedRevisionHizbsInPeriod.length === 0 ? (
            <p className="text-sm text-slate-500 mt-4">
              لم يُسجّل وصول لحزب مكتمل في هذه الفترة الزمنية.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-right border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                    <th className="py-2.5 px-3 whitespace-nowrap">الطالب</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">الحزب</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">عند سورة</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">تاريخ الوصول</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">الحصص</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">إجمالي أخطاء الحزب</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {completedRevisionHizbsInPeriod.map((h, idx) => (
                    <tr key={`${h.studentId}_${h.hizbLabel}_${h.completedDate}_${idx}`}>
                      <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                        {getStudent(h.studentId)?.name || 'طالب محذوف'}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-[#8f6c2b] whitespace-nowrap">
                        <div>{h.hizbLabel}</div>
                        {h.hizbRangeLabel && (
                          <div className="text-[11px] font-medium text-slate-500">
                            {h.hizbRangeLabel}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                        سورة {h.surahContext}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums text-slate-600 whitespace-nowrap">
                        {h.completedDate}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums text-slate-600 whitespace-nowrap">
                        {h.sessionsCount}{' '}
                        {h.sessionsCount === 1 ? 'حصة' : h.sessionsCount === 2 ? 'حصتان' : 'حصص'}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                        <span
                          className={`font-bold ${
                            h.totalErrors === 0
                              ? 'text-emerald-700'
                              : h.totalErrors <= 4
                              ? 'text-[#0b4f35]'
                              : h.totalErrors <= 8
                              ? 'text-amber-700'
                              : 'text-red-700'
                          }`}
                        >
                          {h.totalErrors === 0 ? 'بدون أخطاء (٠)' : `${h.totalErrors} أخطاء`}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="bg-white border-2 border-[#b68d40]/40 rounded-xl p-5 sm:p-6 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-[#8f6c2b]">
              خانة منفصلة لإرسال تقارير إتمام السور والأحزاب لولي الأمر (واتساب / SMS)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              رسالة مخصصة توضح السور المنتهية والأحزاب المنتهية (من بداية الحزب إلى نهايته) وعدد الأخطاء خلال الفترة من {startDate} إلى {endDate}.
            </p>
          </div>
          <span className="text-xs font-semibold text-[#8f6c2b] bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md tabular-nums">
            {surahAndHizbGuardianSummaries.length} طالب أتمّ سورة أو حزباً
          </span>
        </div>

        {surahAndHizbGuardianSummaries.length === 0 ? (
          <p className="text-sm text-slate-500 mt-4">
            لا توجد سور أو أحزاب مكتملة خلال هذه الفترة الزمنية لإرسال تقريرها للولي.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {surahAndHizbGuardianSummaries.map(({ student: st, hifzSurahs, revSurahs, revHizbs, msg }) => {
              const phoneNorm = normalizePhone(st.phone || '');
              const encodedMsg = encodeURIComponent(msg);
              const copyKey = `hizb_surah_${st.id}`;
              return (
                <div
                  key={st.id}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-slate-900 text-sm sm:text-base">
                        {st.name}
                        {st.guardian && (
                          <span className="text-xs font-normal text-slate-500 mr-2">
                            (الولي: {st.guardian})
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-600 mt-1 space-y-0.5 tabular-nums">
                        {hifzSurahs.length > 0 && (
                          <div className="text-[#0b4f35] font-semibold">
                            حفظ السور:{' '}
                            {hifzSurahs
                              .map(
                                (c) =>
                                  `سورة ${c.surah} (${c.totalErrors === 0 ? '٠ أخطاء' : `${c.totalErrors} أخطاء`})`
                              )
                              .join(' · ')}
                          </div>
                        )}
                        {revSurahs.length > 0 && (
                          <div className="text-[#0b4f35] font-semibold">
                            مراجعة السور:{' '}
                            {revSurahs
                              .map(
                                (c) =>
                                  `سورة ${c.surah} (${c.totalErrors === 0 ? '٠ أخطاء' : `${c.totalErrors} أخطاء`})`
                              )
                              .join(' · ')}
                          </div>
                        )}
                        {revHizbs.length > 0 && (
                          <div className="text-[#8f6c2b] font-semibold">
                            الأحزاب المنتهية:{' '}
                            {revHizbs
                              .map(
                                (h) =>
                                  `${h.hizbLabel}${h.hizbRangeLabel ? ` [${h.hizbRangeLabel}]` : ''} (${
                                    h.totalErrors === 0 ? '٠ أخطاء' : `${h.totalErrors} أخطاء`
                                  })`
                              )
                              .join(' · ')}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {phoneNorm ? (
                        <>
                          <a
                            href={`https://wa.me/${phoneNorm}?text=${encodedMsg}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0b4f35] hover:bg-[#0f6b48] text-white rounded-lg text-xs font-bold"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>إرسال عبر واتساب</span>
                          </a>
                          <a
                            href={`sms:${phoneNorm}?body=${encodedMsg}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-sky-700 hover:bg-sky-800 text-white rounded-lg text-xs font-bold"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>إرسال عبر SMS</span>
                          </a>
                        </>
                      ) : (
                        <span className="text-xs text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md">
                          لا يوجد رقم هاتف للولي
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleCopy(copyKey, msg)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-bold cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>{copiedId === copyKey ? 'تم نسخ الرسالة' : 'نسخ الرسالة'}</span>
                      </button>
                    </div>
                  </div>

                  <pre className="bg-white border border-slate-200 rounded-lg p-3 text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed">
                    {msg}
                  </pre>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-[#b68d40]">
              تفصيل أخطاء المراجعة في الفترة
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              بيان كل مقدار مراجعة مسجل في الفترة مع التقييم وعدد الأخطاء وإتمام السور والأحزاب.
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-500 tabular-nums">
            {stats.totalRevisionEntries} مقدار · {stats.totalRevisionErrors} إجمالي الأخطاء
          </span>
        </div>

        {filteredRevisions.length === 0 ? (
          <p className="text-sm text-slate-500 mt-4">
            لم تُسجّل مراجعة في هذه الفترة الزمنية.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-right border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                  <th className="py-2.5 px-3 whitespace-nowrap">الطالب</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">السورة ومقدار المراجعة</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">التاريخ</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">التجويد والأداء</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">عدد الأخطاء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRevisions.flatMap((rev) =>
                  rev.entries.map((entry, idx) => {
                    const errNum =
                      typeof entry.errorsCount === 'number' &&
                      Number.isFinite(entry.errorsCount)
                        ? Math.max(0, Math.floor(entry.errorsCount))
                        : 0;
                    const revSurahDone = isRevisionEntrySurahCompleted(entry)
                      ? completedRevisionSurahsInPeriod.find(
                          (c) =>
                            c.studentId === rev.studentId &&
                            c.surah === entry.surah &&
                            c.completedDate === rev.date
                        )
                      : undefined;
                    return (
                      <tr key={`${rev.id}_rev_${idx}`}>
                        <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                          {getStudent(rev.studentId)?.name || 'طالب محذوف'}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-[#8f6c2b] whitespace-nowrap">
                          <div>{formatRevisionEntryText(entry)}</div>
                          {revSurahDone && (
                            <div className="text-xs font-bold text-[#0b4f35] mt-0.5 tabular-nums">
                              أتمّ السورة · إجمالي أخطاء السورة:{' '}
                              {revSurahDone.totalErrors === 0 ? '٠' : revSurahDone.totalErrors}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums text-slate-600 whitespace-nowrap">
                          {rev.date}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                          {entry.tajweed}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                          <span
                            className={`font-bold ${
                              errNum === 0
                                ? 'text-emerald-700'
                                : errNum <= 3
                                ? 'text-[#0b4f35]'
                                : errNum <= 6
                                ? 'text-amber-700'
                                : 'text-red-700'
                            }`}
                          >
                            {errNum === 0 ? 'بدون أخطاء (٠)' : `${errNum} أخطاء`}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {!selectedStudentObj && groupStudentsPeriodSummaries.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#0b4f35]">
                إرسال ملخص الفترة لأولياء الأمور (واتساب / SMS)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                ملخص كل طالب خلال الفترة من {startDate} إلى {endDate} (دون احتساب الغياب المبرر)
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-500 tabular-nums">
              {groupStudentsPeriodSummaries.length} طالب
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">الطالب</th>
                  <th className="py-3 px-4 whitespace-nowrap">الحضور</th>
                  <th className="py-3 px-4 whitespace-nowrap">السلوك</th>
                  <th className="py-3 px-4 whitespace-nowrap">الغياب</th>
                  <th className="py-3 px-4 whitespace-nowrap">التأخر</th>
                  <th className="py-3 px-4 whitespace-nowrap">مقدار الحفظ في الفترة</th>
                  <th className="py-3 px-4 whitespace-nowrap">إرسال للولي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                {groupStudentsPeriodSummaries.map(({ student: st, summary, msg }) => {
                  const phoneNorm = normalizePhone(st.phone || '');
                  const encodedMsg = encodeURIComponent(msg);
                  const copyKey = `period_${st.id}`;
                  return (
                    <tr key={st.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                        {st.name}
                      </td>
                      <td className="py-3 px-4 tabular-nums text-emerald-700 font-semibold whitespace-nowrap">
                        {summary.countedTotal > 0 ? `${summary.attendancePct}%` : '-'}
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        {summary.behaviorSummary}
                      </td>
                      <td className="py-3 px-4 tabular-nums text-red-700 font-semibold whitespace-nowrap">
                        {summary.countedTotal > 0 ? `${summary.absencePct}%` : '-'}
                      </td>
                      <td className="py-3 px-4 tabular-nums text-amber-700 font-semibold whitespace-nowrap">
                        {summary.countedTotal > 0 ? `${summary.latePct}%` : '-'}
                      </td>
                      <td className="py-3 px-4 text-slate-700 min-w-[210px]">
                        <div>{summary.hifzSpanText}</div>
                        {summary.completedSurahs.length > 0 && (
                          <div className="text-xs font-bold text-[#0b4f35] mt-1 tabular-nums">
                            أتمّ في الحفظ:{' '}
                            {summary.completedSurahs
                              .map(
                                (c) =>
                                  `سورة ${c.surah} (${
                                    c.totalErrors === 0 ? '٠ أخطاء' : `${c.totalErrors} أخطاء`
                                  })`
                              )
                              .join(' · ')}
                          </div>
                        )}
                        {summary.completedRevisionSurahs.length > 0 && (
                          <div className="text-xs font-bold text-[#0b4f35] mt-1 tabular-nums">
                            أتمّ في المراجعة:{' '}
                            {summary.completedRevisionSurahs
                              .map(
                                (c) =>
                                  `سورة ${c.surah} (${
                                    c.totalErrors === 0 ? '٠ أخطاء' : `${c.totalErrors} أخطاء`
                                  })`
                              )
                              .join(' · ')}
                          </div>
                        )}
                        {summary.completedRevisionHizbs.length > 0 && (
                          <div className="text-xs font-bold text-[#8f6c2b] mt-1 tabular-nums">
                            الأحزاب المنتهية:{' '}
                            {summary.completedRevisionHizbs
                              .map(
                                (h) =>
                                  `${h.hizbLabel} (${
                                    h.totalErrors === 0 ? '٠ أخطاء' : `${h.totalErrors} أخطاء`
                                  })`
                              )
                              .join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          {phoneNorm && (
                            <>
                              <a
                                href={`https://wa.me/${phoneNorm}?text=${encodedMsg}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0b4f35] text-white rounded-md text-xs font-semibold hover:bg-[#0f6b48]"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>واتساب</span>
                              </a>
                              <a
                                href={`sms:${phoneNorm}?body=${encodedMsg}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-sky-700 text-white rounded-md text-xs font-semibold hover:bg-sky-800"
                              >
                                <Send className="w-3.5 h-3.5" />
                                <span>SMS</span>
                              </a>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => handleCopy(copyKey, msg)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 text-slate-700 rounded-md text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>{copiedId === copyKey ? 'تم النسخ' : 'نسخ'}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200">
          <h3 className="text-base font-bold text-slate-900">
            السجل التفصيلي وإرسال التقارير للأولياء
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                <th className="py-3 px-4 whitespace-nowrap">التاريخ</th>
                <th className="py-3 px-4 whitespace-nowrap">الطالب</th>
                <th className="py-3 px-4 whitespace-nowrap">الفوج</th>
                <th className="py-3 px-4 whitespace-nowrap">الحضور</th>
                <th className="py-3 px-4 whitespace-nowrap">السلوك (للحاضرين)</th>
                <th className="py-3 px-4 whitespace-nowrap">مقادير الحفظ والتجويد</th>
                <th className="py-3 px-4 whitespace-nowrap">المراجعة</th>
                <th className="py-3 px-4 whitespace-nowrap">ملاحظات</th>
                <th className="py-3 px-4 whitespace-nowrap no-print">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {combinedRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    لا توجد سجلات مسجلة في هذه الفترة الزمنية.
                  </td>
                </tr>
              ) : (
                combinedRows.map((row) => {
                  const st = getStudent(row.studentId);
                  const stName = st?.name || 'طالب محذوف';
                  const age = st ? st.age || calculateAge(st.dob) : '';
                  const r = row.record;
                  const rev = row.revision;
                  const validHifz = r
                    ? (r.hifzList || []).filter(
                        (i) => i.surah && i.surah !== 'لم يحفظ اليوم'
                      )
                    : [];
                  const absent = r ? isAbsentRecord(r) : false;

                  const msgRecord: DailyRecord = r || {
                    id: row.key,
                    date: row.date,
                    studentId: row.studentId,
                    groupId: row.groupId,
                    attendance: 'حاضر',
                    behavior: 'ممتاز',
                    notes: rev?.notes || '',
                    hifzList: [],
                    updatedAt: rev?.updatedAt || Date.now(),
                  };
                  const msg = buildGuardianMessage(
                    stName,
                    msgRecord,
                    rev,
                    scopeAllRecords.filter((rec) => rec.studentId === row.studentId),
                    scopeAllRevisions.filter((revItem) => revItem.studentId === row.studentId)
                  );
                  const dayRevHizbs = rev
                    ? completedRevisionHizbsInPeriod.filter(
                        (h) => h.studentId === row.studentId && h.completedDate === row.date
                      )
                    : [];
                  const encodedMsg = encodeURIComponent(msg);
                  const phoneNorm = normalizePhone(st?.phone || '');
                  const combinedNotes = [r?.notes, rev?.notes].filter(Boolean).join(' · ');

                  return (
                    <tr key={row.key} className="hover:bg-slate-50/60 align-top">
                      <td className="py-3 px-4 tabular-nums whitespace-nowrap text-slate-700">
                        {row.date}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <StudentAvatar name={stName} photo={st?.photo} size="sm" />
                          <div>
                            <div className="font-semibold text-slate-900">{stName}</div>
                            {age !== '' && (
                              <div className="text-xs text-slate-500 tabular-nums">
                                {age} سنة
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        {getGroupName(row.groupId)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {r ? (
                          <span
                            className={`font-semibold ${
                              r.attendance === 'حاضر'
                                ? 'text-emerald-700'
                                : absent
                                ? 'text-red-700'
                                : 'text-amber-700'
                            }`}
                          >
                            {r.attendance}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">-</span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {!r ? (
                          <span className="text-xs text-slate-400">-</span>
                        ) : absent ? (
                          <span className="text-xs text-slate-400">غير محتسب (غائب)</span>
                        ) : (
                          <span
                            className={`font-semibold ${
                              r.behavior === 'يحتاج متابعة'
                                ? 'text-red-700'
                                : 'text-slate-700'
                            }`}
                          >
                            {formatBehaviorLabel(r.behavior)}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 min-w-[200px]">
                        {!r || absent ? (
                          <span className="text-xs text-slate-400">-</span>
                        ) : validHifz.length === 0 ? (
                          <span className="text-amber-800 text-xs font-semibold">
                            حاضر ولم يحفظ
                          </span>
                        ) : (
                          <div className="space-y-1.5 text-xs">
                            {validHifz.map((item, i) => {
                              const errNum =
                                typeof item.errorsCount === 'number' &&
                                Number.isFinite(item.errorsCount)
                                  ? Math.max(0, item.errorsCount)
                                  : 0;
                              const completedMatch = isEntrySurahCompleted(item)
                                ? completedSurahsInPeriod.find(
                                    (c) =>
                                      c.studentId === row.studentId &&
                                      c.surah === item.surah &&
                                      c.completedDate === row.date
                                  )
                                : undefined;
                              return (
                                <div key={i} className="text-slate-800">
                                  <span className="font-bold">سورة {item.surah}</span>{' '}
                                  {(item.fromAyah || item.toAyah) && (
                                    <span className="tabular-nums text-slate-600">
                                      ({item.fromAyah || 1} - {item.toAyah || 'نهايتها'})
                                    </span>
                                  )}
                                  <span className="text-slate-500"> · {item.tajweed}</span>
                                  <span className="text-slate-700 font-semibold tabular-nums">
                                    {' '}
                                    · {errNum === 0 ? '٠ أخطاء' : `${errNum} أخطاء`}
                                  </span>
                                  {completedMatch && (
                                    <span className="block text-[#0b4f35] font-bold tabular-nums mt-0.5">
                                      أتمّ السورة · إجمالي أخطاء السورة:{' '}
                                      {completedMatch.totalErrors === 0
                                        ? '٠'
                                        : completedMatch.totalErrors}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 min-w-[220px]">
                        {!rev || rev.entries.length === 0 ? (
                          <span className="text-xs text-slate-400">-</span>
                        ) : (
                          <div className="space-y-1.5 text-xs">
                            {rev.entries.map((entry, i) => {
                              const revErr =
                                typeof entry.errorsCount === 'number' &&
                                Number.isFinite(entry.errorsCount)
                                  ? Math.max(0, Math.floor(entry.errorsCount))
                                  : 0;
                              const revSurahDone = isRevisionEntrySurahCompleted(entry)
                                ? completedRevisionSurahsInPeriod.find(
                                    (c) =>
                                      c.studentId === row.studentId &&
                                      c.surah === entry.surah &&
                                      c.completedDate === row.date
                                  )
                                : undefined;
                              return (
                                <div key={i} className="text-slate-800">
                                  <span className="font-bold">
                                    {formatRevisionEntryText(entry)}
                                  </span>
                                  <span className="text-slate-500"> · {entry.tajweed}</span>
                                  <span className="text-slate-700 font-semibold tabular-nums">
                                    {' '}
                                    · {revErr === 0 ? '٠ أخطاء' : `${revErr} أخطاء`}
                                  </span>
                                  {revSurahDone && (
                                    <span className="block text-[#0b4f35] font-bold tabular-nums mt-0.5">
                                      أتمّ السورة · إجمالي أخطاء السورة:{' '}
                                      {revSurahDone.totalErrors === 0
                                        ? '٠'
                                        : revSurahDone.totalErrors}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                            {dayRevHizbs.map((h, hIdx) => (
                              <span
                                key={`hizb_${hIdx}`}
                                className="block text-[#8f6c2b] font-bold tabular-nums mt-0.5"
                              >
                                وصل إلى {h.hizbLabel}
                                {h.hizbRangeLabel ? ` (${h.hizbRangeLabel})` : ''} · إجمالي أخطاء الحزب:{' '}
                                {h.totalErrors === 0 ? '٠' : h.totalErrors}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600 text-xs max-w-[180px]">
                        {combinedNotes || '-'}
                      </td>
                      <td className="py-3 px-4 no-print">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {phoneNorm && (
                            <>
                              <a
                                href={`https://wa.me/${phoneNorm}?text=${encodedMsg}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0b4f35] text-white rounded-md text-xs font-semibold hover:bg-[#0f6b48]"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>واتساب</span>
                              </a>
                              <a
                                href={`sms:${phoneNorm}?body=${encodedMsg}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-sky-700 text-white rounded-md text-xs font-semibold hover:bg-sky-800"
                              >
                                <Send className="w-3.5 h-3.5" />
                                <span>SMS</span>
                              </a>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => handleCopy(row.key, msg)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 text-slate-700 rounded-md text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>{copiedId === row.key ? 'تم النسخ' : 'نسخ'}</span>
                          </button>
                          {st && (
                            <button
                              type="button"
                              onClick={() => onEditStudentProfile(st)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 text-slate-700 rounded-md text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>تعديل الملف</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {currentUser.role === 'admin' && syncLogs.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 no-print">
          <h3 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100">
            سجل الإرسال والمزامنة الواردة من المستعملين
          </h3>
          <div className="mt-3 divide-y divide-slate-100 text-sm">
            {syncLogs.slice(0, 30).map((log) => (
              <div
                key={log.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="text-slate-800">
                  <span className="font-bold">{log.actorName}</span>
                  <span className="text-slate-400 mx-2">·</span>
                  <span className="text-slate-600 text-xs">{log.summary}</span>
                </div>
                <div className="text-xs text-slate-500 tabular-nums shrink-0">
                  {new Date(log.syncedAt).toLocaleString('ar-DZ')} ({log.count} عمليات)
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
