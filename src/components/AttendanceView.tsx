import { useEffect, useMemo, useState } from 'react';
import { Check, CheckCheck, Search, UserCheck } from 'lucide-react';
import type {
  AttendanceStatus,
  AuthUser,
  DailyRecord,
  GroupInfo,
  Student,
} from '../types.ts';
import { ATTENDANCE_OPTIONS } from '../constants.ts';
import { StudentAvatar } from './StudentAvatar.tsx';

interface AttendanceViewProps {
  currentUser: AuthUser;
  groups: GroupInfo[];
  students: Student[];
  records: DailyRecord[];
  onSaveRecord: (record: DailyRecord) => void;
}

function getButtonStyle(opt: AttendanceStatus, active: boolean): string {
  if (!active) {
    return 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50';
  }
  if (opt === 'حاضر') return 'bg-[#0b4f35] text-white border-[#0b4f35]';
  if (opt === 'متأخر') return 'bg-amber-600 text-white border-amber-600';
  if (opt === 'غائب') return 'bg-orange-600 text-white border-orange-600';
  return 'bg-red-700 text-white border-red-700';
}

export function AttendanceView({
  currentUser,
  groups,
  students,
  records,
  onSaveRecord,
}: AttendanceViewProps) {
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const [attDate, setAttDate] = useState(todayStr);
  const [selectedGroupId, setSelectedGroupId] = useState<string>(() =>
    currentUser.role === 'group' ? currentUser.groupId || '' : groups[0]?.id || ''
  );
  const [search, setSearch] = useState('');
  const [flashStudentId, setFlashStudentId] = useState<string>('');
  const [bulkSavedMsg, setBulkSavedMsg] = useState('');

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

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return groupStudents;
    return groupStudents.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.guardian && s.guardian.toLowerCase().includes(q))
    );
  }, [groupStudents, search]);

  const recordByStudentId = useMemo(() => {
    const map = new Map<string, DailyRecord>();
    for (const r of records) {
      if (r.date === attDate) {
        map.set(r.studentId, r);
      }
    }
    return map;
  }, [records, attDate]);

  const summary = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    let unexcused = 0;
    let unmarked = 0;

    for (const s of groupStudents) {
      const rec = recordByStudentId.get(s.id);
      if (!rec) {
        unmarked += 1;
      } else if (rec.attendance === 'حاضر') {
        present += 1;
      } else if (rec.attendance === 'متأخر') {
        late += 1;
      } else if (rec.attendance === 'غائب') {
        absent += 1;
      } else if (rec.attendance === 'غياب غير مبرر' || rec.attendance === 'غياب مبرر') {
        unexcused += 1;
      }
    }
    return { total: groupStudents.length, present, absent, late, unexcused, unmarked };
  }, [groupStudents, recordByStudentId]);

  const handleSetAttendance = (student: Student, status: AttendanceStatus) => {
    const existing = recordByStudentId.get(student.id);
    const updated: DailyRecord = {
      id: `${student.id}_${attDate}`,
      date: attDate,
      studentId: student.id,
      groupId: student.groupId,
      attendance: status,
      behavior: existing ? existing.behavior : 'ممتاز',
      notes: existing ? existing.notes : '',
      hifzList: existing ? existing.hifzList : [],
      updatedAt: Date.now(),
      updatedBy: currentUser.name,
    };
    onSaveRecord(updated);
    setFlashStudentId(student.id);
    window.setTimeout(() => {
      setFlashStudentId((prev) => (prev === student.id ? '' : prev));
    }, 1500);
  };

  const handleMarkAllPresent = () => {
    for (const student of filteredStudents) {
      const existing = recordByStudentId.get(student.id);
      if (existing && existing.attendance === 'حاضر') continue;
      onSaveRecord({
        id: `${student.id}_${attDate}`,
        date: attDate,
        studentId: student.id,
        groupId: student.groupId,
        attendance: 'حاضر',
        behavior: existing ? existing.behavior : 'ممتاز',
        notes: existing ? existing.notes : '',
        hifzList: existing ? existing.hifzList : [],
        updatedAt: Date.now(),
        updatedBy: currentUser.name,
      });
    }
    setBulkSavedMsg('تم تسجيل الحضور للجميع');
    window.setTimeout(() => setBulkSavedMsg(''), 2500);
  };

  const currentGroup = groups.find((g) => g.id === selectedGroupId);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3 flex-1">
            <div className="min-w-[200px] flex-1 sm:flex-initial">
              <label
                htmlFor="att-group"
                className="block text-xs font-bold text-slate-600 mb-1.5"
              >
                الفوج
              </label>
              {currentUser.role === 'admin' ? (
                <select
                  id="att-group"
                  value={selectedGroupId}
                  onChange={(e) => setSelectedGroupId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:border-[#0b4f35]"
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-bold text-slate-800">
                  {currentGroup?.name || currentUser.name}
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="att-date"
                className="block text-xs font-bold text-slate-600 mb-1.5"
              >
                التاريخ
              </label>
              <input
                id="att-date"
                type="date"
                value={attDate}
                onChange={(e) => setAttDate(e.target.value)}
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:border-[#0b4f35]"
              />
            </div>

            <div className="flex-1 min-w-[180px]">
              <label
                htmlFor="att-search"
                className="block text-xs font-bold text-slate-600 mb-1.5"
              >
                بحث عن طالب
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  id="att-search"
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="اسم الطالب أو الولي..."
                  className="w-full pr-9 pl-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#0b4f35]"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {bulkSavedMsg && (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg">
                <Check className="w-3.5 h-3.5" />
                {bulkSavedMsg}
              </span>
            )}
            <button
              type="button"
              onClick={handleMarkAllPresent}
              disabled={filteredStudents.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0b4f35] hover:bg-[#0f6b48] disabled:opacity-50 text-white rounded-lg text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              <CheckCheck className="w-4 h-4" />
              <span>تحديد الكل حاضر</span>
            </button>
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-700">
            الإجمالي: {summary.total}
          </span>
          <span className="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
            حاضر: {summary.present}
          </span>
          <span className="px-2.5 py-1 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
            متأخر: {summary.late}
          </span>
          <span className="px-2.5 py-1 rounded-md bg-orange-50 text-orange-800 border border-orange-200">
            غائب: {summary.absent}
          </span>
          <span className="px-2.5 py-1 rounded-md bg-red-50 text-red-800 border border-red-200">
            غياب غير مبرر: {summary.unexcused}
          </span>
          {summary.unmarked > 0 && (
            <span className="px-2.5 py-1 rounded-md bg-slate-50 text-slate-500 border border-slate-200">
              لم يُسجّل بعد: {summary.unmarked}
            </span>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-[#0b4f35]" />
          <h2 className="text-sm font-bold text-slate-800">
            قائمة الحضور والغياب ({filteredStudents.length})
          </h2>
        </div>

        {filteredStudents.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            لا يوجد طلاب في هذا الفوج.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredStudents.map((student, idx) => {
              const rec = recordByStudentId.get(student.id);
              const currentAtt = rec?.attendance;
              const isFlashed = flashStudentId === student.id;

              return (
                <div
                  key={student.id}
                  className="p-3.5 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-xs font-bold text-slate-400 w-5 text-center tabular-nums shrink-0">
                      {idx + 1}
                    </span>
                    <StudentAvatar name={student.name} photo={student.photo} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {student.name}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {student.guardian ? `الولي: ${student.guardian}` : 'بدون ولي مسجل'}
                      </p>
                    </div>
                    {isFlashed && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md shrink-0">
                        <Check className="w-3 h-3" />
                        حُفظ
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 shrink-0">
                    {ATTENDANCE_OPTIONS.map((opt) => {
                      const active = currentAtt === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => handleSetAttendance(student, opt)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${getButtonStyle(
                            opt,
                            active
                          )}`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
