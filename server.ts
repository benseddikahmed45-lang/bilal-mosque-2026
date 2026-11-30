import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import zlib from 'node:zlib';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import type {
  AuthUser,
  DailyRecord,
  GroupInfo,
  HifzEntry,
  ParentNote,
  RevisionEntry,
  RevisionRecord,
  Student,
  SyncLogEntry,
  SyncOperation,
} from './src/types.ts';

dotenv.config();

interface StoredGroup {
  id: string;
  name: string;
  teacher: string;
  passHash: string | null;
}

interface ServerDatabase {
  adminPassHash: string | null;
  groups: StoredGroup[];
  students: Student[];
  records: DailyRecord[];
  revisions: RevisionRecord[];
  processedOpIds: string[];
  syncLogs: SyncLogEntry[];
  parentNotes?: ParentNote[];
}

interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
}

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'mosque-db.json');
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function createSeedDatabase(): ServerDatabase {
  const now = Date.now();
  return {
    adminPassHash: null,
    groups: [
      { id: 'g1', name: 'فوج الأشبال (جزء عم)', teacher: 'الشيخ أحمد', passHash: null },
      { id: 'g2', name: 'فوج الفتيان', teacher: 'الشيخ عمر', passHash: null },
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
    processedOpIds: [],
    syncLogs: [],
    parentNotes: [],
  };
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function normalizeLoadedDatabase(parsed: Partial<ServerDatabase>): ServerDatabase {
  return {
    adminPassHash: typeof parsed.adminPassHash === 'string' ? parsed.adminPassHash : null,
    groups: Array.isArray(parsed.groups) ? parsed.groups : [],
    students: Array.isArray(parsed.students) ? parsed.students : [],
    records: Array.isArray(parsed.records) ? parsed.records : [],
    revisions: Array.isArray(parsed.revisions) ? parsed.revisions : [],
    processedOpIds: Array.isArray(parsed.processedOpIds) ? parsed.processedOpIds.slice(-10000) : [],
    syncLogs: Array.isArray(parsed.syncLogs) ? parsed.syncLogs.slice(-250) : [],
    parentNotes: Array.isArray(parsed.parentNotes) ? parsed.parentNotes.slice(-2000) : [],
  };
}

function loadDatabase(): ServerDatabase {
  ensureDataDir();
  if (!fs.existsSync(DB_FILE)) {
    const seed = createSeedDatabase();
    saveDatabase(seed);
    return seed;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<ServerDatabase>;
    if (!parsed || !Array.isArray(parsed.groups)) {
      throw new Error('Invalid DB structure');
    }
    return normalizeLoadedDatabase(parsed);
  } catch {
    const seed = createSeedDatabase();
    saveDatabase(seed);
    return seed;
  }
}

interface PgPool {
  query: (text: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>;
}

const DATABASE_URL = (process.env.DATABASE_URL || '').trim();
let pgPool: PgPool | null = null;
let pgWriteChain: Promise<void> = Promise.resolve();

let db: ServerDatabase = loadDatabase();
let processedOpIdSet = new Set<string>(db.processedOpIds);

const passwordStore: {
  adminPassHash: string | null;
  groupPassHashes: Record<string, string>;
} = {
  adminPassHash: db.adminPassHash,
  groupPassHashes: Object.fromEntries(
    db.groups.filter((g) => Boolean(g.passHash)).map((g) => [g.id, g.passHash as string])
  ),
};

function getAdminPassHash(): string | null {
  return passwordStore.adminPassHash || db.adminPassHash || null;
}

function getGroupPassHash(groupId: string): string | null {
  if (passwordStore.groupPassHashes[groupId]) {
    return passwordStore.groupPassHashes[groupId];
  }
  const grp = db.groups.find((g) => g.id === groupId);
  return grp?.passHash || null;
}

function saveDatabase(data: ServerDatabase): void {
  try {
    ensureDataDir();
    const tmpFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(data), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
  } catch {
    // Ignore local disk errors
  }

  if (pgPool) {
    // Strip password hashes from mosque_state so passwords live strictly in mosque_passwords
    const stateWithoutPasswords: ServerDatabase = {
      ...data,
      adminPassHash: null,
      groups: data.groups.map((g) => ({ ...g, passHash: null })),
    };
    const json = JSON.stringify(stateWithoutPasswords);
    const now = Date.now();
    const poolRef = pgPool;
    pgWriteChain = pgWriteChain
      .then(() =>
        poolRef.query(
          `INSERT INTO mosque_state (id, data, updated_at)
           VALUES ('main', $1::jsonb, $2)
           ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
          [json, now]
        )
      )
      .then(() => undefined)
      .catch((err) => {
        console.error('PostgreSQL save error:', err);
      });
  }
}

function savePasswordsToPostgres(): void {
  if (!pgPool) return;
  const poolRef = pgPool;
  const payload = JSON.stringify({
    adminPassHash: passwordStore.adminPassHash,
    groupPassHashes: passwordStore.groupPassHashes,
  });
  const now = Date.now();
  pgWriteChain = pgWriteChain
    .then(() =>
      poolRef.query(
        `INSERT INTO mosque_passwords (id, data, updated_at)
         VALUES ('main', $1::jsonb, $2)
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
        [payload, now]
      )
    )
    .then(() => undefined)
    .catch((err) => {
      console.error('PostgreSQL passwords save error:', err);
    });
}

async function initPostgres(): Promise<void> {
  if (!DATABASE_URL) return;
  try {
    const req = createRequire(path.resolve(process.cwd(), 'package.json'));
    const pgMod = req('pg') as { Pool: new (cfg: Record<string, unknown>) => PgPool };
    pgPool = new pgMod.Pool({
      connectionString: DATABASE_URL,
      ssl: { rejectUnauthorized: false },
    });
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS mosque_state (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        updated_at BIGINT NOT NULL
      );
    `);
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS mosque_passwords (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        updated_at BIGINT NOT NULL
      );
    `);

    const res = await pgPool.query('SELECT data FROM mosque_state WHERE id = $1', ['main']);
    if (res.rows.length > 0 && res.rows[0].data) {
      const parsed = res.rows[0].data as Partial<ServerDatabase>;
      if (Array.isArray(parsed.groups) && parsed.groups.length > 0) {
        db = normalizeLoadedDatabase(parsed);
        processedOpIdSet = new Set(db.processedOpIds);
        // Backwards compatibility: seed passwordStore from legacy mosque_state if present
        if (db.adminPassHash && !passwordStore.adminPassHash) {
          passwordStore.adminPassHash = db.adminPassHash;
        }
        for (const g of db.groups) {
          if (g.passHash && !passwordStore.groupPassHashes[g.id]) {
            passwordStore.groupPassHashes[g.id] = g.passHash;
          }
        }
        console.log('Loaded database from PostgreSQL / Supabase');
      }
    } else {
      const stateWithoutPasswords: ServerDatabase = {
        ...db,
        adminPassHash: null,
        groups: db.groups.map((g) => ({ ...g, passHash: null })),
      };
      await pgPool.query(
        `INSERT INTO mosque_state (id, data, updated_at)
         VALUES ('main', $1::jsonb, $2)
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
        [JSON.stringify(stateWithoutPasswords), Date.now()]
      );
      console.log('Initialized PostgreSQL / Supabase database');
    }

    // Always treat mosque_passwords as primary source of truth for passwords
    const passRes = await pgPool.query('SELECT data FROM mosque_passwords WHERE id = $1', ['main']);
    if (passRes.rows.length > 0 && passRes.rows[0].data) {
      const passData = passRes.rows[0].data as {
        adminPassHash?: string | null;
        groupPassHashes?: Record<string, string>;
      };
      if (typeof passData.adminPassHash === 'string' && passData.adminPassHash) {
        passwordStore.adminPassHash = passData.adminPassHash;
        db.adminPassHash = passData.adminPassHash;
      }
      if (passData.groupPassHashes && typeof passData.groupPassHashes === 'object') {
        for (const [gid, savedHash] of Object.entries(passData.groupPassHashes)) {
          if (typeof savedHash === 'string' && savedHash) {
            passwordStore.groupPassHashes[gid] = savedHash;
          }
        }
        for (const g of db.groups) {
          const savedHash = passwordStore.groupPassHashes[g.id];
          if (savedHash) g.passHash = savedHash;
        }
      }
    } else {
      savePasswordsToPostgres();
    }
  } catch (err) {
    console.error('PostgreSQL init error (falling back to local JSON):', err);
    pgPool = null;
  }
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !password) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}

function verifyEnvPasscode(password: string, envPasscode: string): boolean {
  const a = Buffer.from(password, 'utf8');
  const b = Buffer.from(envPasscode, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function createOfflineVerifier(roleKey: string, password: string, user: AuthUser) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.createHash('sha256').update(`${salt}:${password}`).digest('hex');
  return { roleKey, salt, hash, user };
}

function signToken(user: AuthUser): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: user.role,
      groupId: user.groupId || undefined,
      name: user.name,
      exp: Date.now() + TOKEN_TTL_MS,
    }),
    'utf8'
  ).toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${signature}`;
}

function verifyToken(token: string): AuthUser | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  try {
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(payload)
      .digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      groupId?: string;
      name?: string;
      exp?: number;
    };
    if (!decoded.exp || decoded.exp < Date.now()) return null;
    if (decoded.role !== 'admin' && decoded.role !== 'group') return null;
    if (decoded.role === 'group' && !decoded.groupId) return null;
    return {
      role: decoded.role,
      groupId: decoded.groupId,
      name: String(decoded.name || ''),
    };
  } catch {
    return null;
  }
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول أولاً.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const user = verifyToken(token);
  if (!user) {
    res.status(401).json({ error: 'انتهت صلاحية الجلسة، يرجى إعادة تسجيل الدخول.' });
    return;
  }
  if (user.role === 'group') {
    const exists = db.groups.some((g) => g.id === user.groupId);
    if (!exists) {
      res.status(401).json({ error: 'هذا الفوج لم يعد موجوداً.' });
      return;
    }
  }
  req.authUser = user;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser || req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'هذه الصلاحية مخصصة للإدارة العامة فقط.' });
    return;
  }
  next();
}

function sanitizeText(val: unknown, maxLen = 200): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizePhoto(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed) && trimmed.length <= 350000) {
    return trimmed;
  }
  return '';
}

