import {initializeApp, type FirebaseApp, type FirebaseOptions} from 'firebase/app';
import {getAuth, GoogleAuthProvider, type Auth} from 'firebase/auth';
import {doc, getDocFromServer, getFirestore, type Firestore} from 'firebase/firestore';

interface FirebaseAppletConfig extends FirebaseOptions {
  firestoreDatabaseId?: string;
}

// Optional config discovery: loads firebase-applet-config.json if provisioned,
// or falls back to VITE_FIREBASE_* env vars, without ever failing build or boot when absent.
const configModules = import.meta.glob('../firebase-applet-config.json', {
  eager: true,
}) as Record<string, {default?: FirebaseAppletConfig} | FirebaseAppletConfig>;

function resolveOptionalFirebaseConfig(): FirebaseAppletConfig | null {
  const mod = Object.values(configModules)[0];
  const fileConfig =
    mod && typeof mod === 'object' && 'default' in mod && mod.default
      ? mod.default
      : (mod as FirebaseAppletConfig | undefined);

  if (fileConfig && typeof fileConfig.apiKey === 'string' && fileConfig.apiKey.trim()) {
    return fileConfig;
  }

  const envApiKey = import.meta.env.VITE_FIREBASE_API_KEY as string | undefined;
  const envProjectId = import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined;
  if (envApiKey?.trim() && envProjectId?.trim()) {
    return {
      apiKey: envApiKey.trim(),
      authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined)?.trim(),
      projectId: envProjectId.trim(),
      storageBucket: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined)?.trim(),
      messagingSenderId: (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined)?.trim(),
      appId: (import.meta.env.VITE_FIREBASE_APP_ID as string | undefined)?.trim(),
      firestoreDatabaseId: (import.meta.env.VITE_FIREBASE_DATABASE_ID as string | undefined)?.trim(),
    };
  }

  return null;
}

const resolvedConfig = resolveOptionalFirebaseConfig();

export const isFirebaseConfigured = Boolean(resolvedConfig?.apiKey && resolvedConfig?.projectId);

let _firebaseApp: FirebaseApp | null = null;
let _auth: Auth | null = null;
let _googleProvider: GoogleAuthProvider | null = null;
let _db: Firestore | null = null;

if (isFirebaseConfigured && resolvedConfig) {
  try {
    _firebaseApp = initializeApp(resolvedConfig);
    _auth = getAuth(_firebaseApp);
    _googleProvider = new GoogleAuthProvider();
    _googleProvider.setCustomParameters({prompt: 'select_account'});
    _db = resolvedConfig.firestoreDatabaseId
      ? getFirestore(_firebaseApp, resolvedConfig.firestoreDatabaseId)
      : getFirestore(_firebaseApp);
  } catch (err) {
    console.warn('Optional Firebase initialization skipped:', err);
    _firebaseApp = null;
    _auth = null;
    _googleProvider = null;
    _db = null;
  }
}

export const firebaseApp = _firebaseApp as FirebaseApp;
export const auth = _auth as Auth;
export const googleProvider = _googleProvider as GoogleAuthProvider;
export const db = _db as Firestore;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const currentUser = _auth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  if (!_db || !isFirebaseConfigured) {
    return false;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  try {
    await getDocFromServer(doc(_db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      return false;
    }
    // Permission denied on nonexistent test/connection confirms live server reachability
    return true;
  }
}
