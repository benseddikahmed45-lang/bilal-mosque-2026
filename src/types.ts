export type UserRole = 'admin' | 'group' | 'parent';

export type AttendanceStatus = 'حاضر' | 'غائب' | 'متأخر' | 'غياب غير مبرر' | 'غياب مبرر';
export type BehaviorStatus = 'ممتاز' | 'جيد جداً' | 'جيد' | 'متوسط' | 'يحتاج متابعة';
export type TajweedLevel = 'ممتاز' | 'جيد جداً' | 'متوسط' | 'يحتاج تنبيه';

export type RevisionAmountType =
  | 'آيات'
  | 'ثمن'
  | 'ربع'
  | 'نصف حزب'
  | 'حزب'
  | 'سورة كاملة';

export interface AuthUser {
  role: UserRole;
  groupId?: string;
  name: string;
  parentPhone?: string;
  studentIds?: string[];
}

export interface GroupInfo {
  id: string;
  name: string;
  teacher: string;
  hasPasscode: boolean;
}

export interface Student {
  id: string;
  name: string;
  groupId: string;
  dob: string;
  age: number | '';
  guardian: string;
  phone: string;
  address: string;
  notes: string;
  photo: string;
  updatedAt: number;
}

export interface HifzEntry {
  surah: string;
  fromAyah: string;
  toAyah: string;
  revision?: string;
  tajweed: TajweedLevel;
  errorsCount?: number;
  surahCompleted?: boolean;
  hizbErrors?: Record<string, number>;
}

export interface DailyRecord {
  id: string;
  date: string;
  studentId: string;
  groupId: string;
  attendance: AttendanceStatus;
  behavior: BehaviorStatus;
  notes: string;
  hifzList: HifzEntry[];
  updatedAt: number;
  updatedBy?: string;
}

export interface RevisionEntry {
  surah: string;
  amountType: RevisionAmountType;
  fromAyah: string;
  toAyah: string;
  tajweed: TajweedLevel;
  errorsCount?: number;
  surahCompleted?: boolean;
  hizbCompleted?: boolean;
  hizbNumber?: number;
  hizbRangeLabel?: string;
  autoFromHifz?: boolean;
  hizbErrors?: Record<string, number>;
}

export interface RevisionRecord {
  id: string;
  date: string;
  studentId: string;
  groupId: string;
  entries: RevisionEntry[];
  notes: string;
  updatedAt: number;
  updatedBy?: string;
}

export interface SyncLogEntry {
  id: string;
  actorName: string;
  role: UserRole;
  syncedAt: number;
  count: number;
  summary: string;
}

export interface ParentNote {
  id: string;
  studentId: string;
  groupId: string;
  message: string;
  senderName: string;
  createdAt: number;
}

export interface AppSnapshot {
  groups: GroupInfo[];
  students: Student[];
  records: DailyRecord[];
  revisions: RevisionRecord[];
  syncLogs: SyncLogEntry[];
  parentNotes?: ParentNote[];
  serverTime: number;
}

export type SyncOperationType =
  | 'UPSERT_RECORD'
  | 'UPSERT_REVISION'
  | 'UPSERT_STUDENT'
  | 'DELETE_STUDENT'
  | 'UPSERT_GROUP'
  | 'DELETE_GROUP'
  | 'ADD_PARENT_NOTE'
  | 'DELETE_RECORDS_RANGE';

export interface SyncOperation {
  opId: string;
  type: SyncOperationType;
  createdAt: number;
  actorName: string;
  actorRoleKey?: string;
  payload: Record<string, unknown>;
}

export interface OfflineVerifier {
  roleKey: string;
  salt: string;
  hash: string;
  user: AuthUser;
}
