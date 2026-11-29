import type {
  AppSnapshot,
  AttendanceStatus,
  AuthUser,
  BehaviorStatus,
  DailyRecord,
  GroupInfo,
  HifzEntry,
  OfflineVerifier,
  ParentNote,
  RevisionAmountType,
  RevisionEntry,
  RevisionRecord,
  Student,
  SyncOperation,
} from '../types.ts';
import {
  QURAN_HIZBS,
  SURAH_AYAH_COUNTS,
  formatHizbRangeBound,
  getSurahGlobalSpan,
  toGlobalAyahIndex,
  type QuranHizbRange,
} from '../constants.ts';

const STORAGE_KEY = 'bilal_mosque_offline_v6';

export interface DailyDraft {
  attendance: AttendanceStatus;
  behavior: BehaviorStatus;
  notes: string;
  hifzList: HifzEntry[];
  updatedAt: number;
}

export interface RevisionDraft {
  entries: RevisionEntry[];
  notes: string;
  updatedAt: number;
}

export interface LocalStoreState {
  snapshot: AppSnapshot;
  pendingQueue: SyncOperation[];
  offlineVerifiers: Record<string, OfflineVerifier>;
  dailyDrafts: Record<string, DailyDraft>;
  revisionDrafts: Record<string, RevisionDraft>;
  lastSyncedAt: number | null;
}

const DEFAULT_SNAPSHOT: AppSnapshot = {
  groups: [],
  students: [],
  records: [],
  revisions: [],
  syncLogs: [],
  parentNotes: [],
  serverTime: 0,
};

export function createInitialLocalState(): LocalStoreState {
  return {
    snapshot: { ...DEFAULT_SNAPSHOT },
    pendingQueue: [],
    offlineVerifiers: {},
    dailyDrafts: {},
    revisionDrafts: {},
    lastSyncedAt: null,
  };
}

export function loadLocalState(): LocalStoreState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialLocalState();
    const parsed = JSON.parse(raw) as Partial<LocalStoreState>;
    return {
      snapshot: {
        groups: Array.isArray(parsed.snapshot?.groups) ? parsed.snapshot.groups : [],
        students: Array.isArray(parsed.snapshot?.students) ? parsed.snapshot.students : [],
        records: Array.isArray(parsed.snapshot?.records) ? parsed.snapshot.records : [],
        revisions: Array.isArray(parsed.snapshot?.revisions) ? parsed.snapshot.revisions : [],
        syncLogs: Array.isArray(parsed.snapshot?.syncLogs) ? parsed.snapshot.syncLogs : [],
        parentNotes: Array.isArray(parsed.snapshot?.parentNotes) ? parsed.snapshot.parentNotes : [],
        serverTime: typeof parsed.snapshot?.serverTime === 'number' ? parsed.snapshot.serverTime : 0,
      },
      pendingQueue: Array.isArray(parsed.pendingQueue) ? parsed.pendingQueue : [],
      offlineVerifiers:
        parsed.offlineVerifiers && typeof parsed.offlineVerifiers === 'object'
          ? parsed.offlineVerifiers
          : {},
      dailyDrafts:
        parsed.dailyDrafts && typeof parsed.dailyDrafts === 'object' ? parsed.dailyDrafts : {},
      revisionDrafts:
        parsed.revisionDrafts && typeof parsed.revisionDrafts === 'object'
          ? parsed.revisionDrafts
          : {},
      lastSyncedAt: typeof parsed.lastSyncedAt === 'number' ? parsed.lastSyncedAt : null,
    };
  } catch {
    return createInitialLocalState();
  }
}

export function saveLocalState(state: LocalStoreState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Keep operating in memory if storage quota is temporarily exceeded
  }
}

export function applyOperationsLocally(
  snapshot: AppSnapshot,
  operations: SyncOperation[]
): AppSnapshot {
  let groups = [...(snapshot.groups || [])];
  let students = [...(snapshot.students || [])];
  let records = [...(snapshot.records || [])];
  let revisions = [...(snapshot.revisions || [])];
  let parentNotes = [...(snapshot.parentNotes || [])];

  for (const op of operations) {
    const p = op.payload;
    if (op.type === 'UPSERT_RECORD') {
      const rec = p as unknown as DailyRecord;
      const idx = records.findIndex((r) => r.id === rec.id);
      if (idx > -1) {
        if (records[idx].updatedAt <= rec.updatedAt) records[idx] = rec;
      } else {
        records.push(rec);
      }
    } else if (op.type === 'UPSERT_REVISION') {
      const rev = p as unknown as RevisionRecord;
      const idx = revisions.findIndex((r) => r.id === rev.id);
      if (idx > -1) {
        if (revisions[idx].updatedAt <= rev.updatedAt) revisions[idx] = rev;
      } else {
        revisions.push(rev);
      }
    } else if (op.type === 'UPSERT_STUDENT') {
      const st = p as unknown as Student;
      const idx = students.findIndex((s) => s.id === st.id);
      if (idx > -1) {
        if (students[idx].updatedAt <= st.updatedAt) students[idx] = st;
      } else {
        students.push(st);
      }
    } else if (op.type === 'DELETE_STUDENT') {
      const id = String(p.id || '');
      students = students.filter((s) => s.id !== id);
    } else if (op.type === 'UPSERT_GROUP') {
      const id = String(p.id || '');
      const name = String(p.name || '');
      const teacher = String(p.teacher || '');
      const hasPasscode = Boolean(p.newPassword) || Boolean(p.hasPasscode);
      const idx = groups.findIndex((g) => g.id === id);
      if (idx > -1) {
        groups[idx] = {
          ...groups[idx],
          name,
          teacher,
          hasPasscode: Boolean(p.newPassword) ? true : groups[idx].hasPasscode,
        };
      } else {
        groups.push({ id, name, teacher, hasPasscode });
      }
    } else if (op.type === 'DELETE_GROUP') {
      const id = String(p.id || '');
      if (groups.length > 1) {
        groups = groups.filter((g) => g.id !== id);
      }
    } else if (op.type === 'ADD_PARENT_NOTE') {
      const note = p as unknown as ParentNote;
      if (note && note.id && note.studentId && note.message && !parentNotes.some((n) => n.id === note.id)) {
        parentNotes = [note, ...parentNotes];
      }
    } else if (op.type === 'DELETE_RECORDS_RANGE') {
      const fromDate = String(p.fromDate || '');
      const toDate = String(p.toDate || '');
      const groupId = String(p.groupId || 'all');
      if (fromDate && toDate) {
        records = records.filter(
          (r) =>
            !(
              r.date >= fromDate &&
              r.date <= toDate &&
              (groupId === 'all' || r.groupId === groupId)
            )
        );
        revisions = revisions.filter(
          (r) =>
            !(
              r.date >= fromDate &&
              r.date <= toDate &&
              (groupId === 'all' || r.groupId === groupId)
            )
        );
      }
    }
  }

  return {
    ...snapshot,
    groups,
    students,
    records,
    revisions,
    parentNotes,
  };
}

