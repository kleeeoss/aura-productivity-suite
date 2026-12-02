import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../App';
import {
  migrateLegacyLocalStorageToSqlite,
  setMigrationSnapshotWriterForTest,
  SQLITE_MIGRATION_SENTINEL_KEY,
  STRUCTURED_STORAGE_KEYS,
} from '../storage/sqliteMigration';
import {
  bootstrapAppPersistence,
  isPersistenceHydrated,
  resetPersistenceBootstrapForTests,
} from '../storage/bootstrap';
import { MemoryDriver } from '../storage/MemoryDriver';
import { LocalStorageDriver } from '../storage/LocalStorageDriver';
import { TauriSqliteDriver, type SqlExecutor } from '../storage/TauriSqliteDriver';
import { MemoryVaultDriver } from '../storage/MemoryVaultDriver';
import { setActiveStorageDriver, resetActiveStorageDriver } from '../storage/storageRegistry';
import type { IStorageDriver } from '../storage/IStorageDriver';
import { useAppStore } from '../store/useAppStore';
import { useTaskStore } from '../store/useTaskStore';
import { useHabitStore } from '../store/useHabitStore';
import { useJournalStore } from '../store/useJournalStore';
import { useFocusStore } from '../store/useFocusStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useActivityStore } from '../store/useActivityStore';
import { useSyncStore } from '../store/useSyncStore';
import { useNoteStore } from '../store/useNoteStore';
import {
  F9_SAMPLE_AVATAR_BASE64,
  LEGACY_LOCALSTORAGE_SNAPSHOT,
} from './fixtures/f9Fixtures';

const mockInvoke = vi.hoisted(() => vi.fn());

vi.mock('@tauri-apps/api/core', () => ({
  invoke: mockInvoke,
}));

class TransactionalMockSqlExecutor implements SqlExecutor {
  private committed = new Map<string, string>();
  private txDraft: Map<string, string> | null = null;
  public failOnKey: string | null = null;
  public executedSql: string[] = [];

  private activeStore(): Map<string, string> {
    return this.txDraft ?? this.committed;
  }

  async execute(sql: string, bindValues?: unknown[]): Promise<{ rowsAffected: number }> {
    const trimmed = sql.trim();
    this.executedSql.push(trimmed);

    if (trimmed === 'BEGIN TRANSACTION;') {
      this.txDraft = new Map(this.committed);
      return { rowsAffected: 0 };
    }
    if (trimmed === 'COMMIT;') {
      if (this.txDraft) {
        this.committed = this.txDraft;
        this.txDraft = null;
      }
      return { rowsAffected: 0 };
    }
    if (trimmed === 'ROLLBACK;') {
      this.txDraft = null;
      return { rowsAffected: 0 };
    }
    if (trimmed.startsWith('INSERT INTO aura_kv_store')) {
      const key = String(bindValues?.[0] ?? '');
      const val = String(bindValues?.[1] ?? '');
      if (this.failOnKey && key === this.failOnKey) {
        throw new Error(`SQLITE_IOERR simulated failure at ${key}`);
      }
      this.activeStore().set(key, val);
      return { rowsAffected: 1 };
    }
    if (trimmed.startsWith('DELETE FROM aura_kv_store WHERE key =')) {
      const key = String(bindValues?.[0] ?? '');
      const existed = this.activeStore().delete(key);
      return { rowsAffected: existed ? 1 : 0 };
    }
    if (trimmed === 'DELETE FROM aura_kv_store;') {
      const count = this.activeStore().size;
      this.activeStore().clear();
      return { rowsAffected: count };
    }
    return { rowsAffected: 0 };
  }

  async select<T>(sql: string, bindValues?: unknown[]): Promise<T> {
    const trimmed = sql.trim();
    const store = this.activeStore();
    if (trimmed.startsWith('SELECT value FROM aura_kv_store WHERE key =')) {
      const key = String(bindValues?.[0] ?? '');
      const val = store.get(key);
      return (val !== undefined ? [{ value: val }] : []) as unknown as T;
    }
    if (trimmed.startsWith('SELECT key FROM aura_kv_store')) {
      const rows = Array.from(store.keys())
        .sort()
        .map((key) => ({ key }));
      return rows as unknown as T;
    }
    if (trimmed.startsWith('SELECT key, value FROM aura_kv_store')) {
      const rows = Array.from(store.entries()).map(([key, value]) => ({ key, value }));
      return rows as unknown as T;
    }
    return [] as unknown as T;
  }

  async close(): Promise<void> {}

  getCommittedSnapshot(): Record<string, string> {
    return Object.fromEntries(this.committed.entries());
  }
}

