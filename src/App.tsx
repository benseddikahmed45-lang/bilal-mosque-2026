import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookMarked,
  BookOpen,
  BookText,
  Building2,
  LogOut,
  Menu,
  MessageSquarePlus,
  QrCode,
  RefreshCw,
  Send,
  UserCheck,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  AppSnapshot,
  AuthUser,
  DailyRecord,
  GroupInfo,
  ParentNote,
  RevisionRecord,
  Student,
  SyncOperation,
  SyncOperationType,
} from './types.ts';
import {
  applyOperationsLocally,
  computeConsecutiveAbsenceAlerts,
  createDefaultSeedSnapshot,
  createOfflineVerifier,
  isGuardianMatch,
  loadLocalState,
  saveLocalState,
  verifyOfflinePassword,
  type DailyDraft,
  type LocalStoreState,
  type RevisionDraft,
} from './lib/offlineStore.ts';
import { LoginView } from './components/LoginView.tsx';
import { AttendanceView } from './components/AttendanceView.tsx';
import { DailyEvaluationView } from './components/DailyEvaluationView.tsx';
import { ParentPortalView } from './components/ParentPortalView.tsx';
import { RevisionView } from './components/RevisionView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { StudentsView } from './components/StudentsView.tsx';
import { GroupsSettingsView } from './components/GroupsSettingsView.tsx';
import { SystemQrView } from './components/SystemQrView.tsx';
import { MutunView } from './components/MutunView.tsx';
import { StudentProfileModal } from './components/StudentProfileModal.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';

type TabKey = 'daily' | 'attendance' | 'revision' | 'reports' | 'mutun' | 'students' | 'groups' | 'qr';

const SESSION_STORAGE_KEY = 'bilal_mosque_session_v1';
const PARENT_SNAP_STORAGE_KEY = 'bilal_mosque_parent_snap_v1';

function loadSavedParentSnapshot(): AppSnapshot | null {
  try {
    const raw = window.sessionStorage.getItem(PARENT_SNAP_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AppSnapshot;
  } catch {
    return null;
  }
}

function saveSavedParentSnapshot(snap: AppSnapshot | null): void {
  try {
    if (snap) {
      window.sessionStorage.setItem(PARENT_SNAP_STORAGE_KEY, JSON.stringify(snap));
    } else {
      window.sessionStorage.removeItem(PARENT_SNAP_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
}

function loadSavedSession(): { user: AuthUser | null; token: string } {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return { user: null, token: '' };
    const parsed = JSON.parse(raw) as { user?: AuthUser; token?: string };
    if (!parsed?.user || typeof parsed.user.role !== 'string') {
      return { user: null, token: '' };
    }
    return {
      user: parsed.user,
      token: typeof parsed.token === 'string' ? parsed.token : '',
    };
  } catch {
    return { user: null, token: '' };
  }
}

function saveSavedSession(user: AuthUser, token: string): void {
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ user, token }));
  } catch {
    // Ignore storage quota errors
  }
}

function clearSavedSession(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

function isJsonResponse(res: Response): boolean {
  const ct = res.headers.get('content-type') || '';
  return ct.toLowerCase().includes('application/json');
}

function getMaxSnapshotUpdatedAt(snap: AppSnapshot): number {
  let maxTs = 0;
  for (const s of snap.students || []) if (s.updatedAt > maxTs) maxTs = s.updatedAt;
  for (const r of snap.records || []) if (r.updatedAt > maxTs) maxTs = r.updatedAt;
  for (const r of snap.revisions || []) if (r.updatedAt > maxTs) maxTs = r.updatedAt;
  for (const n of snap.parentNotes || []) if (n.createdAt > maxTs) maxTs = n.createdAt;
  return maxTs;
}

function isSeedOnlySnapshot(snap: AppSnapshot): boolean {
  const groups = snap.groups || [];
  const students = snap.students || [];
  const records = snap.records || [];
  const revisions = snap.revisions || [];
  if (records.length > 0 || revisions.length > 0) return false;
  if (groups.length !== 2 || groups[0]?.id !== 'g1' || groups[1]?.id !== 'g2') return false;
  return students.every((s) => s.id === 's1' || s.id === 's2' || s.id === 's3');
}

function canUserSyncOp(op: SyncOperation, user: AuthUser | null): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (!op.actorRoleKey) {
    const pGroup = typeof op.payload?.groupId === 'string' ? op.payload.groupId : '';
    return !pGroup || pGroup === user.groupId;
  }
  return op.actorRoleKey === user.groupId;
}