export async function verifyOfflinePassword(
  password: string,
  verifier: OfflineVerifier | undefined
): Promise<boolean> {
  if (!verifier || !password || !window.crypto?.subtle) return false;
  try {
    const data = new TextEncoder().encode(`${verifier.salt}:${password}`);
    const digest = await window.crypto.subtle.digest('SHA-256', data);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return hex === verifier.hash;
  } catch {
    return false;
  }
}

export async function createOfflineVerifier(
  roleKey: string,
  password: string,
  user: AuthUser
): Promise<OfflineVerifier> {
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  const salt = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await window.crypto.subtle.digest('SHA-256', data);
  const hash = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return { roleKey, salt, hash, user };
}

export function createDefaultSeedSnapshot(): AppSnapshot {
  const now = Date.now();
  return {
    groups: [
      { id: 'g1', name: 'فوج الأشبال (جزء عم)', teacher: 'الشيخ أحمد', hasPasscode: false },
      { id: 'g2', name: 'فوج الفتيان', teacher: 'الشيخ عمر', hasPasscode: false },
    ],
    students: [
      {
        id: 's1',
        name: 'أنس بن مالك',
        groupId: 'g1',
        dob: '2015-05-10',
        age: 11,
        guardian: 'عبد الرحمن',
        phone: '0550000001',
        address: 'حي المسجد',
        notes: 'مواظب',
        photo: '',
        updatedAt: now,
      },
      {
        id: 's2',
        name: 'صهيب الرومي',
        groupId: 'g1',
        dob: '2014-08-22',
        age: 12,
        guardian: 'خالد',
        phone: '0550000002',
        address: 'الحي الشرقي',
        notes: '',
        photo: '',
        updatedAt: now,
      },
      {
        id: 's3',
        name: 'حذيفة بن اليمان',
        groupId: 'g2',
        dob: '2012-03-15',
        age: 14,
        guardian: 'اليمان',
        phone: '0550000003',
        address: 'حي النور',
        notes: 'حفظ متقن',
        photo: '',
        updatedAt: now,
      },
    ],
    records: [],
    revisions: [],
    syncLogs: [],
    serverTime: now,
  };
}

export function calculateAge(dobString: string): number | '' {
  if (!dobString) return '';
  const dob = new Date(dobString);
  if (Number.isNaN(dob.getTime())) return '';
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age -= 1;
  }
  return age >= 0 ? age : '';
}

export function normalizePhone(rawPhone: string): string {
  if (!rawPhone) return '';
  let cleaned = String(rawPhone).replace(/[^\d+]/g, '');
  if (cleaned.startsWith('+')) cleaned = cleaned.slice(1);
  if (cleaned.startsWith('00')) cleaned = cleaned.slice(2);
  if (cleaned.startsWith('0') && cleaned.length === 10) {
    cleaned = '213' + cleaned.slice(1);
  }
  return cleaned;
}

