import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createAuraStorage, createStoreRehydrateHandler } from '../storage/storageRegistry';
import { isPersistenceHydrated } from '../storage/bootState';
import { oAuthManager } from '../sync/OAuthManager';
import { googleDriveClient } from '../sync/GoogleDriveClient';
import { SyncEngine, type SyncConflict, type SyncEngineResult } from '../sync/SyncEngine';
import { useNoteStore } from './useNoteStore';

export type SyncStatus =
  | 'local-only'
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'offline-queued'
  | 'conflict-detected'
  | 'auth-expired'
  | 'error';

export type SyncMode = 'local-only' | 'google-drive';

interface SyncState {
  status: SyncStatus;
  mode: SyncMode;
  lastSyncedAt: string | null;
  userEmail: string | null;
  userDisplayName: string | null;
  quotaUsageBytes: number;
  quotaTotalBytes: number;
  errorMessage: string | null;
  conflicts: SyncConflict[];
  isMeteredPaused: boolean;
  isOnline: boolean;
  isAuthorizing: boolean;
  authUrl: string | null;
  _hasHydrated: boolean;

  // Actions
  setMode: (mode: SyncMode) => void;
  enableDriveSync: () => Promise<boolean>;
  initiateOAuthFlow: () => Promise<string | null>;
  cancelOAuthFlow: () => void;
  submitOAuthCode: (codeOrUrl: string) => Promise<boolean>;
  disableDriveSync: () => Promise<void>;
  syncNow: () => Promise<SyncEngineResult | null>;
  resolveConflict: (conflictId: string) => void;
  dismissError: () => void;
  refreshAccountTelemetry: () => Promise<void>;
  checkAuthAndStatus: () => Promise<void>;
  handleOAuthCallback: (urlOrQuery: string) => Promise<boolean>;
}