export default function App() {
  const [localState, setLocalState] = useState<LocalStoreState>(() => loadLocalState());
  const localStateRef = useRef<LocalStoreState>(localState);
  localStateRef.current = localState;

  const initialSession = useRef(loadSavedSession());
  const tokenRef = useRef<string>(initialSession.current.token);
  const syncingRef = useRef<boolean>(false);

  const [currentUser, setCurrentUser] = useState<AuthUser | null>(initialSession.current.user);
  const currentUserRef = useRef<AuthUser | null>(currentUser);
  currentUserRef.current = currentUser;
  const [parentSnapshot, setParentSnapshot] = useState<AppSnapshot | null>(() =>
    loadSavedParentSnapshot()
  );
  const [activeTab, setActiveTab] = useState<TabKey>('daily');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [serverAvailable, setServerAvailable] = useState<boolean>(true);
  const serverAvailableRef = useRef<boolean>(true);
  serverAvailableRef.current = serverAvailable;
  const isStaticHostRef = useRef<boolean>(false);
  const serverNeedsAdminInitRef = useRef<boolean>(false);
  const hasFetchedFromCloudRef = useRef<boolean>(false);
  const [adminConfigured, setAdminConfigured] = useState<boolean>(true);
  const [publicGroups, setPublicGroups] = useState<GroupInfo[]>(
    () => loadLocalState().snapshot.groups
  );
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [needsReauthToSync, setNeedsReauthToSync] = useState(false);
  const [reauthPassword, setReauthPassword] = useState('');

  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [noteModalStudent, setNoteModalStudent] = useState<Student | null>(null);
  const [noteMessage, setNoteMessage] = useState('');
  const [noteSentFeedback, setNoteSentFeedback] = useState('');
  const [absenceAlertsOpen, setAbsenceAlertsOpen] = useState(false);
  const [showParentWelcome, setShowParentWelcome] = useState(false);

  const updateLocalState = useCallback(
    (updater: (prev: LocalStoreState) => LocalStoreState) => {
      setLocalState((prev) => {
        const next = updater(prev);
        localStateRef.current = next;
        saveLocalState(next);
        return next;
      });
    },
    []
  );

  // Guarantee state is flushed synchronously when exiting/hiding the app
  useEffect(() => {
    const flushOnExit = () => {
      saveLocalState(localStateRef.current);
    };
    window.addEventListener('beforeunload', flushOnExit);
    window.addEventListener('pagehide', flushOnExit);
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') flushOnExit();
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('beforeunload', flushOnExit);
      window.removeEventListener('pagehide', flushOnExit);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, []);

  const fetchAuthStatus = useCallback(async () => {
    const activateStandaloneMode = (isConfirmedStatic: boolean) => {
      if (isConfirmedStatic) {
        isStaticHostRef.current = true;
        setServerAvailable(false);
        serverAvailableRef.current = false;
      }
      const hasLocalAdmin = Boolean(localStateRef.current.offlineVerifiers['admin']);
      if (hasLocalAdmin || !isConfirmedStatic) {
        setAdminConfigured(hasLocalAdmin || true);
      } else {
        setAdminConfigured(false);
      }
      if (localStateRef.current.snapshot.groups.length === 0) {
        const seed = createDefaultSeedSnapshot();
        setPublicGroups(seed.groups);
        updateLocalState((prev) =>
          prev.snapshot.groups.length === 0 ? { ...prev, snapshot: seed } : prev
        );
      }
    };

    if (!navigator.onLine) {
      return;
    }
    try {
      const res = await fetch('/api/auth/status');
      if (res.status === 404 || (res.ok && !isJsonResponse(res))) {
        activateStandaloneMode(true);
        return;
      }
      if (!res.ok || !isJsonResponse(res)) {
        // Temporary 502/503 (e.g. Render cold start) — keep server mode active
        return;
      }
      const data = (await res.json()) as {
        adminConfigured: boolean;
        groups: GroupInfo[];
      };
      isStaticHostRef.current = false;
      hasFetchedFromCloudRef.current = true;
      setServerAvailable(true);
      serverAvailableRef.current = true;
      serverNeedsAdminInitRef.current = !data.adminConfigured;

      const hasLocalAdmin = Boolean(localStateRef.current.offlineVerifiers['admin']);
      if (!data.adminConfigured && hasLocalAdmin) {
        // Server restarted (ephemeral disk) but this device already has a valid admin verifier.
        // Keep adminConfigured=true so user is not forced to reset password; auto-recover on login/sync.
        setAdminConfigured(true);
      } else {
        setAdminConfigured(Boolean(data.adminConfigured));
      }

      if (Array.isArray(data.groups)) {
        const localSnap = localStateRef.current.snapshot;
        const serverIsDefaultOnly =
          !data.adminConfigured &&
          data.groups.length === 2 &&
          data.groups[0]?.id === 'g1' &&
          data.groups[1]?.id === 'g2';
        if (
          serverIsDefaultOnly &&
          localSnap.groups.length > 0 &&
          !isSeedOnlySnapshot(localSnap)
        ) {
          setPublicGroups(localSnap.groups);
        } else {
          setPublicGroups(data.groups);
          updateLocalState((prev) => {
            if (prev.snapshot.groups.length === 0) {
              return {
                ...prev,
                snapshot: { ...prev.snapshot, groups: data.groups },
              };
            }
            return prev;
          });
        }
      }
    } catch {
      // Network error / offline — do NOT mark as static host
    }
  }, [updateLocalState]);

  useEffect(() => {
    fetchAuthStatus();
  }, [fetchAuthStatus]);

  const syncWithServer = useCallback(async () => {
    if (!navigator.onLine || syncingRef.current || isStaticHostRef.current) return;
    if (!serverAvailableRef.current) {
      await fetchAuthStatus();
      if (isStaticHostRef.current) return;
    }
    const activeUser = currentUserRef.current;
    const token = tokenRef.current;
    const allPending = localStateRef.current.pendingQueue;
    const eligibleQueue = allPending.filter((op) => canUserSyncOp(op, activeUser));

    if (!token) {
      if (activeUser && activeUser.role !== 'parent' && eligibleQueue.length > 0) {
        setNeedsReauthToSync(true);
      }
      return;
    }

    syncingRef.current = true;
    setIsSyncing(true);
    setSyncError('');

    try {
      if (eligibleQueue.length > 0) {
        // Send operations in small chunks (max 5 ops or ~800KB per request) to avoid payload limits on mobile/offline sync
        const chunks: SyncOperation[][] = [];
        let currentChunk: SyncOperation[] = [];
        let currentBytes = 0;

        for (const op of eligibleQueue) {
          const opSize = JSON.stringify(op).length;
          if (
            currentChunk.length > 0 &&
            (currentChunk.length >= 5 || currentBytes + opSize > 800_000)
          ) {
            chunks.push(currentChunk);
            currentChunk = [];
            currentBytes = 0;
          }
          currentChunk.push(op);
          currentBytes += opSize;
        }
        if (currentChunk.length > 0) {
          chunks.push(currentChunk);
        }

        for (const chunk of chunks) {
          const res = await fetch('/api/sync', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ operations: chunk }),
          });

          if (res.status === 401) {
            tokenRef.current = '';
            setNeedsReauthToSync(true);
            return;
          }
          if (!res.ok) {
            throw new Error('Sync failed');
          }

          const data = (await res.json()) as {
            ackOpIds: string[];
            snapshot: LocalStoreState['snapshot'];
          };
          const ackSet = new Set(data.ackOpIds || []);
          updateLocalState((prev) => {
            const remaining = prev.pendingQueue.filter((op) => !ackSet.has(op.opId));
            const mergedSnapshot = applyOperationsLocally(data.snapshot, remaining);
            return {
              ...prev,
              snapshot: mergedSnapshot,
              pendingQueue: remaining,
              lastSyncedAt: Date.now(),
            };
          });
          setPublicGroups(data.snapshot.groups);
        }
        setNeedsReauthToSync(false);
      } else {
        const res = await fetch('/api/data', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          tokenRef.current = '';
          setNeedsReauthToSync(true);
          return;
        }
        if (res.ok) {
          hasFetchedFromCloudRef.current = true;
          const data = (await res.json()) as { snapshot: LocalStoreState['snapshot'] };
          const localSnap = localStateRef.current.snapshot;
          if (
            activeUser?.role === 'admin' &&
            hasFetchedFromCloudRef.current &&
            isSeedOnlySnapshot(data.snapshot) &&
            localSnap.groups.length > 0 &&
            !isSeedOnlySnapshot(localSnap) &&
            getMaxSnapshotUpdatedAt(localSnap) > 0
          ) {
            // Protect real local data from being overwritten by an empty/reset server seed
            await fetch('/api/import', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({ data: localSnap }),
            }).catch(() => {});
          } else {
            updateLocalState((prev) => {
              const mergedSnapshot = applyOperationsLocally(
                data.snapshot,
                prev.pendingQueue
              );
              return {
                ...prev,
                snapshot: mergedSnapshot,
                lastSyncedAt: Date.now(),
              };
            });
            setPublicGroups(data.snapshot.groups);
          }
        }
      }
    } catch {
      setSyncError('تعذر الاتصال بالإدارة، التعديلات محفوظة محلياً.');
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
    }
  }, [fetchAuthStatus, updateLocalState]);

  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      await fetchAuthStatus();
      await syncWithServer();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    const handleVisibilityRefresh = () => {
      if (document.visibilityState === 'visible' && navigator.onLine && tokenRef.current) {
        syncWithServer();
      }
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityRefresh);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityRefresh);
    };
  }, [fetchAuthStatus, syncWithServer]);

  // Periodic background sync when signed in and online
  useEffect(() => {
    if (!currentUser || !isOnline) return;
    const interval = window.setInterval(() => {
      syncWithServer();
    }, 15000);
    return () => window.clearInterval(interval);
  }, [currentUser, isOnline, syncWithServer]);

  // Pull latest synced teacher additions immediately when opening Reports
  useEffect(() => {
    if (currentUser && activeTab === 'reports' && isOnline && tokenRef.current) {
      syncWithServer();
    }
  }, [currentUser, activeTab, isOnline, syncWithServer]);

  const handleSetupAdmin = async (password: string) => {
    setAuthLoading(true);
    setAuthError('');
    try {
      if (navigator.onLine && serverAvailableRef.current) {
        try {
          const res = await fetch('/api/auth/setup-admin', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password }),
          });
          if (isJsonResponse(res)) {
            const data = await res.json();
            if (!res.ok) {
              setAuthError(data.error || 'تعذر حفظ كلمة المرور.');
              return;
            }
            tokenRef.current = data.token;
            saveSavedSession(data.user, data.token);
            setAdminConfigured(true);
            setCurrentUser(data.user);
            setActiveTab('daily');
            updateLocalState((prev) => ({
              ...prev,
              snapshot: applyOperationsLocally(data.snapshot, prev.pendingQueue),
              offlineVerifiers: {
                ...prev.offlineVerifiers,
                [data.offlineVerifier.roleKey]: data.offlineVerifier,
              },
              lastSyncedAt: Date.now(),
            }));
            setPublicGroups(data.snapshot.groups);
            return;
          }
        } catch {
          // Fall back to standalone local setup if server is absent (e.g. Netlify static hosting)
        }
      }

      setServerAvailable(false);
      serverAvailableRef.current = false;
      const user: AuthUser = { role: 'admin', name: 'الإدارة العامة' };
      const verifier = await createOfflineVerifier('admin', password, user);
      const seed = createDefaultSeedSnapshot();
      const baseSnap =
        localStateRef.current.snapshot.groups.length > 0
          ? localStateRef.current.snapshot
          : seed;
      const nextSnap = applyOperationsLocally(baseSnap, localStateRef.current.pendingQueue);
      tokenRef.current = '';
      currentUserRef.current = user;
      saveSavedSession(user, '');
      setAdminConfigured(true);
      setCurrentUser(user);
      setActiveTab('daily');
      updateLocalState((prev) => ({
        ...prev,
        snapshot: nextSnap,
        offlineVerifiers: {
          ...prev.offlineVerifiers,
          admin: verifier,
        },
        lastSyncedAt: Date.now(),
      }));
      setPublicGroups(nextSnap.groups);
    } catch {
      setAuthError('تعذر حفظ كلمة المرور محلياً.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogin = async (role: string, password: string) => {
    setAuthLoading(true);
    setAuthError('');

    if (navigator.onLine && !isStaticHostRef.current) {
      try {
        if (serverNeedsAdminInitRef.current && role === 'admin') {
          const cachedAdmin = localStateRef.current.offlineVerifiers['admin'];
          if (cachedAdmin && (await verifyOfflinePassword(password, cachedAdmin))) {
            const setupRes = await fetch('/api/auth/setup-admin', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ password }),
            });
            if (setupRes.ok && isJsonResponse(setupRes)) {
              const setupData = await setupRes.json();
              serverNeedsAdminInitRef.current = false;
              tokenRef.current = setupData.token;
              currentUserRef.current = setupData.user;
              saveSavedSession(setupData.user, setupData.token);
              setCurrentUser(setupData.user);
              setActiveTab('daily');
              setNeedsReauthToSync(false);
              if (localStateRef.current.snapshot.students.length > 0) {
                await fetch('/api/import', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${setupData.token}`,
                  },
                  body: JSON.stringify({ data: localStateRef.current.snapshot }),
                }).catch(() => {});
              }
              setAuthLoading(false);
              if (localStateRef.current.pendingQueue.length > 0) {
                setTimeout(() => syncWithServer(), 50);
              }
              return;
            }
          }
        }

        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role, password }),
        });
        if (res.status === 404 || (res.ok && !isJsonResponse(res))) {
          isStaticHostRef.current = true;
          setServerAvailable(false);
          serverAvailableRef.current = false;
        } else if (isJsonResponse(res)) {
          const data = await res.json();
          if (!res.ok) {
            const localVerifier = localStateRef.current.offlineVerifiers[role];
            const serverHasNoGroupPass =
              role !== 'admin' &&
              typeof data.error === 'string' &&
              data.error.includes('لم يتم تعيين كلمة مرور لهذا الفوج');
            if (
              serverHasNoGroupPass &&
              localVerifier &&
              (await verifyOfflinePassword(password, localVerifier))
            ) {
              // Server restarted without persistent DB; fall back to local verified group session
            } else {
              setAuthError(data.error || 'بيانات الدخول غير صحيحة.');
              setAuthLoading(false);
              return;
            }
          } else {
          isStaticHostRef.current = false;
          hasFetchedFromCloudRef.current = true;
          setServerAvailable(true);
          serverAvailableRef.current = true;
          tokenRef.current = data.token;
          currentUserRef.current = data.user;
          saveSavedSession(data.user, data.token);
          setCurrentUser(data.user);
          setActiveTab('daily');
          setNeedsReauthToSync(false);
          const localSnap = localStateRef.current.snapshot;
          if (
            data.user?.role === 'admin' &&
            hasFetchedFromCloudRef.current &&
            isSeedOnlySnapshot(data.snapshot) &&
            localSnap.groups.length > 0 &&
            !isSeedOnlySnapshot(localSnap) &&
            getMaxSnapshotUpdatedAt(localSnap) > 0
          ) {
            await fetch('/api/import', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${data.token}`,
              },
              body: JSON.stringify({ data: localSnap }),
            }).catch(() => {});
            updateLocalState((prev) => ({
              ...prev,
              offlineVerifiers: {
                ...prev.offlineVerifiers,
                [data.offlineVerifier.roleKey]: data.offlineVerifier,
              },
              lastSyncedAt: Date.now(),
            }));
            setPublicGroups(localSnap.groups);
          } else {
            updateLocalState((prev) => ({
              ...prev,
              snapshot: applyOperationsLocally(data.snapshot, prev.pendingQueue),
              offlineVerifiers: {
                ...prev.offlineVerifiers,
                [data.offlineVerifier.roleKey]: data.offlineVerifier,
              },
              lastSyncedAt: Date.now(),
            }));
            setPublicGroups(data.snapshot.groups);
          }
          setAuthLoading(false);
          const hasEligible = localStateRef.current.pendingQueue.some((op) =>
            canUserSyncOp(op, data.user)
          );
          if (hasEligible) {
            setTimeout(() => syncWithServer(), 50);
          }
          return;
          }
        }
      } catch {
        // Network error / server unreachable — fall through to offline verification
      }
    }

    const verifier = localStateRef.current.offlineVerifiers[role];
    const ok = await verifyOfflinePassword(password, verifier);
    if (ok && verifier) {
      tokenRef.current = '';
      currentUserRef.current = verifier.user;
      saveSavedSession(verifier.user, '');
      setCurrentUser(verifier.user);
      setActiveTab('daily');
      setAuthError('');
      if (!isStaticHostRef.current && navigator.onLine && localStateRef.current.pendingQueue.length > 0) {
        setNeedsReauthToSync(true);
      }
    } else if (verifier) {
      setAuthError('كلمة المرور غير صحيحة.');
    } else if (!serverAvailableRef.current) {
      if (role === 'admin') {
        setAdminConfigured(false);
        setAuthError('لم يتم إعداد كلمة مرور الإدارة على هذا المتصفح بعد، يرجى إنشاؤها أدناه.');
      } else {
        setAuthError('لم يتم تعيين كلمة مرور لهذا الفوج على هذا الجهاز بعد.');
      }
    } else {
      setAuthError(
        'أنت غير متصل بالإنترنت، يرجى تسجيل الدخول مرة واحدة أثناء الاتصال لتفعيل العمل دون اتصال.'
      );
    }
    setAuthLoading(false);
  };

  const handleParentLogin = async (guardianName: string, phone: string) => {
    setAuthLoading(true);
    setAuthError('');

    if (navigator.onLine && !isStaticHostRef.current) {
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role: 'parent', guardianName, phone }),
        });
        if (res.status === 404 || (res.ok && !isJsonResponse(res))) {
          isStaticHostRef.current = true;
          setServerAvailable(false);
          serverAvailableRef.current = false;
        } else if (isJsonResponse(res)) {
          const data = await res.json();
          if (res.ok) {
            tokenRef.current = data.token;
            currentUserRef.current = data.user;
            saveSavedSession(data.user, data.token);
            setParentSnapshot(data.snapshot);
            saveSavedParentSnapshot(data.snapshot);
            setShowParentWelcome(true);
            setCurrentUser(data.user);
            setNeedsReauthToSync(false);
            setAuthLoading(false);
            return;
          }
          // If server didn't find them, check local snapshot too in case student was just added locally
        }
      } catch {
        // Network error / offline — fall through to local snapshot match
      }
    }

    const matched = localStateRef.current.snapshot.students.filter((s) =>
      isGuardianMatch(s, guardianName, phone)
    );
    if (matched.length === 0) {
      setAuthError('لم يتم العثور على طلاب مسجلين بهذا الاسم ورقم الهاتف.');
      setAuthLoading(false);
      return;
    }

    const parentUser: AuthUser = {
      role: 'parent',
      name: matched[0].guardian || guardianName,
      parentPhone: phone,
      studentIds: matched.map((s) => s.id),
    };
    tokenRef.current = '';
    currentUserRef.current = parentUser;
    saveSavedSession(parentUser, '');
    setParentSnapshot(null);
    saveSavedParentSnapshot(null);
    setShowParentWelcome(true);
    setCurrentUser(parentUser);
    setAuthError('');
    setAuthLoading(false);
  };

  const handleReauthAndSync = async () => {
    if (!currentUser || !reauthPassword.trim()) return;
    const roleKey =
      currentUser.role === 'admin' ? 'admin' : currentUser.groupId || '';
    await handleLogin(roleKey, reauthPassword.trim());
    setReauthPassword('');
  };

  const handleLogout = () => {
    saveLocalState(localStateRef.current);
    clearSavedSession();
    setParentSnapshot(null);
    saveSavedParentSnapshot(null);
    tokenRef.current = '';
    setCurrentUser(null);
    setNeedsReauthToSync(false);
    setAuthError('');
    setMobileMenuOpen(false);
    fetchAuthStatus();
  };

  const enqueueOperation = useCallback(
    (type: SyncOperationType, payload: Record<string, unknown>) => {
      if (!currentUser) return;
      const op: SyncOperation = {
        opId: `op_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
        type,
        createdAt: Date.now(),
        actorName: currentUser.name,
        actorRoleKey:
          currentUser.role === 'admin' ? 'admin' : currentUser.groupId || '',
        payload,
      };
      updateLocalState((prev) => ({
        ...prev,
        snapshot: applyOperationsLocally(prev.snapshot, [op]),
        pendingQueue: !isStaticHostRef.current ? [...prev.pendingQueue, op] : prev.pendingQueue,
      }));
      if (!isStaticHostRef.current && navigator.onLine && tokenRef.current) {
        setTimeout(() => syncWithServer(), 80);
      }
    },
    [currentUser, syncWithServer, updateLocalState]
  );

  const handleUpdateDraft = useCallback(
    (key: string, draft: DailyDraft | null) => {
      updateLocalState((prev) => {
        const nextDrafts = { ...prev.dailyDrafts };
        if (draft) nextDrafts[key] = draft;
        else delete nextDrafts[key];
        return { ...prev, dailyDrafts: nextDrafts };
      });
    },
    [updateLocalState]
  );

  const handleSaveRecord = useCallback(
    (record: DailyRecord) => {
      enqueueOperation('UPSERT_RECORD', record as unknown as Record<string, unknown>);
    },
    [enqueueOperation]
  );

  const handleUpdateRevisionDraft = useCallback(
    (key: string, draft: RevisionDraft | null) => {
      updateLocalState((prev) => {
        const nextDrafts = { ...prev.revisionDrafts };
        if (draft) nextDrafts[key] = draft;
        else delete nextDrafts[key];
        return { ...prev, revisionDrafts: nextDrafts };
      });
    },
    [updateLocalState]
  );

  const handleSaveRevision = useCallback(
    (revision: RevisionRecord) => {
      enqueueOperation('UPSERT_REVISION', revision as unknown as Record<string, unknown>);
    },
    [enqueueOperation]
  );

  const handleSaveStudent = useCallback(
    (student: Student) => {
      if (!currentUser) return;
      if (currentUser.role === 'group') {
        const existing = localStateRef.current.snapshot.students.find(
          (s) => s.id === student.id
        );
        if (!existing || existing.groupId !== currentUser.groupId) return;
        enqueueOperation('UPSERT_STUDENT', {
          ...student,
          groupId: currentUser.groupId,
        } as unknown as Record<string, unknown>);
        return;
      }
      enqueueOperation('UPSERT_STUDENT', student as unknown as Record<string, unknown>);
    },
    [currentUser, enqueueOperation]
  );

  const handleDeleteStudent = useCallback(
    (studentId: string) => {
      if (currentUser?.role !== 'admin') return;
      enqueueOperation('DELETE_STUDENT', { id: studentId });
    },
    [currentUser, enqueueOperation]
  );

  const handleSaveGroup = useCallback(
    (group: {
      id: string;
      name: string;
      teacher: string;
      newPassword?: string;
      hasPasscode?: boolean;
    }) => {
      if (currentUser?.role !== 'admin') return;
      enqueueOperation('UPSERT_GROUP', group);
      if (group.newPassword && group.newPassword.trim()) {
        const user: AuthUser = { role: 'group', groupId: group.id, name: group.name };
        createOfflineVerifier(group.id, group.newPassword.trim(), user).then((verifier) => {
          updateLocalState((prev) => ({
            ...prev,
            offlineVerifiers: {
              ...prev.offlineVerifiers,
              [group.id]: verifier,
            },
          }));
        });
      }
    },
    [currentUser, enqueueOperation, updateLocalState]
  );

  const handleDeleteGroup = useCallback(
    (groupId: string) => {
      if (currentUser?.role !== 'admin') return;
      enqueueOperation('DELETE_GROUP', { id: groupId });
    },
    [currentUser, enqueueOperation]
  );

  const handleDeleteRecordsRange = useCallback(
    (fromDate: string, toDate: string, groupId: string) => {
      if (currentUser?.role !== 'admin') return;
      enqueueOperation('DELETE_RECORDS_RANGE', { fromDate, toDate, groupId });
    },
    [currentUser, enqueueOperation]
  );

  const handleSendParentNote = useCallback(
    (student: Student, message: string) => {
      if (!currentUser || !message.trim()) return;
      const note: ParentNote = {
        id: `pnote_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        studentId: student.id,
        groupId: student.groupId,
        message: message.trim(),
        senderName: currentUser.name,
        createdAt: Date.now(),
      };
      enqueueOperation('ADD_PARENT_NOTE', note as unknown as Record<string, unknown>);
      setNoteMessage('');
      setNoteSentFeedback('تم إرسال الملاحظة وستظهر لولي الأمر عند دخوله.');
      window.setTimeout(() => setNoteSentFeedback(''), 3000);
    },
    [currentUser, enqueueOperation]
  );

  const handleChangeAdminPassword = async (newPassword: string) => {
    if (!serverAvailableRef.current) {
      const trimmed = newPassword.trim();
      if (trimmed.length < 4) {
        return { ok: false, error: 'يرجى اختيار كلمة مرور لا تقل عن 4 أحرف.' };
      }
      const user: AuthUser = { role: 'admin', name: 'الإدارة العامة' };
      const verifier = await createOfflineVerifier('admin', trimmed, user);
      updateLocalState((prev) => ({
        ...prev,
        offlineVerifiers: {
          ...prev.offlineVerifiers,
          admin: verifier,
        },
      }));
      return { ok: true };
    }
    if (!tokenRef.current) {
      return { ok: false, error: 'يرجى تسجيل الدخول أثناء الاتصال بالإنترنت.' };
    }
    try {
      const res = await fetch('/api/auth/change-admin-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenRef.current}`,
        },
        body: JSON.stringify({ newPassword }),
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error || 'فشل التحديث.' };
      if (data.offlineVerifier) {
        updateLocalState((prev) => ({
          ...prev,
          offlineVerifiers: {
            ...prev.offlineVerifiers,
            [data.offlineVerifier.roleKey]: data.offlineVerifier,
          },
        }));
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'تعذر الاتصال بالخادم.' };
    }
  };

  const handleExportBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      groups: localState.snapshot.groups,
      students: localState.snapshot.students,
      records: localState.snapshot.records,
      revisions: localState.snapshot.revisions,
      parentNotes: localState.snapshot.parentNotes || [],
    };
    const dataStr =
      'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(payload, null, 2));
    const anchor = document.createElement('a');
    anchor.setAttribute('href', dataStr);
    anchor.setAttribute(
      'download',
      `نسخة_مسجد_بلال_${new Date().toISOString().split('T')[0]}.json`
    );
    anchor.click();
  };

  const handleImportBackup = async (data: unknown) => {
    if (!serverAvailableRef.current) {
      const parsed = data as Partial<LocalStoreState['snapshot']>;
      if (!parsed || !Array.isArray(parsed.groups) || !Array.isArray(parsed.students)) {
        return { ok: false, error: 'ملف النسخة الاحتياطية غير صالح.' };
      }
      const nextSnap: LocalStoreState['snapshot'] = {
        groups: parsed.groups,
        students: parsed.students,
        records: Array.isArray(parsed.records) ? parsed.records : [],
        revisions: Array.isArray(parsed.revisions) ? parsed.revisions : [],
        syncLogs: Array.isArray(parsed.syncLogs) ? parsed.syncLogs : [],
        parentNotes: Array.isArray(parsed.parentNotes) ? parsed.parentNotes : [],
        serverTime: Date.now(),
      };
      updateLocalState((prev) => ({
        ...prev,
        snapshot: nextSnap,
        lastSyncedAt: Date.now(),
      }));
      setPublicGroups(nextSnap.groups);
      return { ok: true };
    }
    if (!tokenRef.current || !navigator.onLine) {
      return { ok: false, error: 'يتطلب استيراد النسخة الاحتياطية الاتصال بالخادم.' };
    }
    try {
      const res = await fetch('/api/import', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenRef.current}`,
        },
        body: JSON.stringify({ data }),
      });
      const json = await res.json();
      if (!res.ok) return { ok: false, error: json.error || 'ملف غير صالح.' };
      updateLocalState((prev) => ({
        ...prev,
        snapshot: json.snapshot,
        lastSyncedAt: Date.now(),
      }));
      setPublicGroups(json.snapshot.groups);
      return { ok: true };
    } catch {
      return { ok: false, error: 'تعذر الاتصال بالخادم.' };
    }
  };

  const handleDownloadSourceCode = async () => {
    if (!tokenRef.current || !navigator.onLine) {
      return { ok: false, error: 'يتطلب تنزيل الكود المصدري الاتصال بالخادم.' };
    }
    try {
      const res = await fetch('/api/admin/download-source', {
        headers: { Authorization: `Bearer ${tokenRef.current}` },
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        return { ok: false, error: (json as { error?: string }).error || 'تعذر تنزيل الكود المصدري.' };
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `mosque-bilal-source-code_${new Date().toISOString().split('T')[0]}.zip`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      return { ok: true };
    } catch {
      return { ok: false, error: 'تعذر الاتصال بالخادم.' };
    }
  };

  const absenceAlerts = useMemo(() => {
    if (currentUser?.role !== 'admin') return [];
    return computeConsecutiveAbsenceAlerts(
      localState.snapshot.students,
      localState.snapshot.records,
      localState.snapshot.groups,
      3
    );
  }, [currentUser, localState.snapshot.students, localState.snapshot.records, localState.snapshot.groups]);

  if (!currentUser) {
    return (
      <LoginView
        adminConfigured={adminConfigured}
        groups={
          localState.snapshot.groups.length > 0 && !isSeedOnlySnapshot(localState.snapshot)
            ? localState.snapshot.groups
            : publicGroups.length > 0
            ? publicGroups
            : localState.snapshot.groups
        }
        isOnline={isOnline}
        serverAvailable={serverAvailable}
        pendingCount={localState.pendingQueue.length}
        cachedRoleKeys={Object.keys(localState.offlineVerifiers)}
        loading={authLoading}
        errorMsg={authError}
        onSetupAdmin={handleSetupAdmin}
        onLogin={handleLogin}
        onParentLogin={handleParentLogin}
      />
    );
  }

  if (currentUser.role === 'parent') {
    const viewSnap = parentSnapshot || localState.snapshot;
    const parentIdSet = new Set(currentUser.studentIds || []);
    const parentStudents = viewSnap.students.filter((s) =>
      parentIdSet.size > 0
        ? parentIdSet.has(s.id)
        : isGuardianMatch(s, currentUser.name, currentUser.parentPhone || '')
    );
    const matchedStudentIds = new Set(parentStudents.map((s) => s.id));
    return (
      <ParentPortalView
        currentUser={currentUser}
        groups={viewSnap.groups}
        students={parentStudents}
        records={viewSnap.records.filter((r) => matchedStudentIds.has(r.studentId))}
        revisions={viewSnap.revisions.filter((r) => matchedStudentIds.has(r.studentId))}
        parentNotes={(viewSnap.parentNotes || []).filter((n) =>
          matchedStudentIds.has(n.studentId)
        )}
        initialShowWelcome={showParentWelcome}
        onWelcomeDone={() => setShowParentWelcome(false)}
        onLogout={handleLogout}
      />
    );
  }

  const isAdmin = currentUser.role === 'admin';
  const scopedGroups = isAdmin
    ? localState.snapshot.groups
    : localState.snapshot.groups.filter((g) => g.id === currentUser.groupId);
  const scopedStudents = isAdmin
    ? localState.snapshot.students
    : localState.snapshot.students.filter((s) => s.groupId === currentUser.groupId);
  const scopedRecords = isAdmin
    ? localState.snapshot.records
    : localState.snapshot.records.filter((r) => r.groupId === currentUser.groupId);
  const scopedRevisions = isAdmin
    ? localState.snapshot.revisions
    : localState.snapshot.revisions.filter((r) => r.groupId === currentUser.groupId);

  const navItems: Array<{
    key: TabKey;
    label: string;
    icon: typeof BookOpen;
    adminOnly?: boolean;
  }> = [
    { key: 'daily', label: 'المتابعة اليومية', icon: BookOpen },
    { key: 'attendance', label: 'الحضور', icon: UserCheck },
    { key: 'revision', label: 'المراجعة', icon: BookMarked },
    {
      key: 'reports',
      label: isAdmin ? 'تقارير جميع الأفواج' : 'تقارير الفوج',
      icon: BarChart3,
    },
    { key: 'mutun', label: 'المتون العلمية', icon: BookText },
    { key: 'students', label: 'إدارة وتسجيل الطلاب', icon: Users, adminOnly: true },
    { key: 'groups', label: 'إدارة الأفواج والإعدادات', icon: Building2, adminOnly: true },
    { key: 'qr', label: 'بطاقة QR للمنظومة', icon: QrCode, adminOnly: true },
  ];

  const visibleNavItems = navItems.filter((item) => !item.adminOnly || isAdmin);
  const safeActiveTab: TabKey =
    !isAdmin && (activeTab === 'students' || activeTab === 'groups' || activeTab === 'qr')
      ? 'daily'
      : activeTab;

  const pendingCount = localState.pendingQueue.filter((op) =>
    canUserSyncOp(op, currentUser)
  ).length;

  const mobileQuickTabs = visibleNavItems.slice(0, 4);

  return (
    <div className="min-h-screen bg-[#f6f8f7] text-slate-900 flex flex-col">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 no-print">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 xl:flex-initial">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="فتح القائمة"
              className="lg:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <img
              src="/mosque-logo.jpg"
              alt="شعار مسجد بلال بن رباح"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg object-contain border border-slate-200 bg-white p-0.5 shrink-0"
            />
            <span className="font-mosque text-lg sm:text-2xl font-bold text-[#0b4f35] truncate">
              مسجد بلال بن رباح
            </span>
          </div>

          <nav className="hidden xl:flex items-center gap-5 text-sm font-semibold text-slate-600">
            {visibleNavItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  safeActiveTab === item.key
                    ? 'text-[#0b4f35] border-b-2 border-[#0b4f35]'
                    : 'hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <PWAInstallButton />

            <button
              type="button"
              onClick={() => syncWithServer()}
              disabled={!isOnline || isSyncing}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                pendingCount > 0
                  ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
              title={
                serverAvailable
                  ? 'إرسال واستقبال البيانات مع الإدارة'
                  : 'البيانات محفوظة محلياً على هذا الجهاز'
              }
            >
              {isSyncing ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#0b4f35] shrink-0" />
              ) : !serverAvailable || isOnline ? (
                <Wifi className="w-3.5 h-3.5 text-[#0b4f35] shrink-0" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              )}
              <span className="tabular-nums hidden sm:inline">
                {!serverAvailable
                  ? 'محفوظ محلياً'
                  : isSyncing
                  ? 'جاري المزامنة...'
                  : pendingCount > 0
                  ? `بانتظار الإرسال (${pendingCount})`
                  : isOnline
                  ? 'متزامن'
                  : 'دون اتصال'}
              </span>
              <span className="tabular-nums sm:hidden">
                {isSyncing
                  ? 'مزامنة...'
                  : pendingCount > 0
                  ? `إرسال (${pendingCount})`
                  : isOnline
                  ? 'متصل'
                  : 'دون نت'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 bg-[#0b4f35] hover:bg-[#0f6b48] text-white text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>خروج</span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1440px] w-full mx-auto flex-1 flex relative">
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 top-14 sm:top-16 bg-slate-900/40 z-30 lg:hidden no-print"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
        )}

        <aside
          className={`no-print bg-white border-l border-slate-200 w-64 shrink-0 p-4 flex-col justify-between overflow-y-auto pb-safe ${
            mobileMenuOpen
              ? 'fixed inset-y-0 right-0 top-14 sm:top-16 z-40 flex shadow-xl'
              : 'hidden lg:flex'
          }`}
        >
          <div className="space-y-6">
            <div className="px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-xs text-slate-500">الحساب الحالي</div>
              <div className="text-sm font-bold text-slate-900 mt-0.5 truncate">
                {currentUser.name}
              </div>
              <div className="text-xs text-slate-500 mt-1 tabular-nums">
                {localState.lastSyncedAt
                  ? `آخر مزامنة: ${new Date(localState.lastSyncedAt).toLocaleTimeString('ar-DZ', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}`
                  : 'محفوظ محلياً'}
              </div>
            </div>

            <div className="space-y-1">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = safeActiveTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.key);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#0b4f35] text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 text-xs text-slate-500 leading-relaxed">
            تُحفظ الإضافات تلقائياً عند الخروج وتُبعث للإدارة عند توفر الإنترنت.
          </div>
        </aside>

        <main className="flex-1 min-w-0 p-3 sm:p-6 lg:p-8 pb-24 lg:pb-8 space-y-5">
          {needsReauthToSync && isOnline && pendingCount > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
              <div className="text-sm text-amber-900">
                <span className="font-bold">اتصلت بالإنترنت الآن: </span>
                <span className="tabular-nums">
                  يوجد {pendingCount} تعديلات محفوظة من جلسة سابقة. أدخل كلمة المرور لإرسالها للإدارة.
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                <input
                  type="password"
                  value={reauthPassword}
                  onChange={(e) => setReauthPassword(e.target.value)}
                  placeholder="كلمة المرور..."
                  className="px-3 py-1.5 border border-amber-300 rounded-lg text-sm bg-white flex-1 min-w-0 sm:w-40 focus:outline-none focus:border-[#0b4f35]"
                />
                <button
                  type="button"
                  onClick={handleReauthAndSync}
                  className="px-4 py-1.5 bg-[#0b4f35] text-white font-bold rounded-lg text-sm cursor-pointer whitespace-nowrap shrink-0"
                >
                  إرسال الآن
                </button>
              </div>
            </div>
          )}

          {syncError && (
            <div className="bg-slate-100 border border-slate-200 rounded-lg px-4 py-2.5 text-xs font-semibold text-slate-700 no-print">
              {syncError}
            </div>
          )}

          {isAdmin && absenceAlerts.length > 0 && (
            <div className="bg-red-50 border border-red-200 rounded-xl overflow-hidden no-print">
              <button
                type="button"
                onClick={() => setAbsenceAlertsOpen((v) => !v)}
                className="w-full px-4 py-3 flex items-center justify-between gap-3 text-right hover:bg-red-100/50 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 text-red-900">
                  <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                  <span className="text-sm font-bold">
                    تنبيه الغياب المتكرر: {absenceAlerts.length} طلاب تغيّبوا 3 حصص متتالية فأكثر
                  </span>
                </div>
                <span className="text-xs font-bold text-red-700 shrink-0">
                  {absenceAlertsOpen ? 'إخفاء' : 'عرض القائمة'}
                </span>
              </button>
              {absenceAlertsOpen && (
                <div className="border-t border-red-200 bg-white divide-y divide-red-100">
                  {absenceAlerts.map((alert) => (
                    <div
                      key={alert.student.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                    >
                      <div>
                        <span className="font-bold text-slate-900">{alert.student.name}</span>
                        <span className="text-xs text-slate-500 mx-2">· {alert.groupName}</span>
                        <span className="inline-block px-2 py-0.5 rounded bg-red-100 text-red-800 text-xs font-bold">
                          {alert.streak} أيام متتالية (آخرها {alert.lastAbsentDate})
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {alert.student.phone && (
                          <a
                            href={`tel:${alert.student.phone}`}
                            dir="ltr"
                            className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            {alert.student.phone}
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setNoteModalStudent(alert.student);
                            setNoteMessage(
                              `السلام عليكم، نلفت انتباهكم إلى غياب ابنكم ${alert.student.name} لمدة ${alert.streak} حصص متتالية، نرجو التواصل مع الإدارة.`
                            );
                            setNoteSentFeedback('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0b4f35] text-white text-xs font-bold hover:bg-[#0f6b48] cursor-pointer"
                        >
                          <MessageSquarePlus className="w-3.5 h-3.5" />
                          <span>ملاحظة لولي الأمر</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {safeActiveTab === 'attendance' && (
            <AttendanceView
              currentUser={currentUser}
              groups={scopedGroups}
              students={scopedStudents}
              records={scopedRecords}
              onSaveRecord={handleSaveRecord}
            />
          )}

          {safeActiveTab === 'daily' && (
            <DailyEvaluationView
              currentUser={currentUser}
              groups={scopedGroups}
              students={scopedStudents}
              records={scopedRecords}
              revisions={scopedRevisions}
              dailyDrafts={localState.dailyDrafts}
              isOnline={isOnline}
              onUpdateDraft={handleUpdateDraft}
              onSaveRecord={handleSaveRecord}
              onSaveRevision={handleSaveRevision}
              onEditStudentProfile={(st) => {
                setEditingStudent(st);
                setProfileModalOpen(true);
              }}
            />
          )}

          {safeActiveTab === 'revision' && (
            <RevisionView
              currentUser={currentUser}
              groups={scopedGroups}
              students={scopedStudents}
              revisions={scopedRevisions}
              revisionDrafts={localState.revisionDrafts}
              isOnline={isOnline}
              onUpdateDraft={handleUpdateRevisionDraft}
              onSaveRevision={handleSaveRevision}
              onEditStudentProfile={(st) => {
                setEditingStudent(st);
                setProfileModalOpen(true);
              }}
            />
          )}

          {safeActiveTab === 'reports' && (
            <ReportsView
              currentUser={currentUser}
              groups={scopedGroups}
              students={scopedStudents}
              records={scopedRecords}
              revisions={scopedRevisions}
              syncLogs={isAdmin ? localState.snapshot.syncLogs : []}
              isOnline={isOnline}
              isSyncing={isSyncing}
              onRefreshSync={() => syncWithServer()}
              onDeleteRecordsRange={isAdmin ? handleDeleteRecordsRange : undefined}
              onEditStudentProfile={(st) => {
                setEditingStudent(st);
                setProfileModalOpen(true);
              }}
            />
          )}

          {safeActiveTab === 'mutun' && <MutunView />}

          {safeActiveTab === 'students' && isAdmin && (
            <StudentsView
              groups={scopedGroups}
              students={scopedStudents}
              onAddStudent={() => {
                setEditingStudent(null);
                setProfileModalOpen(true);
              }}
              onEditStudent={(st) => {
                setEditingStudent(st);
                setProfileModalOpen(true);
              }}
              onDeleteStudent={handleDeleteStudent}
              onSendParentNote={(st) => {
                setNoteModalStudent(st);
                setNoteMessage('');
                setNoteSentFeedback('');
              }}
            />
          )}

          {safeActiveTab === 'groups' && isAdmin && (
            <GroupsSettingsView
              groups={scopedGroups}
              students={scopedStudents}
              isOnline={isOnline}
              onSaveGroup={handleSaveGroup}
              onDeleteGroup={handleDeleteGroup}
              onChangeAdminPassword={handleChangeAdminPassword}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
              onDownloadSourceCode={handleDownloadSourceCode}
            />
          )}

          {safeActiveTab === 'qr' && isAdmin && <SystemQrView />}
        </main>
      </div>

      <nav
        aria-label="التنقل السريع للهاتف"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 pb-safe no-print"
      >
        <div
          className={`grid ${
            isAdmin ? 'grid-cols-5' : 'grid-cols-4'
          } max-w-[640px] mx-auto`}
        >
          {mobileQuickTabs.map((item) => {
            const Icon = item.icon;
            const active = safeActiveTab === item.key;
            const shortLabel =
              item.key === 'daily'
                ? 'المتابعة'
                : item.key === 'revision'
                ? 'المراجعة'
                : item.key === 'reports'
                ? 'التقارير'
                : 'المتون';
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setActiveTab(item.key);
                  setMobileMenuOpen(false);
                }}
                className={`flex flex-col items-center justify-center gap-1 py-2.5 px-1 text-[11px] font-bold transition-colors cursor-pointer ${
                  active ? 'text-[#0b4f35]' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate max-w-full">{shortLabel}</span>
              </button>
            );
          })}

          {isAdmin && (
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className={`flex flex-col items-center justify-center gap-1 py-2.5 px-1 text-[11px] font-bold transition-colors cursor-pointer ${
                safeActiveTab === 'students' ||
                safeActiveTab === 'groups' ||
                safeActiveTab === 'qr' ||
                mobileMenuOpen
                  ? 'text-[#0b4f35]'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Menu className="w-4 h-4 shrink-0" />
              <span>الإدارة</span>
            </button>
          )}
        </div>
      </nav>

      <StudentProfileModal
        isOpen={profileModalOpen && (isAdmin || editingStudent !== null)}
        student={editingStudent}
        groups={scopedGroups}
        currentUser={currentUser}
        onClose={() => {
          setProfileModalOpen(false);
          setEditingStudent(null);
        }}
        onSave={handleSaveStudent}
      />

      {noteModalStudent && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full overflow-hidden shadow-xl">
            <div className="bg-[#0b4f35] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquarePlus className="w-5 h-5" />
                <h3 className="text-base font-bold">
                  إرسال ملاحظة لولي أمر: {noteModalStudent.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setNoteModalStudent(null)}
                className="text-emerald-100 hover:text-white cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-500">
                الولي المسجل: <span className="font-bold text-slate-700">{noteModalStudent.guardian || '-'}</span>
                {noteModalStudent.phone ? ` (${noteModalStudent.phone})` : ''}
              </p>

              <textarea
                rows={4}
                value={noteMessage}
                onChange={(e) => setNoteMessage(e.target.value)}
                placeholder="اكتب ملاحظتك أو رسالتك الخاصة لولي الأمر لتظهر له مباشرة عند دخوله..."
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#0b4f35] focus:ring-2 focus:ring-[#0b4f35]/15"
              />

              {noteSentFeedback && (
                <p className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                  {noteSentFeedback}
                </p>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNoteModalStudent(null)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg text-sm font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  إغلاق
                </button>
                <button
                  type="button"
                  disabled={!noteMessage.trim()}
                  onClick={() => handleSendParentNote(noteModalStudent, noteMessage)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0b4f35] hover:bg-[#0f6b48] disabled:opacity-50 text-white rounded-lg text-sm font-bold cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>إرسال لولي الأمر</span>
                </button>
              </div>

              {(localState.snapshot.parentNotes || []).some(
                (n) => n.studentId === noteModalStudent.id
              ) && (
                <div className="pt-3 border-t border-slate-100 space-y-2 max-h-40 overflow-y-auto">
                  <p className="text-xs font-bold text-slate-500">الملاحظات المرسلة سابقاً:</p>
                  {(localState.snapshot.parentNotes || [])
                    .filter((n) => n.studentId === noteModalStudent.id)
                    .map((n) => (
                      <div
                        key={n.id}
                        className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-start justify-between gap-2"
                      >
                        <span>{n.message}</span>
                        <span className="text-slate-400 shrink-0 tabular-nums">
                          {new Date(n.createdAt).toLocaleDateString('ar-DZ')}
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
