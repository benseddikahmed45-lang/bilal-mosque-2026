import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Edit3,
  Plus,
  Search,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type {
  AttendanceStatus,
  AuthUser,
  BehaviorStatus,
  DailyRecord,
  GroupInfo,
  HifzEntry,
  RevisionEntry,
  RevisionRecord,
  Student,
  TajweedLevel,
} from '../types.ts';
import {
  BEHAVIOR_OPTIONS,
  SURAHS,
  SURAH_AYAH_COUNTS,
  TAJWEED_OPTIONS,
  getSurahHizbOverview,
} from '../constants.ts';
import {
  calculateAge,
  computeHifzSurahHizbBreakdown,
  computePreviousSurahErrors,
  type DailyDraft,
} from '../lib/offlineStore.ts';
import { StudentAvatar } from './StudentAvatar.tsx';

interface DailyEvaluationViewProps {
  currentUser: AuthUser;
  groups: GroupInfo[];
  students: Student[];
  records: DailyRecord[];
  revisions?: RevisionRecord[];
  dailyDrafts: Record<string, DailyDraft>;
  isOnline: boolean;
  onUpdateDraft: (key: string, draft: DailyDraft | null) => void;
  onSaveRecord: (record: DailyRecord) => void;
  onSaveRevision?: (revision: RevisionRecord) => void;
  onEditStudentProfile: (student: Student) => void;
}

const EMPTY_HIFZ: HifzEntry = {
  surah: 'لم يحفظ اليوم',
  fromAyah: '',
  toAyah: '',
  tajweed: 'ممتاز',
  errorsCount: undefined,
  surahCompleted: false,
};

function getBehaviorLabel(opt: BehaviorStatus): string {
  return opt === 'يحتاج متابعة' ? 'تنبيه: يحتاج متابعة' : opt;
}

