import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Check, Download, FileCode2, KeyRound, Pencil, Plus, Trash2, Upload, X } from 'lucide-react';
import type { GroupInfo, Student } from '../types.ts';

interface GroupsSettingsViewProps {
  groups: GroupInfo[];
  students: Student[];
  isOnline: boolean;
  onSaveGroup: (group: {
    id: string;
    name: string;
    teacher: string;
    newPassword?: string;
    hasPasscode?: boolean;
  }) => void;
  onDeleteGroup: (groupId: string) => void;
  onChangeAdminPassword: (newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  onExportBackup: () => void;
  onImportBackup: (data: unknown) => Promise<{ ok: boolean; error?: string }>;
  onDownloadSourceCode?: () => Promise<{ ok: boolean; error?: string }>;
}

export function GroupsSettingsView({
  groups,
  students,
  isOnline,
  onSaveGroup,
  onDeleteGroup,
  onChangeAdminPassword,
  onExportBackup,
  onImportBackup,
  onDownloadSourceCode,
}: GroupsSettingsViewProps) {
  const [grpName, setGrpName] = useState('');
  const [grpTeacher, setGrpTeacher] = useState('');
  const [grpPass, setGrpPass] = useState('');
  const [grpMsg, setGrpMsg] = useState('');

  const [editingPassGroupId, setEditingPassGroupId] = useState('');
  const [editingPassValue, setEditingPassValue] = useState('');

  const [editingGroupId, setEditingGroupId] = useState('');
  const [editingGroupName, setEditingGroupName] = useState('');
  const [editingGroupTeacher, setEditingGroupTeacher] = useState('');
  const [tableMsg, setTableMsg] = useState('');

  const [newAdminPass, setNewAdminPass] = useState('');
  const [adminPassMsg, setAdminPassMsg] = useState('');
  const [backupMsg, setBackupMsg] = useState('');
  const [sourceMsg, setSourceMsg] = useState('');
  const [downloadingSource, setDownloadingSource] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState('');

  const handleCreateGroup = (e: FormEvent) => {
    e.preventDefault();
    setGrpMsg('');
    if (!grpName.trim() || grpPass.trim().length < 4) {
      setGrpMsg('يرجى إدخال اسم الفوج وكلمة مرور لا تقل عن 4 أحرف.');
      return;
    }
    onSaveGroup({
      id: `grp_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name: grpName.trim(),
      teacher: grpTeacher.trim(),
      newPassword: grpPass.trim(),
      hasPasscode: true,
    });
    setGrpName('');
    setGrpTeacher('');
    setGrpPass('');
    setGrpMsg('تمت إضافة الفوج بنجاح.');
  };

  const handleUpdateGroupPass = (grp: GroupInfo) => {
    if (editingPassValue.trim().length < 4) return;
    onSaveGroup({
      id: grp.id,
      name: grp.name,
      teacher: grp.teacher,
      newPassword: editingPassValue.trim(),
      hasPasscode: true,
    });
    setEditingPassGroupId('');
    setEditingPassValue('');
    setTableMsg(`تم تحديث كلمة مرور "${grp.name}" بنجاح.`);
  };

  const handleUpdateGroupInfo = (grp: GroupInfo) => {
    const trimmedName = editingGroupName.trim();
    if (!trimmedName) {
      setTableMsg('يرجى إدخال اسم الفوج.');
      return;
    }
    onSaveGroup({
      id: grp.id,
      name: trimmedName,
      teacher: editingGroupTeacher.trim(),
      hasPasscode: grp.hasPasscode,
    });
    setEditingGroupId('');
    setEditingGroupName('');
    setEditingGroupTeacher('');
    setTableMsg(`تم تحديث بيانات "${trimmedName}" بنجاح.`);
  };

  const handleAdminPassSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAdminPassMsg('');
    if (newAdminPass.trim().length < 4) {
      setAdminPassMsg('كلمة المرور يجب أن لا تقل عن 4 أحرف.');
      return;
    }
    const res = await onChangeAdminPassword(newAdminPass.trim());
    if (res.ok) {
      setNewAdminPass('');
      setAdminPassMsg('تم تحديث كلمة مرور الإدارة بنجاح.');
    } else {
      setAdminPassMsg(res.error || 'تعذر تحديث كلمة المرور.');
    }
  };

  const handleFileImport = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || ''));
        const res = await onImportBackup(parsed);
        setBackupMsg(
          res.ok ? 'تمت استعادة النسخة الاحتياطية بنجاح.' : res.error || 'ملف غير صالح.'
        );
      } catch {
        setBackupMsg('تعذر قراءة ملف النسخة الاحتياطية.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDownloadSource = async () => {
    if (!onDownloadSourceCode) return;
    setDownloadingSource(true);
    setSourceMsg('');
    const res = await onDownloadSourceCode();
    setDownloadingSource(false);
    setSourceMsg(
      res.ok ? 'تم تنزيل ملف الكود المصدري الكامل (.zip) بنجاح.' : res.error || 'تعذر التنزيل.'
    );
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <h2 className="text-lg font-bold text-slate-900 pb-3 border-b border-slate-100">
            إضافة فوج جديد
          </h2>
          <form onSubmit={handleCreateGroup} className="space-y-4 mt-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                اسم الفوج *
              </label>
              <input
                type="text"
                required
                value={grpName}
                onChange={(e) => setGrpName(e.target.value)}
                placeholder="مثال: فوج أبو بكر الصديق"
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#0b4f35]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                اسم الأستاذ / المشرف
              </label>
              <input
                type="text"
                value={grpTeacher}
                onChange={(e) => setGrpTeacher(e.target.value)}
                placeholder="الشيخ / الأستاذ..."
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#0b4f35]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                كلمة مرور الدخول للفوج *
              </label>
              <input
                type="password"
                required
                value={grpPass}
                onChange={(e) => setGrpPass(e.target.value)}
                placeholder="4 أحرف على الأقل..."
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#0b4f35]"
              />
            </div>

            {grpMsg && <p className="text-xs font-semibold text-[#0b4f35]">{grpMsg}</p>}

            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0b4f35] hover:bg-[#0f6b48] text-white font-bold rounded-lg text-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة الفوج</span>
            </button>
          </form>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-6">
          <div>
            <h2 className="text-lg font-bold text-slate-900 pb-3 border-b border-slate-100">
              إعدادات الأمان والنسخ الاحتياطي
            </h2>
            <form onSubmit={handleAdminPassSubmit} className="mt-4 space-y-2.5">
              <label className="block text-sm font-semibold text-slate-700">
                تحديث كلمة مرور الإدارة العامة
              </label>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={newAdminPass}
                  onChange={(e) => setNewAdminPass(e.target.value)}
                  placeholder="كلمة المرور الجديدة..."
                  className="flex-1 px-3.5 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#0b4f35]"
                />
                <button
                  type="submit"
                  disabled={!isOnline}
                  className="px-4 py-2 bg-[#b68d40] hover:bg-[#9f7934] disabled:opacity-50 text-white font-bold rounded-lg text-sm cursor-pointer whitespace-nowrap"
                >
                  تحديث
                </button>
              </div>
              {adminPassMsg && (
                <p className="text-xs font-semibold text-slate-700">{adminPassMsg}</p>
              )}
            </form>
          </div>

          <div className="pt-4 border-t border-slate-100 space-y-3">
            <label className="block text-sm font-semibold text-slate-700">
              النسخ الاحتياطي لبيانات المسجد
            </label>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={onExportBackup}
                className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#0b4f35]" />
                <span>تصدير نسخة احتياطية</span>
              </button>

              <label className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer">
                <Upload className="w-4 h-4 text-[#0b4f35]" />
                <span>استيراد نسخة</span>
                <input
                  type="file"
                  accept=".json"
                  onChange={handleFileImport}
                  className="hidden"
                />
              </label>
            </div>
            {backupMsg && <p className="text-xs font-semibold text-[#0b4f35]">{backupMsg}</p>}
          </div>

          {onDownloadSourceCode && (
            <div className="pt-4 border-t border-slate-100 space-y-2.5">
              <label className="block text-sm font-semibold text-slate-700">
                الكود البرمجي الكامل للتطبيق
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleDownloadSource}
                  disabled={!isOnline || downloadingSource}
                  className="inline-flex items-center gap-2 px-4 py-2 border border-[#0b4f35]/40 bg-[#0b4f35]/5 hover:bg-[#0b4f35]/10 disabled:opacity-50 rounded-lg text-sm font-bold text-[#0b4f35] cursor-pointer"
                >
                  <FileCode2 className="w-4 h-4" />
                  <span>
                    {downloadingSource ? 'جاري تجهيز الملف...' : 'تنزيل الكود المصدري الكامل (.zip)'}
                  </span>
                </button>
              </div>
              {sourceMsg && <p className="text-xs font-semibold text-[#0b4f35]">{sourceMsg}</p>}
            </div>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900">الأفواج المسجلة</h3>
          {tableMsg && <p className="text-xs font-semibold text-[#0b4f35]">{tableMsg}</p>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                <th className="py-3 px-4">اسم الفوج</th>
                <th className="py-3 px-4">المشرف</th>
                <th className="py-3 px-4">حالة كلمة المرور</th>
                <th className="py-3 px-4">عدد الطلاب</th>
                <th className="py-3 px-4">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {groups.map((g) => {
                const count = students.filter((s) => s.groupId === g.id).length;
                const isEditingPass = editingPassGroupId === g.id;
                const isEditingGroup = editingGroupId === g.id;
                return (
                  <tr key={g.id} className="hover:bg-slate-50/60">
                    <td className="py-3 px-4 font-bold text-slate-900">
                      {isEditingGroup ? (
                        <input
                          type="text"
                          value={editingGroupName}
                          onChange={(e) => setEditingGroupName(e.target.value)}
                          placeholder="اسم الفوج..."
                          className="w-full min-w-[140px] px-2.5 py-1.5 border border-[#0b4f35] rounded-md text-xs font-bold focus:outline-none"
                        />
                      ) : (
                        g.name
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {isEditingGroup ? (
                        <input
                          type="text"
                          value={editingGroupTeacher}
                          onChange={(e) => setEditingGroupTeacher(e.target.value)}
                          placeholder="اسم المشرف..."
                          className="w-full min-w-[140px] px-2.5 py-1.5 border border-slate-300 rounded-md text-xs focus:outline-none focus:border-[#0b4f35]"
                        />
                      ) : (
                        g.teacher || '-'
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {isEditingPass ? (
                        <div className="flex items-center gap-2 max-w-xs">
                          <input
                            type="password"
                            value={editingPassValue}
                            onChange={(e) => setEditingPassValue(e.target.value)}
                            placeholder="كلمة مرور جديدة..."
                            className="px-2.5 py-1 border border-slate-300 rounded-md text-xs w-36 focus:outline-none focus:border-[#0b4f35]"
                          />
                          <button
                            type="button"
                            onClick={() => handleUpdateGroupPass(g)}
                            className="px-2.5 py-1 bg-[#0b4f35] text-white rounded-md text-xs font-semibold cursor-pointer"
                          >
                            حفظ
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPassGroupId('');
                              setEditingPassValue('');
                            }}
                            className="px-2 py-1 border border-slate-300 text-slate-600 rounded-md text-xs cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                          {g.hasPasscode ? (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
                              مثبّتة ومحمية (تتطلب الإدارة للتغيير)
                            </span>
                          ) : (
                            'غير معينة بعد'
                          )}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 tabular-nums text-slate-700">{count} طالب</td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap items-center gap-2">
                        {isEditingGroup ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleUpdateGroupInfo(g)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#0b4f35] hover:bg-[#0f6b48] text-white rounded-lg text-xs font-semibold cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>حفظ</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingGroupId('');
                                setEditingGroupName('');
                                setEditingGroupTeacher('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-300 text-slate-600 rounded-lg text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>إلغاء</span>
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingGroupId(g.id);
                                setEditingGroupName(g.name);
                                setEditingGroupTeacher(g.teacher || '');
                                setEditingPassGroupId('');
                                setEditingPassValue('');
                                setConfirmDeleteId('');
                                setTableMsg('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#b68d40]/50 text-[#8a6728] bg-[#b68d40]/5 rounded-lg text-xs font-semibold hover:bg-[#b68d40]/15 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>تعديل</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setEditingPassGroupId(g.id);
                                setEditingPassValue('');
                                setEditingGroupId('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-300 text-slate-800 rounded-lg text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                            >
                              <KeyRound className="w-3.5 h-3.5 text-[#0b4f35]" />
                              <span>{g.hasPasscode ? 'تغيير كلمة المرور' : 'تعيين كلمة مرور'}</span>
                            </button>
                          </>
                        )}

                        {groups.length > 1 &&
                          (confirmDeleteId === g.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteGroup(g.id);
                                  setConfirmDeleteId('');
                                }}
                                className="px-2.5 py-1.5 bg-red-600 text-white rounded-lg text-xs font-bold cursor-pointer"
                              >
                                تأكيد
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
                              onClick={() => setConfirmDeleteId(g.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-red-200 text-red-700 rounded-lg text-xs font-semibold hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>حذف</span>
                            </button>
                          ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