export function normalizeGuardianName(name: string): string {
  return String(name || '')
    .trim()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function isGuardianMatch(
  student: Student,
  guardianName: string,
  phone: string
): boolean {
  const sName = normalizeGuardianName(student.guardian);
  const qName = normalizeGuardianName(guardianName);
  const sPhone = normalizePhone(student.phone);
  const qPhone = normalizePhone(phone);
  if (!sName || !qName || !sPhone || !qPhone) return false;
  if (sName !== qName) return false;
  if (sPhone === qPhone) return true;
  // Also match last 9 digits (e.g. local 0550... vs +213550...)
  const sTail = sPhone.length >= 9 ? sPhone.slice(-9) : sPhone;
  const qTail = qPhone.length >= 9 ? qPhone.slice(-9) : qPhone;
  return sTail === qTail;
}

export function isAbsentAttendance(att: AttendanceStatus): boolean {
  return att === 'غائب' || att === 'غياب غير مبرر' || att === 'غياب مبرر';
}

export function formatRevisionEntryText(entry: RevisionEntry): string {
  if (entry.hizbNumber && entry.hizbRangeLabel) {
    return `الحزب ${entry.hizbNumber} (${entry.hizbRangeLabel})`;
  }
  const amountDesc =
    entry.amountType === 'آيات'
      ? entry.fromAyah || entry.toAyah
        ? `من آية ${entry.fromAyah || 1} إلى ${entry.toAyah || 'نهايتها'}`
        : 'آيات محددة'
      : entry.amountType;
  return `سورة ${entry.surah} (${amountDesc})`;
}

export interface PeriodMessageInput {
  studentName: string;
  startDate: string;
  endDate: string;
  periodMode?: string;
  records: DailyRecord[];
  allStudentRecords?: DailyRecord[];
  allStudentRevisions?: RevisionRecord[];
}

export interface CompletedSurahStat {
  studentId: string;
  surah: string;
  completedDate: string;
  totalErrors: number;
  sessionErrors: number;
  sessionsCount: number;
}

export interface CompletedRevisionHizbStat {
  studentId: string;
  hizbLabel: string;
  hizbNumber?: number;
  hizbRangeLabel?: string;
  surahContext: string;
  completedDate: string;
  totalErrors: number;
  sessionsCount: number;
  autoFromHifz?: boolean;
}

export interface StudentPeriodSummary {
  countedTotal: number;
  presentCount: number;
  unexcusedAbsentCount: number;
  lateCount: number;
  attendancePct: number;
  absencePct: number;
  latePct: number;
  behaviorSummary: string;
  hifzSpanText: string;
  completedSurahs: CompletedSurahStat[];
  completedRevisionSurahs: CompletedSurahStat[];
  completedRevisionHizbs: CompletedRevisionHizbStat[];
}

export const REVISION_AMOUNT_EIGHTHS: Record<RevisionAmountType, number> = {
  ثمن: 1,
  ربع: 2,
  'نصف حزب': 4,
  حزب: 8,
  آيات: 0,
  'سورة كاملة': 0,
};

export function isRevisionEntrySurahCompleted(entry: RevisionEntry): boolean {
  if (!entry.surah) return false;
  if (entry.surahCompleted || entry.amountType === 'سورة كاملة') return true;
  if (entry.amountType === 'آيات') {
    const maxAyah = SURAH_AYAH_COUNTS[entry.surah];
    const toNum = parseInt(entry.toAyah, 10);
    return Boolean(maxAyah && Number.isFinite(toNum) && toNum >= maxAyah);
  }
  return false;
}

export function computePreviousRevisionSurahErrors(
  allRevisions: RevisionRecord[],
  studentId: string,
  surah: string,
  beforeDate: string
): { previousErrors: number; previousSessions: number } {
  if (!studentId || !surah) {
    return { previousErrors: 0, previousSessions: 0 };
  }
  const studentRevs = allRevisions
    .filter((r) => r.studentId === studentId && r.date < beforeDate)
    .sort((a, b) => a.date.localeCompare(b.date));

  let runningErrors = 0;
  let runningSessions = 0;

  for (const rev of studentRevs) {
    for (const entry of rev.entries || []) {
      if (entry.surah !== surah) continue;
      const err =
        typeof entry.errorsCount === 'number' && Number.isFinite(entry.errorsCount)
          ? Math.max(0, Math.floor(entry.errorsCount))
          : 0;
      runningErrors += err;
      runningSessions += 1;
      if (isRevisionEntrySurahCompleted(entry)) {
        runningErrors = 0;
        runningSessions = 0;
      }
    }
  }

  return { previousErrors: runningErrors, previousSessions: runningSessions };
}

export function computePreviousRevisionHizbProgress(
  allRevisions: RevisionRecord[],
  studentId: string,
  beforeDate: string
): {
  previousErrors: number;
  previousSessions: number;
  previousEighths: number;
  completedHizbCount: number;
} {
  if (!studentId) {
    return { previousErrors: 0, previousSessions: 0, previousEighths: 0, completedHizbCount: 0 };
  }
  const studentRevs = allRevisions
    .filter((r) => r.studentId === studentId && r.date < beforeDate)
    .sort((a, b) => a.date.localeCompare(b.date));

  let runningErrors = 0;
  let runningSessions = 0;
  let runningEighths = 0;
  let completedHizbCount = 0;

  for (const rev of studentRevs) {
    for (const entry of rev.entries || []) {
      const err =
        typeof entry.errorsCount === 'number' && Number.isFinite(entry.errorsCount)
          ? Math.max(0, Math.floor(entry.errorsCount))
          : 0;
      const eighths = REVISION_AMOUNT_EIGHTHS[entry.amountType] || 0;
      runningErrors += err;
      runningSessions += 1;
      runningEighths += eighths;

      const reachedHizb =
        Boolean(entry.hizbCompleted) || entry.amountType === 'حزب' || runningEighths >= 8;
      if (reachedHizb) {
        completedHizbCount += 1;
        runningErrors = 0;
        runningSessions = 0;
        runningEighths =
          entry.hizbCompleted || entry.amountType === 'حزب'
            ? 0
            : Math.max(0, runningEighths - 8);
      }
    }
  }

  return {
    previousErrors: runningErrors,
    previousSessions: runningSessions,
    previousEighths: runningEighths,
    completedHizbCount,
  };
}

export function computeCompletedRevisionSurahs(
  allRevisions: RevisionRecord[],
  startDate?: string,
  endDate?: string
): CompletedSurahStat[] {
  const byStudent = new Map<string, RevisionRecord[]>();
  for (const r of allRevisions) {
    if (!r.entries || r.entries.length === 0) continue;
    const list = byStudent.get(r.studentId) || [];
    list.push(r);
    byStudent.set(r.studentId, list);
  }

  const completions: CompletedSurahStat[] = [];

  for (const [studentId, list] of byStudent.entries()) {
    list.sort((a, b) => a.date.localeCompare(b.date));
    const runningSurahErrors = new Map<string, number>();
    const runningSurahSessions = new Map<string, number>();

    for (const rev of list) {
      for (const entry of rev.entries || []) {
        if (!entry.surah) continue;
        const itemErrors =
          typeof entry.errorsCount === 'number' && Number.isFinite(entry.errorsCount)
            ? Math.max(0, Math.floor(entry.errorsCount))
            : 0;
        const nextTotal = (runningSurahErrors.get(entry.surah) || 0) + itemErrors;
        const nextSessions = (runningSurahSessions.get(entry.surah) || 0) + 1;
        runningSurahErrors.set(entry.surah, nextTotal);
        runningSurahSessions.set(entry.surah, nextSessions);

        if (isRevisionEntrySurahCompleted(entry)) {
          const inRange =
            (!startDate || rev.date >= startDate) && (!endDate || rev.date <= endDate);
          if (inRange) {
            completions.push({
              studentId,
              surah: entry.surah,
              completedDate: rev.date,
              totalErrors: nextTotal,
              sessionErrors: itemErrors,
              sessionsCount: nextSessions,
            });
          }
          runningSurahErrors.set(entry.surah, 0);
          runningSurahSessions.set(entry.surah, 0);
        }
      }
    }
  }

  return completions.sort((a, b) => b.completedDate.localeCompare(a.completedDate));
}

export function computeCompletedRevisionHizbs(
  allRevisions: RevisionRecord[],
  startDate?: string,
  endDate?: string
): CompletedRevisionHizbStat[] {
  const byStudent = new Map<string, RevisionRecord[]>();
  for (const r of allRevisions) {
    if (!r.entries || r.entries.length === 0) continue;
    const list = byStudent.get(r.studentId) || [];
    list.push(r);
    byStudent.set(r.studentId, list);
  }

  const completions: CompletedRevisionHizbStat[] = [];

  for (const [studentId, list] of byStudent.entries()) {
    list.sort((a, b) => a.date.localeCompare(b.date));
    let runningErrors = 0;
    let runningSessions = 0;
    let runningEighths = 0;
    let completedHizbCount = 0;

    for (const rev of list) {
      for (const entry of rev.entries || []) {
        const itemErrors =
          typeof entry.errorsCount === 'number' && Number.isFinite(entry.errorsCount)
            ? Math.max(0, Math.floor(entry.errorsCount))
            : 0;

        // If entry already represents an explicit numbered Quran Hizb (e.g. from completed Surah sync or multi-Hizb split)
        if (entry.hizbNumber && (entry.hizbCompleted || entry.autoFromHifz)) {
          const inRange =
            (!startDate || rev.date >= startDate) && (!endDate || rev.date <= endDate);
          const quranHizb = QURAN_HIZBS.find((q) => q.hizb === entry.hizbNumber);
          const rangeLabel =
            entry.hizbRangeLabel || (quranHizb ? formatHizbRangeBound(quranHizb) : undefined);
          if (inRange) {
            completions.push({
              studentId,
              hizbLabel: `الحزب ${entry.hizbNumber}`,
              hizbNumber: entry.hizbNumber,
              hizbRangeLabel: rangeLabel,
              surahContext: entry.surah,
              completedDate: rev.date,
              totalErrors: itemErrors,
              sessionsCount: 1,
              autoFromHifz: Boolean(entry.autoFromHifz),
            });
          }
          // Do not double-mix auto-synced Hifz Hizbs with ongoing manual eighths counter
          if (!entry.autoFromHifz) {
            completedHizbCount = Math.max(completedHizbCount + 1, entry.hizbNumber);
            runningErrors = 0;
            runningSessions = 0;
            runningEighths = 0;
          }
          continue;
        }

        const eighths = REVISION_AMOUNT_EIGHTHS[entry.amountType] || 0;
        runningErrors += itemErrors;
        runningSessions += 1;
        runningEighths += eighths;

        const reachedHizb =
          Boolean(entry.hizbCompleted) || entry.amountType === 'حزب' || runningEighths >= 8;
        if (reachedHizb) {
          completedHizbCount += 1;
          const quranHizb = entry.hizbNumber
            ? QURAN_HIZBS.find((q) => q.hizb === entry.hizbNumber)
            : undefined;
          const hizbLabel = entry.hizbNumber
            ? `الحزب ${entry.hizbNumber}`
            : `الحزب رقم ${completedHizbCount}`;
          const rangeLabel =
            entry.hizbRangeLabel || (quranHizb ? formatHizbRangeBound(quranHizb) : undefined);
          const inRange =
            (!startDate || rev.date >= startDate) && (!endDate || rev.date <= endDate);
          if (inRange) {
            completions.push({
              studentId,
              hizbLabel,
              hizbNumber: entry.hizbNumber,
              hizbRangeLabel: rangeLabel,
              surahContext: entry.surah,
              completedDate: rev.date,
              totalErrors: runningErrors,
              sessionsCount: runningSessions,
            });
          }
          runningErrors = 0;
          runningSessions = 0;
          runningEighths =
            entry.hizbCompleted || entry.amountType === 'حزب'
              ? 0
              : Math.max(0, runningEighths - 8);
        }
      }
    }
  }

  return completions.sort((a, b) => {
    const d = b.completedDate.localeCompare(a.completedDate);
    if (d !== 0) return d;
    return (a.hizbNumber || 0) - (b.hizbNumber || 0);
  });
}

export interface ComputedSurahHizbItem {
  hizbNumber: number;
  rangeLabel: string;
  endSurah: string;
  endAyah: number;
  autoErrors: number;
  effectiveErrors: number;
}

function getEntryGlobalInterval(
  surah: string,
  fromAyahStr: string,
  toAyahStr: string,
  completedSurah?: boolean
): { startGlobal: number; endGlobal: number } | null {
  const span = getSurahGlobalSpan(surah);
  if (!span) return null;
  const fromNum = parseInt(fromAyahStr, 10);
  const toNum = parseInt(toAyahStr, 10);
  const startAyah = Number.isFinite(fromNum) && fromNum >= 1 ? Math.min(span.maxAyah, fromNum) : 1;
  const endAyah = completedSurah
    ? span.maxAyah
    : Number.isFinite(toNum) && toNum >= 1
    ? Math.min(span.maxAyah, toNum)
    : startAyah;
  const low = Math.min(startAyah, endAyah);
  const high = Math.max(startAyah, endAyah);
  return {
    startGlobal: (toGlobalAyahIndex(surah, low) || span.startGlobal),
    endGlobal: (toGlobalAyahIndex(surah, high) || span.endGlobal),
  };
}

function distributeErrorsAcrossHizbs(
  interval: { startGlobal: number; endGlobal: number },
  errorsCount: number,
  explicitHizbErrors?: Record<string, number>
): Map<number, number> {
  const out = new Map<number, number>();
  const overlapping: Array<{ hizb: QuranHizbRange; weight: number }> = [];
  for (const h of QURAN_HIZBS) {
    const ovStart = Math.max(interval.startGlobal, h.startGlobal);
    const ovEnd = Math.min(interval.endGlobal, h.endGlobal);
    if (ovEnd >= ovStart) {
      overlapping.push({ hizb: h, weight: ovEnd - ovStart + 1 });
    }
  }
  if (overlapping.length === 0) return out;
  if (overlapping.length === 1) {
    const hNum = overlapping[0].hizb.hizb;
    const explicit = explicitHizbErrors?.[String(hNum)];
    out.set(
      hNum,
      typeof explicit === 'number' && Number.isFinite(explicit)
        ? Math.max(0, Math.floor(explicit))
        : errorsCount
    );
    return out;
  }
  const totalWeight = overlapping.reduce((s, o) => s + o.weight, 0);
  let remaining = Math.max(0, Math.floor(errorsCount));
  for (let i = 0; i < overlapping.length; i += 1) {
    const { hizb, weight } = overlapping[i];
    const explicit = explicitHizbErrors?.[String(hizb.hizb)];
    if (typeof explicit === 'number' && Number.isFinite(explicit)) {
      out.set(hizb.hizb, Math.max(0, Math.floor(explicit)));
      continue;
    }
    const share =
      i === overlapping.length - 1
        ? remaining
        : Math.round((errorsCount * weight) / Math.max(1, totalWeight));
    const bounded = Math.max(0, Math.min(remaining, share));
    out.set(hizb.hizb, bounded);
    remaining = Math.max(0, remaining - bounded);
  }
  return out;
}

export function computeHifzSurahHizbBreakdown(
  allRecords: DailyRecord[],
  studentId: string,
  evalDate: string,
  sameDayEarlierRows: HifzEntry[],
  currentRow: HifzEntry
): ComputedSurahHizbItem[] {
  if (!studentId || !currentRow.surah || currentRow.surah === 'لم يحفظ اليوم') return [];
  const span = getSurahGlobalSpan(currentRow.surah);
  if (!span) return [];

  const maxAyah = span.maxAyah;
  const toNum = parseInt(currentRow.toAyah, 10);
  const rowCompleted =
    Boolean(currentRow.surahCompleted) ||
    Boolean(maxAyah && Number.isFinite(toNum) && toNum >= maxAyah);

  // Determine which Quran Hizbs complete inside this surah (when completed) OR within today's ayah range
  const intervalToday = getEntryGlobalInterval(
    currentRow.surah,
    currentRow.fromAyah,
    currentRow.toAyah,
    rowCompleted
  );

  const completedHizbsTarget = QURAN_HIZBS.filter((h) => {
    if (rowCompleted) {
      return h.endGlobal >= span.startGlobal && h.endGlobal <= span.endGlobal;
    }
    if (intervalToday) {
      return h.endGlobal >= intervalToday.startGlobal && h.endGlobal <= intervalToday.endGlobal;
    }
    return false;
  });

  if (completedHizbsTarget.length === 0) return [];

  // Accumulate Hifz errors per Hizb from all historical records (before evalDate) + sameDayEarlierRows + currentRow
  const hizbErrorSums = new Map<number, number>();
  const hizbAlreadyDoneEarlier = new Set<number>();

  const priorRecords = allRecords
    .filter(
      (r) =>
        r.studentId === studentId &&
        r.date < evalDate &&
        (r.attendance === 'حاضر' || r.attendance === 'متأخر')
    )
    .sort((a, b) => a.date.localeCompare(b.date));

  const processRow = (row: HifzEntry, markCompletedOnly: boolean) => {
    if (!row.surah || row.surah === 'لم يحفظ اليوم') return;
    const rowSpan = getSurahGlobalSpan(row.surah);
    if (!rowSpan) return;
    const rowTo = parseInt(row.toAyah, 10);
    const isRowDone =
      Boolean(row.surahCompleted) ||
      Boolean(rowSpan.maxAyah && Number.isFinite(rowTo) && rowTo >= rowSpan.maxAyah);
    const iv = getEntryGlobalInterval(row.surah, row.fromAyah, row.toAyah, isRowDone);
    if (!iv) return;
    const err =
      typeof row.errorsCount === 'number' && Number.isFinite(row.errorsCount)
        ? Math.max(0, Math.floor(row.errorsCount))
        : 0;
    const dist = distributeErrorsAcrossHizbs(iv, err, row.hizbErrors);
    for (const [hNum, val] of dist.entries()) {
      hizbErrorSums.set(hNum, (hizbErrorSums.get(hNum) || 0) + val);
      if (markCompletedOnly) {
        const qH = QURAN_HIZBS.find((q) => q.hizb === hNum);
        if (qH && iv.endGlobal >= qH.endGlobal) {
          hizbAlreadyDoneEarlier.add(hNum);
        }
      }
    }
  };

  for (const rec of priorRecords) {
    for (const row of rec.hifzList || []) {
      processRow(row, true);
    }
  }
  for (const row of sameDayEarlierRows) {
    processRow(row, false);
  }
  processRow(currentRow, false);

  return completedHizbsTarget
    .filter((h) => !( !rowCompleted && hizbAlreadyDoneEarlier.has(h.hizb) ))
    .map((h) => {
      const autoErr = hizbErrorSums.get(h.hizb) || 0;
      const explicit = currentRow.hizbErrors?.[String(h.hizb)];
      const effectiveErrors =
        typeof explicit === 'number' && Number.isFinite(explicit)
          ? Math.max(0, Math.floor(explicit))
          : autoErr;
      return {
        hizbNumber: h.hizb,
        rangeLabel: formatHizbRangeBound(h),
        endSurah: h.endSurah,
        endAyah: h.endAyah,
        autoErrors: autoErr,
        effectiveErrors,
      };
    });
}

export function computeRevisionSurahHizbBreakdown(
  entry: RevisionEntry
): ComputedSurahHizbItem[] {
  if (!entry.surah) return [];
  const span = getSurahGlobalSpan(entry.surah);
  if (!span) return [];

  const isFull =
    entry.amountType === 'سورة كاملة' || Boolean(entry.surahCompleted);
  const iv =
    entry.amountType === 'آيات'
      ? getEntryGlobalInterval(entry.surah, entry.fromAyah, entry.toAyah, isFull)
      : isFull
      ? { startGlobal: span.startGlobal, endGlobal: span.endGlobal }
      : null;

  if (!iv) return [];

  const targetHizbs = QURAN_HIZBS.filter(
    (h) => h.endGlobal >= iv.startGlobal && h.endGlobal <= iv.endGlobal
  );
  if (targetHizbs.length === 0) return [];

  const err =
    typeof entry.errorsCount === 'number' && Number.isFinite(entry.errorsCount)
      ? Math.max(0, Math.floor(entry.errorsCount))
      : 0;
  const dist = distributeErrorsAcrossHizbs(iv, err, entry.hizbErrors);

  return targetHizbs.map((h) => {
    const autoErr = dist.get(h.hizb) ?? 0;
    const explicit = entry.hizbErrors?.[String(h.hizb)];
    return {
      hizbNumber: h.hizb,
      rangeLabel: formatHizbRangeBound(h),
      endSurah: h.endSurah,
      endAyah: h.endAyah,
      autoErrors: autoErr,
      effectiveErrors:
        typeof explicit === 'number' && Number.isFinite(explicit)
          ? Math.max(0, Math.floor(explicit))
          : autoErr,
    };
  });
}

const BEHAVIOR_SCORE: Record<BehaviorStatus, number> = {
  ممتاز: 5,
  'جيد جداً': 4,
  جيد: 3,
  متوسط: 2,
  'يحتاج متابعة': 1,
};

function formatPeriodLabel(startDate: string, endDate: string, periodMode?: string): string {
  if (startDate === endDate) {
    return `خلال يوم ${startDate}`;
  }
  if (periodMode === '7') {
    return `خلال أسبوع (من ${startDate} إلى ${endDate})`;
  }
  if (periodMode === '30') {
    return `خلال شهر (من ${startDate} إلى ${endDate})`;
  }
  const s = new Date(startDate);
  const e = new Date(endDate);
  if (!Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime())) {
    const diffDays = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    if (diffDays === 7) return `خلال أسبوع (من ${startDate} إلى ${endDate})`;
    if (diffDays >= 28 && diffDays <= 31) return `خلال شهر (من ${startDate} إلى ${endDate})`;
  }
  return `خلال الفترة من ${startDate} إلى ${endDate}`;
}