export function DailyEvaluationView({
  currentUser,
  groups,
  students,
  records,
  revisions = [],
  dailyDrafts,
  isOnline,
  onUpdateDraft,
  onSaveRecord,
  onSaveRevision,
  onEditStudentProfile,
}: DailyEvaluationViewProps) {
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const [evalDate, setEvalDate] = useState(todayStr);
  const [selectedGroupId, setSelectedGroupId] = useState<string>(() =>
    currentUser.role === 'group' ? currentUser.groupId || '' : groups[0]?.id || ''
  );
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    if (currentUser.role === 'group' && currentUser.groupId) {
      setSelectedGroupId(currentUser.groupId);
    } else if (!selectedGroupId && groups[0]?.id) {
      setSelectedGroupId(groups[0].id);
    }
  }, [currentUser, groups, selectedGroupId]);

  const groupStudents = useMemo(
    () => students.filter((s) => s.groupId === selectedGroupId),
    [students, selectedGroupId]
  );

  const filteredGroupStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return groupStudents;
    return groupStudents.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.guardian && s.guardian.toLowerCase().includes(q))
    );
  }, [groupStudents, studentSearch]);

  const selectedStudent = useMemo(
    () => groupStudents.find((s) => s.id === selectedStudentId) || null,
    [groupStudents, selectedStudentId]
  );

  const dailySummary = useMemo(() => {
    const ids = new Set(groupStudents.map((s) => s.id));
    const dayRecords = records.filter((r) => r.date === evalDate && ids.has(r.studentId));
    const presentRecords = dayRecords.filter(
      (r) => r.attendance === 'حاضر' || r.attendance === 'متأخر'
    );
    const absentRecords = dayRecords.filter(
      (r) =>
        r.attendance === 'غائب' ||
        r.attendance === 'غياب غير مبرر' ||
        r.attendance === 'غياب مبرر'
    );
    const presentAndMemorized = presentRecords.filter((r) =>
      (r.hifzList || []).some((item) => item.surah && item.surah !== 'لم يحفظ اليوم')
    );
    const presentNoHifz = presentRecords.filter(
      (r) =>
        !(r.hifzList || []).some((item) => item.surah && item.surah !== 'لم يحفظ اليوم')
    );
    const behaviorAlertPresent = presentRecords.filter(
      (r) => r.behavior === 'يحتاج متابعة'
    );
    return {
      evaluatedTotal: dayRecords.length,
      presentAndMemorizedCount: presentAndMemorized.length,
      presentNoHifzCount: presentNoHifz.length,
      absentCount: absentRecords.length,
      presentTotal: presentRecords.length,
      behaviorAlertCount: behaviorAlertPresent.length,
    };
  }, [groupStudents, records, evalDate]);

  const recordKey = selectedStudent ? `${selectedStudent.id}_${evalDate}` : '';

  const [attendance, setAttendance] = useState<AttendanceStatus>('حاضر');
  const [behavior, setBehavior] = useState<BehaviorStatus>('ممتاز');
  const [notes, setNotes] = useState('');
  const [hifzList, setHifzList] = useState<HifzEntry[]>([{ ...EMPTY_HIFZ }]);

  useEffect(() => {
    if (!selectedStudent || !recordKey) return;
    setSavedNotice('');

    const draft = dailyDrafts[recordKey];
    if (draft) {
      setAttendance(draft.attendance);
      setBehavior(draft.behavior);
      setNotes(draft.notes);
      setHifzList(draft.hifzList.length > 0 ? draft.hifzList : [{ ...EMPTY_HIFZ }]);
      return;
    }

    const existing = records.find((r) => r.id === recordKey);
    if (existing) {
      setAttendance(existing.attendance);
      setBehavior(existing.behavior);
      setNotes(existing.notes || '');
      setHifzList(
        existing.hifzList && existing.hifzList.length > 0
          ? existing.hifzList
          : [{ ...EMPTY_HIFZ }]
      );
    } else {
      setAttendance('حاضر');
      setBehavior('ممتاز');
      setNotes('');
      setHifzList([{ ...EMPTY_HIFZ }]);
    }
  }, [selectedStudent?.id, evalDate]);

  const persistDraft = (
    nextAtt: AttendanceStatus,
    nextBeh: BehaviorStatus,
    nextNotes: string,
    nextHifz: HifzEntry[]
  ) => {
    if (!recordKey) return;
    onUpdateDraft(recordKey, {
      attendance: nextAtt,
      behavior: nextBeh,
      notes: nextNotes,
      hifzList: nextHifz,
      updatedAt: Date.now(),
    });
  };

  const handleBehaviorChange = (val: BehaviorStatus) => {
    setBehavior(val);
    persistDraft(attendance, val, notes, hifzList);
  };

  const handleNotesChange = (val: string) => {
    setNotes(val);
    persistDraft(attendance, behavior, val, hifzList);
  };

  const handleHifzChange = (index: number, patch: Partial<HifzEntry>) => {
    const next = hifzList.map((item, i) => {
      if (i !== index) return item;
      const merged = { ...item, ...patch };
      // Auto-check surahCompleted if toAyah reaches the end of the surah
      if ('toAyah' in patch || 'surah' in patch) {
        if ('surah' in patch && patch.surah !== item.surah) {
          merged.surahCompleted = false;
          merged.hizbErrors = undefined;
        }
        const maxAyah = SURAH_AYAH_COUNTS[merged.surah];
        const prevToNum = parseInt(item.toAyah, 10);
        const toNum = parseInt(merged.toAyah, 10);
        if (merged.surah === 'لم يحفظ اليوم') {
          merged.surahCompleted = false;
          merged.errorsCount = undefined;
          merged.hizbErrors = undefined;
        } else if (maxAyah && Number.isFinite(toNum) && toNum >= maxAyah) {
          merged.surahCompleted = true;
        } else if (
          'toAyah' in patch &&
          maxAyah &&
          Number.isFinite(prevToNum) &&
          prevToNum >= maxAyah &&
          (!Number.isFinite(toNum) || toNum < maxAyah)
        ) {
          merged.surahCompleted = false;
        }
      }
      return merged;
    });
    setHifzList(next);
    persistDraft(attendance, behavior, notes, next);
  };

  const handleAddHifzRow = () => {
    const next = [...hifzList, { ...EMPTY_HIFZ }];
    setHifzList(next);
    persistDraft(attendance, behavior, notes, next);
  };

  const handleRemoveHifzRow = (index: number) => {
    if (hifzList.length <= 1) {
      const reset = [{ ...EMPTY_HIFZ }];
      setHifzList(reset);
      persistDraft(attendance, behavior, notes, reset);
      return;
    }
    const next = hifzList.filter((_, i) => i !== index);
    setHifzList(next);
    persistDraft(attendance, behavior, notes, next);
  };

  const handleSave = () => {
    if (!selectedStudent || !evalDate) return;

    const cleanedHifz = hifzList
      .filter((item, idx) => {
        const hasContent =
          (item.surah && item.surah !== 'لم يحفظ اليوم') ||
          item.fromAyah.trim() ||
          item.toAyah.trim();
        return hasContent || (hifzList.length === 1 && idx === 0);
      })
      .map((item) => {
        const maxAyah = SURAH_AYAH_COUNTS[item.surah];
        const toNum = parseInt(item.toAyah, 10);
        const autoEnd = Boolean(
          item.surah &&
            item.surah !== 'لم يحفظ اليوم' &&
            maxAyah &&
            Number.isFinite(toNum) &&
            toNum >= maxAyah
        );
        return {
          ...item,
          errorsCount:
            typeof item.errorsCount === 'number' && Number.isFinite(item.errorsCount)
              ? Math.max(0, Math.floor(item.errorsCount))
              : 0,
          surahCompleted:
            item.surah && item.surah !== 'لم يحفظ اليوم'
              ? Boolean(item.surahCompleted) || autoEnd
              : false,
        };
      });

    const record: DailyRecord = {
      id: `${selectedStudent.id}_${evalDate}`,
      date: evalDate,
      studentId: selectedStudent.id,
      groupId: selectedStudent.groupId,
      attendance,
      behavior,
      notes: notes.trim(),
      hifzList: cleanedHifz.length > 0 ? cleanedHifz : [{ ...EMPTY_HIFZ }],
      updatedAt: Date.now(),
      updatedBy: currentUser.name,
    };

    onSaveRecord(record);

    let syncedHizbsCount = 0;
    if (onSaveRevision && (attendance === 'حاضر' || attendance === 'متأخر')) {
      const autoHizbEntries: RevisionEntry[] = [];
      const seenHizbNums = new Set<number>();

      cleanedHifz.forEach((item, idx) => {
        if (!item.surah || item.surah === 'لم يحفظ اليوم') return;
        const itemsBreakdown = computeHifzSurahHizbBreakdown(
          records,
          selectedStudent.id,
          evalDate,
          cleanedHifz.slice(0, idx),
          item
        );
        for (const hItem of itemsBreakdown) {
          if (seenHizbNums.has(hItem.hizbNumber)) continue;
          seenHizbNums.add(hItem.hizbNumber);
          autoHizbEntries.push({
            surah: item.surah,
            amountType: 'حزب',
            fromAyah: '',
            toAyah: '',
            tajweed: item.tajweed,
            errorsCount: hItem.effectiveErrors,
            surahCompleted: false,
            hizbCompleted: true,
            hizbNumber: hItem.hizbNumber,
            hizbRangeLabel: hItem.rangeLabel,
            autoFromHifz: true,
          });
        }
      });

      syncedHizbsCount = autoHizbEntries.length;
      const revId = `${selectedStudent.id}_${evalDate}`;
      const existingRev = revisions.find((r) => r.id === revId);
      const manualEntries = (existingRev?.entries || []).filter((e) => !e.autoFromHifz);
      const hadAutoBefore = (existingRev?.entries || []).some((e) => e.autoFromHifz);

      if (autoHizbEntries.length > 0 || hadAutoBefore) {
        onSaveRevision({
          id: revId,
          date: evalDate,
          studentId: selectedStudent.id,
          groupId: selectedStudent.groupId,
          entries: [...manualEntries, ...autoHizbEntries],
          notes: existingRev?.notes || '',
          updatedAt: Date.now() + 1,
          updatedBy: currentUser.name,
        });
      }
    }

    onUpdateDraft(recordKey, null);
    setSavedNotice(
      syncedHizbsCount > 0
        ? `تم حفظ السجل وتدوين ${syncedHizbsCount} ${
            syncedHizbsCount === 1 ? 'حزب' : syncedHizbsCount === 2 ? 'حزبين' : 'أحزاب'
          } في خانة المراجعة تلقائياً.`
        : isOnline
        ? 'تم حفظ السجل وإرساله إلى الإدارة بنجاح.'
        : 'تم حفظ السجل على جهازك وسيُرسل للإدارة تلقائياً عند الاتصال.'
    );
  };

  const selectedGroup = groups.find((g) => g.id === selectedGroupId);
  const existingRecordForSelected = selectedStudent
    ? records.find((r) => r.id === `${selectedStudent.id}_${evalDate}`)
    : undefined;
  const isSelectedAbsent =
    attendance === 'غائب' ||
    attendance === 'غياب غير مبرر' ||
    attendance === 'غياب مبرر';

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <h2 className="text-xl font-bold text-slate-900">المتابعة اليومية الفردية</h2>
            <p className="text-sm text-slate-500 mt-1">
              اختر الطالب لفتح صفحته اليومية وتسجيل الحضور والسلوك ومقادير الحفظ أو تعديل ملفه الشخصي.
            </p>
          </div>
          <div className="text-xs text-slate-500 flex items-center gap-2 shrink-0 tabular-nums">
            <span>{selectedGroup?.name || 'الفوج'}</span>
            <span aria-hidden="true">·</span>
            <span>عدد الطلاب: {groupStudents.length}</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#0b4f35] font-semibold">
              تم تقييم {dailySummary.evaluatedTotal} اليوم
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-5">
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              تاريخ الحصة
            </label>
            <input
              type="date"
              value={evalDate}
              onChange={(e) => setEvalDate(e.target.value)}
              className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm tabular-nums bg-white focus:outline-none focus:border-[#0b4f35]"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              الفوج
            </label>
            {currentUser.role === 'admin' ? (
              <select
                value={selectedGroupId}
                onChange={(e) => {
                  setSelectedGroupId(e.target.value);
                  setSelectedStudentId('');
                }}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:border-[#0b4f35]"
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            ) : (
              <div className="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm bg-slate-50 font-semibold text-slate-800 truncate">
                {groups.find((g) => g.id === selectedGroupId)?.name || currentUser.name}
              </div>
            )}
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              تصفية بالاسم
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="ابحث عن طالب..."
                className="w-full pr-9 pl-3 py-2.5 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:border-[#0b4f35]"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              اختيار الطالب
            </label>
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="w-full px-3 py-2.5 border border-[#0b4f35]/40 rounded-lg text-sm font-semibold bg-white focus:outline-none focus:border-[#0b4f35]"
            >
              <option value="">-- اختر طالباً لفتح صفحته --</option>
              {filteredGroupStudents.map((st) => {
                const isEvaluated = records.some(
                  (r) => r.studentId === st.id && r.date === evalDate
                );
                return (
                  <option key={st.id} value={st.id}>
                    {st.name} {isEvaluated ? ' (تم التقييم)' : ''}
                  </option>
                );
              })}
            </select>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-semibold text-slate-500">حاضر وحافظ (الحفاظون)</p>
          <p className="text-xl font-bold text-[#0b4f35] mt-1 tabular-nums">
            {dailySummary.presentAndMemorizedCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-semibold text-slate-500">حاضر ولم يحفظ</p>
          <p className="text-xl font-bold text-amber-700 mt-1 tabular-nums">
            {dailySummary.presentNoHifzCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-semibold text-slate-500">تنبيهات الغياب</p>
          <p className="text-xl font-bold text-red-700 mt-1 tabular-nums">
            {dailySummary.absentCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-semibold text-slate-500">السلوك والالتزام (للحاضرين فقط)</p>
          <p className="text-sm font-bold text-slate-800 mt-1.5 tabular-nums">
            {dailySummary.presentTotal} حاضر
            {dailySummary.behaviorAlertCount > 0 && (
              <span className="text-red-700 mr-2">
                · {dailySummary.behaviorAlertCount} تنبيه سلوك
              </span>
            )}
          </p>
        </div>
      </div>

      {!selectedStudent ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <div className="w-14 h-14 rounded-full bg-[#0b4f35]/10 text-[#0b4f35] flex items-center justify-center mx-auto mb-4">
            <UserCheck className="w-7 h-7" />
          </div>
          <h3 className="text-lg font-bold text-slate-900">
            لم يتم اختيار طالب بعد
          </h3>
          <p className="text-sm text-slate-500 mt-1.5 max-w-md mx-auto">
            {groupStudents.length === 0
              ? 'لا يوجد طلاب مسجلون في هذا الفوج حالياً.'
              : 'حدد اسم الطالب من قائمة "اختيار الطالب" أعلاه لتظهر صفحته الفردية وحدها للتقييم اليومي.'}
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <StudentAvatar
                name={selectedStudent.name}
                photo={selectedStudent.photo}
                size="lg"
              />
              <div>
                <h3 className="text-xl font-bold text-slate-900">{selectedStudent.name}</h3>
                <div className="text-xs sm:text-sm text-slate-600 mt-1 flex flex-wrap items-center gap-2 tabular-nums">
                  <span>{selectedGroup?.name || 'بدون فوج'}</span>
                  {(selectedStudent.age || calculateAge(selectedStudent.dob)) && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        العمر: {selectedStudent.age || calculateAge(selectedStudent.dob)} سنة
                      </span>
                    </>
                  )}
                  {selectedStudent.guardian && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>الولي: {selectedStudent.guardian}</span>
                    </>
                  )}
                  {selectedStudent.phone && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span dir="ltr">{selectedStudent.phone}</span>
                    </>
                  )}
                </div>
                <div className="text-xs mt-1.5 text-slate-500">
                  {existingRecordForSelected
                    ? 'يوجد سجل محفوظ لهذا اليوم ويمكنك تعديله الآن.'
                    : 'سجل جديد ليوم ' + evalDate}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => onEditStudentProfile(selectedStudent)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 rounded-lg text-sm font-semibold cursor-pointer whitespace-nowrap"
              >
                <Edit3 className="w-4 h-4 text-[#0b4f35]" />
                <span>تعديل الملف الشخصي</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedStudentId('')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-sm font-semibold cursor-pointer whitespace-nowrap"
              >
                <ArrowRight className="w-4 h-4" />
                <span>تغيير الطالب</span>
              </button>
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-7">
            <div className="space-y-5">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <label className="block text-sm font-bold text-slate-800">
                    السلوك والالتزام (يُحتسب للحاضرين فقط)
                  </label>
                  {isSelectedAbsent && (
                    <span className="text-xs font-semibold text-red-700">
                      الطالب غائب اليوم — لا يُدرج في تقارير السلوك والالتزام
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {BEHAVIOR_OPTIONS.map((opt) => {
                    const active = behavior === opt;
                    const isAlert = opt === 'يحتاج متابعة';
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => handleBehaviorChange(opt)}
                        className={`px-3 py-2.5 rounded-lg text-sm font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? isAlert
                              ? 'bg-red-700 text-white border-red-700'
                              : 'bg-[#0b4f35] text-white border-[#0b4f35]'
                            : isAlert
                            ? 'bg-white text-red-700 border-red-200 hover:bg-red-50'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {getBehaviorLabel(opt)}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="pt-5 border-t border-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">مقادير الحفظ اليومية</h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    يمكنك تسجيل مقدار واحد أو أكثر وتحديد التجويد والأداء وعدد الأخطاء وإتمام السورة.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddHifzRow}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#0b4f35] text-[#0b4f35] hover:bg-[#0b4f35] hover:text-white rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة مقدار حفظ آخر</span>
                </button>
              </div>

              <div className="space-y-3">
                {hifzList.map((item, idx) => {
                  const errorsValue =
                    typeof item.errorsCount === 'number' && Number.isFinite(item.errorsCount)
                      ? String(Math.max(0, item.errorsCount))
                      : '';
                  const maxAyah = SURAH_AYAH_COUNTS[item.surah] || 286;
                  const isActiveSurah = Boolean(item.surah && item.surah !== 'لم يحفظ اليوم');
                  const toNum = parseInt(item.toAyah, 10);
                  const isAutoCompleted = Boolean(
                    isActiveSurah && maxAyah && Number.isFinite(toNum) && toNum >= maxAyah
                  );
                  const isCompletedNow = Boolean(item.surahCompleted) || isAutoCompleted;

                  const prevInfo =
                    isActiveSurah && selectedStudent
                      ? computePreviousSurahErrors(records, selectedStudent.id, item.surah, evalDate)
                      : { previousErrors: 0, previousSessions: 0 };

                  let sameDayEarlierErrors = 0;
                  let sameDayEarlierSessions = 0;
                  if (isActiveSurah) {
                    for (const prevRow of hifzList.slice(0, idx)) {
                      if (prevRow.surah !== item.surah) continue;
                      const prevRowErr =
                        typeof prevRow.errorsCount === 'number' &&
                        Number.isFinite(prevRow.errorsCount)
                          ? Math.max(0, Math.floor(prevRow.errorsCount))
                          : 0;
                      const prevRowTo = parseInt(prevRow.toAyah, 10);
                      const prevRowCompleted =
                        Boolean(prevRow.surahCompleted) ||
                        Boolean(maxAyah && Number.isFinite(prevRowTo) && prevRowTo >= maxAyah);
                      if (prevRowCompleted) {
                        sameDayEarlierErrors = 0;
                        sameDayEarlierSessions = 0;
                      } else {
                        sameDayEarlierErrors += prevRowErr;
                        sameDayEarlierSessions += 1;
                      }
                    }
                  }

                  const todayErr =
                    typeof item.errorsCount === 'number' && Number.isFinite(item.errorsCount)
                      ? Math.max(0, Math.floor(item.errorsCount))
                      : 0;
                  const priorErrors = prevInfo.previousErrors + sameDayEarlierErrors;
                  const priorSessions = prevInfo.previousSessions + sameDayEarlierSessions;
                  const accumulatedErrors = priorErrors + todayErr;
                  const totalSessions = priorSessions + 1;

                  const hizbOverview = isActiveSurah ? getSurahHizbOverview(item.surah) : null;
                  const computedHizbs =
                    isActiveSurah && selectedStudent
                      ? computeHifzSurahHizbBreakdown(
                          records,
                          selectedStudent.id,
                          evalDate,
                          hifzList.slice(0, idx),
                          item
                        )
                      : [];

                  return (
                    <div
                      key={idx}
                      className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                        <div className="sm:col-span-3">
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            السورة ({idx + 1})
                          </label>
                          <select
                            value={item.surah}
                            onChange={(e) => handleHifzChange(idx, { surah: e.target.value })}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:border-[#0b4f35]"
                          >
                            {SURAHS.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            من آية
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={maxAyah}
                            value={item.fromAyah}
                            onChange={(e) => handleHifzChange(idx, { fromAyah: e.target.value })}
                            placeholder="1"
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white tabular-nums focus:outline-none focus:border-[#0b4f35]"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            إلى آية
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={maxAyah}
                            value={item.toAyah}
                            onChange={(e) => handleHifzChange(idx, { toAyah: e.target.value })}
                            placeholder={String(maxAyah)}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white tabular-nums focus:outline-none focus:border-[#0b4f35]"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            التجويد والأداء
                          </label>
                          <select
                            value={item.tajweed}
                            onChange={(e) =>
                              handleHifzChange(idx, {
                                tajweed: e.target.value as TajweedLevel,
                              })
                            }
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:border-[#0b4f35]"
                          >
                            {TAJWEED_OPTIONS.map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            عدد الأخطاء
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={999}
                            value={errorsValue}
                            disabled={!isActiveSurah}
                            onChange={(e) => {
                              const raw = e.target.value.trim();
                              const num =
                                raw === ''
                                  ? undefined
                                  : Math.max(0, parseInt(raw, 10) || 0);
                              handleHifzChange(idx, { errorsCount: num });
                            }}
                            placeholder="0"
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white disabled:bg-slate-100 tabular-nums focus:outline-none focus:border-[#0b4f35]"
                          />
                        </div>

                        <div className="sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => handleRemoveHifzRow(idx)}
                            title="حذف هذا المقدار"
                            aria-label="حذف هذا المقدار"
                            className="p-2 text-red-600 hover:bg-red-50 border border-red-200 bg-white rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {isActiveSurah && (
                        <div className="pt-1.5 space-y-2 border-t border-slate-200/70">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs tabular-nums">
                              {isCompletedNow ? (
                                <span className="font-bold text-[#0b4f35]">
                                  سيُدرج إتمام سورة {item.surah} في التقرير تلقائياً · إجمالي الأخطاء:{' '}
                                  {accumulatedErrors} (خلال {totalSessions}{' '}
                                  {totalSessions === 1 ? 'حصة' : totalSessions === 2 ? 'حصتين' : 'حصص'})
                                </span>
                              ) : priorSessions > 0 ? (
                                <span className="text-slate-600 font-medium">
                                  أخطاء سابقة في هذه السورة: {priorErrors} (خلال {priorSessions}{' '}
                                  {priorSessions === 1 ? 'حصة' : priorSessions === 2 ? 'حصتين' : 'حصص'}) · المجموع الحالي: {accumulatedErrors}
                                </span>
                              ) : (
                                <span className="text-slate-500">
                                  آخر آية في السورة: {maxAyah} (يُحتسب الإتمام تلقائياً عند بلوغها)
                                </span>
                              )}
                            </div>

                            <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={isCompletedNow}
                                onChange={(e) =>
                                  handleHifzChange(idx, { surahCompleted: e.target.checked })
                                }
                                className="w-4 h-4 accent-[#0b4f35] rounded cursor-pointer"
                              />
                              <span>أتمّ حفظ هذه السورة</span>
                            </label>
                          </div>

                          {hizbOverview && (
                            <div className="text-xs text-[#8f6c2b] font-semibold bg-amber-50/70 border border-amber-200/70 rounded-md px-2.5 py-1.5 tabular-nums">
                              {hizbOverview.summaryText}
                            </div>
                          )}

                          {computedHizbs.length > 0 && (
                            <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                              <div className="text-xs font-bold text-[#0b4f35]">
                                الأحزاب المحسوبة تلقائياً للتدوين في خانة المراجعة ({computedHizbs.length}):
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {computedHizbs.map((hItem) => (
                                  <div
                                    key={hItem.hizbNumber}
                                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-slate-50 border border-slate-200 text-xs tabular-nums"
                                  >
                                    <div className="min-w-0">
                                      <span className="font-bold text-slate-900">
                                        الحزب {hItem.hizbNumber}
                                      </span>
                                      <span className="text-slate-500 block truncate">
                                        {hItem.rangeLabel}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <span className="text-slate-600 font-semibold">الأخطاء:</span>
                                      <input
                                        type="number"
                                        min={0}
                                        max={999}
                                        value={
                                          item.hizbErrors?.[String(hItem.hizbNumber)] ??
                                          hItem.autoErrors
                                        }
                                        onChange={(e) => {
                                          const raw = e.target.value.trim();
                                          const nextMap = { ...(item.hizbErrors || {}) };
                                          if (raw === '') {
                                            delete nextMap[String(hItem.hizbNumber)];
                                          } else {
                                            nextMap[String(hItem.hizbNumber)] = Math.max(
                                              0,
                                              parseInt(raw, 10) || 0
                                            );
                                          }
                                          handleHifzChange(idx, {
                                            hizbErrors:
                                              Object.keys(nextMap).length > 0 ? nextMap : undefined,
                                          });
                                        }}
                                        className="w-16 px-2 py-1 border border-slate-300 rounded text-xs bg-white font-bold text-center tabular-nums focus:outline-none focus:border-[#0b4f35]"
                                      />
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100">
              <label className="block text-sm font-bold text-slate-800 mb-2">
                ملاحظات إضافية
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => handleNotesChange(e.target.value)}
                placeholder="اكتب أي ملاحظة حول حصة اليوم أو تواصل الولي..."
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#0b4f35]"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-slate-200">
              <div className="text-sm font-semibold text-[#0b4f35]">
                {savedNotice && (
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="w-4 h-4" />
                    <span>{savedNotice}</span>
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={handleSave}
                className="px-6 py-2.5 bg-[#0b4f35] hover:bg-[#0f6b48] text-white font-bold rounded-lg text-sm cursor-pointer whitespace-nowrap"
              >
                حفظ التقييم اليومي
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
