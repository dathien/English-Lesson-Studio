import React, {createContext, useCallback, useContext, useEffect, useMemo, useState} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
} from '../firebase';
import {
  loadServicePreferences,
  saveServicePreferences,
  type ServiceConnectionPreferences,
} from '../providers/ServiceConnectionsProvider';
import type {UserProfile, UserRole} from '../types/classroom';

const BOOTSTRAPPED_ADMIN_EMAIL = 'dathien2412@gmail.com';
const LOCAL_PROFILE_KEY = 'els_local_teacher_profile_v1';

function loadLocalWorkspaceProfile(): UserProfile {
  try {
    if (typeof window !== 'undefined') {
      const raw = window.localStorage.getItem(LOCAL_PROFILE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            uid: 'local_teacher',
            email: typeof parsed.email === 'string' ? parsed.email : '',
            displayName:
              typeof parsed.displayName === 'string' && parsed.displayName.trim()
                ? parsed.displayName.trim()
                : 'Giáo viên Tiếng Anh',
            role: 'teacher',
            schoolName: typeof parsed.schoolName === 'string' ? parsed.schoolName : '',
            photoURL: '',
            createdAtMs: typeof parsed.createdAtMs === 'number' ? parsed.createdAtMs : Date.now(),
            updatedAtMs: typeof parsed.updatedAtMs === 'number' ? parsed.updatedAtMs : Date.now(),
          };
        }
      }
    }
  } catch {
    // Fallback to clean default profile
  }
  const now = Date.now();
  return {
    uid: 'local_teacher',
    email: '',
    displayName: 'Giáo viên Tiếng Anh',
    role: 'teacher',
    schoolName: '',
    photoURL: '',
    createdAtMs: now,
    updatedAtMs: now,
  };
}

function saveLocalWorkspaceProfile(profile: UserProfile): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(profile));
    }
  } catch {
    // Ignore storage error
  }
}

interface AuthContextValue {
  mode: 'local' | 'cloud';
  isCloudSignedIn: boolean;
  firebaseUser: User | null;
  profile: UserProfile;
  cloudProfile: UserProfile | null;
  authReady: boolean;
  loadingAction: boolean;
  needsRoleSetup: boolean;
  error: string | null;
  servicePrefs: ServiceConnectionPreferences;
  isAdmin: boolean;
  isTeacher: boolean;
  isStudent: boolean;
  isParent: boolean;
  updateServicePrefs: (patch: Partial<ServiceConnectionPreferences>) => void;
  signInWithGoogle: () => Promise<void>;
  completeOnboarding: (role: 'teacher' | 'student' | 'parent', displayName: string, schoolName?: string) => Promise<void>;
  updateOwnProfile: (displayName: string, schoolName?: string) => Promise<void>;
  signOut: () => Promise<void>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function tsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

export const AuthProvider: React.FC<{children: React.ReactNode}> = ({children}) => {
  const [servicePrefs, setServicePrefs] = useState<ServiceConnectionPreferences>(() =>
    loadServicePreferences(),
  );
  const [localProfile, setLocalProfile] = useState<UserProfile>(() => loadLocalWorkspaceProfile());
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [cloudProfile, setCloudProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(true);
  const [loadingAction, setLoadingAction] = useState(false);
  const [needsRoleSetup, setNeedsRoleSetup] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onPrefChange = () => setServicePrefs(loadServicePreferences());
    window.addEventListener('els-service-prefs-changed', onPrefChange);
    return () => window.removeEventListener('els-service-prefs-changed', onPrefChange);
  }, []);

  const updateServicePrefs = useCallback((patch: Partial<ServiceConnectionPreferences>) => {
    const next = saveServicePreferences(patch);
    setServicePrefs(next);
  }, []);