export function isEntrySurahCompleted(entry: HifzEntry): boolean {
  if (!entry.surah || entry.surah === 'لم يحفظ اليوم') return false;
  if (entry.surahCompleted) return true;
  const maxAyah = SURAH_AYAH_COUNTS[entry.surah];
  const toNum = parseInt(entry.toAyah, 10);
  return Boolean(maxAyah && Number.isFinite(toNum) && toNum >= maxAyah);
}

export function computePreviousSurahErrors(
  allRecords: DailyRecord[],
  studentId: string,
  surah: string,
  beforeDate: string
): { previousErrors: number; previousSessions: number } {
  if (!studentId || !surah || surah === 'لم يحفظ اليوم') {
    return { previousErrors: 0, previousSessions: 0 };
  }
  const studentRecs = allRecords
    .filter(
      (r) =>
        r.studentId === studentId &&
        r.date < beforeDate &&
        (r.attendance === 'حاضر' || r.attendance === 'متأخر')
    )
    .sort((a, b) => a.date.localeCompare(b.date));

  let runningErrors = 0;
  let runningSessions = 0;

  for (const rec of studentRecs) {
    for (const item of rec.hifzList || []) {
      if (item.surah !== surah) continue;
      const err =
        typeof item.errorsCount === 'number' && Number.isFinite(item.errorsCount)
          ? Math.max(0, Math.floor(item.errorsCount))
          : 0;
      runningErrors += err;
      runningSessions += 1;
      if (isEntrySurahCompleted(item)) {
        runningErrors = 0;
        runningSessions = 0;
      }
    }
  }

  return { previousErrors: runningErrors, previousSessions: runningSessions };
}

