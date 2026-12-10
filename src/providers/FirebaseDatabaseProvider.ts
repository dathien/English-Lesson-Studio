// Optional FirebaseDatabaseProvider (Connection-Later Architecture)
// Safely wraps Firebase initialization so missing config or offline local-only mode NEVER crashes the app.

import {auth, db, isFirebaseConfigured, testFirestoreConnection} from '../firebase';
import {loadServicePreferences} from './ServiceConnectionsProvider';

export function isFirebaseConfigAvailable(): boolean {
  try {
    return Boolean(isFirebaseConfigured && auth && db && auth.app?.options?.apiKey);
  } catch {
    return false;
  }
}

export function isCloudSyncActive(): boolean {
  const prefs = loadServicePreferences();
  if (!prefs.firebaseSyncEnabled) return false;
  if (!isFirebaseConfigAvailable()) return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  return Boolean(auth?.currentUser);
}

export async function verifyFirebaseConnectivity(): Promise<{
  ok: boolean;
  messageVi: string;
}> {
  if (!isFirebaseConfigAvailable()) {
    return {
      ok: false,
      messageVi: 'Chưa có cấu hình Firebase trong ứng dụng. Chế độ cục bộ vẫn hoạt động đầy đủ.',
    };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      messageVi: 'Thiết bị đang ngoại tuyến. Không thể kiểm tra máy chủ Firebase lúc này.',
    };
  }
  try {
    const ok = await testFirestoreConnection();
    return ok
      ? {ok: true, messageVi: 'Kết nối Firebase Firestore sẵn sàng.'}
      : {ok: false, messageVi: 'Không thể kết nối tới máy chủ Firestore. Kiểm tra kết nối mạng.'};
  } catch {
    return {
      ok: false,
      messageVi: 'Không thể kiểm tra kết nối Firebase lúc này.',
    };
  }
}