async function resetAllStoreFlags(): Promise<void> {
  const scratch = new MemoryDriver();
  await scratch.init();
  setActiveStorageDriver(scratch);
  await Promise.all([
    Promise.resolve(
      useSettingsStore.setState({
        theme: 'glass',
        vaultRoot: 'AURA Notes',
        _hasHydrated: false,
      })
    ),
    Promise.resolve(
      useAppStore.setState({ activeTab: 'dashboard', userName: 'User', avatar: null, _hasHydrated: false })
    ),
    Promise.resolve(useTaskStore.setState({ tasks: [], projects: [], _hasHydrated: false })),
    Promise.resolve(useHabitStore.setState({ habits: [], achievements: [], _hasHydrated: false })),
    Promise.resolve(useJournalStore.setState({ entries: {}, _hasHydrated: false })),
    Promise.resolve(useFocusStore.setState({ totalFocusTime: 0, sessionHistory: [], _hasHydrated: false })),
    Promise.resolve(useActivityStore.setState({ activities: [], _hasHydrated: false })),
    Promise.resolve(useSyncStore.setState({ mode: 'local-only', status: 'local-only', _hasHydrated: false })),
  ]);
  useNoteStore.setState({ vaultRoot: 'AURA Notes' });
  resetActiveStorageDriver();
}