  const loadOrBootstrapProfile = useCallback(async (user: User) => {
    const userRef = doc(db, 'users', user.uid);
    try {
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const data = snap.data();
        const loaded: UserProfile = {
          uid: String(data.uid || user.uid),
          email: String(data.email || user.email || ''),
          displayName: String(data.displayName || user.displayName || 'Người dùng'),
          role: (data.role as UserRole) || 'student',
          schoolName: typeof data.schoolName === 'string' ? data.schoolName : '',
          photoURL: typeof data.photoURL === 'string' ? data.photoURL : user.photoURL || '',
          createdAtMs: tsToMs(data.createdAt),
          updatedAtMs: tsToMs(data.updatedAt),
        };
        setCloudProfile(loaded);
        setNeedsRoleSetup(false);
        return;
      }

      const isBootstrapAdmin =
        user.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
      if (isBootstrapAdmin) {
        const displayName = user.displayName?.trim() || 'Quản trị viên';
        const email = user.email || BOOTSTRAPPED_ADMIN_EMAIL;
        await setDoc(userRef, {
          uid: user.uid,
          email,
          displayName,
          role: 'admin',
          schoolName: '',
          photoURL: user.photoURL || '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setCloudProfile({
          uid: user.uid,
          email,
          displayName,
          role: 'admin',
          schoolName: '',
          photoURL: user.photoURL || '',
          createdAtMs: Date.now(),
          updatedAtMs: Date.now(),
        });
        setNeedsRoleSetup(false);
        return;
      }

      setCloudProfile(null);
      setNeedsRoleSetup(true);
    } catch (err) {
      if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
        handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
      }
      setError('Không thể tải hồ sơ đám mây lúc này. Chế độ cục bộ vẫn hoạt động bình thường.');
    }
  }, []);

  // Only subscribe to Firebase Auth when user has opted-in to Firebase Cloud Sync and config exists
  useEffect(() => {
    if (!servicePrefs.firebaseSyncEnabled || !isFirebaseConfigured || !auth) {
      setFirebaseUser(null);
      setCloudProfile(null);
      setNeedsRoleSetup(false);
      setAuthReady(true);
      return;
    }

    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setError(null);
      if (!user) {
        setCloudProfile(null);
        setNeedsRoleSetup(false);
        setAuthReady(true);
        return;
      }
      await loadOrBootstrapProfile(user);
      setAuthReady(true);
    });
    return unsub;
  }, [servicePrefs.firebaseSyncEnabled, loadOrBootstrapProfile]);

  const signInWithGoogle = useCallback(async () => {
    if (!isFirebaseConfigured || !auth || !googleProvider) {
      setError(
        'Chưa có cấu hình Firebase trong bản triển khai hiện tại. Ứng dụng vẫn hoạt động đầy đủ ở chế độ cục bộ.',
      );
      return;
    }
    setLoadingAction(true);
    setError(null);
    try {
      // Automatically activate Firebase sync preference when user explicitly chooses Google Sign-In
      if (!loadServicePreferences().firebaseSyncEnabled) {
        const next = saveServicePreferences({firebaseSyncEnabled: true});
        setServicePrefs(next);
      }
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('popup-closed-by-user')) {
        setError('Cửa sổ đăng nhập đã bị đóng trước khi hoàn tất.');
      } else if (msg.includes('popup-blocked')) {
        setError('Trình duyệt đang chặn cửa sổ đăng nhập. Vui lòng cho phép mở cửa sổ bật lên.');
      } else {
        setError('Không thể đăng nhập đám mây lúc này. Bạn vẫn có thể sử dụng đầy đủ ở chế độ cục bộ.');
      }
    } finally {
      setLoadingAction(false);
    }
  }, []);

  const completeOnboarding = useCallback(
    async (
      role: 'teacher' | 'student' | 'parent',
      displayName: string,
      schoolName?: string,
    ) => {
      if (!firebaseUser) return;
      setLoadingAction(true);
      setError(null);
      const userRef = doc(db, 'users', firebaseUser.uid);
      const cleanName = displayName.trim().slice(0, 120) || firebaseUser.displayName || 'Người dùng';
      const cleanSchool = (schoolName || '').trim().slice(0, 180);
      try {
        await setDoc(userRef, {
          uid: firebaseUser.uid,
          email: firebaseUser.email || '',
          displayName: cleanName,
          role,
          schoolName: cleanSchool,
          photoURL: firebaseUser.photoURL || '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setCloudProfile({
          uid: firebaseUser.uid,
          email: firebaseUser.email || '',
          displayName: cleanName,
          role,
          schoolName: cleanSchool,
          photoURL: firebaseUser.photoURL || '',
          createdAtMs: Date.now(),
          updatedAtMs: Date.now(),
        });
        setNeedsRoleSetup(false);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${firebaseUser.uid}`);
      } finally {
        setLoadingAction(false);
      }
    },
    [firebaseUser],
  );

  const updateOwnProfile = useCallback(
    async (displayName: string, schoolName?: string) => {
      const cleanName = displayName.trim().slice(0, 120) || 'Giáo viên Tiếng Anh';
      const cleanSchool = (schoolName ?? '').trim().slice(0, 180);

      // Always update local workspace profile immediately
      const updatedLocal: UserProfile = {
        ...localProfile,
        displayName: cleanName,
        schoolName: cleanSchool,
        updatedAtMs: Date.now(),
      };
      setLocalProfile(updatedLocal);
      saveLocalWorkspaceProfile(updatedLocal);

      if (!firebaseUser || !cloudProfile || !servicePrefs.firebaseSyncEnabled) {
        return;
      }

      setLoadingAction(true);
      setError(null);
      const userRef = doc(db, 'users', firebaseUser.uid);
      try {
        await updateDoc(userRef, {
          displayName: cleanName,
          schoolName: cleanSchool,
          photoURL: firebaseUser.photoURL || cloudProfile.photoURL || '',
          updatedAt: serverTimestamp(),
        });
        setCloudProfile((prev) =>
          prev
            ? {
                ...prev,
                displayName: cleanName,
                schoolName: cleanSchool,
                updatedAtMs: Date.now(),
              }
            : prev,
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
      } finally {
        setLoadingAction(false);
      }
    },
    [firebaseUser, cloudProfile, localProfile, servicePrefs.firebaseSyncEnabled],
  );

  const signOut = useCallback(async () => {
    setLoadingAction(true);
    try {
      await firebaseSignOut(auth);
      setCloudProfile(null);
      setNeedsRoleSetup(false);
    } finally {
      setLoadingAction(false);
    }
  }, []);

  const isCloudSignedIn = Boolean(
    servicePrefs.firebaseSyncEnabled && firebaseUser && cloudProfile,
  );
  const activeProfile = isCloudSignedIn && cloudProfile ? cloudProfile : localProfile;

  const value = useMemo<AuthContextValue>(
    () => ({
      mode: isCloudSignedIn ? 'cloud' : 'local',
      isCloudSignedIn,
      firebaseUser,
      profile: activeProfile,
      cloudProfile,
      authReady,
      loadingAction,
      needsRoleSetup,
      error,
      servicePrefs,
      isAdmin: activeProfile.role === 'admin',
      isTeacher: activeProfile.role === 'teacher' || activeProfile.role === 'admin',
      isStudent: activeProfile.role === 'student',
      isParent: activeProfile.role === 'parent',
      updateServicePrefs,
      signInWithGoogle,
      completeOnboarding,
      updateOwnProfile,
      signOut,
      clearError: () => setError(null),
    }),
    [
      isCloudSignedIn,
      firebaseUser,
      activeProfile,
      cloudProfile,
      authReady,
      loadingAction,
      needsRoleSetup,
      error,
      servicePrefs,
      updateServicePrefs,
      signInWithGoogle,
      completeOnboarding,
      updateOwnProfile,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
