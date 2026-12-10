// Optional External Service Connections Manager (Local-First, Connection-Later)
// Stores ONLY non-secret user/admin preference flags. All API secrets stay strictly server-side.

export interface ServiceConnectionPreferences {
  firebaseSyncEnabled: boolean;
  optionalAiEnabled: boolean;
  azureSpeechOptIn: boolean;
  defaultScormVersion: '1.2' | '2004';
  autoSyncOnReconnect: boolean;
}

export interface ServerServicesStatus {
  online: boolean;
  geminiConfigured: boolean;
  azureConfigured: boolean;
  azureEnabledOnServer: boolean;
  firebaseConfigPresent: boolean;
  checkedAtMs: number;
}

const PREF_KEY = 'els_service_connection_prefs_v1';

export const DEFAULT_SERVICE_PREFS: ServiceConnectionPreferences = {
  // Local-First by default: works completely offline with zero external services required.
  // Admin/Teacher can opt-in to Firebase Cloud Sync or optional AI at any time in Settings.
  firebaseSyncEnabled: false,
  optionalAiEnabled: true,
  azureSpeechOptIn: false,
  defaultScormVersion: '1.2',
  autoSyncOnReconnect: true,
};

export function loadServicePreferences(): ServiceConnectionPreferences {
  try {
    if (typeof window === 'undefined') return {...DEFAULT_SERVICE_PREFS};
    const raw = window.localStorage.getItem(PREF_KEY);
    if (!raw) return {...DEFAULT_SERVICE_PREFS};
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SERVICE_PREFS,
      ...(typeof parsed === 'object' && parsed ? parsed : {}),
    };
  } catch {
    return {...DEFAULT_SERVICE_PREFS};
  }
}

export function saveServicePreferences(
  patch: Partial<ServiceConnectionPreferences>,
): ServiceConnectionPreferences {
  const next = {...loadServicePreferences(), ...patch};
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(PREF_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent('els-service-prefs-changed', {detail: next}));
    }
  } catch {
    // Ignore storage error
  }
  return next;
}

export async function checkServerServicesStatus(
  firebaseConfigPresent: boolean,
): Promise<ServerServicesStatus> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      online: false,
      geminiConfigured: false,
      azureConfigured: false,
      azureEnabledOnServer: false,
      firebaseConfigPresent,
      checkedAtMs: Date.now(),
    };
  }
  try {
    const resp = await fetch('/api/services/status', {method: 'GET'});
    if (!resp.ok) {
      throw new Error('Status check unavailable');
    }
    const data = (await resp.json()) as {
      geminiConfigured?: boolean;
      azureConfigured?: boolean;
      azureEnabledOnServer?: boolean;
    };
    return {
      online: true,
      geminiConfigured: Boolean(data.geminiConfigured),
      azureConfigured: Boolean(data.azureConfigured),
      azureEnabledOnServer: Boolean(data.azureEnabledOnServer),
      firebaseConfigPresent,
      checkedAtMs: Date.now(),
    };
  } catch {
    return {
      online: false,
      geminiConfigured: false,
      azureConfigured: false,
      azureEnabledOnServer: false,
      firebaseConfigPresent,
      checkedAtMs: Date.now(),
    };
  }
}