describe('F6: Zero-Loss Atomic localStorage -> SQLite Migration', () => {
  beforeEach(async () => {
    mockInvoke.mockReset();
    setMigrationSnapshotWriterForTest(null);
    resetPersistenceBootstrapForTests();
    await resetAllStoreFlags();
    localStorage.clear();
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    delete (window as unknown as Record<string, unknown>).__TAURI__;
  });

  afterEach(() => {
    setMigrationSnapshotWriterForTest(null);
    resetPersistenceBootstrapForTests();
    resetActiveStorageDriver();
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    delete (window as unknown as Record<string, unknown>).__TAURI__;
    vi.unstubAllGlobals();
  });

  it('migrates all 8 structured stores atomically into TauriSqliteDriver, writes snapshot FIRST, and preserves localStorage', async () => {
    const legacyFixtures: Record<string, string> = {
      'settings-storage': JSON.stringify({
        state: { theme: 'midnight', vaultRoot: '/vault/mig' },
        version: 0,
      }),
      'app-storage-v2': JSON.stringify({
        state: { activeTab: 'tasks', userName: 'Grace Hopper', avatar: 'data:image/png;base64,AAA' },
        version: 0,
      }),
      'task-storage': JSON.stringify({
        state: {
          tasks: [
            {
              id: 't-mig-1',
              title: 'Migrated Task',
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
              id: 'h-mig-1',
              name: 'Hydrate SQLite',
              color: '#10b981',
              completedDates: ['2026-01-01'],
              bestStreak: 1,
              createdAt: '2026-01-01T00:00:00.000Z',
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
              morningIntentions: 'Zero loss',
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
        state: { totalFocusTime: 95, sessionHistory: [] },
        version: 0,
      }),
      'activity-storage': JSON.stringify({
        state: { activities: [{ id: 'a-1', type: 'task', title: 'Logged', timestamp: '2026-01-01T00:00:00.000Z' }] },
        version: 0,
      }),
      'aura-sync-store': JSON.stringify({
        state: { mode: 'google-drive', userEmail: 'grace@example.com' },
        version: 0,
      }),
    };

    for (const [k, v] of Object.entries(legacyFixtures)) {
      localStorage.setItem(k, v);
    }

    const executor = new TransactionalMockSqlExecutor();
    const driver = new TauriSqliteDriver('sqlite:test.db', executor);
    const callOrder: string[] = [];
    const origBatchSet = driver.batchSet.bind(driver);
    vi.spyOn(driver, 'batchSet').mockImplementation(async (entries) => {
      callOrder.push('batchSet');
      return origBatchSet(entries);
    });

    let capturedFilename = '';
    let capturedPayload = '';
    setMigrationSnapshotWriterForTest(async (filename, payload) => {
      callOrder.push('snapshot');
      capturedFilename = filename;
      capturedPayload = payload;
      return `C:\\AppData\\backups\\${filename}`;
    });

    setActiveStorageDriver(driver);
    await bootstrapAppPersistence();

    expect(callOrder).toEqual(['snapshot', 'batchSet']);
    expect(capturedFilename).toMatch(/^pre-sqlite-migration-.*\.json$/);
    const parsedSnapshot = JSON.parse(capturedPayload);
    const expectedMigratedKeys = STRUCTURED_STORAGE_KEYS.filter((k) => k in legacyFixtures);
    expect(parsedSnapshot.schemaVersion).toBe(2);
    expect(Object.keys(parsedSnapshot.structuredKeys).sort()).toEqual([...expectedMigratedKeys].sort());

    // Sentinel and all legacy structured keys written in SQLite
    const committed = executor.getCommittedSnapshot();
    expect(committed[SQLITE_MIGRATION_SENTINEL_KEY]).toBeDefined();
    expect(JSON.parse(committed[SQLITE_MIGRATION_SENTINEL_KEY]).completed).toBe(true);
    for (const key of expectedMigratedKeys) {
      expect(committed[key]).toBe(legacyFixtures[key]);
    }

    // Stores hydrated cleanly
    expect(isPersistenceHydrated()).toBe(true);
    expect(useSettingsStore.getState().vaultRoot).toBe('/vault/mig');
    expect(useAppStore.getState().userName).toBe('Grace Hopper');
    expect(useTaskStore.getState().tasks[0].title).toBe('Migrated Task');
    expect(useHabitStore.getState().habits[0].name).toBe('Hydrate SQLite');
    expect(useJournalStore.getState().entries['2026-01-01'].morningIntentions).toBe('Zero loss');
    expect(useFocusStore.getState().totalFocusTime).toBe(95);
    expect(useActivityStore.getState().activities).toHaveLength(1);
    expect(useSyncStore.getState().mode).toBe('google-drive');

    // Legacy localStorage preserved as read-only safety fallback
    for (const [k, v] of Object.entries(legacyFixtures)) {
      expect(localStorage.getItem(k)).toBe(v);
    }
  });

  it('migrates v1 fallbacks (journal-storage, focus-storage) and wraps raw unwrapped objects into { state, version: 0 } while preferring v2 when present', async () => {
    // Raw unwrapped legacy v1 journal object
    localStorage.setItem(
      'journal-storage',
      JSON.stringify({
        entries: {
          '2025-12-31': {
            id: 'j-v1',
            date: '2025-12-31',
            morningIntentions: 'Legacy v1 journal',
            goals: '',
            gratitude: '',
            mood: null,
            energyLevel: null,
            sleepHours: null,
            stressLevel: null,
            eveningReflections: '',
            wins: '',
            challenges: '',
            lessonsLearned: '',
            tomorrowPriorities: '',
            createdAt: '2025-12-31T00:00:00.000Z',
            updatedAt: '2025-12-31T00:00:00.000Z',
          },
        },
      })
    );
    // Both focus-storage (v1) and focus-storage-v2 present -> v2 must win
    localStorage.setItem('focus-storage', JSON.stringify({ totalFocusTime: 10 }));
    localStorage.setItem(
      'focus-storage-v2',
      JSON.stringify({ state: { totalFocusTime: 250, sessionHistory: [] }, version: 0 })
    );

    const driver = new MemoryDriver();
    const res = await migrateLegacyLocalStorageToSqlite(driver, {
      snapshotWriter: async (f) => `/backups/${f}`,
    });

    expect(res.migrated).toBe(true);
    expect(res.legacyAliasesUsed).toEqual({ 'journal-storage-v2': 'journal-storage' });

    const migratedJournal = JSON.parse((await driver.getItem('journal-storage-v2'))!);
    expect(migratedJournal.version).toBe(0);
    expect(migratedJournal.state.entries['2025-12-31'].morningIntentions).toBe('Legacy v1 journal');

    const migratedFocus = JSON.parse((await driver.getItem('focus-storage-v2'))!);
    expect(migratedFocus.state.totalFocusTime).toBe(250);
  });

  it('excludes note-storage and other non-SQLite keys from SQLite, and excludes aura-oauth-tokens from disk snapshot', async () => {
    localStorage.setItem(
      'task-storage',
      JSON.stringify({ state: { tasks: [], projects: [] }, version: 0 })
    );
    localStorage.setItem(
      'note-storage',
      JSON.stringify({ state: { notes: [{ id: 'n1', title: 'Secret Note', content: 'Body' }] } })
    );
    localStorage.setItem('aura_notes_migrated_v12', 'true');
    localStorage.setItem('aura-media-url', 'https://open.spotify.com/track/123');
    localStorage.setItem(
      'aura-oauth-tokens',
      JSON.stringify({ accessToken: 'SUPER_SECRET_ACCESS', refreshToken: 'SUPER_SECRET_REFRESH' })
    );
    localStorage.setItem('aura-sync-manifest-backup', JSON.stringify({ fileHashes: {} }));

    let snapshotJson = '';
    const driver = new MemoryDriver();
    await migrateLegacyLocalStorageToSqlite(driver, {
      snapshotWriter: async (filename, payload) => {
        snapshotJson = payload;
        return `/backups/${filename}`;
      },
    });

    const sqliteKeys = await driver.getAllKeys();
    expect(sqliteKeys).toContain('task-storage');
    expect(sqliteKeys).toContain(SQLITE_MIGRATION_SENTINEL_KEY);
    expect(sqliteKeys).not.toContain('note-storage');
    expect(sqliteKeys).not.toContain('aura_notes_migrated_v12');
    expect(sqliteKeys).not.toContain('aura-media-url');
    expect(sqliteKeys).not.toContain('aura-oauth-tokens');
    expect(sqliteKeys).not.toContain('aura-sync-manifest-backup');

    expect(snapshotJson).not.toContain('SUPER_SECRET_ACCESS');
    expect(snapshotJson).not.toContain('SUPER_SECRET_REFRESH');
    expect(snapshotJson).not.toContain('aura-oauth-tokens');
    const parsed = JSON.parse(snapshotJson);
    expect(parsed.auxiliaryKeys['note-storage']).toBeDefined();
    expect(parsed.auxiliaryKeys['aura_notes_migrated_v12']).toBe('true');
  });

  it('enforces strict idempotency across sentinel-present, sqlite-non-empty, LocalStorageDriver, and empty localStorage', async () => {
    localStorage.setItem(
      'task-storage',
      JSON.stringify({ state: { tasks: [{ id: 'ls-1', title: 'LS' }], projects: [] }, version: 0 })
    );

    // 1. LocalStorageDriver -> no-op
    const lsDriver = new LocalStorageDriver();
    const resLs = await migrateLegacyLocalStorageToSqlite(lsDriver);
    expect(resLs.migrated).toBe(false);
    expect(resLs.skippedReason).toBe('local-storage-driver');

    // 2. First migration succeeds -> second call skips via sentinel-present
    const memDriver = new MemoryDriver();
    const writerSpy = vi.fn(async (f: string) => `/backups/${f}`);
    const first = await migrateLegacyLocalStorageToSqlite(memDriver, { snapshotWriter: writerSpy });
    expect(first.migrated).toBe(true);
    expect(writerSpy).toHaveBeenCalledTimes(1);

    const second = await migrateLegacyLocalStorageToSqlite(memDriver, { snapshotWriter: writerSpy });
    expect(second.migrated).toBe(false);
    expect(second.skippedReason).toBe('sentinel-present');
    expect(writerSpy).toHaveBeenCalledTimes(1);

    // 3. Pre-populated SQLite without sentinel -> skips via sqlite-non-empty with zero writes
    const prePopulated = new MemoryDriver();
    const existingPayload = JSON.stringify({ state: { theme: 'ocean', vaultRoot: '/existing' }, version: 0 });
    await prePopulated.setItem('settings-storage', existingPayload);
    const setSpy = vi.spyOn(prePopulated, 'setItem');
    const batchSpy = vi.spyOn(prePopulated, 'batchSet');

    const third = await migrateLegacyLocalStorageToSqlite(prePopulated, { snapshotWriter: writerSpy });
    expect(third.migrated).toBe(false);
    expect(third.skippedReason).toBe('sqlite-non-empty');
    expect(setSpy).not.toHaveBeenCalled();
    expect(batchSpy).not.toHaveBeenCalled();
    expect(writerSpy).toHaveBeenCalledTimes(1);

    // 4. Empty localStorage + empty SQLite -> zero snapshot & zero SQLite writes
    localStorage.clear();
    const emptyDriver = new MemoryDriver();
    const emptyBatchSpy = vi.spyOn(emptyDriver, 'batchSet');
    const emptySetSpy = vi.spyOn(emptyDriver, 'setItem');
    const fourth = await migrateLegacyLocalStorageToSqlite(emptyDriver, { snapshotWriter: writerSpy });
    expect(fourth.migrated).toBe(false);
    expect(fourth.skippedReason).toBe('no-legacy-data');
    expect(emptyBatchSpy).not.toHaveBeenCalled();
    expect(emptySetSpy).not.toHaveBeenCalled();
    expect(writerSpy).toHaveBeenCalledTimes(1);
  });

  it('aborts with zero SQLite writes on snapshot failure, surfaces boot-error in <App />, and recovers on Retry', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Offline in test')));
    localStorage.setItem(
      'settings-storage',
      JSON.stringify({ state: { theme: 'forest', vaultRoot: '/retry/vault' }, version: 0 })
    );

    const driver = new MemoryDriver();
    const batchSpy = vi.spyOn(driver, 'batchSet');
    setActiveStorageDriver(driver);

    const vaultDriver = new MemoryVaultDriver();
    const vaultInitSpy = vi.spyOn(vaultDriver, 'init');
    useNoteStore.getState().setDriver(vaultDriver);

    let failSnapshot = true;
    setMigrationSnapshotWriterForTest(async (filename) => {
      if (failSnapshot) {
        failSnapshot = false;
        throw new Error('ENOSPC: disk full');
      }
      return `/backups/${filename}`;
    });

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root: Root = createRoot(container);

    try {
      await act(async () => {
        root.render(createElement(App));
      });

      await act(async () => {
        await expect(bootstrapAppPersistence()).rejects.toThrow('ENOSPC: disk full');
      });

      expect(batchSpy).not.toHaveBeenCalled();
      expect(await driver.getAllKeys()).toEqual([]);
      expect(isPersistenceHydrated()).toBe(false);
      expect(vaultInitSpy).not.toHaveBeenCalled();

      const errorPanel = container.querySelector('[data-testid="boot-error"]');
      expect(errorPanel).not.toBeNull();
      expect(errorPanel?.textContent).toContain('ENOSPC: disk full');

      const retryBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Retry')
      );
      expect(retryBtn).toBeDefined();

      await act(async () => {
        retryBtn?.click();
        await new Promise((r) => setTimeout(r, 25));
      });

      expect(container.querySelector('[data-testid="boot-error"]')).toBeNull();
      expect(isPersistenceHydrated()).toBe(true);
      expect(useSettingsStore.getState().theme).toBe('forest');
      expect(useSettingsStore.getState().vaultRoot).toBe('/retry/vault');
      expect(vaultInitSpy).toHaveBeenCalledWith('/retry/vault');
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      vi.unstubAllGlobals();
    }
  });

  it('rolls back SQLite transaction on mid-transaction failure, leaving sentinel unset and localStorage intact', async () => {
    const lsSettings = JSON.stringify({ state: { theme: 'sunset' }, version: 0 });
    const lsTasks = JSON.stringify({ state: { tasks: [{ id: 't1', title: 'Safe' }], projects: [] }, version: 0 });
    localStorage.setItem('settings-storage', lsSettings);
    localStorage.setItem('task-storage', lsTasks);

    const executor = new TransactionalMockSqlExecutor();
    executor.failOnKey = 'task-storage';
    const driver = new TauriSqliteDriver('sqlite:rollback.db', executor);

    await expect(
      migrateLegacyLocalStorageToSqlite(driver, {
        snapshotWriter: async (f) => `/backups/${f}`,
      })
    ).rejects.toThrow('SQLITE_IOERR simulated failure at task-storage');

    expect(executor.executedSql).toContain('ROLLBACK;');
    expect(executor.getCommittedSnapshot()).toEqual({});
    expect(await driver.getItem(SQLITE_MIGRATION_SENTINEL_KEY)).toBeNull();
    expect(localStorage.getItem('settings-storage')).toBe(lsSettings);
    expect(localStorage.getItem('task-storage')).toBe(lsTasks);
  });

  it('removes sentinel and rejects bootstrapAppPersistence() if read-back integrity check detects mismatch', async () => {
    localStorage.setItem(
      'settings-storage',
      JSON.stringify({ state: { theme: 'ocean' }, version: 0 })
    );

    const inner = new MemoryDriver();
    const corruptReadbackDriver: IStorageDriver = {
      name: 'CorruptReadbackDriver',
      init: () => inner.init(),
      getItem: async (key) => {
        if (key === 'settings-storage') {
          const val = await inner.getItem(key);
          return val ? '{"state":{"theme":"tampered"}}' : null;
        }
        return inner.getItem(key);
      },
      setItem: (k, v) => inner.setItem(k, v),
      removeItem: (k) => inner.removeItem(k),
      getAllKeys: () => inner.getAllKeys(),
      batchSet: (e) => inner.batchSet(e),
      dumpAll: () => inner.dumpAll(),
      restoreAll: (d) => inner.restoreAll(d),
      close: () => inner.close(),
    };

    setActiveStorageDriver(corruptReadbackDriver);
    await expect(bootstrapAppPersistence()).rejects.toThrow(/integrity check failed/i);
    expect(isPersistenceHydrated()).toBe(false);
    expect(await inner.getItem(SQLITE_MIGRATION_SENTINEL_KEY)).toBeNull();
    expect(await inner.getItem('settings-storage')).toBeNull();
  });

  it('rolls back all written batchEntries keys on read-back corruption so bootstrapAppPersistence({ force: true }) Retry recovers cleanly from intact localStorage', async () => {
    const lsSettings = JSON.stringify({ state: { theme: 'ocean', vaultRoot: '/retry/ok' }, version: 0 });
    const lsTasks = JSON.stringify({
      state: { tasks: [{ id: 't-retry-1', title: 'Intact LS Task' }], projects: [] },
      version: 0,
    });
    localStorage.setItem('settings-storage', lsSettings);
    localStorage.setItem('task-storage', lsTasks);

    const inner = new MemoryDriver();
    let corruptNextBatch = true;
    const corruptWriteDriver: IStorageDriver = {
      name: 'CorruptWriteDriver',
      init: () => inner.init(),
      getItem: (k) => inner.getItem(k),
      setItem: (k, v) => inner.setItem(k, v),
      removeItem: (k) => inner.removeItem(k),
      getAllKeys: () => inner.getAllKeys(),
      batchSet: async (entries) => {
        if (corruptNextBatch) {
          corruptNextBatch = false;
          await inner.batchSet({
            ...entries,
            'task-storage': '{corrupt-persisted',
          });
          return;
        }
        await inner.batchSet(entries);
      },
      dumpAll: () => inner.dumpAll(),
      restoreAll: (d) => inner.restoreAll(d),
      close: () => inner.close(),
    };

    setActiveStorageDriver(corruptWriteDriver);
    await expect(bootstrapAppPersistence()).rejects.toThrow(/integrity check failed/i);

    // Every key written in batchEntries (not just the sentinel) must be rolled back
    expect(isPersistenceHydrated()).toBe(false);
    expect(await inner.getItem(SQLITE_MIGRATION_SENTINEL_KEY)).toBeNull();
    expect(await inner.getItem('settings-storage')).toBeNull();
    expect(await inner.getItem('task-storage')).toBeNull();
    expect(await inner.getAllKeys()).toEqual([]);

    // Retry must cleanly re-migrate from intact localStorage
    await bootstrapAppPersistence({ force: true });
    expect(isPersistenceHydrated()).toBe(true);
    expect(useSettingsStore.getState().theme).toBe('ocean');
    expect(useSettingsStore.getState().vaultRoot).toBe('/retry/ok');
    expect(useTaskStore.getState().tasks[0].title).toBe('Intact LS Task');
    expect(await inner.getItem(SQLITE_MIGRATION_SENTINEL_KEY)).not.toBeNull();
  });

  it('invokes Tauri write_migration_snapshot command when running inside Tauri runtime', async () => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    mockInvoke.mockResolvedValueOnce('C:\\Users\\Test\\AppData\\Roaming\\Aura\\backups\\snap.json');

    localStorage.setItem(
      'app-storage-v2',
      JSON.stringify({ state: { activeTab: 'notes', userName: 'Ada', avatar: null }, version: 0 })
    );

    const driver = new MemoryDriver();
    const res = await migrateLegacyLocalStorageToSqlite(driver);

    expect(res.migrated).toBe(true);
    expect(res.snapshotPath).toBe('C:\\Users\\Test\\AppData\\Roaming\\Aura\\backups\\snap.json');
    expect(mockInvoke).toHaveBeenCalledTimes(1);
    const [cmd, args] = mockInvoke.mock.calls[0];
    expect(cmd).toBe('write_migration_snapshot');
    expect(args.filename).toMatch(/^pre-sqlite-migration-.*\.json$/);
    expect(() => JSON.parse(args.payload)).not.toThrow();
  });

  it('migrates full LEGACY_LOCALSTORAGE_SNAPSHOT end-to-end into TauriSqliteDriver, excludes non-SQLite/OAuth keys, and preserves localStorage', async () => {
    for (const [k, v] of Object.entries(LEGACY_LOCALSTORAGE_SNAPSHOT)) {
      localStorage.setItem(k, v);
    }

    const executor = new TransactionalMockSqlExecutor();
    const driver = new TauriSqliteDriver('sqlite:f9-full.db', executor);
    setActiveStorageDriver(driver);

    let capturedSnapshot = '';
    setMigrationSnapshotWriterForTest(async (filename, payload) => {
      capturedSnapshot = payload;
      return `/backups/${filename}`;
    });

    await bootstrapAppPersistence();

    expect(isPersistenceHydrated()).toBe(true);

    // Snapshot verification: contains structuredKeys + auxiliaryKeys, zero OAuth secrets
    const expectedFullKeys = STRUCTURED_STORAGE_KEYS.filter(
      (k) => k in LEGACY_LOCALSTORAGE_SNAPSHOT
    );
    const snapshot = JSON.parse(capturedSnapshot);
    expect(snapshot.schemaVersion).toBe(2);
    expect(Object.keys(snapshot.structuredKeys).sort()).toEqual([...expectedFullKeys].sort());
    expect(snapshot.auxiliaryKeys['note-storage']).toBe(LEGACY_LOCALSTORAGE_SNAPSHOT['note-storage']);
    expect(snapshot.auxiliaryKeys['aura_notes_migrated_v12']).toBe('true');
    expect(capturedSnapshot).not.toContain('aura-oauth-tokens');
    expect(capturedSnapshot).not.toContain('f9-secret-access-token');
    expect(capturedSnapshot).not.toContain('f9-secret-refresh-token');

    // SQLite contents: all legacy structured keys + sentinel present; excluded keys absent
    const committed = executor.getCommittedSnapshot();
    expect(committed[SQLITE_MIGRATION_SENTINEL_KEY]).toBeDefined();
    for (const key of expectedFullKeys) {
      expect(committed[key]).toBe(LEGACY_LOCALSTORAGE_SNAPSHOT[key]);
    }
    expect(committed['note-storage']).toBeUndefined();
    expect(committed['aura_notes_migrated_v12']).toBeUndefined();
    expect(committed['aura-media-url']).toBeUndefined();
    expect(committed['aura-oauth-tokens']).toBeUndefined();
    expect(committed['aura-sync-manifest-backup']).toBeUndefined();
    expect(committed['unrelated-ui-pref']).toBeUndefined();

    // All 8 Zustand stores hydrated cleanly (and v2 precedence kept over v1 keys)
    expect(useSettingsStore.getState().theme).toBe('midnight');
    expect(useSettingsStore.getState().vaultRoot).toBe('/legacy/vault/AURA Notes');
    expect(useSettingsStore.getState().focusSpaces.some((s) => s.id === 'custom-f9-space')).toBe(true);
    expect(useAppStore.getState().userName).toBe('Ada Lovelace');
    expect(useAppStore.getState().avatar).toBe(F9_SAMPLE_AVATAR_BASE64);
    expect(useTaskStore.getState().tasks).toHaveLength(2);
    expect(useTaskStore.getState().projects).toHaveLength(2);
    expect(useHabitStore.getState().habits[0].bestStreak).toBe(7);
    expect(useHabitStore.getState().achievements).toContain('7_day_streak');
    expect(useJournalStore.getState().entries['2026-01-12']?.morningIntentions).toContain('SQLite');
    expect(useJournalStore.getState().entries['2025-11-01']).toBeUndefined();
    expect(useFocusStore.getState().totalFocusTime).toBe(245);
    expect(useFocusStore.getState().sessionHistory).toHaveLength(1);
    expect(useActivityStore.getState().activities).toHaveLength(2);
    expect(useSyncStore.getState().mode).toBe('google-drive');
    expect(useSyncStore.getState().userEmail).toBe('ada@analytical.engine');

    // localStorage preserved intact as read-only fallback
    for (const [k, v] of Object.entries(LEGACY_LOCALSTORAGE_SNAPSHOT)) {
      expect(localStorage.getItem(k)).toBe(v);
    }
  });

  it('rolls back all written entries and sentinel when driver.getItem throws during read-back verification, and recovers on force: true Retry', async () => {
    const lsSettings = JSON.stringify({ state: { theme: 'forest', vaultRoot: '/ipc/retry' }, version: 0 });
    const lsTasks = JSON.stringify({
      state: { tasks: [{ id: 't-ipc-1', title: 'Survive Readback Throw' }], projects: [] },
      version: 0,
    });
    localStorage.setItem('settings-storage', lsSettings);
    localStorage.setItem('task-storage', lsTasks);

    const executor = new TransactionalMockSqlExecutor();
    const inner = new TauriSqliteDriver('sqlite:readback-throw.db', executor);
    let throwOnReadback = true;
    const ipcFlakyDriver: IStorageDriver = {
      name: 'TauriSqliteDriver',
      init: () => inner.init(),
      getItem: async (key) => {
        if (throwOnReadback && key === 'task-storage') {
          throwOnReadback = false;
          throw new Error('IPC channel disconnected during read-back');
        }
        return inner.getItem(key);
      },
      setItem: (k, v) => inner.setItem(k, v),
      removeItem: (k) => inner.removeItem(k),
      getAllKeys: () => inner.getAllKeys(),
      batchSet: (e) => inner.batchSet(e),
      dumpAll: () => inner.dumpAll(),
      restoreAll: (d) => inner.restoreAll(d),
      close: () => inner.close(),
    };

    setMigrationSnapshotWriterForTest(async (f) => `/backups/${f}`);
    setActiveStorageDriver(ipcFlakyDriver);

    await expect(bootstrapAppPersistence()).rejects.toThrow(
      /SQLite migration integrity check failed for key "task-storage".*IPC channel disconnected/
    );

    expect(isPersistenceHydrated()).toBe(false);
    expect(executor.getCommittedSnapshot()).toEqual({});
    expect(await inner.getItem(SQLITE_MIGRATION_SENTINEL_KEY)).toBeNull();
    expect(await inner.getItem('settings-storage')).toBeNull();
    expect(await inner.getItem('task-storage')).toBeNull();

    // Retry with force: true recovers cleanly without sentinel blocking it
    await bootstrapAppPersistence({ force: true });
    expect(isPersistenceHydrated()).toBe(true);
    expect(useSettingsStore.getState().theme).toBe('forest');
    expect(useSettingsStore.getState().vaultRoot).toBe('/ipc/retry');
    expect(useTaskStore.getState().tasks[0].title).toBe('Survive Readback Throw');
    expect(await inner.getItem(SQLITE_MIGRATION_SENTINEL_KEY)).not.toBeNull();
  });

  it('aborts after writing safety snapshot and before driver.batchSet() on corrupt or non-object JSON in legacy localStorage', async () => {
    localStorage.setItem('settings-storage', JSON.stringify({ state: { theme: 'ocean' }, version: 0 }));
    localStorage.setItem('task-storage', '{corrupt-legacy-json');

    const driver = new MemoryDriver();
    const batchSpy = vi.spyOn(driver, 'batchSet');
    const snapshotSpy = vi.fn(async (f: string) => `/backups/${f}`);

    await expect(
      migrateLegacyLocalStorageToSqlite(driver, { snapshotWriter: snapshotSpy })
    ).rejects.toThrow(/invalid JSON in legacy key "task-storage"/i);

    expect(snapshotSpy).toHaveBeenCalledTimes(1);
    expect(batchSpy).not.toHaveBeenCalled();
    expect(await driver.getAllKeys()).toEqual([]);

    // Non-object JSON array payload also aborts after snapshot & before batchSet
    localStorage.setItem('task-storage', JSON.stringify(['not', 'an', 'object']));
    await expect(
      migrateLegacyLocalStorageToSqlite(driver, { snapshotWriter: snapshotSpy })
    ).rejects.toThrow(/must be a JSON object/i);

    expect(snapshotSpy).toHaveBeenCalledTimes(2);
    expect(batchSpy).not.toHaveBeenCalled();
    expect(await driver.getAllKeys()).toEqual([]);
  });

  it('enforces strict end-to-end idempotency across repeated bootstrapAppPersistence() and force: true after post-migration SQLite edits', async () => {
    for (const [k, v] of Object.entries(LEGACY_LOCALSTORAGE_SNAPSHOT)) {
      localStorage.setItem(k, v);
    }

    const executor = new TransactionalMockSqlExecutor();
    const driver = new TauriSqliteDriver('sqlite:idempotent.db', executor);
    const snapshotSpy = vi.fn(async (f: string) => `/backups/${f}`);
    setMigrationSnapshotWriterForTest(snapshotSpy);
    setActiveStorageDriver(driver);

    await bootstrapAppPersistence();
    expect(snapshotSpy).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().userName).toBe('Ada Lovelace');

    // Mutate SQLite via store actions (post-migration user edits) while stale localStorage remains unchanged
    useAppStore.setState({ userName: 'Grace Hopper Post-Migration' });
    useSettingsStore.setState({ theme: 'cyber-cli' });
    await new Promise((r) => setTimeout(r, 30));
    expect(await driver.getItem('app-storage-v2')).toContain('Grace Hopper Post-Migration');
    expect(await driver.getItem('settings-storage')).toContain('cyber-cli');

    // Reset in-memory Zustand state using a scratch driver so resetting memory does NOT write back to SQLite
    const scratch = new MemoryDriver();
    await scratch.init();
    setActiveStorageDriver(scratch);
    useAppStore.setState({ userName: 'User', _hasHydrated: false });
    useSettingsStore.setState({ theme: 'glass', _hasHydrated: false });
    setActiveStorageDriver(driver);

    await bootstrapAppPersistence({ force: true });
    await bootstrapAppPersistence({ force: true });

    expect(snapshotSpy).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().userName).toBe('Grace Hopper Post-Migration');
    expect(useSettingsStore.getState().theme).toBe('cyber-cli');
  });

  it('hydrates end-to-end from pre-populated SQLite without sentinel (sqlite-non-empty) and ignores older localStorage with zero writes', async () => {
    localStorage.setItem(
      'settings-storage',
      JSON.stringify({ state: { theme: 'sunset', vaultRoot: '/older/ls/vault' }, version: 0 })
    );
    localStorage.setItem(
      'app-storage-v2',
      JSON.stringify({ state: { activeTab: 'habits', userName: 'Older LS User', avatar: null }, version: 0 })
    );

    const executor = new TransactionalMockSqlExecutor();
    const driver = new TauriSqliteDriver('sqlite:non-empty.db', executor);
    await driver.init();
    await driver.batchSet({
      'settings-storage': JSON.stringify({
        state: { theme: 'cyber-cli', vaultRoot: '/newer/sqlite/vault' },
        version: 0,
      }),
      'app-storage-v2': JSON.stringify({
        state: { activeTab: 'notes', userName: 'SQLite Primary User', avatar: null },
        version: 0,
      }),
    });

    const batchSpy = vi.spyOn(driver, 'batchSet');
    const setItemSpy = vi.spyOn(driver, 'setItem');
    const snapshotSpy = vi.fn(async (f: string) => `/backups/${f}`);
    setMigrationSnapshotWriterForTest(snapshotSpy);
    setActiveStorageDriver(driver);

    await bootstrapAppPersistence();

    expect(isPersistenceHydrated()).toBe(true);
    expect(snapshotSpy).not.toHaveBeenCalled();
    expect(batchSpy).not.toHaveBeenCalled();
    expect(setItemSpy).not.toHaveBeenCalled();
    expect(await driver.getItem(SQLITE_MIGRATION_SENTINEL_KEY)).toBeNull();
    expect(useSettingsStore.getState().theme).toBe('cyber-cli');
    expect(useSettingsStore.getState().vaultRoot).toBe('/newer/sqlite/vault');
    expect(useAppStore.getState().userName).toBe('SQLite Primary User');
  });
});