export function computeCompletedSurahs(
  allRecords: DailyRecord[],
  startDate?: string,
  endDate?: string
): CompletedSurahStat[] {
  const byStudent = new Map<string, DailyRecord[]>();
  for (const r of allRecords) {
    if (r.attendance !== 'حاضر' && r.attendance !== 'متأخر') continue;
    const list = byStudent.get(r.studentId) || [];
    list.push(r);
    byStudent.set(r.studentId, list);
  }

  const completions: CompletedSurahStat[] = [];

  for (const [studentId, list] of byStudent.entries()) {
    list.sort((a, b) => a.date.localeCompare(b.date));
    const runningSurahErrors = new Map<string, number>();
    const runningSurahSessions = new Map<string, number>();

    for (const rec of list) {
      for (const item of rec.hifzList || []) {
        if (!item.surah || item.surah === 'لم يحفظ اليوم') continue;
        const itemErrors =
          typeof item.errorsCount === 'number' && Number.isFinite(item.errorsCount)
            ? Math.max(0, Math.floor(item.errorsCount))
            : 0;
        const nextTotal = (runningSurahErrors.get(item.surah) || 0) + itemErrors;
        const nextSessions = (runningSurahSessions.get(item.surah) || 0) + 1;
        runningSurahErrors.set(item.surah, nextTotal);
        runningSurahSessions.set(item.surah, nextSessions);

        if (isEntrySurahCompleted(item)) {
          const inRange =
            (!startDate || rec.date >= startDate) && (!endDate || rec.date <= endDate);
          if (inRange) {
            completions.push({
              studentId,
              surah: item.surah,
              completedDate: rec.date,
              totalErrors: nextTotal,
              sessionErrors: itemErrors,
              sessionsCount: nextSessions,
            });
          }
          runningSurahErrors.set(item.surah, 0);
          runningSurahSessions.set(item.surah, 0);
        }
      }
    }
  }

  return completions.sort((a, b) => b.completedDate.localeCompare(a.completedDate));
}