function sanitizeHizbErrors(raw: unknown): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, number> = {};
  let hasAny = false;
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const hizbNum = parseInt(key, 10);
    const errNum = Number(val);
    if (
      Number.isFinite(hizbNum) &&
      hizbNum >= 1 &&
      hizbNum <= 60 &&
      Number.isFinite(errNum) &&
      errNum >= 0
    ) {
      out[String(hizbNum)] = Math.min(999, Math.floor(errNum));
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

function sanitizeHifzList(raw: unknown): HifzEntry[] {
  if (!Array.isArray(raw)) return [];
  const validTajweed = new Set(['ممتاز', 'جيد جداً', 'متوسط', 'يحتاج تنبيه']);
  return raw.slice(0, 20).map((item) => {
    const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const taj = sanitizeText(obj.tajweed, 30);
    const errRaw = Number(obj.errorsCount);
    const errorsCount =
      Number.isFinite(errRaw) && errRaw >= 0 ? Math.min(999, Math.floor(errRaw)) : 0;
    const hizbErrors = sanitizeHizbErrors(obj.hizbErrors);
    return {
      surah: sanitizeText(obj.surah, 60) || 'لم يحفظ اليوم',
      fromAyah: sanitizeText(obj.fromAyah, 10),
      toAyah: sanitizeText(obj.toAyah, 10),
      revision: sanitizeText(obj.revision, 120),
      tajweed: (validTajweed.has(taj) ? taj : 'ممتاز') as HifzEntry['tajweed'],
      errorsCount,
      surahCompleted: Boolean(obj.surahCompleted),
      ...(hizbErrors ? { hizbErrors } : {}),
    };
  });
}

function sanitizeRevisionList(raw: unknown): RevisionEntry[] {
  if (!Array.isArray(raw)) return [];
  const validTajweed = new Set(['ممتاز', 'جيد جداً', 'متوسط', 'يحتاج تنبيه']);
  const validAmounts = new Set(['آيات', 'ثمن', 'ربع', 'نصف حزب', 'حزب', 'سورة كاملة']);
  return raw.slice(0, 30).map((item) => {
    const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const taj = sanitizeText(obj.tajweed, 30);
    const amt = sanitizeText(obj.amountType, 30);
    const errRaw = Number(obj.errorsCount);
    const errorsCount =
      Number.isFinite(errRaw) && errRaw >= 0 ? Math.min(999, Math.floor(errRaw)) : 0;
    const hizbRaw = Number(obj.hizbNumber);
    const hizbNumber =
      Number.isFinite(hizbRaw) && hizbRaw >= 1 && hizbRaw <= 60
        ? Math.floor(hizbRaw)
        : undefined;
    const hizbRangeLabel = sanitizeText(obj.hizbRangeLabel, 120);
    const hizbErrors = sanitizeHizbErrors(obj.hizbErrors);
    return {
      surah: sanitizeText(obj.surah, 60) || 'الفاتحة',
      amountType: (validAmounts.has(amt) ? amt : 'آيات') as RevisionEntry['amountType'],
      fromAyah: sanitizeText(obj.fromAyah, 10),
      toAyah: sanitizeText(obj.toAyah, 10),
      tajweed: (validTajweed.has(taj) ? taj : 'ممتاز') as RevisionEntry['tajweed'],
      errorsCount,
      surahCompleted: Boolean(obj.surahCompleted),
      hizbCompleted: Boolean(obj.hizbCompleted),
      ...(hizbNumber !== undefined ? { hizbNumber } : {}),
      ...(hizbRangeLabel ? { hizbRangeLabel } : {}),
      ...(obj.autoFromHifz ? { autoFromHifz: true } : {}),
      ...(hizbErrors ? { hizbErrors } : {}),
    };
  });
}

function buildPublicGroups(): GroupInfo[] {
  return db.groups.map((g) => ({
    id: g.id,
    name: g.name,
    teacher: g.teacher,
    hasPasscode: Boolean(getGroupPassHash(g.id)),
  }));
}

function buildScopedSnapshot(user: AuthUser) {
  const allGroups = buildPublicGroups();
  if (user.role === 'admin') {
    return {
      groups: allGroups,
      students: db.students,
      records: db.records,
      revisions: db.revisions,
      syncLogs: db.syncLogs.slice(-60).reverse(),
      parentNotes: (db.parentNotes || []).slice(0, 500),
      serverTime: Date.now(),
    };
  }
  return {
    groups: allGroups.filter((g) => g.id === user.groupId),
    students: db.students.filter((s) => s.groupId === user.groupId),
    records: db.records.filter((r) => r.groupId === user.groupId),
    revisions: db.revisions.filter((r) => r.groupId === user.groupId),
    syncLogs: [],
    parentNotes: (db.parentNotes || []).filter((n) => n.groupId === user.groupId),
    serverTime: Date.now(),
  };
}

function isAdminConfigured(): boolean {
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  return Boolean(envPass || getAdminPassHash());
}

function applyOperation(op: SyncOperation, user: AuthUser): { ok: boolean; summary?: string } {
  const payload = (op.payload && typeof op.payload === 'object' ? op.payload : {}) as Record<string, unknown>;

  if (op.type === 'UPSERT_RECORD') {
    const studentId = sanitizeText(payload.studentId, 80);
    const date = sanitizeText(payload.date, 20);
    if (!studentId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false };

    const student = db.students.find((s) => s.id === studentId);
    const targetGroupId = student ? student.groupId : sanitizeText(payload.groupId, 80);
    if (user.role === 'group' && targetGroupId !== user.groupId) {
      return { ok: false };
    }
    if (!targetGroupId) return { ok: false };

    const validAtt = new Set(['حاضر', 'غائب', 'متأخر', 'غياب غير مبرر', 'غياب مبرر']);
    const validBeh = new Set(['ممتاز', 'جيد جداً', 'جيد', 'متوسط', 'يحتاج متابعة']);
    const attRaw = sanitizeText(payload.attendance, 30);
    const behRaw = sanitizeText(payload.behavior, 30);

    const recordId = `${studentId}_${date}`;
    const incomingUpdatedAt = typeof payload.updatedAt === 'number' ? payload.updatedAt : op.createdAt || Date.now();
    const existingIdx = db.records.findIndex((r) => r.id === recordId);

    if (existingIdx > -1 && db.records[existingIdx].updatedAt > incomingUpdatedAt) {
      return { ok: true };
    }

    const cleanRecord: DailyRecord = {
      id: recordId,
      date,
      studentId,
      groupId: targetGroupId,
      attendance: (validAtt.has(attRaw) ? attRaw : 'حاضر') as DailyRecord['attendance'],
      behavior: (validBeh.has(behRaw) ? behRaw : 'ممتاز') as DailyRecord['behavior'],
      notes: sanitizeText(payload.notes, 300),
      hifzList: sanitizeHifzList(payload.hifzList),
      updatedAt: incomingUpdatedAt,
      updatedBy: sanitizeText(op.actorName || user.name, 80),
    };

    if (existingIdx > -1) db.records[existingIdx] = cleanRecord;
    else db.records.push(cleanRecord);

    return { ok: true, summary: `تقييم ${student ? student.name : studentId} (${date})` };
  }

  if (op.type === 'UPSERT_REVISION') {
    const studentId = sanitizeText(payload.studentId, 80);
    const date = sanitizeText(payload.date, 20);
    if (!studentId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false };

    const student = db.students.find((s) => s.id === studentId);
    const targetGroupId = student ? student.groupId : sanitizeText(payload.groupId, 80);
    if (user.role === 'group' && targetGroupId !== user.groupId) {
      return { ok: false };
    }
    if (!targetGroupId) return { ok: false };

    const revId = `${studentId}_${date}`;
    const incomingUpdatedAt =
      typeof payload.updatedAt === 'number' ? payload.updatedAt : op.createdAt || Date.now();
    const existingIdx = db.revisions.findIndex((r) => r.id === revId);

    if (existingIdx > -1 && db.revisions[existingIdx].updatedAt > incomingUpdatedAt) {
      return { ok: true };
    }

    const cleanRevision: RevisionRecord = {
      id: revId,
      date,
      studentId,
      groupId: targetGroupId,
      entries: sanitizeRevisionList(payload.entries),
      notes: sanitizeText(payload.notes, 300),
      updatedAt: incomingUpdatedAt,
      updatedBy: sanitizeText(op.actorName || user.name, 80),
    };

    if (existingIdx > -1) db.revisions[existingIdx] = cleanRevision;
    else db.revisions.push(cleanRevision);

    return { ok: true, summary: `مراجعة ${student ? student.name : studentId} (${date})` };
  }

  if (op.type === 'UPSERT_STUDENT') {
    const id = sanitizeText(payload.id, 80);
    const name = sanitizeText(payload.name, 120);
    if (!id || !name) return { ok: false };

    const existingIdx = db.students.findIndex((s) => s.id === id);
    const requestedGroupId = sanitizeText(payload.groupId, 80);

    if (user.role === 'group') {
      if (existingIdx === -1) return { ok: false };
      if (db.students[existingIdx].groupId !== user.groupId) return { ok: false };
    }

    const finalGroupId = user.role === 'group' ? (user.groupId as string) : requestedGroupId;
    if (!db.groups.some((g) => g.id === finalGroupId)) return { ok: false };

    const incomingUpdatedAt = typeof payload.updatedAt === 'number' ? payload.updatedAt : op.createdAt || Date.now();
    if (existingIdx > -1 && db.students[existingIdx].updatedAt > incomingUpdatedAt) {
      return { ok: true };
    }

    const rawAge = payload.age;
    let ageVal: number | '' = '';
    if (typeof rawAge === 'number' && Number.isFinite(rawAge) && rawAge >= 3 && rawAge <= 100) {
      ageVal = Math.floor(rawAge);
    }

    const dob = sanitizeText(payload.dob, 20);
    const cleanStudent: Student = {
      id,
      name,
      groupId: finalGroupId,
      dob: /^\d{4}-\d{2}-\d{2}$/.test(dob) ? dob : '',
      age: ageVal,
      guardian: sanitizeText(payload.guardian, 120),
      phone: sanitizeText(payload.phone, 30),
      address: sanitizeText(payload.address, 150),
      notes: sanitizeText(payload.notes, 300),
      photo: sanitizePhoto(payload.photo),
      updatedAt: incomingUpdatedAt,
    };

    if (existingIdx > -1) db.students[existingIdx] = cleanStudent;
    else db.students.push(cleanStudent);

    return { ok: true, summary: `${existingIdx > -1 ? 'تحديث ملف' : 'إضافة طالب'} ${name}` };
  }

  if (op.type === 'DELETE_STUDENT') {
    if (user.role !== 'admin') return { ok: false };
    const id = sanitizeText(payload.id, 80);
    if (!id) return { ok: false };
    const found = db.students.find((s) => s.id === id);
    db.students = db.students.filter((s) => s.id !== id);
    return { ok: true, summary: found ? `حذف الطالب ${found.name}` : undefined };
  }

  if (op.type === 'UPSERT_GROUP') {
    if (user.role !== 'admin') return { ok: false };
    const id = sanitizeText(payload.id, 80);
    const name = sanitizeText(payload.name, 120);
    if (!id || !name) return { ok: false };

    const teacher = sanitizeText(payload.teacher, 120);
    const rawPass = typeof payload.newPassword === 'string' ? payload.newPassword.trim() : '';
    const existingIdx = db.groups.findIndex((g) => g.id === id);

    if (existingIdx > -1) {
      db.groups[existingIdx].name = name;
      db.groups[existingIdx].teacher = teacher;
      if (rawPass.length >= 4) {
        const hashed = hashPassword(rawPass);
        db.groups[existingIdx].passHash = hashed;
        passwordStore.groupPassHashes[id] = hashed;
        savePasswordsToPostgres();
      }
      return { ok: true, summary: `تحديث فوج ${name}` };
    } else {
      if (rawPass.length < 4) return { ok: false };
      const hashed = hashPassword(rawPass);
      passwordStore.groupPassHashes[id] = hashed;
      db.groups.push({
        id,
        name,
        teacher,
        passHash: hashed,
      });
      savePasswordsToPostgres();
      return { ok: true, summary: `إضافة فوج ${name}` };
    }
  }

  if (op.type === 'DELETE_GROUP') {
    if (user.role !== 'admin') return { ok: false };
    const id = sanitizeText(payload.id, 80);
    if (!id || db.groups.length <= 1) return { ok: false };
    const found = db.groups.find((g) => g.id === id);
    db.groups = db.groups.filter((g) => g.id !== id);
    return { ok: true, summary: found ? `حذف فوج ${found.name}` : undefined };
  }

  if (op.type === 'ADD_PARENT_NOTE') {
    const id = sanitizeText(payload.id, 80);
    const studentId = sanitizeText(payload.studentId, 80);
    const message = sanitizeText(payload.message, 600);
    if (!id || !studentId || !message) return { ok: false };
    const student = db.students.find((s) => s.id === studentId);
    const targetGroupId = student ? student.groupId : sanitizeText(payload.groupId, 80);
    if (user.role === 'group' && targetGroupId !== user.groupId) return { ok: false };
    if (!targetGroupId) return { ok: false };
    if (!db.parentNotes) db.parentNotes = [];
    if (!db.parentNotes.some((n) => n.id === id)) {
      db.parentNotes.unshift({
        id,
        studentId,
        groupId: targetGroupId,
        message,
        senderName: sanitizeText(payload.senderName || op.actorName || user.name, 80),
        createdAt: typeof payload.createdAt === 'number' ? payload.createdAt : Date.now(),
      });
      if (db.parentNotes.length > 2000) {
        db.parentNotes = db.parentNotes.slice(0, 2000);
      }
    }
    return { ok: true, summary: `ملاحظة لولي أمر ${student ? student.name : studentId}` };
  }

  if (op.type === 'DELETE_RECORDS_RANGE') {
    if (user.role !== 'admin') return { ok: false };
    const fromDate = sanitizeText(payload.fromDate, 20);
    const toDate = sanitizeText(payload.toDate, 20);
    const groupId = sanitizeText(payload.groupId, 80) || 'all';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate) || !/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
      return { ok: false };
    }
    const prevCount = db.records.length + db.revisions.length;
    db.records = db.records.filter(
      (r) =>
        !(
          r.date >= fromDate &&
          r.date <= toDate &&
          (groupId === 'all' || r.groupId === groupId)
        )
    );
    db.revisions = db.revisions.filter(
      (r) =>
        !(
          r.date >= fromDate &&
          r.date <= toDate &&
          (groupId === 'all' || r.groupId === groupId)
        )
    );
    const removed = prevCount - (db.records.length + db.revisions.length);
    return { ok: true, summary: `حذف ${removed} سجل (${fromDate} إلى ${toDate})` };
  }

  return { ok: false };
}