export const useSyncStore = create<SyncState>()(
  persist(
    (set, get) => ({
      status: 'local-only',
      mode: 'local-only',
      lastSyncedAt: null,
      userEmail: null,
      userDisplayName: null,
      quotaUsageBytes: 0,
      quotaTotalBytes: 0,
      errorMessage: null,
      conflicts: [],
      isMeteredPaused: false,
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
      isAuthorizing: false,
      authUrl: null,
      _hasHydrated: false,

      setMode: (mode) => {
        set({ mode });
        get().checkAuthAndStatus();
      },

      dismissError: () => set({ errorMessage: null }),

      resolveConflict: (conflictId: string) => {
        set((state) => {
          const remaining = state.conflicts.filter((c) => c.id !== conflictId);
          return {
            conflicts: remaining,
            status: remaining.length > 0 ? 'conflict-detected' : 'synced',
          };
        });
      },

      refreshAccountTelemetry: async () => {
        try {
          const valid = await oAuthManager.getValidAccessToken();
          if (!valid) return;

          const about = await googleDriveClient.getAbout();
          set({
            userEmail: about.user.emailAddress,
            userDisplayName: about.user.displayName,
            quotaUsageBytes: parseInt(about.storageQuota.usage || '0', 10),
            quotaTotalBytes: parseInt(about.storageQuota.limit || '0', 10),
          });
        } catch (err) {
          console.warn('[useSyncStore] Failed to refresh account telemetry:', err);
        }
      },

      checkAuthAndStatus: async () => {
        if (!isPersistenceHydrated()) return;
        const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
        set({ isOnline });

        if (get().mode === 'local-only') {
          set({ status: 'local-only' });
          return;
        }

        if (!isOnline) {
          set({ status: 'offline-queued' });
          return;
        }

        const validToken = await oAuthManager.getValidAccessToken();
        if (!validToken) {
          set({ status: get().userEmail ? 'auth-expired' : 'idle' });
          return;
        }

        if (get().conflicts.length > 0) {
          set({ status: 'conflict-detected' });
        } else if (get().status !== 'syncing') {
          set({ status: get().lastSyncedAt ? 'synced' : 'idle' });
        }

        await get().refreshAccountTelemetry();
      },

      initiateOAuthFlow: async () => {
        const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
        if (!isOnline) {
          set({ errorMessage: 'Cannot connect to Google Drive while offline', status: 'offline-queued' });
          return null;
        }

        try {
          set({ isAuthorizing: true, errorMessage: null });
          const { authUrl, codeVerifier, redirectUri } = await oAuthManager.generateAuthUrl();
          if (typeof sessionStorage !== 'undefined') {
            sessionStorage.setItem('aura_oauth_verifier', codeVerifier);
            sessionStorage.setItem('aura_oauth_redirect_uri', redirectUri);
          }
          set({ authUrl });

          // 1. Open the system browser (in Tauri desktop or web)
          await oAuthManager.openAuthUrl(authUrl);

          // 2. If in Tauri desktop, start background loopback listener on port 42813
          if (oAuthManager.isTauriAvailable()) {
            oAuthManager.startLoopbackListener(42813).then((code) => {
              if (code && get().isAuthorizing) {
                get().handleOAuthCallback(code);
              }
            }).catch((err) => {
              console.warn('[useSyncStore] Loopback listener error/timeout:', err);
            });
          }

          return authUrl;
        } catch (err: any) {
          set({
            isAuthorizing: false,
            authUrl: null,
            errorMessage: `Authentication initialization failed: ${err.message}`,
          });
          return null;
        }
      },

      cancelOAuthFlow: () => {
        set({ isAuthorizing: false, authUrl: null });
      },

      submitOAuthCode: async (codeOrUrl: string) => {
        if (!codeOrUrl || !codeOrUrl.trim()) {
          set({ errorMessage: 'Please paste a valid authorization code or redirect URL' });
          return false;
        }
        return await get().handleOAuthCallback(codeOrUrl.trim());
      },

      enableDriveSync: async () => {
        const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
        if (!isOnline) {
          set({ errorMessage: 'Cannot enable Google Drive Sync while offline', status: 'offline-queued' });
          return false;
        }

        set({ mode: 'google-drive', errorMessage: null });

        const token = await oAuthManager.getValidAccessToken();
        if (!token) {
          // If no token exists, initiate the OAuth flow
          const authUrl = await get().initiateOAuthFlow();
          return Boolean(authUrl);
        }

        set({ status: 'idle', isAuthorizing: false, authUrl: null });
        await get().refreshAccountTelemetry();
        await get().syncNow();
        return true;
      },

      disableDriveSync: async () => {
        await oAuthManager.signOut();
        set({
          mode: 'local-only',
          status: 'local-only',
          isAuthorizing: false,
          authUrl: null,
          userEmail: null,
          userDisplayName: null,
          quotaUsageBytes: 0,
          quotaTotalBytes: 0,
          conflicts: [],
          errorMessage: null,
        });
      },

      syncNow: async () => {
        if (!isPersistenceHydrated()) {
          console.warn('[useSyncStore] syncNow() blocked before persistence hydration.');
          return null;
        }
        const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
        if (!isOnline) {
          set({ status: 'offline-queued' });
          return null;
        }

        const validToken = await oAuthManager.getValidAccessToken();
        if (!validToken) {
          set({ status: 'auth-expired', errorMessage: 'Google Drive authorization expired. Please reconnect.' });
          return null;
        }

        set({ status: 'syncing', errorMessage: null });

        try {
          const vaultDriver = useNoteStore.getState().driver;
          const engine = new SyncEngine({ vaultDriver });
          const result = await engine.sync();

          const allConflicts = [...get().conflicts, ...result.conflicts];
          const newStatus: SyncStatus =
            allConflicts.length > 0 ? 'conflict-detected' : 'synced';

          set({
            status: newStatus,
            lastSyncedAt: new Date().toISOString(),
            conflicts: allConflicts,
            isMeteredPaused: result.isMeteredPaused,
            errorMessage: result.errors.length > 0 ? result.errors.join('; ') : null,
          });

          await get().refreshAccountTelemetry();
          if (result.downloadedFiles > 0 || result.conflicts.length > 0) {
            try {
              await useNoteStore.getState().scanVaultFiles();
            } catch {
              // Ignore if vault rescan fails
            }
          }
          return result;
        } catch (err: any) {
          console.error('[useSyncStore] Sync execution error:', err);
          set({
            status: 'error',
            errorMessage: err.message || 'Sync failed unexpectedly',
          });
          return null;
        }
      },

      handleOAuthCallback: async (urlOrQuery: string) => {
        if (!isPersistenceHydrated()) {
          console.warn('[useSyncStore] handleOAuthCallback() blocked before persistence hydration.');
          return false;
        }
        try {
          set({ status: 'syncing', errorMessage: null, isAuthorizing: false });
          await oAuthManager.handleRedirectCallback(urlOrQuery);
          set({ mode: 'google-drive', status: 'idle', isAuthorizing: false, authUrl: null });
          await get().refreshAccountTelemetry();
          await get().syncNow();
          return true;
        } catch (err: any) {
          set({
            status: 'error',
            isAuthorizing: false,
            errorMessage: `Authorization failed: ${err.message}`,
          });
          return false;
        }
      },
    }),
    {
      name: 'aura-sync-store',
      storage: createAuraStorage(),
      skipHydration: true,
      partialize: (state) => ({
        mode: state.mode,
        lastSyncedAt: state.lastSyncedAt,
        userEmail: state.userEmail,
        userDisplayName: state.userDisplayName,
        quotaUsageBytes: state.quotaUsageBytes,
        quotaTotalBytes: state.quotaTotalBytes,
        conflicts: state.conflicts,
      }),
      merge: (persistedState, currentState) => ({
        ...currentState,
        ...(persistedState as Partial<SyncState>),
        _hasHydrated: true,
      }),
      onRehydrateStorage: createStoreRehydrateHandler('useSyncStore', 'aura-sync-store'),
    }
  )
);

// Global network listener to trigger synchronization recovery
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    if (!isPersistenceHydrated()) return;
    const store = useSyncStore.getState();
    store.checkAuthAndStatus();
    if (store.mode === 'google-drive') {
      store.syncNow();
    }
  });

  window.addEventListener('offline', () => {
    if (!isPersistenceHydrated()) return;
    useSyncStore.getState().checkAuthAndStatus();
  });
}
