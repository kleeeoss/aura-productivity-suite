import { createJSONStorage, type StateStorage } from 'zustand/middleware';
import type { IStorageDriver } from './IStorageDriver';
import { MemoryDriver } from './MemoryDriver';
import { LocalStorageDriver } from './LocalStorageDriver';
import { TauriSqliteDriver, isTauriRuntime } from './TauriSqliteDriver';

let activeDriver: IStorageDriver | null = null;

function isLocalStorageUsable(): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    const probeKey = '__aura_ls_probe__';
    localStorage.setItem(probeKey, '1');
    localStorage.removeItem(probeKey);
    return true;
  } catch {
    return false;
  }
}

export function createDefaultStorageDriver(): IStorageDriver {
  if (isTauriRuntime()) {
    return new TauriSqliteDriver('sqlite:aura.db');
  }
  if (isLocalStorageUsable()) {
    return new LocalStorageDriver();
  }
  return new MemoryDriver();
}

export function getActiveStorageDriver(): IStorageDriver {
  if (!activeDriver) {
    activeDriver = createDefaultStorageDriver();
  }
  return activeDriver;
}

export function setActiveStorageDriver(driver: IStorageDriver): void {
  activeDriver = driver;
}

export function resetActiveStorageDriver(): void {
  activeDriver = null;
}

export const auraZustandStorage: StateStorage = {
  getItem: async (name: string): Promise<string | null> => {
    const driver = getActiveStorageDriver();
    await driver.init();
    return driver.getItem(name);
  },
  setItem: async (name: string, value: string): Promise<void> => {
    const driver = getActiveStorageDriver();
    await driver.init();
    await driver.setItem(name, value);
  },
  removeItem: async (name: string): Promise<void> => {
    const driver = getActiveStorageDriver();
    await driver.init();
    await driver.removeItem(name);
  },
};

export function createAuraStorage<S>() {
  return createJSONStorage<S>(() => auraZustandStorage);
}

const rehydrationErrors = new Map<string, unknown>();

export function clearRehydrationError(storageKey: string): void {
  rehydrationErrors.delete(storageKey);
}

export function clearAllRehydrationErrors(): void {
  rehydrationErrors.clear();
}

export function getRehydrationError(storageKey: string): unknown | undefined {
  return rehydrationErrors.get(storageKey);
}

export function createStoreRehydrateHandler<S>(storeLabel: string, storageKey: string) {
  return () => {
    rehydrationErrors.delete(storageKey);
    return (_state?: S, error?: unknown) => {
      if (error !== undefined) {
        rehydrationErrors.set(storageKey, error);
        console.error(`[${storeLabel}] Rehydration failed:`, error);
      } else {
        rehydrationErrors.delete(storageKey);
      }
    };
  };
}
