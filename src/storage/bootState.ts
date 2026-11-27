import { useSyncExternalStore } from 'react';

export interface PersistenceBootState {
  isHydrated: boolean;
  error: string | null;
}

let bootState: PersistenceBootState = { isHydrated: false, error: null };
const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function setPersistenceBootState(next: PersistenceBootState): void {
  bootState = next;
  notifyListeners();
}

export function isPersistenceHydrated(): boolean {
  return bootState.isHydrated;
}

export function getPersistenceBootState(): PersistenceBootState {
  return bootState;
}

export function subscribePersistenceBootState(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePersistenceBootState(): PersistenceBootState {
  return useSyncExternalStore(
    subscribePersistenceBootState,
    getPersistenceBootState,
    getPersistenceBootState
  );
}

/** Test-only helper (used by src/test/setup.ts and boot-gate tests) */
export function setPersistenceHydratedForTest(isHydrated: boolean): void {
  setPersistenceBootState({ isHydrated, error: null });
}
