import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookMarked,
  Check,
  Edit3,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  AuthUser,
  GroupInfo,
  RevisionAmountType,
  RevisionEntry,
  RevisionRecord,
  Student,
  TajweedLevel,
} from '../types.ts';
import {
  ALL_SURAHS,
  REVISION_AMOUNT_OPTIONS,
  SURAH_AYAH_COUNTS,
  TAJWEED_OPTIONS,
  getSurahHizbOverview,
} from '../constants.ts';
import {
  REVISION_AMOUNT_EIGHTHS,
  calculateAge,
  computePreviousRevisionHizbProgress,
  computePreviousRevisionSurahErrors,
  computeRevisionSurahHizbBreakdown,
  formatRevisionEntryText,
  isRevisionEntrySurahCompleted,
  type RevisionDraft,
} from '../lib/offlineStore.ts';
import { StudentAvatar } from './StudentAvatar.tsx';

interface RevisionViewProps {
  currentUser: AuthUser;
  groups: GroupInfo[];
  students: Student[];
  revisions: RevisionRecord[];
  revisionDrafts: Record<string, RevisionDraft>;
  isOnline: boolean;
  onUpdateDraft: (key: string, draft: RevisionDraft | null) => void;
  onSaveRevision: (revision: RevisionRecord) => void;
  onEditStudentProfile: (student: Student) => void;
}

const EMPTY_REVISION_ENTRY: RevisionEntry = {
  surah: 'الفاتحة',
  amountType: 'سورة كاملة',
  fromAyah: '',
  toAyah: '',
  tajweed: 'ممتاز',
  errorsCount: undefined,
  surahCompleted: true,
  hizbCompleted: false,
  hizbNumber: undefined,
};

