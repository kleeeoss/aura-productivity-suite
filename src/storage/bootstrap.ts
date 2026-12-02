import {
  clearAllRehydrationErrors,
  clearRehydrationError,
  getActiveStorageDriver,
  getRehydrationError,
} from './storageRegistry';
import type { IStorageDriver } from './IStorageDriver';
import { migrateLegacyLocalStorageToSqlite } from './sqliteMigration';
import {
  getPersistenceBootState,
  isPersistenceHydrated,
  setPersistenceBootState,
  setPersistenceHydratedForTest,
  subscribePersistenceBootState,
  usePersistenceBootState,
  type PersistenceBootState,
} from './bootState';
import { useAppStore } from '../store/useAppStore';
import { useTaskStore } from '../store/useTaskStore';
import { useProjectStore } from '../store/useProjectStore';
import { useHabitStore } from '../store/useHabitStore';
import { useJournalStore } from '../store/useJournalStore';
import { useFocusStore } from '../store/useFocusStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useActivityStore } from '../store/useActivityStore';
import { useSyncStore } from '../store/useSyncStore';
import { useNoteStore } from '../store/useNoteStore';

export type PreRehydrateHook = (driver: IStorageDriver) => Promise<void>;

export interface BootstrapPersistenceOptions {
  preRehydrateHook?: PreRehydrateHook;
  force?: boolean;
}

export type { PersistenceBootState };
export {
  getPersistenceBootState,
  isPersistenceHydrated,
  setPersistenceHydratedForTest,
  subscribePersistenceBootState,
  usePersistenceBootState,
};

const STRUCTURED_STORES = [
  useSettingsStore, // Rehydrate settings first so vaultRoot/theme are ready
  useAppStore,
  useTaskStore,
  useProjectStore,
  useHabitStore,
  useJournalStore,
  useFocusStore,
  useActivityStore,
  useSyncStore,
] as const;

let bootPromise: Promise<void> | null = null;
let bootEpoch = 0;
const registeredHooks: PreRehydrateHook[] = [];

export function registerPreRehydrateHook(hook: PreRehydrateHook): () => void {
  registeredHooks.push(hook);
  return () => {
    const idx = registeredHooks.indexOf(hook);
    if (idx !== -1) registeredHooks.splice(idx, 1);
  };
}

export async function bootstrapAppPersistence(
  options?: BootstrapPersistenceOptions
): Promise<void> {
  const current = getPersistenceBootState();
  if (current.isHydrated && !options?.force) {
    return;
  }
  if (bootPromise && !options?.force) {
    return bootPromise;
  }

  const myEpoch = ++bootEpoch;
  let currentRun: Promise<void> | null = null;

  const run = async (): Promise<void> => {
    try {
      if (getPersistenceBootState().error !== null || options?.force) {
        if (myEpoch === bootEpoch) {
          setPersistenceBootState({ isHydrated: false, error: null });
        }
      }

      const driver = getActiveStorageDriver();
      await driver.init();

      // Run F6 zero-loss atomic localStorage -> SQLite migration before hooks & store rehydration
      await migrateLegacyLocalStorageToSqlite(driver);

      // Run M3/extensible pre-rehydration hooks before Zustand reads from driver
      for (const hook of registeredHooks) {
        await hook(driver);
      }
      if (options?.preRehydrateHook && !registeredHooks.includes(options.preRehydrateHook)) {
        await options.preRehydrateHook(driver);
      }

      // Rehydrate all 8 structured stores deterministically and verify zero swallowed errors
      for (const store of STRUCTURED_STORES) {
        const storageKey = store.persist.getOptions().name ?? 'unknown-store';
        clearRehydrationError(storageKey);
        await store.persist.rehydrate();

        const rehydrateError = getRehydrationError(storageKey);
        if (rehydrateError !== undefined) {
          clearRehydrationError(storageKey);
          throw rehydrateError instanceof Error
            ? rehydrateError
            : new Error(String(rehydrateError));
        }
        if (!store.persist.hasHydrated()) {
          throw new Error(`Store "${storageKey}" failed to complete persistence rehydration.`);
        }
        if (!(store.getState() as { _hasHydrated?: boolean })._hasHydrated) {
          throw new Error(`Store "${storageKey}" did not mark _hasHydrated after rehydration.`);
        }
      }

      if (myEpoch === bootEpoch) {
        // Migrate legacy useTaskStore.projects cleanly into useProjectStore without losing task.projectId links
        const legacyProjects = useTaskStore.getState().projects;
        if (legacyProjects && legacyProjects.length > 0) {
          useProjectStore.getState().importLegacyProjects(legacyProjects);
        }

        // Sync hydrated vaultRoot into useNoteStore without locking prematurely
        const hydratedVaultRoot = useSettingsStore.getState().vaultRoot || 'AURA Notes';
        useNoteStore.setState({ vaultRoot: hydratedVaultRoot });

        setPersistenceBootState({ isHydrated: true, error: null });
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      if (myEpoch === bootEpoch) {
        setPersistenceBootState({
          isHydrated: false,
          error: message || 'Persistence initialization failed',
        });
      }
      throw err;
    } finally {
      if (currentRun && bootPromise === currentRun) {
        bootPromise = null;
      }
    }
  };

  currentRun = run();
  bootPromise = currentRun;
  return currentRun;
}

export function resetPersistenceBootstrapForTests(): void {
  bootEpoch++;
  bootPromise = null;
  registeredHooks.length = 0;
  clearAllRehydrationErrors();
  setPersistenceBootState({ isHydrated: false, error: null });
}
