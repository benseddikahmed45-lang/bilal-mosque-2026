import { useMemo, useState } from 'react';
import { Edit3, MessageSquarePlus, Plus, Search, Trash2 } from 'lucide-react';
import type { GroupInfo, Student } from '../types.ts';
import { calculateAge } from '../lib/offlineStore.ts';
import { StudentAvatar } from './StudentAvatar.tsx';

interface StudentsViewProps {
  groups: GroupInfo[];
  students: Student[];
  onAddStudent: () => void;
  onEditStudent: (student: Student) => void;
  onDeleteStudent: (studentId: string) => void;
  onSendParentNote?: (student: Student) => void;
}

export function StudentsView({
  groups,
  students,
  onAddStudent,
  onEditStudent,
  onDeleteStudent,
  onSendParentNote,
}: StudentsViewProps) {
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      const matchGroup = groupFilter === 'all' || s.groupId === groupFilter;
      const matchSearch =
        !q ||
        s.name.toLowerCase().includes(q) ||
        (s.guardian && s.guardian.toLowerCase().includes(q));
      return matchGroup && matchSearch;
    });
  }, [students, search, groupFilter]);

  const getGroupName = (id: string) =>
    groups.find((g) => g.id === id)?.name || 'بدون فوج';

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <h2 className="text-xl font-bold text-slate-900">إدارة طلاب المسجد</h2>
            <p className="text-sm text-slate-500 mt-0.5 tabular-nums">
              إجمالي الطلاب المسجلين: {students.length}
            </p>
          </div>

          <button
            type="button"
            onClick={onAddStudent}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0b4f35] hover:bg-[#0f6b48] text-white font-bold rounded-lg text-sm cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>تسجيل طالب جديد</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-5">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              بحث باسم الطالب أو الولي
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="اكتب للبحث..."
                className="w-full pr-9 pl-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#0b4f35]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              تصفية حسب الفوج
            </label>
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:border-[#0b4f35]"
            >
              <option value="all">جميع الأفواج</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                <th className="py-3 px-4 whitespace-nowrap">الطالب</th>
                <th className="py-3 px-4 whitespace-nowrap">العمر</th>
                <th className="py-3 px-4 whitespace-nowrap">الفوج</th>
                <th className="py-3 px-4 whitespace-nowrap">ولي الأمر</th>
                <th className="py-3 px-4 whitespace-nowrap">الهاتف</th>
                <th className="py-3 px-4 whitespace-nowrap">العنوان</th>
                <th className="py-3 px-4 whitespace-nowrap">ملاحظات</th>
                <th className="py-3 px-4 whitespace-nowrap">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    لا توجد نتائج مطابقة للبحث.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((st) => {
                  const age = st.age !== '' ? st.age : calculateAge(st.dob);
                  return (
                    <tr key={st.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <StudentAvatar name={st.name} photo={st.photo} size="sm" />
                          <div>
                            <div className="font-bold text-slate-900">{st.name}</div>
                            {st.dob && (
                              <div className="text-xs text-slate-500 tabular-nums">{st.dob}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 tabular-nums text-slate-700 whitespace-nowrap">
                        {age !== '' ? `${age} سنة` : '-'}
                      </td>
                      <td className="py-3 px-4 text-slate-800 whitespace-nowrap">
                        {getGroupName(st.groupId)}
                      </td>
                      <td className="py-3 px-4 text-slate-700">{st.guardian || '-'}</td>
                      <td className="py-3 px-4 tabular-nums text-slate-700" dir="ltr">
                        <span className="block text-right">{st.phone || '-'}</span>
                      </td>
                      <td className="py-3 px-4 text-slate-600">{st.address || '-'}</td>
                      <td className="py-3 px-4 text-slate-600 text-xs max-w-[180px]">
                        {st.notes || '-'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onEditStudent(st)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-300 text-slate-800 rounded-lg text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-[#0b4f35]" />
                            <span>تعديل الملف</span>
                          </button>

                          {onSendParentNote && (
                            <button
                              type="button"
                              onClick={() => onSendParentNote(st)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-emerald-300 bg-emerald-50 text-emerald-800 rounded-lg text-xs font-semibold hover:bg-emerald-100 cursor-pointer"
                            >
                              <MessageSquarePlus className="w-3.5 h-3.5" />
                              <span>ملاحظة للولي</span>
                            </button>
                          )}

                          {confirmDeleteId === st.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteStudent(st.id);
                                  setConfirmDeleteId('');
                                }}
                                className="px-2.5 py-1.5 bg-red-600 text-white rounded-lg text-xs font-bold hover:bg-red-700 cursor-pointer"
                              >
                                تأكيد الحذف
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId('')}
                                className="px-2 py-1.5 border border-slate-300 text-slate-600 rounded-lg text-xs cursor-pointer"
                              >
                                إلغاء
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(st.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-red-200 text-red-700 rounded-lg text-xs font-semibold hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>حذف</span>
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
    </div>
  );
}
