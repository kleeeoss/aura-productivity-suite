import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../App';
import { MemoryDriver } from '../storage/MemoryDriver';
import {
  resetActiveStorageDriver,
  setActiveStorageDriver,
} from '../storage/storageRegistry';
import {
  bootstrapAppPersistence,
  getPersistenceBootState,
  isPersistenceHydrated,
  registerPreRehydrateHook,
  resetPersistenceBootstrapForTests,
} from '../storage/bootstrap';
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
import type { IStorageDriver } from '../storage/IStorageDriver';
import { MemoryVaultDriver } from '../storage/MemoryVaultDriver';

class DelayedMemoryDriver extends MemoryDriver {
  private delayMs: number;
  initCalls = 0;

  constructor(delayMs = 5) {
    super();
    this.delayMs = delayMs;
  }

  override async init(): Promise<void> {
    this.initCalls++;
    await new Promise((r) => setTimeout(r, this.delayMs));
    await super.init();
  }

  override async getItem(key: string): Promise<string | null> {
    await new Promise((r) => setTimeout(r, this.delayMs));
    return super.getItem(key);
  }
}

describe('M2 Boot Hydration Gate & 8 Structured Stores', () => {
  beforeEach(() => {
    resetPersistenceBootstrapForTests();
    resetActiveStorageDriver();
    useAppStore.setState({
      activeTab: 'dashboard',
      userName: 'User',
      avatar: null,
      _hasHydrated: false,
    });
    useSettingsStore.setState({
      theme: 'glass',
      mode: 'dark',
      vaultRoot: 'AURA Notes',
      _hasHydrated: false,
    });
    useTaskStore.setState({ tasks: [], projects: [], _hasHydrated: false });
    useProjectStore.setState({ projects: [], _hasHydrated: false });
    useHabitStore.setState({ habits: [], achievements: [], _hasHydrated: false });
    useJournalStore.setState({ entries: {}, _hasHydrated: false });
    useFocusStore.setState({ totalFocusTime: 0, _hasHydrated: false });
    useActivityStore.setState({ activities: [], _hasHydrated: false });
    useSyncStore.setState({ mode: 'local-only', status: 'local-only', _hasHydrated: false });
    useNoteStore.setState({ vaultRoot: 'AURA Notes' });
  });

  afterEach(() => {
    resetPersistenceBootstrapForTests();
    resetActiveStorageDriver();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('configures all 8 structured stores with skipHydration: true and hydrates from delayed async driver without storing _hasHydrated or note bodies', async () => {
    const stores = [
      useSettingsStore,
      useAppStore,
      useTaskStore,
      useProjectStore,
      useHabitStore,
      useJournalStore,
      useFocusStore,
      useActivityStore,
      useSyncStore,
    ];

    for (const store of stores) {
      expect(store.persist.getOptions().skipHydration).toBe(true);
      expect((store.getState() as { _hasHydrated: boolean })._hasHydrated).toBe(false);
    }

    const driver = new DelayedMemoryDriver(2);
    await driver.batchSet({
      'settings-storage': JSON.stringify({
        state: {
          theme: 'cyber-cli',
          mode: 'dark',
          vaultRoot: '/custom/vault/path',
        },
        version: 0,
      }),
      'app-storage-v2': JSON.stringify({
        state: {
          activeTab: 'tasks',
          userName: 'Ada Lovelace',
          avatar: 'data:image/png;base64,abc',
        },
        version: 0,
      }),
      'task-storage': JSON.stringify({
        state: {
          tasks: [
            {
              id: 't-1',
              title: 'Persisted SQLite Task',
              description: '',
              status: 'todo',
              priority: 'high',
              projectId: null,
              category: 'Work',
              dueDate: null,
              estimatedDuration: 25,
              tags: [],
              notes: '',
              subtasks: [],
              createdAt: '2026-01-01T00:00:00.000Z',
            },
          ],
          projects: [],
        },
        version: 0,
      }),
      'habit-storage': JSON.stringify({
        state: {
          habits: [
            {
              id: 'h-1',
              name: 'Deep Reading',
              color: '#10b981',
              createdAt: '2026-01-01T00:00:00.000Z',
              completedDates: [],
              bestStreak: 3,
            },
          ],
          achievements: [],
        },
        version: 0,
      }),
      'journal-storage-v2': JSON.stringify({
        state: {
          entries: {
            '2026-01-01': {
              id: 'j-1',
              date: '2026-01-01',
              morningIntentions: 'Focus on persistence',
              goals: '',
              gratitude: '',
              mood: 'great',
              energyLevel: 5,
              sleepHours: 8,
              stressLevel: 1,
              eveningReflections: '',
              wins: '',
              challenges: '',
              lessonsLearned: '',
              tomorrowPriorities: '',
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          },
        },
        version: 0,
      }),
      'focus-storage-v2': JSON.stringify({
        state: {
          totalFocusTime: 120,
        },
        version: 0,
      }),
      'activity-storage': JSON.stringify({
        state: {
          activities: [
            {
              id: 'a-1',
              type: 'task',
              title: 'Created task',
              timestamp: '2026-01-01T00:00:00.000Z',
            },
          ],
        },
        version: 0,
      }),
      'aura-sync-store': JSON.stringify({
        state: {
          mode: 'google-drive',
          userEmail: 'ada@example.com',
        },
        version: 0,
      }),
    });

    setActiveStorageDriver(driver);

    const events: string[] = [];
    registerPreRehydrateHook(async () => {
      events.push('registered-hook');
      // Stores must still be unhydrated when pre-rehydrate hooks run
      expect(useSettingsStore.getState()._hasHydrated).toBe(false);
    });

    await bootstrapAppPersistence({
      preRehydrateHook: async () => {
        events.push('option-hook');
      },
    });

    expect(events).toEqual(['registered-hook', 'option-hook']);
    expect(isPersistenceHydrated()).toBe(true);

    // Verify all 8 stores hydrated cleanly
    expect(useSettingsStore.getState().theme).toBe('cyber-cli');
    expect(useSettingsStore.getState().vaultRoot).toBe('/custom/vault/path');
    expect(useAppStore.getState().userName).toBe('Ada Lovelace');
    expect(useTaskStore.getState().tasks[0].title).toBe('Persisted SQLite Task');
    expect(useTaskStore.getState().tasks[0].deletedAt).toBeNull();
    expect(useHabitStore.getState().habits[0].name).toBe('Deep Reading');
    expect(useHabitStore.getState().habits[0].deletedAt).toBeNull();
    expect(useJournalStore.getState().entries['2026-01-01'].morningIntentions).toBe('Focus on persistence');
    expect(useFocusStore.getState().totalFocusTime).toBe(120);
    expect(useActivityStore.getState().activities).toHaveLength(1);
    expect(useSyncStore.getState().mode).toBe('google-drive');
    expect(useNoteStore.getState().vaultRoot).toBe('/custom/vault/path');

    for (const store of stores) {
      expect((store.getState() as { _hasHydrated: boolean })._hasHydrated).toBe(true);
    }

    // Verify _hasHydrated is stripped from persisted payloads on write and note bodies stay out of SQLite
    useTaskStore.getState().addProject('Core', '#6366f1');
    await new Promise((r) => setTimeout(r, 20));
    const persistedTasksRaw = await driver.getItem('task-storage');
    expect(persistedTasksRaw).not.toBeNull();
    expect(JSON.parse(persistedTasksRaw!).state._hasHydrated).toBeUndefined();
    expect(await driver.getAllKeys()).not.toContain('note-storage');
  });

  it('deduplicates concurrent bootstrapAppPersistence() calls and recovers cleanly after init failure', async () => {
    let failOnce = true;
    const base = new DelayedMemoryDriver(2);
    const flakyDriver: IStorageDriver = {
      name: 'FlakyDriver',
      init: vi.fn(async () => {
        if (failOnce) {
          failOnce = false;
          throw new Error('SQLite disk busy');
        }
        await base.init();
      }),
      getItem: (k) => base.getItem(k),
      setItem: (k, v) => base.setItem(k, v),
      removeItem: (k) => base.removeItem(k),
      getAllKeys: () => base.getAllKeys(),
      batchSet: (e) => base.batchSet(e),
      dumpAll: () => base.dumpAll(),
      restoreAll: (d) => base.restoreAll(d),
      close: () => base.close(),
    };

    setActiveStorageDriver(flakyDriver);
    const hookSpy = vi.fn(async () => {});

    await expect(bootstrapAppPersistence({ preRehydrateHook: hookSpy })).rejects.toThrow('SQLite disk busy');
    expect(isPersistenceHydrated()).toBe(false);
    expect(hookSpy).not.toHaveBeenCalled();

    // Retry concurrently — should deduplicate bootstrapAppPersistence() to a single run
    await Promise.all([
      bootstrapAppPersistence({ preRehydrateHook: hookSpy }),
      bootstrapAppPersistence({ preRehydrateHook: hookSpy }),
    ]);
    expect(hookSpy).toHaveBeenCalledTimes(1);
    expect(isPersistenceHydrated()).toBe(true);
  });

  it('blocks initVault(), checkAuthAndStatus(), syncNow(), handleOAuthCallback(), and window online listener before hydration', async () => {
    const vaultDriver = new MemoryVaultDriver();
    const initSpy = vi.spyOn(vaultDriver, 'init');
    useNoteStore.getState().setDriver(vaultDriver);
    useSyncStore.setState({ mode: 'google-drive', status: 'idle' });

    await useNoteStore.getState().initVault();
    expect(initSpy).not.toHaveBeenCalled();

    await useSyncStore.getState().checkAuthAndStatus();
    expect(useSyncStore.getState().status).toBe('idle');

    expect(await useSyncStore.getState().syncNow()).toBeNull();
    expect(await useSyncStore.getState().handleOAuthCallback('?code=abc')).toBe(false);

    const syncNowSpy = vi.spyOn(useSyncStore.getState(), 'syncNow');
    const checkAuthSpy = vi.spyOn(useSyncStore.getState(), 'checkAuthAndStatus');

    window.dispatchEvent(new Event('online'));
    expect(checkAuthSpy).not.toHaveBeenCalled();
    expect(syncNowSpy).not.toHaveBeenCalled();
  });

  it('renders boot-splash in <App /> while unhydrated without overwriting persisted vaultRoot, shows boot-error on failure, and hydrates on Retry', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Offline in test')));
    const driver = new MemoryDriver();
    await driver.setItem(
      'settings-storage',
      JSON.stringify({
        state: {
          theme: 'midnight',
          vaultRoot: '/Users/ada/ObsidianVault',
        },
        version: 0,
      })
    );

    let failInit = true;
    const flakyDriver: IStorageDriver = {
      name: 'BootGateTestDriver',
      init: async () => {
        if (failInit) {
          failInit = false;
          throw new Error('Database locked');
        }
        await driver.init();
      },
      getItem: (k) => driver.getItem(k),
      setItem: (k, v) => driver.setItem(k, v),
      removeItem: (k) => driver.removeItem(k),
      getAllKeys: () => driver.getAllKeys(),
      batchSet: (e) => driver.batchSet(e),
      dumpAll: () => driver.dumpAll(),
      restoreAll: (d) => driver.restoreAll(d),
      close: () => driver.close(),
    };
    setActiveStorageDriver(flakyDriver);

    const vaultDriver = new MemoryVaultDriver();
    const vaultInitSpy = vi.spyOn(vaultDriver, 'init');
    useNoteStore.getState().setDriver(vaultDriver);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root: Root = createRoot(container);

    try {
      await act(async () => {
        root.render(<App />);
      });

      // Unhydrated: splash rendered, vault NOT initialized with default 'AURA Notes'
      expect(container.querySelector('[data-testid="boot-splash"]')).not.toBeNull();
      expect(vaultInitSpy).not.toHaveBeenCalled();
      expect(JSON.parse((await driver.getItem('settings-storage'))!).state.vaultRoot).toBe(
        '/Users/ada/ObsidianVault'
      );

      // Trigger failing bootstrap -> boot-error panel appears
      await act(async () => {
        await bootstrapAppPersistence().catch(() => {});
      });

      const errorPanel = container.querySelector('[data-testid="boot-error"]');
      expect(errorPanel).not.toBeNull();
      expect(errorPanel?.textContent).toContain('Database locked');
      expect(vaultInitSpy).not.toHaveBeenCalled();

      // Click Retry -> bootstrap succeeds -> App renders and initializes vault with hydrated custom vaultRoot
      const retryBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Retry')
      );
      expect(retryBtn).toBeDefined();

      await act(async () => {
        retryBtn?.click();
        await new Promise((r) => setTimeout(r, 20));
      });

      expect(container.querySelector('[data-testid="boot-splash"]')).toBeNull();
      expect(container.querySelector('[data-testid="boot-error"]')).toBeNull();
      expect(isPersistenceHydrated()).toBe(true);
      expect(useSettingsStore.getState().vaultRoot).toBe('/Users/ada/ObsidianVault');
      expect(vaultInitSpy).toHaveBeenCalledWith('/Users/ada/ObsidianVault');
      expect(document.documentElement.getAttribute('data-theme')).toBe('midnight');
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      vi.unstubAllGlobals();
    }
  });

  it('hydrates cleanly on fresh install (all keys null) with zero driver writes', async () => {
    const driver = new MemoryDriver();
    const setItemSpy = vi.spyOn(driver, 'setItem');
    const removeItemSpy = vi.spyOn(driver, 'removeItem');
    setActiveStorageDriver(driver);

    await bootstrapAppPersistence();

    expect(isPersistenceHydrated()).toBe(true);
    expect(getPersistenceBootState()).toEqual({ isHydrated: true, error: null });
    expect(useNoteStore.getState().vaultRoot).toBe('AURA Notes');

    const stores = [
      useSettingsStore,
      useAppStore,
      useTaskStore,
      useProjectStore,
      useHabitStore,
      useJournalStore,
      useFocusStore,
      useActivityStore,
      useSyncStore,
    ];
    for (const store of stores) {
      expect(store.persist.hasHydrated()).toBe(true);
      expect((store.getState() as { _hasHydrated: boolean })._hasHydrated).toBe(true);
    }

    expect(setItemSpy).not.toHaveBeenCalled();
    expect(removeItemSpy).not.toHaveBeenCalled();
  });

  it('propagates driver.getItem() rejection after driver.init() succeeds, shows boot-error without overwriting data, and recovers on <App /> Retry', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Offline in test')));
    const driver = new MemoryDriver();
    await driver.batchSet({
      'settings-storage': JSON.stringify({
        state: {
          theme: 'cyber-cli',
          vaultRoot: '/important/vault',
        },
        version: 0,
      }),
      'task-storage': JSON.stringify({
        state: {
          tasks: [
            {
              id: 't-persist',
              title: 'Do Not Overwrite Me',
              description: '',
              status: 'todo',
              priority: 'high',
              projectId: null,
              category: 'Work',
              dueDate: null,
              estimatedDuration: 25,
              tags: [],
              notes: '',
              subtasks: [],
              createdAt: '2026-01-01T00:00:00.000Z',
            },
          ],
          projects: [],
        },
        version: 0,
      }),
    });

    let failSettingsRead = true;
    const setItemSpy = vi.spyOn(driver, 'setItem');
    const removeItemSpy = vi.spyOn(driver, 'removeItem');
    const wrappedDriver: IStorageDriver = {
      name: 'GetItemFailDriver',
      init: () => driver.init(),
      getItem: async (k) => {
        if (k === 'settings-storage' && failSettingsRead) {
          failSettingsRead = false;
          throw new Error('SQLITE_BUSY: database is locked');
        }
        return driver.getItem(k);
      },
      setItem: (k, v) => driver.setItem(k, v),
      removeItem: (k) => driver.removeItem(k),
      getAllKeys: () => driver.getAllKeys(),
      batchSet: (e) => driver.batchSet(e),
      dumpAll: () => driver.dumpAll(),
      restoreAll: (d) => driver.restoreAll(d),
      close: () => driver.close(),
    };
    setActiveStorageDriver(wrappedDriver);

    const vaultDriver = new MemoryVaultDriver();
    const vaultInitSpy = vi.spyOn(vaultDriver, 'init');
    useNoteStore.getState().setDriver(vaultDriver);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root: Root = createRoot(container);

    try {
      await act(async () => {
        root.render(<App />);
      });

      await act(async () => {
        await expect(bootstrapAppPersistence()).rejects.toThrow('SQLITE_BUSY: database is locked');
      });

      expect(getPersistenceBootState()).toEqual({
        isHydrated: false,
        error: 'SQLITE_BUSY: database is locked',
      });
      expect(useSettingsStore.getState()._hasHydrated).toBe(false);
      const errorPanel = container.querySelector('[data-testid="boot-error"]');
      expect(errorPanel).not.toBeNull();
      expect(errorPanel?.textContent).toContain('SQLITE_BUSY: database is locked');
      expect(vaultInitSpy).not.toHaveBeenCalled();
      expect(setItemSpy).not.toHaveBeenCalled();
      expect(removeItemSpy).not.toHaveBeenCalled();
      expect(JSON.parse((await driver.getItem('settings-storage'))!).state.vaultRoot).toBe(
        '/important/vault'
      );

      const retryBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Retry')
      );
      expect(retryBtn).toBeDefined();

      await act(async () => {
        retryBtn?.click();
        await new Promise((r) => setTimeout(r, 20));
      });

      expect(container.querySelector('[data-testid="boot-error"]')).toBeNull();
      expect(container.querySelector('[data-testid="boot-splash"]')).toBeNull();
      expect(isPersistenceHydrated()).toBe(true);
      expect(useSettingsStore.getState().theme).toBe('cyber-cli');
      expect(useSettingsStore.getState().vaultRoot).toBe('/important/vault');
      expect(useTaskStore.getState().tasks).toHaveLength(1);
      expect(useTaskStore.getState().tasks[0].title).toBe('Do Not Overwrite Me');
      expect(vaultInitSpy).toHaveBeenCalledWith('/important/vault');
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      vi.unstubAllGlobals();
    }
  });

  it('rejects bootstrapAppPersistence() on malformed JSON and corrupt merge() payloads with zero writes', async () => {
    const malformedDriver = new MemoryDriver();
    await malformedDriver.setItem('settings-storage', '{{{corrupt-json');
    const setItemSpy1 = vi.spyOn(malformedDriver, 'setItem');
    setActiveStorageDriver(malformedDriver);

    await expect(bootstrapAppPersistence()).rejects.toThrow();
    expect(isPersistenceHydrated()).toBe(false);
    expect(getPersistenceBootState().error).not.toBeNull();
    expect(setItemSpy1).not.toHaveBeenCalled();

    resetPersistenceBootstrapForTests();
    useSettingsStore.setState({ _hasHydrated: false });
    useTaskStore.setState({ _hasHydrated: false });

    const corruptMergeDriver = new MemoryDriver();
    await corruptMergeDriver.setItem(
      'task-storage',
      '{"state":{"tasks":"not-an-array"},"version":0}'
    );
    const setItemSpy2 = vi.spyOn(corruptMergeDriver, 'setItem');
    setActiveStorageDriver(corruptMergeDriver);

    await expect(bootstrapAppPersistence()).rejects.toThrow();
    expect(isPersistenceHydrated()).toBe(false);
    expect(getPersistenceBootState().error).not.toBeNull();
    expect(useTaskStore.getState()._hasHydrated).toBe(false);
    expect(setItemSpy2).not.toHaveBeenCalled();
  });

  it('handles partial hydration failure across Retry even if an earlier store hydrated on attempt 1 and fails on attempt 2', async () => {
    const driver = new MemoryDriver();
    await driver.batchSet({
      'settings-storage': JSON.stringify({
        state: {
          theme: 'cyber-cli',
          vaultRoot: '/partial/vault',
        },
        version: 0,
      }),
      'task-storage': JSON.stringify({
        state: {
          tasks: [],
          projects: [],
        },
        version: 0,
      }),
    });

    let attempt = 1;
    const setItemSpy = vi.spyOn(driver, 'setItem');
    const wrappedDriver: IStorageDriver = {
      name: 'PartialFailDriver',
      init: () => driver.init(),
      getItem: async (k) => {
        if (attempt === 1 && k === 'task-storage') {
          throw new Error('Task store read failed on attempt 1');
        }
        if (attempt === 2 && k === 'settings-storage') {
          throw new Error('Settings store read failed on attempt 2');
        }
        return driver.getItem(k);
      },
      setItem: (k, v) => driver.setItem(k, v),
      removeItem: (k) => driver.removeItem(k),
      getAllKeys: () => driver.getAllKeys(),
      batchSet: (e) => driver.batchSet(e),
      dumpAll: () => driver.dumpAll(),
      restoreAll: (d) => driver.restoreAll(d),
      close: () => driver.close(),
    };
    setActiveStorageDriver(wrappedDriver);

    // Attempt 1: settings-storage succeeds (_hasHydrated=true), task-storage rejects
    await expect(bootstrapAppPersistence()).rejects.toThrow('Task store read failed on attempt 1');
    expect(isPersistenceHydrated()).toBe(false);
    expect(useSettingsStore.getState()._hasHydrated).toBe(true);
    expect(setItemSpy).not.toHaveBeenCalled();

    // Attempt 2: settings-storage now rejects — stale _hasHydrated=true must NOT mask failure
    attempt = 2;
    await expect(bootstrapAppPersistence({ force: true })).rejects.toThrow(
      'Settings store read failed on attempt 2'
    );
    expect(isPersistenceHydrated()).toBe(false);
    expect(getPersistenceBootState().error).toBe('Settings store read failed on attempt 2');
    expect(setItemSpy).not.toHaveBeenCalled();

    // Attempt 3: all reads succeed
    attempt = 3;
    await bootstrapAppPersistence({ force: true });
    expect(isPersistenceHydrated()).toBe(true);
    expect(getPersistenceBootState()).toEqual({ isHydrated: true, error: null });
    expect(useSettingsStore.getState().vaultRoot).toBe('/partial/vault');
    expect(setItemSpy).not.toHaveBeenCalled();

    const stores = [
      useSettingsStore,
      useAppStore,
      useTaskStore,
      useProjectStore,
      useHabitStore,
      useJournalStore,
      useFocusStore,
      useActivityStore,
      useSyncStore,
    ];
    for (const store of stores) {
      expect(store.persist.hasHydrated()).toBe(true);
      expect((store.getState() as { _hasHydrated: boolean })._hasHydrated).toBe(true);
    }
  });

  it('guards against concurrent bootstrapAppPersistence({ force: true }) bootEpoch race so superseded failures do not clobber hydrated state', async () => {
    const driver = new MemoryDriver();
    await driver.setItem(
      'settings-storage',
      JSON.stringify({ state: { theme: 'midnight', vaultRoot: '/epoch/vault' }, version: 0 })
    );

    let initCall = 0;
    let releaseFirstInit!: () => void;
    const firstInitBlocked = new Promise<void>((resolve) => {
      releaseFirstInit = resolve;
    });

    const raceDriver: IStorageDriver = {
      name: 'EpochRaceDriver',
      init: async () => {
        initCall++;
        if (initCall === 1) {
          await firstInitBlocked;
          throw new Error('Stale superseded init failure');
        }
        await driver.init();
      },
      getItem: (k) => driver.getItem(k),
      setItem: (k, v) => driver.setItem(k, v),
      removeItem: (k) => driver.removeItem(k),
      getAllKeys: () => driver.getAllKeys(),
      batchSet: (e) => driver.batchSet(e),
      dumpAll: () => driver.dumpAll(),
      restoreAll: (d) => driver.restoreAll(d),
      close: () => driver.close(),
    };

    setActiveStorageDriver(raceDriver);

    // Start slow/failing run 1 (epoch 1)
    const firstRun = bootstrapAppPersistence({ force: true });
    await Promise.resolve();

    // Supersede immediately with run 2 (epoch 2)
    await bootstrapAppPersistence({ force: true });
    expect(getPersistenceBootState()).toEqual({ isHydrated: true, error: null });
    expect(useSettingsStore.getState().vaultRoot).toBe('/epoch/vault');

    // Now unblock run 1 so it rejects after run 2 succeeded
    releaseFirstInit();
    await expect(firstRun).rejects.toThrow('Stale superseded init failure');

    // Boot state MUST remain hydrated with null error
    expect(isPersistenceHydrated()).toBe(true);
    expect(getPersistenceBootState()).toEqual({ isHydrated: true, error: null });
  });

  it('surfaces non-Error string rejection from driver.getItem() in <App /> boot-error without overwriting persisted data', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Offline in test')));
    const driver = new MemoryDriver();
    const persistedSettings = JSON.stringify({
      state: { theme: 'ocean', vaultRoot: '/non-error/vault' },
      version: 0,
    });
    await driver.setItem('settings-storage', persistedSettings);

    const setItemSpy = vi.spyOn(driver, 'setItem');
    const stringRejectDriver: IStorageDriver = {
      name: 'StringRejectDriver',
      init: () => driver.init(),
      getItem: async (k) => {
        if (k === 'settings-storage') {
          return Promise.reject('SQLite IPC string error');
        }
        return driver.getItem(k);
      },
      setItem: (k, v) => driver.setItem(k, v),
      removeItem: (k) => driver.removeItem(k),
      getAllKeys: () => driver.getAllKeys(),
      batchSet: (e) => driver.batchSet(e),
      dumpAll: () => driver.dumpAll(),
      restoreAll: (d) => driver.restoreAll(d),
      close: () => driver.close(),
    };
    setActiveStorageDriver(stringRejectDriver);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root: Root = createRoot(container);

    try {
      await act(async () => {
        root.render(<App />);
      });

      await act(async () => {
        await expect(bootstrapAppPersistence()).rejects.toThrow('SQLite IPC string error');
      });

      expect(getPersistenceBootState()).toEqual({
        isHydrated: false,
        error: 'SQLite IPC string error',
      });
      const errorPanel = container.querySelector('[data-testid="boot-error"]');
      expect(errorPanel).not.toBeNull();
      expect(errorPanel?.textContent).toContain('SQLite IPC string error');
      expect(setItemSpy).not.toHaveBeenCalled();
      expect(await driver.getItem('settings-storage')).toBe(persistedSettings);
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      vi.unstubAllGlobals();
    }
  });

  it('blocks window offline listener before hydration', () => {
    useSyncStore.setState({ mode: 'google-drive', status: 'idle' });
    const checkAuthSpy = vi.spyOn(useSyncStore.getState(), 'checkAuthAndStatus');

    window.dispatchEvent(new Event('offline'));
    expect(checkAuthSpy).not.toHaveBeenCalled();
    expect(useSyncStore.getState().status).toBe('idle');
  });
});