export function RevisionView({
  currentUser,
  groups,
  students,
  revisions,
  revisionDrafts,
  isOnline,
  onUpdateDraft,
  onSaveRevision,
  onEditStudentProfile,
}: RevisionViewProps) {
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const [revDate, setRevDate] = useState(todayStr);
  const [selectedGroupId, setSelectedGroupId] = useState<string>(() =>
    currentUser.role === 'group' ? currentUser.groupId || '' : groups[0]?.id || ''
  );
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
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

  const reviewedCountToday = useMemo(() => {
    const ids = new Set(groupStudents.map((s) => s.id));
    return revisions.filter(
      (r) => r.date === revDate && ids.has(r.studentId) && r.entries.length > 0
    ).length;
  }, [groupStudents, revisions, revDate]);

  const revKey = selectedStudent ? `${selectedStudent.id}_${revDate}` : '';

  const [entries, setEntries] = useState<RevisionEntry[]>([{ ...EMPTY_REVISION_ENTRY }]);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!selectedStudent || !revKey) return;
    setSavedNotice('');

    const draft = revisionDrafts[revKey];
    if (draft) {
      setEntries(draft.entries.length > 0 ? draft.entries : [{ ...EMPTY_REVISION_ENTRY }]);
      setNotes(draft.notes);
      return;
    }

    const existing = revisions.find((r) => r.id === revKey);
    if (existing) {
      setEntries(
        existing.entries.length > 0 ? existing.entries : [{ ...EMPTY_REVISION_ENTRY }]
      );
      setNotes(existing.notes || '');
    } else {
      setEntries([{ ...EMPTY_REVISION_ENTRY }]);
      setNotes('');
    }
  }, [selectedStudent?.id, revDate]);

  const persistDraft = (nextEntries: RevisionEntry[], nextNotes: string) => {
    if (!revKey) return;
    onUpdateDraft(revKey, {
      entries: nextEntries,
      notes: nextNotes,
      updatedAt: Date.now(),
    });
  };

  const handleEntryChange = (index: number, patch: Partial<RevisionEntry>) => {
    const next = entries.map((item, i) => {
      if (i !== index) return item;
      const merged: RevisionEntry = { ...item, ...patch };
      const maxAyah = SURAH_AYAH_COUNTS[merged.surah];

      if ('surah' in patch && patch.surah !== item.surah) {
        merged.surahCompleted = merged.amountType === 'سورة كاملة';
        merged.hizbErrors = undefined;
      }

      if ('amountType' in patch) {
        if (patch.amountType === 'سورة كاملة') {
          merged.surahCompleted = true;
        } else if (patch.amountType === 'آيات') {
          const toNum = parseInt(merged.toAyah, 10);
          merged.surahCompleted = Boolean(maxAyah && Number.isFinite(toNum) && toNum >= maxAyah);
        } else {
          merged.surahCompleted = false;
        }

        if (patch.amountType === 'حزب') {
          merged.hizbCompleted = true;
        } else {
          merged.hizbCompleted = false;
        }
      } else if ('toAyah' in patch && merged.amountType === 'آيات') {
        const prevToNum = parseInt(item.toAyah, 10);
        const toNum = parseInt(merged.toAyah, 10);
        if (maxAyah && Number.isFinite(toNum) && toNum >= maxAyah) {
          merged.surahCompleted = true;
        } else if (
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
    setEntries(next);
    persistDraft(next, notes);
  };

  const handleAddEntry = () => {
    const next = [...entries, { ...EMPTY_REVISION_ENTRY }];
    setEntries(next);
    persistDraft(next, notes);
  };

  const handleRemoveEntry = (index: number) => {
    if (entries.length <= 1) {
      const reset = [{ ...EMPTY_REVISION_ENTRY }];
      setEntries(reset);
      persistDraft(reset, notes);
      return;
    }
    const next = entries.filter((_, i) => i !== index);
    setEntries(next);
    persistDraft(next, notes);
  };

  const handleNotesChange = (val: string) => {
    setNotes(val);
    persistDraft(entries, val);
  };

  const handleSave = () => {
    if (!selectedStudent || !revDate) return;
    const prevHizb = computePreviousRevisionHizbProgress(revisions, selectedStudent.id, revDate);
    let runningEighths = prevHizb.previousEighths;

    const normalizedEntries: RevisionEntry[] = [];
    for (const e of entries) {
      const cleanFrom = e.amountType === 'آيات' ? e.fromAyah.trim() : '';
      const cleanTo = e.amountType === 'آيات' ? e.toAyah.trim() : '';
      const cleanErr =
        typeof e.errorsCount === 'number' && Number.isFinite(e.errorsCount)
          ? Math.max(0, Math.floor(e.errorsCount))
          : 0;
      const surahDone = isRevisionEntrySurahCompleted({
        ...e,
        fromAyah: cleanFrom,
        toAyah: cleanTo,
      });

      // If this entry spans multiple complete Hizbs (e.g. البقرة سورة كاملة -> 4 Hizbs 1..4), record each Hizb explicitly
      const multiHizbBreakdown = !e.hizbRangeLabel
        ? computeRevisionSurahHizbBreakdown({
            ...e,
            fromAyah: cleanFrom,
            toAyah: cleanTo,
            errorsCount: cleanErr,
            surahCompleted: surahDone,
          })
        : [];

      if (multiHizbBreakdown.length > 1) {
        multiHizbBreakdown.forEach((hItem, hIdx) => {
          const isLast = hIdx === multiHizbBreakdown.length - 1;
          normalizedEntries.push({
            surah: e.surah,
            amountType: 'حزب',
            fromAyah: '',
            toAyah: '',
            tajweed: e.tajweed,
            errorsCount: hItem.effectiveErrors,
            surahCompleted: isLast ? surahDone : false,
            hizbCompleted: true,
            hizbNumber: hItem.hizbNumber,
            hizbRangeLabel: hItem.rangeLabel,
          });
        });
        continue;
      }

      if (multiHizbBreakdown.length === 1 && !e.hizbNumber) {
        const singleH = multiHizbBreakdown[0];
        normalizedEntries.push({
          ...e,
          fromAyah: cleanFrom,
          toAyah: cleanTo,
          errorsCount: singleH.effectiveErrors,
          surahCompleted: surahDone,
          hizbCompleted: true,
          hizbNumber: singleH.hizbNumber,
          hizbRangeLabel: singleH.rangeLabel,
        });
        runningEighths = 0;
        continue;
      }

      const eighths = REVISION_AMOUNT_EIGHTHS[e.amountType] || 0;
      runningEighths += eighths;
      const autoReachedHizb = e.amountType === 'حزب' || runningEighths >= 8;
      const isHizbDone = Boolean(e.hizbCompleted) || autoReachedHizb;
      if (isHizbDone) {
        runningEighths =
          e.hizbCompleted || e.amountType === 'حزب'
            ? 0
            : Math.max(0, runningEighths - 8);
      }

      normalizedEntries.push({
        ...e,
        fromAyah: cleanFrom,
        toAyah: cleanTo,
        errorsCount: cleanErr,
        surahCompleted: surahDone,
        hizbCompleted: isHizbDone,
        hizbNumber:
          isHizbDone &&
          typeof e.hizbNumber === 'number' &&
          Number.isFinite(e.hizbNumber) &&
          e.hizbNumber >= 1 &&
          e.hizbNumber <= 60
            ? Math.floor(e.hizbNumber)
            : undefined,
      });
    }

    const revRecord: RevisionRecord = {
      id: `${selectedStudent.id}_${revDate}`,
      date: revDate,
      studentId: selectedStudent.id,
      groupId: selectedStudent.groupId,
      entries: normalizedEntries,
      notes: notes.trim(),
      updatedAt: Date.now(),
      updatedBy: currentUser.name,
    };

    onSaveRevision(revRecord);
    onUpdateDraft(revKey, null);
    setSavedNotice(
      isOnline
        ? 'تم حفظ سجل المراجعة ومزامنة أخطاء السور والأحزاب تلقائياً.'
        : 'تم حفظ المراجعة على جهازك وستُزامن السور والأحزاب تلقائياً عند الاتصال.'
    );
  };

  const selectedGroup = groups.find((g) => g.id === selectedGroupId);
  const existingRevForSelected = selectedStudent
    ? revisions.find((r) => r.id === `${selectedStudent.id}_${revDate}`)
    : undefined;

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <h2 className="text-xl font-bold text-slate-900">قسم المراجعة</h2>
            <p className="text-sm text-slate-500 mt-1">
              سجّل سور المراجعة الكاملة وحدد المقدار (من آية إلى آية، ثمن، ربع، نصف حزب، حزب، أو سورة كاملة).
            </p>
          </div>
          <div className="text-xs text-slate-500 flex items-center gap-2 shrink-0 tabular-nums">
            <span>{selectedGroup?.name || 'الفوج'}</span>
            <span aria-hidden="true">·</span>
            <span>عدد الطلاب: {groupStudents.length}</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#0b4f35] font-semibold">
              راجع {reviewedCountToday} اليوم
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-5">
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              تاريخ المراجعة
            </label>
            <input
              type="date"
              value={revDate}
              onChange={(e) => setRevDate(e.target.value)}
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
              <option value="">-- اختر طالباً لتسجيل المراجعة --</option>
              {filteredGroupStudents.map((st) => {
                const hasRev = revisions.some(
                  (r) => r.studentId === st.id && r.date === revDate && r.entries.length > 0
                );
                return (
                  <option key={st.id} value={st.id}>
                    {st.name} {hasRev ? ' (تمت المراجعة)' : ''}
                  </option>
                );
              })}
            </select>
          </div>
        </div>
      </div>

      {!selectedStudent ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <div className="w-14 h-14 rounded-full bg-[#0b4f35]/10 text-[#0b4f35] flex items-center justify-center mx-auto mb-4">
            <BookMarked className="w-7 h-7" />
          </div>
          <h3 className="text-lg font-bold text-slate-900">
            اختر طالباً لتسجيل مراجعته
          </h3>
          <p className="text-sm text-slate-500 mt-1.5 max-w-md mx-auto">
            تظهر جميع السور القرآنية كاملة مع إمكانية تحديد مقدار المراجعة بالآيات أو بالأثمان والأرباع والأحزاب أو السورة كاملة.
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
                </div>
                <div className="text-xs mt-1.5 text-slate-500">
                  {existingRevForSelected
                    ? `يوجد سجل مراجعة محفوظ لهذا اليوم: ${existingRevForSelected.entries
                        .map(formatRevisionEntryText)
                        .join(' · ')}`
                    : `تسجيل مراجعة جديدة ليوم ${revDate}`}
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

          <div className="p-5 sm:p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">سور ومقادير المراجعة</h4>
                <p className="text-xs text-slate-500">
                  اختر السورة من جميع سور القرآن الكريم ثم حدد مقدار المراجعة.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddEntry}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#0b4f35] text-[#0b4f35] hover:bg-[#0b4f35] hover:text-white rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة سورة أخرى للمراجعة</span>
              </button>
            </div>

            <div className="space-y-4">
              {entries.map((item, idx) => {
                const errorsValue =
                  typeof item.errorsCount === 'number' && Number.isFinite(item.errorsCount)
                    ? String(Math.max(0, item.errorsCount))
                    : '';
                const todayErr =
                  typeof item.errorsCount === 'number' && Number.isFinite(item.errorsCount)
                    ? Math.max(0, Math.floor(item.errorsCount))
                    : 0;
                const maxAyah = SURAH_AYAH_COUNTS[item.surah] || 286;
                const isSurahDoneNow = isRevisionEntrySurahCompleted(item);

                const prevSurahInfo = selectedStudent
                  ? computePreviousRevisionSurahErrors(revisions, selectedStudent.id, item.surah, revDate)
                  : { previousErrors: 0, previousSessions: 0 };

                let sameDaySurahErrors = 0;
                let sameDaySurahSessions = 0;
                for (const prevRow of entries.slice(0, idx)) {
                  if (prevRow.surah !== item.surah) continue;
                  const prevRowErr =
                    typeof prevRow.errorsCount === 'number' &&
                    Number.isFinite(prevRow.errorsCount)
                      ? Math.max(0, Math.floor(prevRow.errorsCount))
                      : 0;
                  if (isRevisionEntrySurahCompleted(prevRow)) {
                    sameDaySurahErrors = 0;
                    sameDaySurahSessions = 0;
                  } else {
                    sameDaySurahErrors += prevRowErr;
                    sameDaySurahSessions += 1;
                  }
                }

                const priorSurahErrors = prevSurahInfo.previousErrors + sameDaySurahErrors;
                const priorSurahSessions = prevSurahInfo.previousSessions + sameDaySurahSessions;
                const accumulatedSurahErrors = priorSurahErrors + todayErr;
                const totalSurahSessions = priorSurahSessions + 1;

                const prevHizbInfo = selectedStudent
                  ? computePreviousRevisionHizbProgress(revisions, selectedStudent.id, revDate)
                  : {
                      previousErrors: 0,
                      previousSessions: 0,
                      previousEighths: 0,
                      completedHizbCount: 0,
                    };

                let hizbPriorErrors = prevHizbInfo.previousErrors;
                let hizbPriorSessions = prevHizbInfo.previousSessions;
                let hizbPriorEighths = prevHizbInfo.previousEighths;
                let hizbCompletedBefore = prevHizbInfo.completedHizbCount;

                for (const prevRow of entries.slice(0, idx)) {
                  const prevErr =
                    typeof prevRow.errorsCount === 'number' &&
                    Number.isFinite(prevRow.errorsCount)
                      ? Math.max(0, Math.floor(prevRow.errorsCount))
                      : 0;
                  const prevEighths = REVISION_AMOUNT_EIGHTHS[prevRow.amountType] || 0;
                  hizbPriorErrors += prevErr;
                  hizbPriorSessions += 1;
                  hizbPriorEighths += prevEighths;
                  const prevReachedHizb =
                    Boolean(prevRow.hizbCompleted) ||
                    prevRow.amountType === 'حزب' ||
                    hizbPriorEighths >= 8;
                  if (prevReachedHizb) {
                    hizbCompletedBefore += 1;
                    hizbPriorErrors = 0;
                    hizbPriorSessions = 0;
                    hizbPriorEighths =
                      prevRow.hizbCompleted || prevRow.amountType === 'حزب'
                        ? 0
                        : Math.max(0, hizbPriorEighths - 8);
                  }
                }

                const currentEighths = REVISION_AMOUNT_EIGHTHS[item.amountType] || 0;
                const hizbTotalEighths = hizbPriorEighths + currentEighths;
                const hizbAccumulatedErrors = hizbPriorErrors + todayErr;
                const hizbTotalSessions = hizbPriorSessions + 1;
                const isAutoHizbDone = item.amountType === 'حزب' || hizbTotalEighths >= 8;
                const isHizbDoneNow = Boolean(item.hizbCompleted) || isAutoHizbDone;
                const nextHizbOrdinal = hizbCompletedBefore + 1;
                const surahHizbOverview = getSurahHizbOverview(item.surah);
                const multiHizbBreakdown = !item.hizbRangeLabel
                  ? computeRevisionSurahHizbBreakdown(item)
                  : [];

                return (
                <div
                  key={idx}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4"
                >
                  {(item.autoFromHifz || (item.hizbNumber && item.hizbRangeLabel)) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-xs">
                      <span className="font-bold text-[#0b4f35]">
                        الحزب {item.hizbNumber} — {item.hizbRangeLabel}
                      </span>
                      {item.autoFromHifz && (
                        <span className="text-[11px] font-bold text-[#0b4f35] bg-white px-2 py-0.5 rounded border border-emerald-200">
                          مُدوّن تلقائياً من إتمام الحفظ
                        </span>
                      )}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-4">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        السورة ({idx + 1})
                      </label>
                      <select
                        value={item.surah}
                        onChange={(e) => handleEntryChange(idx, { surah: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white font-semibold focus:outline-none focus:border-[#0b4f35]"
                      >
                        {ALL_SURAHS.map((s, sIdx) => (
                          <option key={s} value={s}>
                            {sIdx + 1}. {s}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        تقييم المراجعة والتجويد
                      </label>
                      <select
                        value={item.tajweed}
                        onChange={(e) =>
                          handleEntryChange(idx, {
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

                    <div className="sm:col-span-3">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        عدد الأخطاء
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={999}
                        value={errorsValue}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          const num =
                            raw === ''
                              ? undefined
                              : Math.max(0, parseInt(raw, 10) || 0);
                          handleEntryChange(idx, { errorsCount: num });
                        }}
                        placeholder="0"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white tabular-nums focus:outline-none focus:border-[#0b4f35]"
                      />
                    </div>

                    <div className="sm:col-span-2 flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleRemoveEntry(idx)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-red-700 hover:bg-red-50 border border-red-200 bg-white rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-2">
                      مقدار المراجعة
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                      {REVISION_AMOUNT_OPTIONS.map((opt) => {
                        const active = item.amountType === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() =>
                              handleEntryChange(idx, {
                                amountType: opt.value as RevisionAmountType,
                              })
                            }
                            className={`px-3 py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-[#0b4f35] text-white border-[#0b4f35]'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {item.amountType === 'آيات' && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          من آية
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={maxAyah}
                          value={item.fromAyah}
                          onChange={(e) =>
                            handleEntryChange(idx, { fromAyah: e.target.value })
                          }
                          placeholder="1"
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white tabular-nums focus:outline-none focus:border-[#0b4f35]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          إلى آية (نهاية السورة: {maxAyah})
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={maxAyah}
                          value={item.toAyah}
                          onChange={(e) =>
                            handleEntryChange(idx, { toAyah: e.target.value })
                          }
                          placeholder={String(maxAyah)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white tabular-nums focus:outline-none focus:border-[#0b4f35]"
                        />
                      </div>
                    </div>
                  )}

                  <div className="pt-3 border-t border-slate-200/80 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                      <div>
                        {isSurahDoneNow ? (
                          <span className="font-bold text-[#0b4f35]">
                            سيُدرج إتمام مراجعة سورة {item.surah} في التقرير تلقائياً · إجمالي أخطاء السورة:{' '}
                            {accumulatedSurahErrors} (خلال {totalSurahSessions}{' '}
                            {totalSurahSessions === 1 ? 'حصة' : totalSurahSessions === 2 ? 'حصتين' : 'حصص'})
                          </span>
                        ) : priorSurahSessions > 0 ? (
                          <span className="text-slate-600 font-medium">
                            أخطاء سابقة في مراجعة سورة {item.surah}: {priorSurahErrors} (خلال {priorSurahSessions}{' '}
                            {priorSurahSessions === 1 ? 'حصة' : priorSurahSessions === 2 ? 'حصتين' : 'حصص'}) · المجموع الحالي: {accumulatedSurahErrors}
                          </span>
                        ) : (
                          <span className="text-slate-500">
                            آخر آية في سورة {item.surah}: {maxAyah} (تُجمع الأخطاء تلقائياً عبر الحصص حتى تمام السورة)
                          </span>
                        )}
                      </div>

                      <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={isSurahDoneNow}
                          onChange={(e) =>
                            handleEntryChange(idx, { surahCompleted: e.target.checked })
                          }
                          className="w-4 h-4 accent-[#0b4f35] rounded cursor-pointer"
                        />
                        <span>أتمّ مراجعة هذه السورة</span>
                      </label>
                    </div>

                    {surahHizbOverview && (
                      <div className="text-xs text-[#8f6c2b] font-semibold bg-amber-50/70 border border-amber-200/70 rounded-md px-2.5 py-1.5 tabular-nums">
                        {surahHizbOverview.summaryText}
                      </div>
                    )}

                    {multiHizbBreakdown.length > 1 && (
                      <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                        <div className="text-xs font-bold text-[#0b4f35]">
                          الأحزاب المكتملة داخل سورة {item.surah} ({multiHizbBreakdown.length} أحزاب — من بداية الحزب إلى نهايته):
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {multiHizbBreakdown.map((hItem) => (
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
                                    handleEntryChange(idx, {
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

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums bg-white/80 border border-slate-200 rounded-lg px-3 py-2">
                      <div>
                        {isHizbDoneNow ? (
                          <span className="font-bold text-[#8f6c2b]">
                            سيُدرج الوصول إلى{' '}
                            {item.hizbNumber ? `الحزب ${item.hizbNumber}` : `الحزب رقم ${nextHizbOrdinal}`}{' '}
                            في التقارير تلقائياً · إجمالي أخطاء هذا الحزب:{' '}
                            {hizbAccumulatedErrors} (خلال {hizbTotalSessions}{' '}
                            {hizbTotalSessions === 1 ? 'حصة' : hizbTotalSessions === 2 ? 'حصتين' : 'حصص'})
                          </span>
                        ) : (
                          <span className="text-slate-600 font-medium">
                            تقدّم الحزب التلقائي:{' '}
                            <strong className="text-slate-900">
                              {Math.min(8, hizbTotalEighths)} من 8 أثمان
                            </strong>{' '}
                            · أخطاء الحزب المتراكمة حتى الآن: {hizbAccumulatedErrors}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={isHizbDoneNow}
                            onChange={(e) =>
                              handleEntryChange(idx, { hizbCompleted: e.target.checked })
                            }
                            className="w-4 h-4 accent-[#b68d40] rounded cursor-pointer"
                          />
                          <span>وصل للحزب (أتمّ حزباً)</span>
                        </label>

                        {isHizbDoneNow && (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="text-slate-600 font-semibold">رقم الحزب:</span>
                            <input
                              type="number"
                              min={1}
                              max={60}
                              value={item.hizbNumber ?? ''}
                              onChange={(e) => {
                                const raw = e.target.value.trim();
                                const num =
                                  raw === ''
                                    ? undefined
                                    : Math.min(60, Math.max(1, parseInt(raw, 10) || 1));
                                handleEntryChange(idx, { hizbNumber: num });
                              }}
                              placeholder={String(nextHizbOrdinal)}
                              className="w-16 px-2 py-1 border border-slate-300 rounded text-xs bg-white tabular-nums focus:outline-none focus:border-[#b68d40]"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
                );
              })}
            </div>

            <div className="text-xs font-semibold text-[#0b4f35] tabular-nums">
              مجموع أخطاء مراجعة اليوم:{' '}
              {entries.reduce(
                (acc, e) =>
                  acc +
                  (typeof e.errorsCount === 'number' && Number.isFinite(e.errorsCount)
                    ? Math.max(0, Math.floor(e.errorsCount))
                    : 0),
                0
              )}
            </div>

            <div className="pt-4 border-t border-slate-100">
              <label className="block text-sm font-bold text-slate-800 mb-2">
                ملاحظات المراجعة
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => handleNotesChange(e.target.value)}
                placeholder="ملاحظات حول التثبيت أو الأخطاء المتكررة..."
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
                حفظ سجل المراجعة
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