function createZipBuffer(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const rawData = entry.data;
    const compressed = zlib.deflateRawSync(rawData);
    const crc = zlib.crc32(rawData) >>> 0;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // Local file header signature
    localHeader.writeUInt16LE(20, 4); // Version needed to extract (2.0)
    localHeader.writeUInt16LE(0x0800, 6); // General purpose bit flag (UTF-8)
    localHeader.writeUInt16LE(8, 8); // Compression method: 8 = deflate
    localHeader.writeUInt16LE(0, 10); // Mod time
    localHeader.writeUInt16LE(0x5421, 12); // Mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // Extra field length

    localChunks.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // Central directory header signature
    centralHeader.writeUInt16LE(20, 4); // Version made by
    centralHeader.writeUInt16LE(20, 6); // Version needed
    centralHeader.writeUInt16LE(0x0800, 8); // General purpose bit flag (UTF-8)
    centralHeader.writeUInt16LE(8, 10); // Compression method: deflate
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5421, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // Extra length
    centralHeader.writeUInt16LE(0, 32); // Comment length
    centralHeader.writeUInt16LE(0, 34); // Disk start
    centralHeader.writeUInt16LE(0, 36); // Internal attrs
    centralHeader.writeUInt32LE(0, 38); // External attrs
    centralHeader.writeUInt32LE(offset, 42); // Relative offset of local header

    centralChunks.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralChunks);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0); // End of central directory signature
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(entries.length, 8);
  endRecord.writeUInt16LE(entries.length, 10);
  endRecord.writeUInt32LE(centralDir.length, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, centralDir, endRecord]);
}

