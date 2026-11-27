import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Upload, X, Trash2 } from 'lucide-react';
import type { AuthUser, GroupInfo, Student } from '../types.ts';
import { calculateAge, resizeImageToDataUrl } from '../lib/offlineStore.ts';
import { StudentAvatar } from './StudentAvatar.tsx';

interface StudentProfileModalProps {
  isOpen: boolean;
  student: Student | null;
  groups: GroupInfo[];
  currentUser: AuthUser;
  defaultGroupId?: string;
  onClose: () => void;
  onSave: (student: Student) => void;
}

export function StudentProfileModal({
  isOpen,
  student,
  groups,
  currentUser,
  defaultGroupId,
  onClose,
  onSave,
}: StudentProfileModalProps) {
  const [name, setName] = useState('');
  const [groupId, setGroupId] = useState('');
  const [dob, setDob] = useState('');
  const [age, setAge] = useState<string>('');
  const [guardian, setGuardian] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [photo, setPhoto] = useState('');
  const [photoError, setPhotoError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (student) {
      setName(student.name);
      setGroupId(student.groupId);
      setDob(student.dob || '');
      const computed = student.age !== '' ? student.age : calculateAge(student.dob);
      setAge(computed !== '' ? String(computed) : '');
      setGuardian(student.guardian || '');
      setPhone(student.phone || '');
      setAddress(student.address || '');
      setNotes(student.notes || '');
      setPhoto(student.photo || '');
    } else {
      setName('');
      setGroupId(
        currentUser.role === 'group'
          ? currentUser.groupId || groups[0]?.id || ''
          : defaultGroupId || groups[0]?.id || ''
      );
      setDob('');
      setAge('');
      setGuardian('');
      setPhone('');
      setAddress('');
      setNotes('');
      setPhoto('');
    }
    setPhotoError('');
  }, [isOpen, student, groups, currentUser, defaultGroupId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleDobChange = (val: string) => {
    setDob(val);
    const computed = calculateAge(val);
    if (computed !== '') {
      setAge(String(computed));
    }
  };

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError('');
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      setPhoto(dataUrl);
    } catch {
      setPhotoError('تعذر معالجة الصورة المختارة.');
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (currentUser.role !== 'admin' && !student) return;
    const parsedAge = age.trim() ? parseInt(age.trim(), 10) : '';
    const finalAge =
      typeof parsedAge === 'number' && !Number.isNaN(parsedAge) && parsedAge >= 3 && parsedAge <= 100
        ? parsedAge
        : '';

    const savedStudent: Student = {
      id: student ? student.id : `st_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name: name.trim(),
      groupId: currentUser.role === 'group' ? currentUser.groupId || groupId : groupId,
      dob,
      age: finalAge,
      guardian: guardian.trim(),
      phone: phone.trim(),
      address: address.trim(),
      notes: notes.trim(),
      photo,
      updatedAt: Date.now(),
    };
    onSave(savedStudent);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
          <h2 id="profile-modal-title" className="text-lg font-bold text-slate-900">
            {student ? `تعديل الملف الشخصي · ${student.name}` : 'تسجيل طالب جديد'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="flex flex-wrap items-center gap-4 pb-5 border-b border-slate-100">
            <StudentAvatar name={name || 'ط'} photo={photo} size="lg" />
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                <Upload className="w-4 h-4 text-[#0b4f35]" />
                <span>{photo ? 'تغيير الصورة' : 'رفع صورة شخصية'}</span>
                <input type="file" accept="image/*" onChange={handlePhotoChange} className="hidden" />
              </label>
              {photo && (
                <button
                  type="button"
                  onClick={() => setPhoto('')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 border border-red-200 text-red-700 rounded-lg text-sm font-semibold hover:bg-red-50 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>إزالة</span>
                </button>
              )}
              {photoError && <p className="text-xs text-red-600 w-full">{photoError}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                الاسم الكامل للطالب *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: محمد بن عبد الله"
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#0b4f35]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                الفوج التابع له *
              </label>
              <select
                value={groupId}
                disabled={currentUser.role === 'group'}
                onChange={(e) => setGroupId(e.target.value)}
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm bg-white disabled:bg-slate-100 focus:outline-none focus:border-[#0b4f35]"
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                تاريخ الميلاد
              </label>
              <input
                type="date"
                value={dob}
                onChange={(e) => handleDobChange(e.target.value)}
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm tabular-nums focus:outline-none focus:border-[#0b4f35]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                العمر (بالسنوات)
              </label>
              <input
                type="number"
                min={3}
                max={99}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="يُحسب تلقائياً أو يُدخل يدوياً"
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm tabular-nums focus:outline-none focus:border-[#0b4f35]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                اسم ولي الأمر
              </label>
              <input
                type="text"
                value={guardian}
                onChange={(e) => setGuardian(e.target.value)}
                placeholder="اسم الأب أو الولي"
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#0b4f35]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                رقم هاتف ولي الأمر
              </label>
              <input
                type="tel"
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0550123456"
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm text-right tabular-nums focus:outline-none focus:border-[#0b4f35]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                العنوان / الحي
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="الحي أو القرية"
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#0b4f35]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                معلومات وملاحظات شخصية
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="مستوى الحفظ، الحالة الصحية..."
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#0b4f35]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-[#0b4f35] hover:bg-[#0f6b48] text-white font-bold rounded-lg text-sm cursor-pointer"
            >
              {student ? 'حفظ تعديلات الملف' : 'تسجيل الطالب'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
