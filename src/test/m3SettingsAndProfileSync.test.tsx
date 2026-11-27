import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import JSZip from 'jszip';
import Settings from '../views/Settings';
import { ToastProvider } from '../contexts/ToastContext';
import { validateBackupData } from '../utils/productivityMath';
import { AuraPackageExporter } from '../sync/AuraPackageExporter';
import { AuraPackageImporter } from '../sync/AuraPackageImporter';
import { mergeSettings } from '../sync/crdt';
import { computeSha256 } from '../sync/crypto';
import { MemoryDriver } from '../storage/MemoryDriver';
import { MemoryVaultDriver } from '../storage/MemoryVaultDriver';
import { TauriSqliteDriver, type SqlExecutor } from '../storage/TauriSqliteDriver';
import { setActiveStorageDriver, resetActiveStorageDriver } from '../storage/storageRegistry';
import { SQLITE_MIGRATION_SENTINEL_KEY } from '../storage/sqliteMigration';
import { useAppStore } from '../store/useAppStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useTaskStore } from '../store/useTaskStore';
import { useHabitStore } from '../store/useHabitStore';
import { useJournalStore } from '../store/useJournalStore';
import { useFocusStore } from '../store/useFocusStore';
import { useActivityStore } from '../store/useActivityStore';
import { useSyncStore } from '../store/useSyncStore';
import { useNoteStore } from '../store/useNoteStore';
import {
  createPreV2AuraSyncFixtureBytes,
  F9_SAMPLE_AVATAR_BASE64,
} from './fixtures/f9Fixtures';

function resetAllStores(): void {
  useAppStore.setState({
    activeTab: 'dashboard',
    isFocusModeActive: false,
    userName: 'User',
    avatar: null,
  });
  useSettingsStore.setState({
    theme: 'glass',
    mode: 'dark',
    font: 'theme',
    vaultRoot: 'AURA Notes',
    customClientId: '',
  });
  useTaskStore.setState({ tasks: [], projects: [] });
  useHabitStore.setState({ habits: [], achievements: [] });
  useJournalStore.setState({ entries: {} });
  useFocusStore.setState({ totalFocusTime: 0, sessionHistory: [], isActive: false, completionPrompt: null });
  useActivityStore.setState({ activities: [] });
  useSyncStore.setState({ mode: 'local-only', status: 'local-only', userEmail: null });
}

async function openSettingsSection(container: HTMLElement, sectionLabel: string) {
  const navBtn = Array.from(container.querySelectorAll('nav button')).find((b) =>
    b.textContent?.includes(sectionLabel)
  ) as HTMLButtonElement | undefined;
  if (navBtn) {
    await act(async () => {
      navBtn.click();
    });
  }
}