export function computeStudentPeriodSummary(
  records: DailyRecord[],
  allStudentRecords?: DailyRecord[],
  startDate?: string,
  endDate?: string,
  allStudentRevisions?: RevisionRecord[]
): StudentPeriodSummary {
  const chronological = [...records].sort((a, b) => a.date.localeCompare(b.date));
  // Exclude 'غياب مبرر' completely from counts and message per mosque policy
  const counted = chronological.filter((r) => r.attendance !== 'غياب مبرر');
  const countedTotal = counted.length;

  const presentRecords = counted.filter(
    (r) => r.attendance === 'حاضر' || r.attendance === 'متأخر'
  );
  const presentCount = presentRecords.length;
  const unexcusedAbsentCount = counted.filter((r) => r.attendance === 'غائب').length;
  const lateCount = counted.filter((r) => r.attendance === 'متأخر').length;

  const attendancePct =
    countedTotal > 0 ? Math.round((presentCount / countedTotal) * 100) : 0;
  const absencePct =
    countedTotal > 0 ? Math.round((unexcusedAbsentCount / countedTotal) * 100) : 0;
  const latePct = countedTotal > 0 ? Math.round((lateCount / countedTotal) * 100) : 0;

  let behaviorSummary = 'لا يوجد تقييم مسجل';
  if (presentRecords.length > 0) {
    const avg =
      presentRecords.reduce((acc, r) => acc + (BEHAVIOR_SCORE[r.behavior] || 5), 0) /
      presentRecords.length;
    const hasAlert = presentRecords.some((r) => r.behavior === 'يحتاج متابعة');
    let mainLabel = 'ممتاز';
    if (avg >= 4.5) mainLabel = 'ممتاز';
    else if (avg >= 3.5) mainLabel = 'جيد جداً';
    else if (avg >= 2.5) mainLabel = 'جيد';
    else if (avg >= 1.5) mainLabel = 'متوسط';
    else mainLabel = 'تنبيه: يحتاج متابعة';

    behaviorSummary =
      hasAlert && mainLabel !== 'تنبيه: يحتاج متابعة'
        ? `${mainLabel} (مع وجود تنبيه يحتاج متابعة)`
        : mainLabel;
  }

  const allValidHifz: HifzEntry[] = [];
  for (const r of presentRecords) {
    for (const item of r.hifzList || []) {
      if (item.surah && item.surah !== 'لم يحفظ اليوم') {
        allValidHifz.push(item);
      }
    }
  }

  let hifzSpanText = 'لم يُسجّل حفظ جديد في هذه الفترة';
  if (allValidHifz.length > 0) {
    const first = allValidHifz[0];
    const last = allValidHifz[allValidHifz.length - 1];
    const fromAyah = first.fromAyah || '1';
    const toAyah = last.toAyah || 'نهايتها';
    hifzSpanText = `من سورة ${first.surah} آية ${fromAyah} إلى سورة ${last.surah} آية ${toAyah}`;
  }

  const completedSurahs = computeCompletedSurahs(
    allStudentRecords || chronological,
    startDate,
    endDate
  );
  const completedRevisionSurahs = allStudentRevisions
    ? computeCompletedRevisionSurahs(allStudentRevisions, startDate, endDate)
    : [];
  const completedRevisionHizbs = allStudentRevisions
    ? computeCompletedRevisionHizbs(allStudentRevisions, startDate, endDate)
    : [];

  return {
    countedTotal,
    presentCount,
    unexcusedAbsentCount,
    lateCount,
    attendancePct,
    absencePct,
    latePct,
    behaviorSummary,
    hifzSpanText,
    completedSurahs,
    completedRevisionSurahs,
    completedRevisionHizbs,
  };
}