async function startServer(): Promise<void> {
  await initPostgres();
  const app = express();
  app.disable('x-powered-by');
  app.set('etag', 'strong');
  app.use(express.json({ limit: '20mb' }));

  // Built-in gzip compression for API JSON & text responses (> 1 KB)
  app.use((req: Request, res: Response, next: NextFunction) => {
    const accept = String(req.headers['accept-encoding'] || '');
    if (!accept.includes('gzip')) {
      next();
      return;
    }
    const origJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.headersSent || body === undefined) {
        return origJson(body);
      }
      const jsonStr = JSON.stringify(body);
      if (!jsonStr || jsonStr.length < 1024) {
        return origJson(body);
      }
      const gz = zlib.gzipSync(Buffer.from(jsonStr, 'utf8'), { level: zlib.constants.Z_BEST_SPEED });
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Vary', 'Accept-Encoding');
      return res.send(gz);
    }) as typeof res.json;
    next();
  });

  app.get('/api/auth/status', (_req: Request, res: Response) => {
    res.json({
      adminConfigured: isAdminConfigured(),
      groups: buildPublicGroups(),
    });
  });

  app.post('/api/auth/setup-admin', (req: Request, res: Response) => {
    if (isAdminConfigured()) {
      res.status(403).json({ error: 'تم إعداد كلمة مرور الإدارة مسبقاً.' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (password.length < 4 || password.length > 100) {
      res.status(400).json({ error: 'يرجى اختيار كلمة مرور لا تقل عن 4 أحرف.' });
      return;
    }
    const adminHash = hashPassword(password);
    db.adminPassHash = adminHash;
    passwordStore.adminPassHash = adminHash;
    saveDatabase(db);
    savePasswordsToPostgres();

    const user: AuthUser = { role: 'admin', name: 'الإدارة العامة' };
    const token = signToken(user);
    const offlineVerifier = createOfflineVerifier('admin', password, user);
    res.json({
      token,
      user,
      offlineVerifier,
      snapshot: buildScopedSnapshot(user),
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const role = sanitizeText(req.body?.role, 80);

    if (role === 'parent') {
      const normName = (v: string) =>
        v
          .trim()
          .replace(/[\u064B-\u065F\u0670]/g, '')
          .replace(/[أإآٱ]/g, 'ا')
          .replace(/ة/g, 'ه')
          .replace(/ى/g, 'ي')
          .replace(/\s+/g, ' ')
          .toLowerCase();
      const normPh = (v: string) => {
        let c = v.replace(/[^\d+]/g, '').replace(/^\+/, '');
        if (c.startsWith('00')) c = c.slice(2);
        if (c.startsWith('0') && c.length === 10) c = '213' + c.slice(1);
        return c;
      };
      const guardianName = normName(sanitizeText(req.body?.guardianName, 120));
      const normPhone = normPh(sanitizeText(req.body?.phone, 40));
      if (!guardianName || !normPhone) {
        res.status(400).json({ error: 'يرجى إدخال اسم ولي الأمر ورقم الهاتف.' });
        return;
      }
      const matched = db.students.filter((s) => {
        const sGuard = normName(s.guardian || '');
        const sPh = normPh(s.phone || '');
        if (!sGuard || !sPh || sGuard !== guardianName) return false;
        if (sPh === normPhone) return true;
        const sTail = sPh.length >= 9 ? sPh.slice(-9) : sPh;
        const qTail = normPhone.length >= 9 ? normPhone.slice(-9) : normPhone;
        return sTail === qTail;
      });
      if (matched.length === 0) {
        res.status(401).json({ error: 'لم يتم العثور على طلاب مسجلين بهذا الاسم ورقم الهاتف.' });
        return;
      }
      const studentIdSet = new Set(matched.map((s) => s.id));
      const user: AuthUser = {
        role: 'parent',
        name: matched[0].guardian || guardianName,
        parentPhone: normPhone,
        studentIds: matched.map((s) => s.id),
      };
      const token = signToken(user);
      res.json({
        token,
        user,
        snapshot: {
          groups: db.groups.map((g) => ({
            id: g.id,
            name: g.name,
            teacher: g.teacher,
            hasPasscode: Boolean(g.passHash),
          })),
          students: matched,
          records: db.records.filter((r) => studentIdSet.has(r.studentId)),
          revisions: db.revisions.filter((r) => studentIdSet.has(r.studentId)),
          parentNotes: (db.parentNotes || []).filter((n) => studentIdSet.has(n.studentId)),
          syncLogs: [],
          serverTime: Date.now(),
        },
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';

    if (!password) {
      res.status(400).json({ error: 'يرجى إدخال كلمة المرور.' });
      return;
    }

    if (role === 'admin') {
      const envPass = (process.env.ADMIN_PASSCODE || '').trim();
      const valid = envPass
        ? verifyEnvPasscode(password, envPass)
        : verifyPassword(password, getAdminPassHash());

      if (!valid) {
        res.status(401).json({ error: 'كلمة مرور الإدارة غير صحيحة.' });
        return;
      }
      const user: AuthUser = { role: 'admin', name: 'الإدارة العامة' };
      const token = signToken(user);
      const offlineVerifier = createOfflineVerifier('admin', password, user);
      res.json({
        token,
        user,
        offlineVerifier,
        snapshot: buildScopedSnapshot(user),
      });
      return;
    }

    const grp = db.groups.find((g) => g.id === role);
    if (!grp) {
      res.status(404).json({ error: 'الفوج المحدد غير موجود.' });
      return;
    }
    const grpHash = getGroupPassHash(grp.id);
    if (!grpHash) {
      res.status(401).json({ error: 'لم يتم تعيين كلمة مرور لهذا الفوج من طرف الإدارة بعد.' });
      return;
    }
    if (!verifyPassword(password, grpHash)) {
      res.status(401).json({ error: 'كلمة مرور الفوج غير صحيحة.' });
      return;
    }

    const user: AuthUser = { role: 'group', groupId: grp.id, name: grp.name };
    const token = signToken(user);
    const offlineVerifier = createOfflineVerifier(grp.id, password, user);
    res.json({
      token,
      user,
      offlineVerifier,
      snapshot: buildScopedSnapshot(user),
    });
  });

  app.get('/api/data', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser as AuthUser;
    res.json({ snapshot: buildScopedSnapshot(user) });
  });

  app.post('/api/sync', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser as AuthUser;
    const ops = Array.isArray(req.body?.operations) ? (req.body.operations as SyncOperation[]) : [];
    const ackOpIds: string[] = [];
    const summaries: string[] = [];

    for (const op of ops.slice(0, 500)) {
      if (!op || typeof op.opId !== 'string' || !op.opId) continue;
      if (processedOpIdSet.has(op.opId)) {
        ackOpIds.push(op.opId);
        continue;
      }
      const result = applyOperation(op, user);
      if (result.ok) {
        ackOpIds.push(op.opId);
        db.processedOpIds.push(op.opId);
        processedOpIdSet.add(op.opId);
        if (result.summary) summaries.push(result.summary);
      }
    }

    if (db.processedOpIds.length > 10000) {
      db.processedOpIds = db.processedOpIds.slice(-10000);
      processedOpIdSet = new Set(db.processedOpIds);
    }

    if (summaries.length > 0) {
      db.syncLogs.push({
        id: `sync_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        actorName: user.name,
        role: user.role,
        syncedAt: Date.now(),
        count: summaries.length,
        summary: summaries.slice(0, 3).join(' · ') + (summaries.length > 3 ? ` (+${summaries.length - 3})` : ''),
      });
      if (db.syncLogs.length > 250) {
        db.syncLogs = db.syncLogs.slice(-250);
      }
    }

    if (ackOpIds.length > 0) {
      saveDatabase(db);
    }

    res.json({
      ackOpIds,
      snapshot: buildScopedSnapshot(user),
    });
  });

  app.post('/api/auth/change-admin-password', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const envPass = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPass) {
      res.status(400).json({ error: 'كلمة مرور الإدارة مضبوطة عبر متغيرات البيئة في الخادم.' });
      return;
    }
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';
    if (newPassword.length < 4 || newPassword.length > 100) {
      res.status(400).json({ error: 'يرجى إدخال كلمة مرور لا تقل عن 4 أحرف.' });
      return;
    }
    const newAdminHash = hashPassword(newPassword);
    db.adminPassHash = newAdminHash;
    passwordStore.adminPassHash = newAdminHash;
    saveDatabase(db);
    savePasswordsToPostgres();
    const user = req.authUser as AuthUser;
    const offlineVerifier = createOfflineVerifier('admin', newPassword, user);
    res.json({ ok: true, offlineVerifier });
  });

  app.post('/api/import', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const imported = req.body?.data as Record<string, unknown> | undefined;
    if (!imported || !Array.isArray(imported.groups) || !Array.isArray(imported.students)) {
      res.status(400).json({ error: 'صيغة ملف النسخة الاحتياطية غير صالحة.' });
      return;
    }

    const nextGroups: StoredGroup[] = [];
    for (const g of imported.groups) {
      if (!g || typeof g !== 'object') continue;
      const obj = g as Record<string, unknown>;
      const id = sanitizeText(obj.id, 80);
      const name = sanitizeText(obj.name, 120);
      if (!id || !name) continue;
      const existingHash = getGroupPassHash(id);
      const rawPass = typeof obj.pass === 'string' ? obj.pass.trim() : '';
      let finalHash = existingHash;
      if (rawPass.length >= 4) {
        finalHash = hashPassword(rawPass);
        passwordStore.groupPassHashes[id] = finalHash;
      }
      nextGroups.push({
        id,
        name,
        teacher: sanitizeText(obj.teacher, 120),
        passHash: finalHash,
      });
    }

    if (nextGroups.length === 0) {
      res.status(400).json({ error: 'يجب أن يحتوي الملف على فوج واحد على الأقل.' });
      return;
    }

    const nextStudents: Student[] = [];
    for (const s of imported.students) {
      if (!s || typeof s !== 'object') continue;
      const obj = s as Record<string, unknown>;
      const id = sanitizeText(obj.id, 80);
      const name = sanitizeText(obj.name, 120);
      const groupId = sanitizeText(obj.groupId, 80);
      if (!id || !name || !nextGroups.some((g) => g.id === groupId)) continue;
      const dob = sanitizeText(obj.dob, 20);
      nextStudents.push({
        id,
        name,
        groupId,
        dob: /^\d{4}-\d{2}-\d{2}$/.test(dob) ? dob : '',
        age: typeof obj.age === 'number' && Number.isFinite(obj.age) ? Math.floor(obj.age) : '',
        guardian: sanitizeText(obj.guardian, 120),
        phone: sanitizeText(obj.phone, 30),
        address: sanitizeText(obj.address, 150),
        notes: sanitizeText(obj.notes, 300),
        photo: sanitizePhoto(obj.photo),
        updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
      });
    }

    const rawRecords = Array.isArray(imported.records) ? imported.records : [];
    const nextRecords: DailyRecord[] = [];
    for (const r of rawRecords) {
      if (!r || typeof r !== 'object') continue;
      const obj = r as Record<string, unknown>;
      const studentId = sanitizeText(obj.studentId, 80);
      const date = sanitizeText(obj.date, 20);
      const groupId = sanitizeText(obj.groupId, 80);
      if (!studentId || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !groupId) continue;
      const att = sanitizeText(obj.attendance, 30);
      const beh = sanitizeText(obj.behavior, 30);
      nextRecords.push({
        id: `${studentId}_${date}`,
        date,
        studentId,
        groupId,
        attendance: (['حاضر', 'غائب', 'متأخر', 'غياب غير مبرر', 'غياب مبرر'].includes(att) ? att : 'حاضر') as DailyRecord['attendance'],
        behavior: (['ممتاز', 'جيد جداً', 'جيد', 'متوسط', 'يحتاج متابعة'].includes(beh) ? beh : 'ممتاز') as DailyRecord['behavior'],
        notes: sanitizeText(obj.notes, 300),
        hifzList: sanitizeHifzList(obj.hifzList),
        updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
        updatedBy: sanitizeText(obj.updatedBy, 80) || 'استيراد نسخة',
      });
    }

    const rawRevisions = Array.isArray(imported.revisions) ? imported.revisions : [];
    const nextRevisions: RevisionRecord[] = [];
    for (const r of rawRevisions) {
      if (!r || typeof r !== 'object') continue;
      const obj = r as Record<string, unknown>;
      const studentId = sanitizeText(obj.studentId, 80);
      const date = sanitizeText(obj.date, 20);
      const groupId = sanitizeText(obj.groupId, 80);
      if (!studentId || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !groupId) continue;
      nextRevisions.push({
        id: `${studentId}_${date}`,
        date,
        studentId,
        groupId,
        entries: sanitizeRevisionList(obj.entries),
        notes: sanitizeText(obj.notes, 300),
        updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
        updatedBy: sanitizeText(obj.updatedBy, 80) || 'استيراد نسخة',
      });
    }

    const rawNotes = Array.isArray(imported.parentNotes) ? imported.parentNotes : [];
    const nextParentNotes: ParentNote[] = [];
    for (const n of rawNotes) {
      if (!n || typeof n !== 'object') continue;
      const obj = n as Record<string, unknown>;
      const id = sanitizeText(obj.id, 80);
      const studentId = sanitizeText(obj.studentId, 80);
      const groupId = sanitizeText(obj.groupId, 80);
      const message = sanitizeText(obj.message, 600);
      if (!id || !studentId || !groupId || !message) continue;
      nextParentNotes.push({
        id,
        studentId,
        groupId,
        message,
        senderName: sanitizeText(obj.senderName, 80) || 'الإدارة العامة',
        createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : Date.now(),
      });
    }

    db.groups = nextGroups;
    db.students = nextStudents;
    db.records = nextRecords;
    db.revisions = nextRevisions;
    db.parentNotes = nextParentNotes;
    saveDatabase(db);

    const user = req.authUser as AuthUser;
    res.json({ snapshot: buildScopedSnapshot(user) });
  });

  app.get('/api/admin/download-source', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    try {
      const rootDir = process.cwd();
      const entries: Array<{ name: string; data: Buffer }> = [];

      const topLevelFiles = [
        'package.json',
        'tsconfig.json',
        'vite.config.ts',
        'index.html',
        'metadata.json',
        '.env.example',
        'server.ts',
      ];

      for (const fileName of topLevelFiles) {
        const fullPath = path.join(rootDir, fileName);
        if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
          entries.push({ name: fileName, data: fs.readFileSync(fullPath) });
        }
      }

      const walkDir = (dirRel: string) => {
        const absDir = path.join(rootDir, dirRel);
        if (!fs.existsSync(absDir)) return;
        const items = fs.readdirSync(absDir, { withFileTypes: true });
        for (const item of items) {
          if (item.name.startsWith('.DS_Store')) continue;
          const relPath = path.posix.join(dirRel.replace(/\\/g, '/'), item.name);
          const absPath = path.join(absDir, item.name);
          if (item.isDirectory()) {
            walkDir(relPath);
          } else if (item.isFile()) {
            entries.push({ name: relPath, data: fs.readFileSync(absPath) });
          }
        }
      };

      walkDir('src');
      walkDir('public');

      const readmeContent = [
        '# منظومة متابعة تحفيظ القرآن الكريم - مسجد بلال بن رباح',
        '',
        '## متطلبات التشغيل على الحاسوب:',
        '- Node.js 20+',
        '',
        '## خطوات التشغيل:',
        '1. npm install',
        '2. npm run dev   (للتشغيل المباشر على http://localhost:3000)',
        '',
        '## أو لبناء نسخة الإنتاج وتشغيلها:',
        '1. npm install',
        '2. npm run build',
        '3. npm start',
        '',
      ].join('\n');
      entries.push({ name: 'README.md', data: Buffer.from(readmeContent, 'utf8') });

      const zipBuf = createZipBuffer(entries);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="mosque-bilal-source-code.zip"');
      res.setHeader('Content-Length', String(zipBuf.length));
      res.send(zipBuf);
    } catch {
      res.status(500).json({ error: 'تعذر تجهيز ملف الكود المصدري.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    const assetsPath = path.join(distPath, 'assets');
    app.use('/assets', express.static(assetsPath, { maxAge: '1y', immutable: true }));
    app.use(
      express.static(distPath, {
        maxAge: '1h',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html') || filePath.endsWith('sw.js')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