describe('F7 & F8: Settings Data Actions, Safety Snapshots & Profile Sync', () => {
  let memoryDriver: MemoryDriver;
  let memoryVault: MemoryVaultDriver;

  beforeEach(async () => {
    localStorage.clear();
    memoryDriver = new MemoryDriver();
    await memoryDriver.init();
    setActiveStorageDriver(memoryDriver);

    memoryVault = new MemoryVaultDriver();
    await memoryVault.init('/test-vault');
    useNoteStore.getState().setDriver(memoryVault);
    useNoteStore.setState({ vaultRoot: '/test-vault' });

    resetAllStores();
  });

  afterEach(() => {
    resetActiveStorageDriver();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('F8: Backup Sanitizer & Profile Sync Round-Trip', () => {
    it('validateBackupData accepts app-storage-v2, strips transient fields, and rejects invalid userName/avatar', () => {
      const validBackup = {
        'app-storage-v2': JSON.stringify({
          state: {
            activeTab: 'notes',
            userName: 'Ada Lovelace',
            avatar: 'data:image/png;base64,XYZ',
            isFocusModeActive: true,
            _hasHydrated: true,
          },
          version: 0,
        }),
        'focus-storage-v2': {
          state: {
            workDuration: 45,
            isActive: true,
            completionPrompt: { id: 'p1', timestamp: '2026-01-01' },
            _hasHydrated: true,
          },
          version: 0,
        },
      };

      const res = validateBackupData(validBackup);
      expect(res.valid).toBe(true);
      const appParsed = JSON.parse(res.sanitizedData!['app-storage-v2']);
      expect(appParsed.state.userName).toBe('Ada Lovelace');
      expect(appParsed.state.avatar).toBe('data:image/png;base64,XYZ');
      expect(appParsed.state.isFocusModeActive).toBeUndefined();
      expect(appParsed.state._hasHydrated).toBeUndefined();

      const focusParsed = JSON.parse(res.sanitizedData!['focus-storage-v2']);
      expect(focusParsed.state.workDuration).toBe(45);
      expect(focusParsed.state.isActive).toBeUndefined();
      expect(focusParsed.state.completionPrompt).toBeUndefined();
      expect(focusParsed.state._hasHydrated).toBeUndefined();

      expect(
        validateBackupData({
          'app-storage-v2': { state: { userName: 12345 }, version: 0 },
        }).valid
      ).toBe(false);

      expect(
        validateBackupData({
          'app-storage-v2': { state: { avatar: { nested: true } }, version: 0 },
        }).valid
      ).toBe(false);

      expect(
        validateBackupData({
          'app-storage-v2': { state: 'not-an-object', userName: 'ok' },
        }).valid
      ).toBe(false);

      // Raw unwrapped v1 focus-storage and journal-storage are wrapped as { state: cleaned, version: 0 }
      const rawV1 = validateBackupData({
        'focus-storage': JSON.stringify({
          workDuration: 55,
          totalFocusTime: 420,
          sessionHistory: [],
          isActive: true,
          _hasHydrated: true,
          completionPrompt: { id: 'p-old' },
        }),
        'journal-storage': {
          entries: {
            '2025-11-01': { id: 'j-v1', date: '2025-11-01', morningIntentions: 'V1 Journal' },
          },
          _hasHydrated: true,
        },
      });
      expect(rawV1.valid).toBe(true);
      const v1Focus = JSON.parse(rawV1.sanitizedData!['focus-storage-v2']);
      expect(v1Focus.version).toBe(0);
      expect(v1Focus.state.workDuration).toBe(55);
      expect(v1Focus.state.totalFocusTime).toBe(420);
      expect(v1Focus.state.isActive).toBeUndefined();
      expect(v1Focus.state._hasHydrated).toBeUndefined();
      expect(v1Focus.state.completionPrompt).toBeUndefined();

      const v1Journal = JSON.parse(rawV1.sanitizedData!['journal-storage-v2']);
      expect(v1Journal.version).toBe(0);
      expect(v1Journal.state.entries['2025-11-01'].morningIntentions).toBe('V1 Journal');
      expect(v1Journal.state._hasHydrated).toBeUndefined();

      // Deterministic v2 precedence even when v2 key appears before v1 key
      const v2Precedence = validateBackupData({
        'focus-storage-v2': { state: { totalFocusTime: 999 }, version: 0 },
        'focus-storage': { state: { totalFocusTime: 10 }, version: 0 },
        'journal-storage-v2': {
          state: { entries: { '2026-01-01': { id: 'j-v2', date: '2026-01-01' } } },
          version: 0,
        },
        'journal-storage': {
          entries: { '2025-01-01': { id: 'j-v1', date: '2025-01-01' } },
        },
      });
      expect(v2Precedence.valid).toBe(true);
      expect(JSON.parse(v2Precedence.sanitizedData!['focus-storage-v2']).state.totalFocusTime).toBe(999);
      expect(JSON.parse(v2Precedence.sanitizedData!['journal-storage-v2']).state.entries['2026-01-01']).toBeDefined();
      expect(JSON.parse(v2Precedence.sanitizedData!['journal-storage-v2']).state.entries['2025-01-01']).toBeUndefined();
    });

    it('AuraPackageExporter and AuraPackageImporter round-trip profile without leaking into useSettingsStore', async () => {
      useAppStore.setState({
        userName: 'Marie Curie',
        avatar: 'data:image/png;base64,CURIE',
      });
      useSettingsStore.setState({ theme: 'midnight' });

      const exporter = new AuraPackageExporter({ vaultDriver: memoryVault });
      const bytes = await exporter.exportPackage();

      const zip = await JSZip.loadAsync(bytes);
      const manifest = JSON.parse(await zip.file('manifest.json')!.async('string'));
      expect(manifest.appVersion).toBe('1.2.0');

      const settingsJson = JSON.parse(await zip.file('settings.json')!.async('string'));
      expect(settingsJson.profile).toEqual({
        userName: 'Marie Curie',
        avatar: 'data:image/png;base64,CURIE',
      });

      // Reset local profile and import package
      useAppStore.setState({ userName: 'User', avatar: null });
      useSettingsStore.setState({ theme: 'glass' });

      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      const diff = await importer.generateDiffPreview(bytes);
      expect(diff.profileUpdated).toBe(true);

      await importer.importPackage(bytes);
      expect(useAppStore.getState().userName).toBe('Marie Curie');
      expect(useAppStore.getState().avatar).toBe('data:image/png;base64,CURIE');
      expect(useSettingsStore.getState().theme).toBe('midnight');
      expect((useSettingsStore.getState() as unknown as Record<string, unknown>).profile).toBeUndefined();

      // Verify mergeSettings strips profile directly
      const merged = mergeSettings(
        { theme: 'glass', profile: { userName: 'Local' } },
        { theme: 'ocean', profile: { userName: 'Remote' } }
      );
      expect((merged as Record<string, unknown>).profile).toBeUndefined();
    });

    it('imports pre-v2 .aura-sync package without profile field cleanly without clobbering local profile', async () => {
      useAppStore.setState({
        userName: 'Alan Turing',
        avatar: 'data:image/png;base64,TURING',
      });

      const preV2Zip = new JSZip();
      const dataStr = JSON.stringify({
        tasks: [],
        projects: [],
        habits: [],
        achievements: [],
        journal: {},
        focus: { sessionHistory: [] },
      });
      const settingsStr = JSON.stringify({ theme: 'ocean', mode: 'dark' });
      const manifest = {
        manifestVersion: '1.0.0',
        appVersion: '1.1.0',
        exportedAt: '2026-01-01T00:00:00.000Z',
        sourceDeviceId: 'legacy-dev',
        sourceDeviceName: 'Legacy PC',
        sourcePlatform: 'win32',
        vaultFileCount: 0,
        vaultTotalBytes: 0,
        fileHashes: {
          'data.json': await computeSha256(dataStr),
          'settings.json': await computeSha256(settingsStr),
        },
        entityCounts: { tasks: 0, projects: 0, journalEntries: 0, habits: 0, focusSessions: 0 },
      };

      preV2Zip.file('manifest.json', JSON.stringify(manifest));
      preV2Zip.file('data.json', dataStr);
      preV2Zip.file('settings.json', settingsStr);
      const bytes = await preV2Zip.generateAsync({ type: 'uint8array' });

      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      const diff = await importer.generateDiffPreview(bytes);
      expect(diff.profileUpdated).toBe(false);

      await importer.importPackage(bytes);
      expect(useAppStore.getState().userName).toBe('Alan Turing');
      expect(useAppStore.getState().avatar).toBe('data:image/png;base64,TURING');
      expect(useSettingsStore.getState().theme).toBe('ocean');
    });
  });

  describe('F7: AuraPackageImporter Safety Snapshots via Active Storage Driver', () => {
    it('createSafetySnapshot and restoreSafetySnapshot route through MemoryDriver, include app-storage-v2 & activity-storage, and strip transient keys', async () => {
      useAppStore.setState({ userName: 'Ada', avatar: 'data:image/png;base64,ADA', isFocusModeActive: true });
      useFocusStore.setState({ workDuration: 50, isActive: true });
      useActivityStore.getState().logActivity('task', 'Snapshot activity');
      useSettingsStore.setState({ theme: 'cyber-cli', vaultRoot: '/snap/vault' });

      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      const snapshot = await importer.createSafetySnapshot();

      expect(snapshot.stores['app-storage-v2']).toBeDefined();
      expect(snapshot.stores['activity-storage']).toBeDefined();
      expect(JSON.parse(snapshot.stores['focus-storage-v2']!).state.isActive).toBeUndefined();
      expect(JSON.parse(snapshot.stores['settings-storage']!).state._hasHydrated).toBeUndefined();

      // Stored in active MemoryDriver, NOT localStorage
      expect(await memoryDriver.getItem(`aura_safety_snapshot_${snapshot.id}`)).not.toBeNull();
      expect(await memoryDriver.getItem('aura_latest_safety_snapshot')).toBe(snapshot.id);
      expect(localStorage.getItem(`aura_safety_snapshot_${snapshot.id}`)).toBeNull();

      // Mutate stores and restore
      useAppStore.setState({ userName: 'Overwritten', avatar: null });
      useActivityStore.setState({ activities: [] });
      useSettingsStore.setState({ theme: 'glass' });

      await importer.restoreSafetySnapshot(snapshot);

      expect(useAppStore.getState().userName).toBe('Ada');
      expect(useAppStore.getState().avatar).toBe('data:image/png;base64,ADA');
      expect(useActivityStore.getState().activities).toHaveLength(1);
      expect(useSettingsStore.getState().theme).toBe('cyber-cli');
      expect(await memoryDriver.getItem('app-storage-v2')).toContain('Ada');
    });

    it('restoreSafetySnapshot resets in-memory Zustand stores and removes SQLite keys when snapshot.stores[key] === null', async () => {
      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      const snapshot = await importer.createSafetySnapshot();
      snapshot.stores['task-storage'] = null;
      snapshot.stores['habit-storage'] = null;

      // Simulate aborted import leaving ghost data in both memory and storage driver
      useTaskStore.setState({
        tasks: [
          {
            id: 'ghost-1',
            title: 'Ghost Task',
            description: '',
            status: 'todo',
            priority: 'medium',
            projectId: null,
            category: 'Work',
            dueDate: null,
            estimatedDuration: null,
            tags: [],
            notes: '',
            subtasks: [],
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
            deletedAt: null,
          },
        ],
        projects: [{ id: 'p-ghost', name: 'Ghost Project', color: '#000' }],
      });
      useHabitStore.setState({
        habits: [
          {
            id: 'h-ghost',
            name: 'Ghost Habit',
            color: '#fff',
            completedDates: [],
            bestStreak: 0,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
            deletedAt: null,
          },
        ],
        achievements: ['7_day_streak'],
      });
      await memoryDriver.setItem('task-storage', JSON.stringify({ state: { tasks: [{ id: 'ghost-1' }] }, version: 0 }));

      await importer.restoreSafetySnapshot(snapshot);

      expect(await memoryDriver.getItem('task-storage')).toBeNull();
      expect(await memoryDriver.getItem('habit-storage')).toBeNull();
      expect(useTaskStore.getState().tasks).toEqual([]);
      expect(useTaskStore.getState().projects).toEqual([]);
      expect(useHabitStore.getState().habits).toEqual([]);
      expect(useHabitStore.getState().achievements).toEqual([]);
    });

    it('importPackage awaits all store persistence writes for data.json-only ZIP under delayed TauriSqliteDriver', async () => {
      class DelayedSqlExecutor implements SqlExecutor {
        public store = new Map<string, string>();
        private delayMs = 35;

        async execute(sql: string, bindValues?: unknown[]): Promise<{ rowsAffected: number }> {
          await new Promise((r) => setTimeout(r, this.delayMs));
          const trimmed = sql.trim();
          if (trimmed.startsWith('INSERT INTO aura_kv_store')) {
            this.store.set(String(bindValues?.[0] ?? ''), String(bindValues?.[1] ?? ''));
            return { rowsAffected: 1 };
          }
          if (trimmed.startsWith('DELETE FROM aura_kv_store WHERE key =')) {
            const deleted = this.store.delete(String(bindValues?.[0] ?? ''));
            return { rowsAffected: deleted ? 1 : 0 };
          }
          if (trimmed === 'DELETE FROM aura_kv_store;') {
            const count = this.store.size;
            this.store.clear();
            return { rowsAffected: count };
          }
          return { rowsAffected: 0 };
        }

        async select<T>(sql: string, bindValues?: unknown[]): Promise<T> {
          const trimmed = sql.trim();
          if (trimmed.startsWith('SELECT value FROM aura_kv_store WHERE key =')) {
            const val = this.store.get(String(bindValues?.[0] ?? ''));
            return (val !== undefined ? [{ value: val }] : []) as unknown as T;
          }
          if (trimmed.startsWith('SELECT key FROM aura_kv_store')) {
            return Array.from(this.store.keys()).map((key) => ({ key })) as unknown as T;
          }
          if (trimmed.startsWith('SELECT key, value FROM aura_kv_store')) {
            return Array.from(this.store.entries()).map(([key, value]) => ({ key, value })) as unknown as T;
          }
          return [] as unknown as T;
        }

        async close(): Promise<void> {}
      }

      const executor = new DelayedSqlExecutor();
      const delayedDriver = new TauriSqliteDriver('sqlite:delayed.db', executor);
      await delayedDriver.init();
      setActiveStorageDriver(delayedDriver);

      const dataStr = JSON.stringify({
        tasks: [
          {
            id: 'race-t1',
            title: 'Race Task',
            description: '',
            status: 'todo',
            priority: 'high',
            projectId: null,
            category: 'Work',
            dueDate: null,
            estimatedDuration: null,
            tags: [],
            notes: '',
            subtasks: [],
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
            deletedAt: null,
          },
        ],
        projects: [],
        habits: [
          {
            id: 'race-h1',
            name: 'Race Habit',
            color: '#10b981',
            completedDates: [],
            bestStreak: 0,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
            deletedAt: null,
          },
        ],
        achievements: [],
        journal: {
          '2026-01-02': {
            id: 'race-j1',
            date: '2026-01-02',
            morningIntentions: 'Persisted synchronously',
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
            createdAt: '2026-01-02T00:00:00.000Z',
            updatedAt: '2026-01-02T00:00:00.000Z',
            deletedAt: null,
          },
        },
        focus: {
          sessionHistory: [{ id: 'fs-1', category: 'Deep Work', duration: 25, timestamp: '2026-01-02T10:00:00.000Z' }],
          dailyFocusHours: { '2026-01-02': 25 },
          totalFocusTime: 25,
          longestSession: 25,
          currentStreak: 1,
        },
      });

      const manifest = {
        manifestVersion: '1.0.0',
        appVersion: '1.2.0',
        exportedAt: '2026-01-02T00:00:00.000Z',
        sourceDeviceId: 'dev-race',
        sourceDeviceName: 'Race Device',
        sourcePlatform: 'win32',
        vaultFileCount: 0,
        vaultTotalBytes: 0,
        fileHashes: {
          'data.json': await computeSha256(dataStr),
        },
        entityCounts: { tasks: 1, projects: 0, journalEntries: 1, habits: 1, focusSessions: 1 },
      };

      const zip = new JSZip();
      zip.file('manifest.json', JSON.stringify(manifest));
      zip.file('data.json', dataStr);
      const bytes = await zip.generateAsync({ type: 'uint8array' });

      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      await importer.importPackage(bytes, { skipSnapshot: true });

      // Immediately upon importPackage() resolution (no extra sleep), SQLite must already have all 4 keys
      expect(executor.store.get('task-storage')).toContain('Race Task');
      expect(executor.store.get('habit-storage')).toContain('Race Habit');
      expect(executor.store.get('journal-storage-v2')).toContain('Persisted synchronously');
      expect(executor.store.get('focus-storage-v2')).toContain('fs-1');
    });
  });

  describe('F7: Settings.tsx Data Actions & vaultRoot Fallbacks', () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
      container = document.createElement('div');
      document.body.appendChild(container);
      root = createRoot(container);
    });

    afterEach(async () => {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    });

    it('Export Raw JSON reads active storage driver + live stores (not stale localStorage) and excludes secrets/sentinels', async () => {
      // Stale pre-migration localStorage should NOT be exported when active driver is non-LocalStorageDriver
      localStorage.setItem(
        'task-storage',
        JSON.stringify({ state: { tasks: [{ id: 'stale', title: 'Stale LS Task' }], projects: [] }, version: 0 })
      );
      await memoryDriver.batchSet({
        [SQLITE_MIGRATION_SENTINEL_KEY]: JSON.stringify({ completed: true }),
        'aura-oauth-tokens': JSON.stringify({ accessToken: 'SECRET_TOKEN' }),
        'aura-sync-store': JSON.stringify({ state: { mode: 'google-drive' }, version: 0 }),
        'task-storage': JSON.stringify({
          state: { tasks: [{ id: 'sqlite-1', title: 'Live SQLite Task' }], projects: [] },
          version: 0,
        }),
      });
      useAppStore.setState({ userName: 'Katherine Johnson', avatar: 'data:image/png;base64,KJ' });

      let capturedBlob: Blob | null = null;
      vi.spyOn(URL, 'createObjectURL').mockImplementation((obj: Blob | MediaSource) => {
        capturedBlob = obj as Blob;
        return 'blob:mock-export';
      });
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

      await act(async () => {
        root.render(
          <ToastProvider>
            <Settings />
          </ToastProvider>
        );
      });
      await openSettingsSection(container, 'Data & Shortcuts');

      const exportBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Export Raw JSON')
      );
      expect(exportBtn).toBeDefined();

      await act(async () => {
        exportBtn!.click();
        await new Promise((r) => setTimeout(r, 20));
      });

      expect(capturedBlob).not.toBeNull();
      const exportedText = await capturedBlob!.text();
      const exported = JSON.parse(exportedText);

      expect(exported['task-storage']).toContain('Live SQLite Task');
      expect(exported['task-storage']).not.toContain('Stale LS Task');
      expect(exported['app-storage-v2']).toContain('Katherine Johnson');
      expect(exported['aura-oauth-tokens']).toBeUndefined();
      expect(exported['aura-sync-store']).toBeUndefined();
      expect(exported[SQLITE_MIGRATION_SENTINEL_KEY]).toBeUndefined();
    });

    it('Import Raw JSON writes structured stores to active driver, keeps note-storage out of SQLite, and preserves localStorage fallback', async () => {
      const staleLs = JSON.stringify({ state: { theme: 'glass' }, version: 0 });
      localStorage.setItem('settings-storage', staleLs);

      const reloadMock = vi.fn();
      vi.stubGlobal('location', { ...window.location, reload: reloadMock });
      const alertMock = vi.fn();
      vi.stubGlobal('alert', alertMock);

      await act(async () => {
        root.render(
          <ToastProvider>
            <Settings />
          </ToastProvider>
        );
      });
      await openSettingsSection(container, 'Data & Shortcuts');

      const backupJson = {
        'settings-storage': JSON.stringify({
          state: { theme: 'ocean', vaultRoot: '/imported/vault' },
          version: 0,
        }),
        'app-storage-v2': JSON.stringify({
          state: { activeTab: 'habits', userName: 'Imported User', avatar: null },
          version: 0,
        }),
        'task-storage': JSON.stringify({
          state: { tasks: [{ id: 'imp-1', title: 'Imported Task', status: 'todo' }], projects: [] },
          version: 0,
        }),
        'note-storage': JSON.stringify({
          state: { notes: [{ id: 'n-imp', title: 'Legacy Imported Note', content: 'Markdown body' }], folders: [] },
        }),
      };

      const file = new File([JSON.stringify(backupJson)], 'backup.json', { type: 'application/json' });
      const fileInput = container.querySelector('input[accept*=".json"]') as HTMLInputElement;
      expect(fileInput).not.toBeNull();

      await act(async () => {
        Object.defineProperty(fileInput, 'files', { value: [file], configurable: true });
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 40));
      });

      expect(await memoryDriver.getItem('app-storage-v2')).toContain('Imported User');
      expect(await memoryDriver.getItem('task-storage')).toContain('Imported Task');
      expect(await memoryDriver.getAllKeys()).not.toContain('note-storage');

      // Note imported into .md vault instead of SQLite
      const vaultFiles = await memoryVault.scanVault();
      expect(vaultFiles.some((f) => f.path.includes('Legacy Imported Note.md'))).toBe(true);

      // Stores rehydrated & pre-migration localStorage fallback untouched
      expect(useAppStore.getState().userName).toBe('Imported User');
      expect(useSettingsStore.getState().theme).toBe('ocean');
      expect(useNoteStore.getState().vaultRoot).toBe('/imported/vault');
      expect(localStorage.getItem('settings-storage')).toBe(staleLs);
      expect(alertMock).toHaveBeenCalled();
      expect(reloadMock).toHaveBeenCalled();
    });

    it('Clear Data resets user stores & removes user keys while preserving settings, profile, sync, sentinel, and localStorage fallback', async () => {
      vi.useFakeTimers();
      const reloadMock = vi.fn();
      vi.stubGlobal('location', { ...window.location, reload: reloadMock });
      vi.stubGlobal('confirm', vi.fn(() => true));

      localStorage.setItem('task-storage', JSON.stringify({ state: { tasks: [{ id: 'ls-keep' }] }, version: 0 }));

      await memoryDriver.batchSet({
        [SQLITE_MIGRATION_SENTINEL_KEY]: JSON.stringify({ completed: true }),
        'settings-storage': JSON.stringify({ state: { theme: 'midnight', vaultRoot: '/keep' }, version: 0 }),
        'app-storage-v2': JSON.stringify({ state: { userName: 'KeepMe', avatar: null }, version: 0 }),
        'aura-sync-store': JSON.stringify({ state: { mode: 'google-drive' }, version: 0 }),
        'task-storage': JSON.stringify({ state: { tasks: [{ id: 't1', title: 'DeleteMe' }], projects: [] }, version: 0 }),
        'habit-storage': JSON.stringify({ state: { habits: [{ id: 'h1', name: 'DeleteMe' }], achievements: [] }, version: 0 }),
        'journal-storage-v2': JSON.stringify({ state: { entries: { '2026-01-01': {} } }, version: 0 }),
        'focus-storage-v2': JSON.stringify({ state: { totalFocusTime: 99 }, version: 0 }),
        'activity-storage': JSON.stringify({ state: { activities: [{ id: 'a1' }] }, version: 0 }),
      });

      useSettingsStore.setState({ theme: 'midnight', vaultRoot: '/keep' });
      useAppStore.setState({ userName: 'KeepMe' });
      useTaskStore.setState({ tasks: [{ id: 't1', title: 'DeleteMe' } as any], projects: [] });

      await act(async () => {
        root.render(
          <ToastProvider>
            <Settings />
          </ToastProvider>
        );
      });
      await openSettingsSection(container, 'Data & Shortcuts');

      const clearBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Clear Data')
      );
      expect(clearBtn).toBeDefined();

      await act(async () => {
        clearBtn!.click();
        await vi.advanceTimersByTimeAsync(1600);
      });

      expect(useTaskStore.getState().tasks).toEqual([]);
      expect(await memoryDriver.getItem('task-storage')).toBeNull();
      expect(await memoryDriver.getItem('habit-storage')).toBeNull();
      expect(await memoryDriver.getItem('journal-storage-v2')).toBeNull();
      expect(await memoryDriver.getItem('focus-storage-v2')).toBeNull();
      expect(await memoryDriver.getItem('activity-storage')).toBeNull();

      // Preserved keys
      expect(await memoryDriver.getItem(SQLITE_MIGRATION_SENTINEL_KEY)).not.toBeNull();
      expect(await memoryDriver.getItem('settings-storage')).toContain('midnight');
      expect(await memoryDriver.getItem('app-storage-v2')).toContain('KeepMe');
      expect(await memoryDriver.getItem('aura-sync-store')).toContain('google-drive');
      expect(localStorage.getItem('task-storage')).toContain('ls-keep');
      expect(reloadMock).toHaveBeenCalled();
    });

    it('Reset App wipes all 8 stores, active storage driver (including sentinel), AND localStorage', async () => {
      vi.useFakeTimers();
      const reloadMock = vi.fn();
      vi.stubGlobal('location', { ...window.location, reload: reloadMock });
      vi.stubGlobal('confirm', vi.fn(() => true));

      localStorage.setItem('settings-storage', JSON.stringify({ state: { theme: 'ocean' }, version: 0 }));
      localStorage.setItem('aura-media-url', 'https://example.com');

      await memoryDriver.batchSet({
        [SQLITE_MIGRATION_SENTINEL_KEY]: JSON.stringify({ completed: true }),
        'settings-storage': JSON.stringify({ state: { theme: 'ocean' }, version: 0 }),
        'app-storage-v2': JSON.stringify({ state: { userName: 'ResetMe' }, version: 0 }),
        'task-storage': JSON.stringify({ state: { tasks: [{ id: 't1' }] }, version: 0 }),
      });

      useSettingsStore.setState({ theme: 'ocean' });
      useAppStore.setState({ userName: 'ResetMe' });

      await act(async () => {
        root.render(
          <ToastProvider>
            <Settings />
          </ToastProvider>
        );
      });
      await openSettingsSection(container, 'Data & Shortcuts');

      const resetBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Reset App')
      );
      expect(resetBtn).toBeDefined();

      await act(async () => {
        resetBtn!.click();
        await vi.advanceTimersByTimeAsync(1600);
      });

      expect(await memoryDriver.getAllKeys()).toEqual([]);
      expect(localStorage.length).toBe(0);
      expect(useSettingsStore.getState().theme).toBe('glass');
      expect(useAppStore.getState().userName).toBe('User');
      expect(reloadMock).toHaveBeenCalled();
    });

    it('uses useSettingsStore.vaultRoot fallback instead of localStorage when exporting Aura Workspace package', async () => {
      localStorage.setItem(
        'settings-storage',
        JSON.stringify({ state: { vaultRoot: '/stale/ls/vault' }, version: 0 })
      );
      useSettingsStore.setState({ vaultRoot: '/hydrated/sqlite/vault' });
      useNoteStore.setState({ vaultRoot: '' });
      const initSpy = vi.spyOn(memoryVault, 'init');

      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:pkg');
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

      await act(async () => {
        root.render(
          <ToastProvider>
            <Settings />
          </ToastProvider>
        );
      });
      await openSettingsSection(container, 'Sync & Backups');

      const pkgExportBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Export Workspace')
      );
      expect(pkgExportBtn).toBeDefined();

      await act(async () => {
        pkgExportBtn!.click();
        await new Promise((r) => setTimeout(r, 30));
      });

      expect(initSpy).toHaveBeenCalledWith('/hydrated/sqlite/vault');
      expect(initSpy).not.toHaveBeenCalledWith('/stale/ls/vault');
    });

    it('Import Raw JSON wraps and hydrates raw unwrapped v1 focus-storage & journal-storage backups cleanly', async () => {
      const reloadMock = vi.fn();
      vi.stubGlobal('location', { ...window.location, reload: reloadMock });
      const alertMock = vi.fn();
      vi.stubGlobal('alert', alertMock);

      await act(async () => {
        root.render(
          <ToastProvider>
            <Settings />
          </ToastProvider>
        );
      });
      await openSettingsSection(container, 'Data & Shortcuts');

      const v1BackupJson = {
        'app-storage-v2': JSON.stringify({
          state: { activeTab: 'focus', userName: 'V1 Restored', avatar: null },
          version: 0,
        }),
        'focus-storage': JSON.stringify({
          workDuration: 55,
          totalFocusTime: 420,
          sessionHistory: [],
          isActive: true,
        }),
        'journal-storage': JSON.stringify({
          entries: {
            '2025-12-01': {
              id: 'j-v1-imp',
              date: '2025-12-01',
              morningIntentions: 'Restored raw v1 journal',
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
              createdAt: '2025-12-01T00:00:00.000Z',
              updatedAt: '2025-12-01T00:00:00.000Z',
            },
          },
        }),
      };

      const file = new File([JSON.stringify(v1BackupJson)], 'v1-backup.json', { type: 'application/json' });
      const fileInput = container.querySelector('input[accept*=".json"]') as HTMLInputElement;
      expect(fileInput).not.toBeNull();

      await act(async () => {
        Object.defineProperty(fileInput, 'files', { value: [file], configurable: true });
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 40));
      });

      expect(useAppStore.getState().userName).toBe('V1 Restored');
      expect(useFocusStore.getState().workDuration).toBe(55);
      expect(useFocusStore.getState().totalFocusTime).toBe(420);
      expect(useFocusStore.getState().isActive).toBe(false);
      expect(useJournalStore.getState().entries['2025-12-01']?.morningIntentions).toBe('Restored raw v1 journal');
      expect(alertMock).toHaveBeenCalledWith(
        'Data imported successfully! The application will now reload to apply changes.'
      );
      expect(reloadMock).toHaveBeenCalled();
    });

    it('combined vaultRoot + note-storage JSON import initializes vaultDriver with the newly imported vaultRoot before writing legacy notes', async () => {
      const reloadMock = vi.fn();
      vi.stubGlobal('location', { ...window.location, reload: reloadMock });
      const alertMock = vi.fn();
      vi.stubGlobal('alert', alertMock);

      useSettingsStore.setState({ vaultRoot: '/pre-import-vault' });
      useNoteStore.setState({ vaultRoot: '/pre-import-vault' });
      const initSpy = vi.spyOn(memoryVault, 'init');

      await act(async () => {
        root.render(
          <ToastProvider>
            <Settings />
          </ToastProvider>
        );
      });
      await openSettingsSection(container, 'Data & Shortcuts');

      const backupJson = {
        'settings-storage': JSON.stringify({
          state: { theme: 'ocean', vaultRoot: '/imported/vault' },
          version: 0,
        }),
        'note-storage': JSON.stringify({
          state: {
            notes: [{ id: 'n-order-1', title: 'Vault Order Note', content: 'Ordered after settings rehydrate' }],
            folders: [],
          },
        }),
      };

      const file = new File([JSON.stringify(backupJson)], 'combined-vault.json', { type: 'application/json' });
      const fileInput = container.querySelector('input[accept*=".json"]') as HTMLInputElement;

      await act(async () => {
        Object.defineProperty(fileInput, 'files', { value: [file], configurable: true });
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 40));
      });

      expect(initSpy).toHaveBeenCalledWith('/imported/vault');
      expect(initSpy).not.toHaveBeenCalledWith('/pre-import-vault');
      expect(useNoteStore.getState().vaultRoot).toBe('/imported/vault');
    });

    it('completes end-to-end Settings.tsx Export Raw JSON -> Reset App -> Import Raw JSON round-trip under TauriSqliteDriver', async () => {
      class InMemorySqlExecutor implements SqlExecutor {
        public store = new Map<string, string>();

        async execute(sql: string, bindValues?: unknown[]): Promise<{ rowsAffected: number }> {
          const trimmed = sql.trim();
          if (trimmed.startsWith('INSERT INTO aura_kv_store')) {
            this.store.set(String(bindValues?.[0] ?? ''), String(bindValues?.[1] ?? ''));
            return { rowsAffected: 1 };
          }
          if (trimmed.startsWith('DELETE FROM aura_kv_store WHERE key =')) {
            const existed = this.store.delete(String(bindValues?.[0] ?? ''));
            return { rowsAffected: existed ? 1 : 0 };
          }
          if (trimmed === 'DELETE FROM aura_kv_store;') {
            const count = this.store.size;
            this.store.clear();
            return { rowsAffected: count };
          }
          return { rowsAffected: 0 };
        }

        async select<T>(sql: string, bindValues?: unknown[]): Promise<T> {
          const trimmed = sql.trim();
          if (trimmed.startsWith('SELECT value FROM aura_kv_store WHERE key =')) {
            const val = this.store.get(String(bindValues?.[0] ?? ''));
            return (val !== undefined ? [{ value: val }] : []) as unknown as T;
          }
          if (trimmed.startsWith('SELECT key FROM aura_kv_store')) {
            return Array.from(this.store.keys()).map((key) => ({ key })) as unknown as T;
          }
          if (trimmed.startsWith('SELECT key, value FROM aura_kv_store')) {
            return Array.from(this.store.entries()).map(([key, value]) => ({ key, value })) as unknown as T;
          }
          return [] as unknown as T;
        }

        async close(): Promise<void> {}
      }

      vi.useFakeTimers();
      const executor = new InMemorySqlExecutor();
      const sqliteDriver = new TauriSqliteDriver('sqlite:roundtrip.db', executor);
      await sqliteDriver.init();
      setActiveStorageDriver(sqliteDriver);

      await sqliteDriver.batchSet({
        [SQLITE_MIGRATION_SENTINEL_KEY]: JSON.stringify({ completed: true }),
        'aura-oauth-tokens': JSON.stringify({ accessToken: 'SECRET_ACCESS' }),
        'aura-sync-store': JSON.stringify({ state: { mode: 'google-drive', userEmail: 'rt@aura.dev' }, version: 0 }),
      });

      useAppStore.setState({
        activeTab: 'journal',
        userName: 'RoundTrip User',
        avatar: F9_SAMPLE_AVATAR_BASE64,
        isFocusModeActive: true,
      });
      useSettingsStore.setState({ theme: 'midnight', vaultRoot: '/roundtrip/vault' });
      useTaskStore.setState({
        tasks: [
          {
            id: 'rt-task-1',
            title: 'RoundTrip Task',
            description: 'Survives export/reset/import',
            status: 'in-progress',
            priority: 'high',
            projectId: null,
            category: 'Work',
            dueDate: null,
            estimatedDuration: 30,
            tags: ['rt'],
            notes: '',
            subtasks: [],
            createdAt: '2026-01-10T00:00:00.000Z',
            updatedAt: '2026-01-10T00:00:00.000Z',
            deletedAt: null,
          },
        ],
        projects: [{ id: 'rt-proj-1', name: 'RT Project', color: '#6366f1' }],
      });
      useHabitStore.setState({
        habits: [
          {
            id: 'rt-hab-1',
            name: 'RT Habit',
            color: '#10b981',
            completedDates: ['2026-01-10'],
            bestStreak: 1,
            createdAt: '2026-01-10T00:00:00.000Z',
            updatedAt: '2026-01-10T00:00:00.000Z',
            deletedAt: null,
          },
        ],
        achievements: ['7_day_streak'],
      });
      useJournalStore.setState({
        entries: {
          '2026-01-10': {
            id: 'rt-j1',
            date: '2026-01-10',
            morningIntentions: 'Verify roundtrip',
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
            createdAt: '2026-01-10T00:00:00.000Z',
            updatedAt: '2026-01-10T00:00:00.000Z',
            deletedAt: null,
          },
        },
      });
      useFocusStore.setState({ totalFocusTime: 180, isActive: true });
      useActivityStore.setState({
        activities: [{ id: 'rt-a1', type: 'task', title: 'RT Activity', timestamp: '2026-01-10T00:00:00.000Z' }],
      });

      // Allow Zustand async writes to settle into SQLite
      await vi.advanceTimersByTimeAsync(20);

      let capturedBlob: Blob | null = null;
      vi.spyOn(URL, 'createObjectURL').mockImplementation((obj: Blob | MediaSource) => {
        capturedBlob = obj as Blob;
        return 'blob:rt-export';
      });
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      const reloadMock = vi.fn();
      vi.stubGlobal('location', { ...window.location, reload: reloadMock });
      vi.stubGlobal('confirm', vi.fn(() => true));
      const alertMock = vi.fn();
      vi.stubGlobal('alert', alertMock);

      await act(async () => {
        root.render(
          <ToastProvider>
            <Settings />
          </ToastProvider>
        );
      });
      await openSettingsSection(container, 'Data & Shortcuts');

      // 1. Export Raw JSON
      const exportBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Export Raw JSON')
      );
      await act(async () => {
        exportBtn!.click();
        await vi.advanceTimersByTimeAsync(20);
      });

      expect(capturedBlob).not.toBeNull();
      const exportedText = await capturedBlob!.text();
      const exportedJson = JSON.parse(exportedText);
      expect(exportedJson['aura-oauth-tokens']).toBeUndefined();
      expect(exportedJson['aura-sync-store']).toBeUndefined();
      expect(exportedJson[SQLITE_MIGRATION_SENTINEL_KEY]).toBeUndefined();
      expect(JSON.parse(exportedJson['app-storage-v2']).state.isFocusModeActive).toBeUndefined();
      expect(JSON.parse(exportedJson['focus-storage-v2']).state.isActive).toBeUndefined();

      // 2. Reset App
      const resetBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Reset App')
      );
      await act(async () => {
        resetBtn!.click();
        await vi.advanceTimersByTimeAsync(1600);
      });

      expect(executor.store.size).toBe(0);
      expect(useAppStore.getState().userName).toBe('User');
      expect(useAppStore.getState().avatar).toBeNull();
      expect(useTaskStore.getState().tasks).toEqual([]);

      // 3. Import Raw JSON back
      const file = new File([exportedText], 'roundtrip-backup.json', { type: 'application/json' });
      const fileInput = container.querySelector('input[accept*=".json"]') as HTMLInputElement;
      await act(async () => {
        Object.defineProperty(fileInput, 'files', { value: [file], configurable: true });
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
        await vi.advanceTimersByTimeAsync(40);
      });

      expect(useAppStore.getState().userName).toBe('RoundTrip User');
      expect(useAppStore.getState().avatar).toBe(F9_SAMPLE_AVATAR_BASE64);
      expect(useAppStore.getState().activeTab).toBe('journal');
      expect(useSettingsStore.getState().theme).toBe('midnight');
      expect(useSettingsStore.getState().vaultRoot).toBe('/roundtrip/vault');
      expect(useTaskStore.getState().tasks[0].title).toBe('RoundTrip Task');
      expect(useHabitStore.getState().habits[0].name).toBe('RT Habit');
      expect(useJournalStore.getState().entries['2026-01-10']?.morningIntentions).toBe('Verify roundtrip');
      expect(useFocusStore.getState().totalFocusTime).toBe(180);
      expect(useActivityStore.getState().activities[0].title).toBe('RT Activity');
      expect(executor.store.get('app-storage-v2')).toContain('RoundTrip User');
      expect(executor.store.get('aura-oauth-tokens')).toBeUndefined();
      expect(alertMock).toHaveBeenCalled();
    });
  });

  describe('F9: Populated Pre-v2 .aura-sync Compatibility & Profile Edge Cases', () => {
    it('imports populated pre-v2 .aura-sync fixture into populated v2 TauriSqliteDriver state, preserves profile, merges entities/vault, and re-exports v2 package', async () => {
      const sqlStore = new Map<string, string>();
      const executor: SqlExecutor = {
        async execute(sql: string, bindValues?: unknown[]): Promise<{ rowsAffected: number }> {
          const trimmed = sql.trim();
          if (trimmed.startsWith('INSERT INTO aura_kv_store')) {
            sqlStore.set(String(bindValues?.[0] ?? ''), String(bindValues?.[1] ?? ''));
            return { rowsAffected: 1 };
          }
          if (trimmed.startsWith('DELETE FROM aura_kv_store WHERE key =')) {
            return { rowsAffected: sqlStore.delete(String(bindValues?.[0] ?? '')) ? 1 : 0 };
          }
          if (trimmed === 'DELETE FROM aura_kv_store;') {
            const c = sqlStore.size;
            sqlStore.clear();
            return { rowsAffected: c };
          }
          return { rowsAffected: 0 };
        },
        async select<T>(sql: string, bindValues?: unknown[]): Promise<T> {
          const trimmed = sql.trim();
          if (trimmed.startsWith('SELECT value FROM aura_kv_store WHERE key =')) {
            const v = sqlStore.get(String(bindValues?.[0] ?? ''));
            return (v !== undefined ? [{ value: v }] : []) as unknown as T;
          }
          if (trimmed.startsWith('SELECT key FROM aura_kv_store')) {
            return Array.from(sqlStore.keys()).map((key) => ({ key })) as unknown as T;
          }
          if (trimmed.startsWith('SELECT key, value FROM aura_kv_store')) {
            return Array.from(sqlStore.entries()).map(([key, value]) => ({ key, value })) as unknown as T;
          }
          return [] as unknown as T;
        },
        async close(): Promise<void> {},
      };

      const sqliteDriver = new TauriSqliteDriver('sqlite:prev2-merge.db', executor);
      await sqliteDriver.init();
      setActiveStorageDriver(sqliteDriver);

      // Populate local v2 state
      useAppStore.setState({
        userName: 'Katherine Johnson',
        avatar: F9_SAMPLE_AVATAR_BASE64,
      });
      useTaskStore.setState({
        tasks: [
          {
            id: 'local-v2-task-1',
            title: 'Local v2 Task',
            description: '',
            status: 'todo',
            priority: 'medium',
            projectId: null,
            category: 'Engineering',
            dueDate: null,
            estimatedDuration: 20,
            tags: [],
            notes: '',
            subtasks: [],
            createdAt: '2026-01-16T08:00:00.000Z',
            updatedAt: '2026-01-16T08:00:00.000Z',
            deletedAt: null,
          },
        ],
        projects: [],
      });
      await memoryVault.writeFile('Local/Existing.md', '# Local Existing Note\n');

      const preV2Bytes = await createPreV2AuraSyncFixtureBytes({ theme: 'forest' });
      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      const diff = await importer.generateDiffPreview(preV2Bytes);

      expect(diff.profileUpdated).toBe(false);
      expect(diff.newTasks).toBe(1);
      expect(diff.newHabits).toBe(1);
      expect(diff.newJournalEntries).toBe(1);
      expect(diff.newNotes).toBe(2);

      await importer.importPackage(preV2Bytes, { skipSnapshot: true });

      // Local profile preserved; pre-v2 entities & vault .md notes merged
      expect(useAppStore.getState().userName).toBe('Katherine Johnson');
      expect(useAppStore.getState().avatar).toBe(F9_SAMPLE_AVATAR_BASE64);
      expect(useSettingsStore.getState().theme).toBe('forest');
      expect(useTaskStore.getState().tasks.map((t) => t.id).sort()).toEqual([
        'local-v2-task-1',
        'pre-v2-task-1',
      ]);
      expect(useHabitStore.getState().habits.map((h) => h.id)).toContain('pre-v2-habit-1');
      expect(useJournalStore.getState().entries['2026-01-15']).toBeDefined();
      expect(useFocusStore.getState().sessionHistory.map((s) => s.id)).toContain('pre-v2-fs-1');
      expect(await memoryVault.readFile('Projects/Roadmap.md')).toContain('Pre-v2 Roadmap');
      expect(await memoryVault.readFile('Daily/2026-01-15.md')).toContain('Completed pre-v2 sync test preparation.');
      expect(await memoryVault.readFile('Local/Existing.md')).toContain('Local Existing Note');

      // Re-export via v2 AuraPackageExporter and verify merged entities + preserved profile
      const exporter = new AuraPackageExporter({ vaultDriver: memoryVault });
      const reExportBytes = await exporter.exportPackage();
      const reZip = await JSZip.loadAsync(reExportBytes);
      const reData = JSON.parse(await reZip.file('data.json')!.async('string'));
      const reSettings = JSON.parse(await reZip.file('settings.json')!.async('string'));

      expect(reData.tasks.map((t: { id: string }) => t.id).sort()).toEqual([
        'local-v2-task-1',
        'pre-v2-task-1',
      ]);
      expect(reSettings.profile).toEqual({
        userName: 'Katherine Johnson',
        avatar: F9_SAMPLE_AVATAR_BASE64,
      });
    });

    it('handles AuraPackageImporter profile edge cases: default User does not overwrite custom userName, null avatar preserves local avatar, and raw productivity-backup.json inside ZIP hydrates profile', async () => {
      // 1 & 2: remote 'User' + remote avatar: null must not overwrite custom local profile
      useAppStore.setState({
        userName: 'Custom Profile Name',
        avatar: F9_SAMPLE_AVATAR_BASE64,
      });

      const settingsWithDefaults = JSON.stringify({
        theme: 'midnight',
        profile: {
          userName: 'User',
          avatar: null,
        },
      });
      const emptyData = JSON.stringify({
        tasks: [],
        projects: [],
        habits: [],
        achievements: [],
        journal: {},
        focus: { sessionHistory: [] },
      });
      const manifest1 = {
        manifestVersion: '1.0.0',
        appVersion: '1.2.0',
        exportedAt: '2026-01-16T00:00:00.000Z',
        sourceDeviceId: 'edge-1',
        sourceDeviceName: 'Edge Device',
        sourcePlatform: 'win32',
        vaultFileCount: 0,
        vaultTotalBytes: 0,
        fileHashes: {
          'data.json': await computeSha256(emptyData),
          'settings.json': await computeSha256(settingsWithDefaults),
        },
        entityCounts: { tasks: 0, projects: 0, journalEntries: 0, habits: 0, focusSessions: 0 },
      };

      const zip1 = new JSZip();
      zip1.file('manifest.json', JSON.stringify(manifest1));
      zip1.file('data.json', emptyData);
      zip1.file('settings.json', settingsWithDefaults);
      const bytes1 = await zip1.generateAsync({ type: 'uint8array' });

      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      const diff1 = await importer.generateDiffPreview(bytes1);
      expect(diff1.profileUpdated).toBe(false);

      await importer.importPackage(bytes1, { skipSnapshot: true });
      expect(useAppStore.getState().userName).toBe('Custom Profile Name');
      expect(useAppStore.getState().avatar).toBe(F9_SAMPLE_AVATAR_BASE64);

      // 3: raw productivity-backup.json inside ZIP containing app-storage-v2 hydrates profile
      useAppStore.setState({ userName: 'User', avatar: null });
      const rawBackupZip = new JSZip();
      rawBackupZip.file(
        'productivity-backup.json',
        JSON.stringify({
          'app-storage-v2': JSON.stringify({
            state: {
              activeTab: 'dashboard',
              userName: 'Raw Zip Profile',
              avatar: F9_SAMPLE_AVATAR_BASE64,
            },
            version: 0,
          }),
          'task-storage': JSON.stringify({
            state: { tasks: [], projects: [] },
            version: 0,
          }),
        })
      );
      const rawZipBytes = await rawBackupZip.generateAsync({ type: 'uint8array' });

      const diff2 = await importer.generateDiffPreview(rawZipBytes);
      expect(diff2.profileUpdated).toBe(true);

      await importer.importPackage(rawZipBytes, { skipSnapshot: true });
      expect(useAppStore.getState().userName).toBe('Raw Zip Profile');
      expect(useAppStore.getState().avatar).toBe(F9_SAMPLE_AVATAR_BASE64);
    });
  });
});