export function buildStudentPeriodMessage(input: PeriodMessageInput): string {
  const periodLine = formatPeriodLabel(input.startDate, input.endDate, input.periodMode);
  const summary = computeStudentPeriodSummary(
    input.records,
    input.allStudentRecords,
    input.startDate,
    input.endDate,
    input.allStudentRevisions
  );

  const completedPart =
    summary.completedSurahs.length > 0
      ? `\n- السور المنتهية: ${summary.completedSurahs
          .map(
            (c) =>
              `سورة ${c.surah} (عدد الأخطاء: ${c.totalErrors === 0 ? 'بدون أخطاء' : c.totalErrors})`
          )
          .join('، ')}`
      : '';
  const revSurahPart =
    summary.completedRevisionSurahs.length > 0
      ? `\n- السور المنتهية في المراجعة: ${summary.completedRevisionSurahs
          .map(
            (c) =>
              `سورة ${c.surah} (عدد الأخطاء: ${c.totalErrors === 0 ? 'بدون أخطاء' : c.totalErrors})`
          )
          .join('، ')}`
      : '';
  const revHizbPart =
    summary.completedRevisionHizbs.length > 0
      ? `\n- الأحزاب المنتهية في المراجعة: ${summary.completedRevisionHizbs
          .map(
            (h) =>
              `${h.hizbLabel}${h.hizbRangeLabel ? ` [${h.hizbRangeLabel}]` : ''} (عدد الأخطاء: ${h.totalErrors === 0 ? 'بدون أخطاء' : h.totalErrors})`
          )
          .join('، ')}`
      : '';

  if (summary.countedTotal === 0) {
    return `السلام عليكم ورحمة الله تعالى وبركاته
متابعة الطالب: ${input.studentName}
بالمدرسة القرآنية لمسجد بلال بن رباح
${periodLine}

- الحضور والمواظبة: لا توجد حصص محتسبة في هذه الفترة
- الحفظ: ${summary.hifzSpanText}${completedPart}${revSurahPart}${revHizbPart}`;
  }

  return `السلام عليكم ورحمة الله تعالى وبركاته
متابعة الطالب: ${input.studentName}
بالمدرسة القرآنية لمسجد بلال بن رباح
${periodLine}

- نسبة الحضور: ${summary.attendancePct}% (${summary.presentCount} من ${summary.countedTotal})
- السلوك: ${summary.behaviorSummary}
- نسبة الغياب: ${summary.absencePct}% (${summary.unexcusedAbsentCount} من ${summary.countedTotal})
- نسبة التأخر: ${summary.latePct}% (${summary.lateCount} من ${summary.countedTotal})
- الحفظ في هذه الفترة: ${summary.hifzSpanText}${completedPart}${revSurahPart}${revHizbPart}`;
}

export function buildGuardianMessage(
  studentName: string,
  record: DailyRecord,
  revisionRecord?: RevisionRecord,
  allStudentRecords?: DailyRecord[],
  allStudentRevisions?: RevisionRecord[]
): string {
  const notesPart = record.notes ? `\n- ملاحظات: ${record.notes}` : '';

  let revisionText = '';
  if (revisionRecord && revisionRecord.entries.length > 0) {
    const revSource = allStudentRevisions || [revisionRecord];
    const revSurahCompletions = computeCompletedRevisionSurahs(
      revSource,
      revisionRecord.date,
      revisionRecord.date
    );
    const revHizbCompletions = computeCompletedRevisionHizbs(
      revSource,
      revisionRecord.date,
      revisionRecord.date
    );
    const revCompletedStr =
      revSurahCompletions.length > 0
        ? `\n- إتمام سورة المراجعة: ${revSurahCompletions
            .map(
              (c) =>
                `سورة ${c.surah} (عدد الأخطاء: ${c.totalErrors === 0 ? 'بدون أخطاء' : c.totalErrors})`
            )
            .join('، ')}`
        : '';
    const revHizbStr =
      revHizbCompletions.length > 0
        ? `\n- الوصول للحزب في المراجعة: ${revHizbCompletions
            .map(
              (h) =>
                `${h.hizbLabel}${h.hizbRangeLabel ? ` [${h.hizbRangeLabel}]` : ''} (عدد الأخطاء: ${h.totalErrors === 0 ? 'بدون أخطاء' : h.totalErrors})`
            )
            .join('، ')}`
        : '';

    revisionText =
      '\n- المراجعة:' +
      revisionRecord.entries
        .map((entry, idx) => {
          const err =
            typeof entry.errorsCount === 'number' && Number.isFinite(entry.errorsCount)
              ? Math.max(0, Math.floor(entry.errorsCount))
              : 0;
          const errLabel = err === 0 ? 'بدون أخطاء' : `${err}`;
          return `\n   ${idx + 1}. ${formatRevisionEntryText(entry)} | تجويد: ${entry.tajweed || 'ممتاز'} | الأخطاء: ${errLabel}`;
        })
        .join('') +
      revCompletedStr +
      revHizbStr;
  }

  // Never include 'غياب مبرر' wording in guardian SMS/WhatsApp message
  if (record.attendance === 'غياب مبرر') {
    return `السلام عليكم ورحمة الله تعالى وبركاته
متابعة الطالب: ${studentName}
بالمدرسة القرآنية لمسجد بلال بن رباح
خلال يوم ${record.date}:
- الحضور: 100%${revisionText}${notesPart}`;
  }

  if (record.attendance === 'غائب') {
    return `السلام عليكم ورحمة الله تعالى وبركاته
متابعة الطالب: ${studentName}
بالمدرسة القرآنية لمسجد بلال بن رباح
خلال يوم ${record.date}:
- نسبة الحضور: 0%
- نسبة الغياب: 100%${revisionText}${notesPart}`;
  }

  const isLate = record.attendance === 'متأخر';
  const validItems = (record.hifzList || []).filter(
    (item) => item.surah && item.surah !== 'لم يحفظ اليوم'
  );
  let hifzSummary = 'لم يُسجّل حفظ اليوم';
  if (validItems.length > 0) {
    const first = validItems[0];
    const last = validItems[validItems.length - 1];
    hifzSummary = `من سورة ${first.surah} آية ${first.fromAyah || '1'} إلى سورة ${last.surah} آية ${last.toAyah || 'نهايتها'}`;
  }
  const dayCompletions = computeCompletedSurahs(
    allStudentRecords || [record],
    record.date,
    record.date
  );
  const completedPart =
    dayCompletions.length > 0
      ? `\n- إتمام السورة: ${dayCompletions
          .map(
            (c) =>
              `سورة ${c.surah} (عدد الأخطاء: ${c.totalErrors === 0 ? 'بدون أخطاء' : c.totalErrors})`
          )
          .join('، ')}`
      : '';
  const behaviorText =
    record.behavior === 'يحتاج متابعة' ? 'تنبيه: يحتاج متابعة' : record.behavior;

  return `السلام عليكم ورحمة الله تعالى وبركاته
متابعة الطالب: ${studentName}
بالمدرسة القرآنية لمسجد بلال بن رباح
خلال يوم ${record.date}:
- نسبة الحضور: 100%
- السلوك: ${behaviorText}
- نسبة الغياب: 0%
- نسبة التأخر: ${isLate ? '100%' : '0%'}
- الحفظ: ${hifzSummary}${completedPart}${revisionText}${notesPart}`;
}

export interface SurahAndHizbGuardianInput {
  studentName: string;
  startDate: string;
  endDate: string;
  periodMode?: string;
  completedHifzSurahs: CompletedSurahStat[];
  completedRevisionSurahs: CompletedSurahStat[];
  completedRevisionHizbs: CompletedRevisionHizbStat[];
}

export function buildSurahAndHizbGuardianMessage(
  input: SurahAndHizbGuardianInput
): string {
  const periodLine = formatPeriodLabel(input.startDate, input.endDate, input.periodMode);
  const lines: string[] = [
    'السلام عليكم ورحمة الله تعالى وبركاته',
    `تقرير إتمام السور والأحزاب للطالب: ${input.studentName}`,
    'بالمدرسة القرآنية لمسجد بلال بن رباح',
    `${periodLine}:`,
    '',
  ];

  if (input.completedHifzSurahs.length > 0) {
    lines.push('- السور المنتهية في الحفظ:');
    input.completedHifzSurahs.forEach((c, idx) => {
      const errText = c.totalErrors === 0 ? 'بدون أخطاء' : `${c.totalErrors} أخطاء`;
      lines.push(`   ${idx + 1}. سورة ${c.surah} (${c.completedDate}) — عدد الأخطاء: ${errText}`);
    });
  }

  if (input.completedRevisionSurahs.length > 0) {
    lines.push('- السور المنتهية في المراجعة:');
    input.completedRevisionSurahs.forEach((c, idx) => {
      const errText = c.totalErrors === 0 ? 'بدون أخطاء' : `${c.totalErrors} أخطاء`;
      lines.push(`   ${idx + 1}. سورة ${c.surah} (${c.completedDate}) — عدد الأخطاء: ${errText}`);
    });
  }

  if (input.completedRevisionHizbs.length > 0) {
    lines.push('- الأحزاب المنتهية (من بداية الحزب إلى نهايته):');
    input.completedRevisionHizbs.forEach((h, idx) => {
      const errText = h.totalErrors === 0 ? 'بدون أخطاء' : `${h.totalErrors} أخطاء`;
      const rangePart = h.hizbRangeLabel ? ` | ${h.hizbRangeLabel}` : '';
      lines.push(`   ${idx + 1}. ${h.hizbLabel}${rangePart} — عدد الأخطاء: ${errText}`);
    });
  }

  if (
    input.completedHifzSurahs.length === 0 &&
    input.completedRevisionSurahs.length === 0 &&
    input.completedRevisionHizbs.length === 0
  ) {
    lines.push('- لا توجد سور أو أحزاب مكتملة مسجلة في هذه الفترة.');
  }

  return lines.join('\n');
}

export function resizeImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة الصورة'));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error('ملف صورة غير صالح'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxSize = 220;
        let width = img.width;
        let height = img.height;
        if (width > height) {
          if (width > maxSize) {
            height *= maxSize / width;
            width = maxSize;
          }
        } else if (height > maxSize) {
          width *= maxSize / height;
          height = maxSize;
        }
        canvas.width = Math.max(1, Math.round(width));
        canvas.height = Math.max(1, Math.round(height));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('تعذر معالجة الصورة'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.src = String(e.target?.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export interface AbsenceAlert {
  student: Student;
  groupName: string;
  streak: number;
  lastAbsentDate: string;
}

export function computeConsecutiveAbsenceAlerts(
  students: Student[],
  records: DailyRecord[],
  groups: GroupInfo[],
  minStreak = 3
): AbsenceAlert[] {
  const groupNameMap = new Map<string, string>();
  for (const g of groups) {
    groupNameMap.set(g.id, g.name);
  }

  const recordsByStudent = new Map<string, DailyRecord[]>();
  for (const r of records) {
    const list = recordsByStudent.get(r.studentId);
    if (list) list.push(r);
    else recordsByStudent.set(r.studentId, [r]);
  }

  const alerts: AbsenceAlert[] = [];
  for (const student of students) {
    const list = recordsByStudent.get(student.id);
    if (!list || list.length < minStreak) continue;
    list.sort((a, b) => b.date.localeCompare(a.date));
    let streak = 0;
    for (const r of list) {
      if (isAbsentAttendance(r.attendance)) {
        streak += 1;
      } else {
        break;
      }
    }
    if (streak >= minStreak) {
      alerts.push({
        student,
        groupName: groupNameMap.get(student.groupId) || 'فوج غير محدد',
        streak,
        lastAbsentDate: list[0].date,
      });
    }
  }

  alerts.sort((a, b) => b.streak - a.streak || b.lastAbsentDate.localeCompare(a.lastAbsentDate));
  return alerts;
}
