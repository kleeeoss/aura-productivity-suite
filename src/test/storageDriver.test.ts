import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { MemoryDriver } from '../storage/MemoryDriver';
import { LocalStorageDriver } from '../storage/LocalStorageDriver';
import {
  TauriSqliteDriver,
  TauriIpcSqlExecutor,
  isTauriRuntime,
  type SqlExecutor,
} from '../storage/TauriSqliteDriver';
import {
  auraZustandStorage,
  createDefaultStorageDriver,
  getActiveStorageDriver,
  resetActiveStorageDriver,
  setActiveStorageDriver,
} from '../storage/storageRegistry';

const mockSqlPlugin = vi.hoisted(() => ({
  load: vi.fn(),
}));

vi.mock('@tauri-apps/plugin-sql', () => ({
  default: {
    load: mockSqlPlugin.load,
  },
}));

describe('Storage Drivers Contract Specification', () => {
  beforeEach(() => {
    mockSqlPlugin.load.mockReset();
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    delete (window as unknown as Record<string, unknown>).__TAURI__;
  });

  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    delete (window as unknown as Record<string, unknown>).__TAURI__;
    resetActiveStorageDriver();
  });

  describe('MemoryDriver', () => {
    let driver: MemoryDriver;

    beforeEach(async () => {
      driver = new MemoryDriver();
      await driver.init();
    });

    it('has correct driver name', () => {
      expect(driver.name).toBe('MemoryDriver');
    });

    it('returns null for nonexistent keys', async () => {
      const val = await driver.getItem('nonexistent');
      expect(val).toBeNull();
    });

    it('sets and retrieves item correctly', async () => {
      await driver.setItem('key1', 'value1');
      const val = await driver.getItem('key1');
      expect(val).toBe('value1');
    });

    it('overwrites item on repeated setItem', async () => {
      await driver.setItem('key1', 'value1');
      await driver.setItem('key1', 'value2');
      const val = await driver.getItem('key1');
      expect(val).toBe('value2');
    });

    it('removes item properly', async () => {
      await driver.setItem('key1', 'value1');
      await driver.removeItem('key1');
      const val = await driver.getItem('key1');
      expect(val).toBeNull();
    });

    it('returns all keys in sorted order', async () => {
      await driver.setItem('c', '3');
      await driver.setItem('a', '1');
      await driver.setItem('b', '2');

      const keys = await driver.getAllKeys();
      expect(keys).toEqual(['a', 'b', 'c']);
    });

    it('performs batchSet correctly', async () => {
      await driver.batchSet({
        task_1: JSON.stringify({ title: 'Task 1' }),
        task_2: JSON.stringify({ title: 'Task 2' }),
      });

      const keys = await driver.getAllKeys();
      expect(keys).toEqual(['task_1', 'task_2']);
      expect(await driver.getItem('task_1')).toContain('Task 1');
    });

    it('dumps all entries into an object snapshot', async () => {
      await driver.setItem('k1', 'v1');
      await driver.setItem('k2', 'v2');

      const dump = await driver.dumpAll();
      expect(dump).toEqual({ k1: 'v1', k2: 'v2' });
    });

    it('restores all entries from an object snapshot, wiping prior state', async () => {
      await driver.setItem('old_key', 'old_val');
      await driver.restoreAll({ new_k1: 'new_v1', new_k2: 'new_v2' });

      expect(await driver.getItem('old_key')).toBeNull();
      expect(await driver.getItem('new_k1')).toBe('new_v1');
      expect(await driver.getItem('new_k2')).toBe('new_v2');
      expect(await driver.getAllKeys()).toEqual(['new_k1', 'new_k2']);
    });

    it('handles null and empty data in batchSet and restoreAll gracefully', async () => {
      await driver.batchSet(null as any);
      await driver.batchSet(undefined as any);
      expect(await driver.getAllKeys()).toEqual([]);
      await driver.restoreAll(null as any);
      expect(await driver.getAllKeys()).toEqual([]);
    });

    it('closes and resets driver cleanly', async () => {
      await driver.setItem('key', 'val');
      await driver.close();
      expect(driver.size).toBe(0);
    });
  });

  describe('LocalStorageDriver', () => {
    let driver: LocalStorageDriver;

    beforeEach(async () => {
      driver = new LocalStorageDriver();
      await driver.init();
    });

    it('implements IStorageDriver over window.localStorage without key prefix', async () => {
      expect(driver.name).toBe('LocalStorageDriver');
      await driver.setItem('settings-storage', '{"state":{"theme":"cyber-cli"}}');
      expect(localStorage.getItem('settings-storage')).toBe('{"state":{"theme":"cyber-cli"}}');
      expect(await driver.getItem('settings-storage')).toBe('{"state":{"theme":"cyber-cli"}}');

      await driver.batchSet({ a_key: '1', b_key: '2' });
      expect(await driver.getAllKeys()).toEqual(['a_key', 'b_key', 'settings-storage']);
      expect(await driver.dumpAll()).toEqual({
        a_key: '1',
        b_key: '2',
        'settings-storage': '{"state":{"theme":"cyber-cli"}}',
      });

      await driver.restoreAll({ restored: 'ok' });
      expect(await driver.getAllKeys()).toEqual(['restored']);
      await driver.removeItem('restored');
      expect(await driver.getItem('restored')).toBeNull();
    });
  });

  describe('TauriSqliteDriver', () => {
    let driver: TauriSqliteDriver;

    beforeEach(async () => {
      driver = new TauriSqliteDriver('sqlite:test.db');
      await driver.init();
    });

    it('has correct driver name and dbPath', () => {
      expect(driver.name).toBe('TauriSqliteDriver');
      expect(driver.dbPath).toBe('sqlite:test.db');
    });

    it('returns null for nonexistent keys', async () => {
      const val = await driver.getItem('absent_key');
      expect(val).toBeNull();
    });

    it('sets and retrieves item with SQLite KV schema', async () => {
      await driver.setItem('settings', JSON.stringify({ theme: 'obsidian' }));
      const val = await driver.getItem('settings');
      expect(val).not.toBeNull();
      expect(JSON.parse(val!)).toEqual({ theme: 'obsidian' });
    });

    it('removes item via DELETE query', async () => {
      await driver.setItem('to_delete', '123');
      await driver.removeItem('to_delete');
      expect(await driver.getItem('to_delete')).toBeNull();
    });

    it('returns all keys correctly', async () => {
      await driver.setItem('beta', '2');
      await driver.setItem('alpha', '1');
      const keys = await driver.getAllKeys();
      expect(keys).toEqual(['alpha', 'beta']);
    });

    it('handles batchSet, dumpAll, and restoreAll', async () => {
      await driver.batchSet({
        habit_1: 'Meditation',
        habit_2: 'Coding',
      });

      const dump = await driver.dumpAll();
      expect(dump).toEqual({
        habit_1: 'Meditation',
        habit_2: 'Coding',
      });

      await driver.restoreAll({
        restored_item: 'Clean state',
      });

      expect(await driver.getItem('habit_1')).toBeNull();
      expect(await driver.getItem('restored_item')).toBe('Clean state');
    });

    it('runs WAL PRAGMAs and CREATE TABLE once under concurrent init() calls', async () => {
      const executedSql: string[] = [];
      const mockExecutor: SqlExecutor = {
        execute: vi.fn(async (sql: string) => {
          await new Promise((r) => setTimeout(r, 5));
          executedSql.push(sql.trim());
          return { rowsAffected: 0 };
        }),
        select: vi.fn(async () => []),
      };

      const concurrentDriver = new TauriSqliteDriver('sqlite:concurrent.db', mockExecutor);
      await Promise.all([
        concurrentDriver.init(),
        concurrentDriver.init(),
        concurrentDriver.getItem('x'),
      ]);

      expect(executedSql).toHaveLength(4);
      expect(executedSql[0]).toBe('PRAGMA journal_mode = WAL;');
      expect(executedSql[1]).toBe('PRAGMA synchronous = NORMAL;');
      expect(executedSql[2]).toBe('PRAGMA busy_timeout = 5000;');
      expect(executedSql[3]).toContain('CREATE TABLE IF NOT EXISTS aura_kv_store');
    });

    it('resets initPromise on error so a subsequent init() retry succeeds', async () => {
      let attempt = 0;
      const flakyExecutor: SqlExecutor = {
        execute: vi.fn(async (sql: string) => {
          if (sql.includes('PRAGMA journal_mode')) {
            attempt++;
            if (attempt === 1) {
              throw new Error('SQLite temporarily locked');
            }
          }
          return { rowsAffected: 0 };
        }),
        select: vi.fn(async () => []),
      };

      const retryDriver = new TauriSqliteDriver('sqlite:retry.db', flakyExecutor);
      await expect(retryDriver.init()).rejects.toThrow('SQLite temporarily locked');

      await expect(retryDriver.init()).resolves.toBeUndefined();
      await retryDriver.setItem('after_retry', 'ok');
      expect(flakyExecutor.execute).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO aura_kv_store'),
        expect.arrayContaining(['after_retry', 'ok'])
      );
    });

    it('serializes concurrent batchSet, setItem, and restoreAll calls without interleaved transactions', async () => {
      const events: string[] = [];
      const traceExecutor: SqlExecutor = {
        execute: vi.fn(async (sql: string, values?: unknown[]) => {
          await new Promise((r) => setTimeout(r, 2));
          const trimmed = sql.trim();
          if (trimmed.startsWith('BEGIN TRANSACTION')) events.push('BEGIN');
          else if (trimmed.startsWith('COMMIT')) events.push('COMMIT');
          else if (trimmed.startsWith('DELETE FROM aura_kv_store;')) events.push('DELETE_ALL');
          else if (trimmed.startsWith('INSERT INTO')) events.push(`INSERT:${String(values?.[0])}`);
          return { rowsAffected: 1 };
        }),
        select: vi.fn(async () => []),
      };

      const serialDriver = new TauriSqliteDriver('sqlite:serial.db', traceExecutor);
      await serialDriver.init();

      await Promise.all([
        serialDriver.batchSet({ a: '1', b: '2' }),
        serialDriver.setItem('solo', '3'),
        serialDriver.restoreAll({ c: '4' }),
      ]);

      expect(events).toEqual([
        'BEGIN',
        'INSERT:a',
        'INSERT:b',
        'COMMIT',
        'INSERT:solo',
        'BEGIN',
        'DELETE_ALL',
        'INSERT:c',
        'COMMIT',
      ]);
    });

    it('does not poison subsequent queued operations if one operation rejects', async () => {
      let shouldFail = true;
      const exec: SqlExecutor = {
        execute: vi.fn(async (sql: string) => {
          if (shouldFail && sql.includes('INSERT INTO')) {
            shouldFail = false;
            throw new Error('Write failure');
          }
          return { rowsAffected: 1 };
        }),
        select: vi.fn(async () => [{ value: 'recovered' }] as any),
      };

      const qDriver = new TauriSqliteDriver('sqlite:queue.db', exec);
      await qDriver.init();

      await expect(qDriver.setItem('bad', 'v')).rejects.toThrow('Write failure');
      await expect(qDriver.setItem('good', 'v2')).resolves.toBeUndefined();
      await expect(qDriver.getItem('good')).resolves.toBe('recovered');
    });

    it('interacts correctly with a custom SQL executor', async () => {
      const mockExecutor: SqlExecutor = {
        execute: vi.fn(async () => ({ rowsAffected: 1 })),
        select: vi.fn(async (sql: string) => {
          if (sql.includes('SELECT value')) {
            return [{ value: 'mocked_value' }] as any;
          }
          if (sql.includes('SELECT key FROM')) {
            return [{ key: 'k1' }, { key: 'k2' }] as any;
          }
          return [];
        }),
      };

      const customDriver = new TauriSqliteDriver('sqlite:custom.db', mockExecutor);
      await customDriver.init();

      expect(mockExecutor.execute).toHaveBeenCalledWith(
        expect.stringContaining('CREATE TABLE IF NOT EXISTS aura_kv_store')
      );

      await customDriver.setItem('myKey', 'myVal');
      expect(mockExecutor.execute).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO aura_kv_store'),
        expect.arrayContaining(['myKey', 'myVal'])
      );

      const retrieved = await customDriver.getItem('myKey');
      expect(retrieved).toBe('mocked_value');

      const allKeys = await customDriver.getAllKeys();
      expect(allKeys).toEqual(['k1', 'k2']);

      await customDriver.removeItem('myKey');
      expect(mockExecutor.execute).toHaveBeenCalledWith(
        expect.stringContaining('DELETE FROM aura_kv_store WHERE key = ?;'),
        ['myKey']
      );
    });

    it('wraps batchSet in a transaction and rolls back on failure', async () => {
      let callCount = 0;
      const failingExecutor: SqlExecutor = {
        execute: vi.fn(async (sql: string) => {
          if (sql.includes('INSERT INTO')) {
            callCount++;
            if (callCount > 1) {
              throw new Error('Disk full');
            }
          }
          return { rowsAffected: 1 };
        }),
        select: vi.fn(async () => []),
      };

      const txDriver = new TauriSqliteDriver('sqlite:tx.db', failingExecutor);
      await txDriver.init();

      await expect(
        txDriver.batchSet({ k1: 'v1', k2: 'v2' })
      ).rejects.toThrow('Disk full');

      expect(failingExecutor.execute).toHaveBeenCalledWith(
        expect.stringContaining('BEGIN TRANSACTION;')
      );
      expect(failingExecutor.execute).toHaveBeenCalledWith(
        expect.stringContaining('ROLLBACK;')
      );
    });

    it('TauriIpcSqlExecutor loads via Database.load(dbPath), closes with dbPath, and propagates IPC errors without silent fallback', async () => {
      const mockDb = {
        execute: vi.fn(async () => ({ rowsAffected: 1, lastInsertId: 1 })),
        select: vi.fn(async () => [{ value: 'native_val' }]),
        close: vi.fn(async () => true),
      };
      mockSqlPlugin.load.mockResolvedValueOnce(mockDb);

      const ipcExecutor = new TauriIpcSqlExecutor('sqlite:aura.db');
      await ipcExecutor.execute('INSERT INTO aura_kv_store VALUES (?, ?, ?)', ['k1', 'v1', 1]);
      const rows = await ipcExecutor.select<{ value: string }>('SELECT value FROM aura_kv_store WHERE key = ?', ['k1']);

      expect(mockSqlPlugin.load).toHaveBeenCalledTimes(1);
      expect(mockSqlPlugin.load).toHaveBeenCalledWith('sqlite:aura.db');
      expect(rows).toEqual([{ value: 'native_val' }]);

      await ipcExecutor.close();
      expect(mockDb.close).toHaveBeenCalledWith('sqlite:aura.db');

      // Now simulate native IPC/SQL failure and assert strict rejection (no silent memory fallback)
      mockSqlPlugin.load.mockRejectedValueOnce(new Error('SQL plugin ACL denied'));
      await expect(
        ipcExecutor.execute('INSERT INTO aura_kv_store VALUES (?, ?, ?)', ['k2', 'v2', 2])
      ).rejects.toThrow('SQL plugin ACL denied');

      mockDb.execute.mockRejectedValueOnce(new Error('SQLITE_CORRUPT'));
      mockSqlPlugin.load.mockResolvedValueOnce(mockDb);
      await expect(
        ipcExecutor.execute('INSERT INTO aura_kv_store VALUES (?, ?, ?)', ['k3', 'v3', 3])
      ).rejects.toThrow('SQLITE_CORRUPT');
    });

    it('re-initializes cleanly when setItem() and getItem() race an in-flight close()', async () => {
      let closed = false;
      const rows = new Map<string, string>();
      const execLog: string[] = [];

      const raceExecutor: SqlExecutor = {
        execute: vi.fn(async (sql: string, bindValues: unknown[] = []) => {
          const trimmed = sql.trim();
          if (trimmed.startsWith('PRAGMA journal_mode = WAL;')) {
            closed = false;
            execLog.push(trimmed);
            return { rowsAffected: 0 };
          }
          if (closed) {
            throw new Error(`Executed on closed DB: ${trimmed}`);
          }
          if (
            trimmed.startsWith('PRAGMA synchronous = NORMAL;') ||
            trimmed.startsWith('PRAGMA busy_timeout = 5000;')
          ) {
            execLog.push(trimmed);
            return { rowsAffected: 0 };
          }
          if (trimmed.startsWith('CREATE TABLE IF NOT EXISTS aura_kv_store')) {
            execLog.push('CREATE TABLE IF NOT EXISTS aura_kv_store');
            return { rowsAffected: 0 };
          }
          if (trimmed.startsWith('INSERT INTO aura_kv_store')) {
            execLog.push('INSERT INTO');
            rows.set(String(bindValues[0]), String(bindValues[1]));
            return { rowsAffected: 1 };
          }
          return { rowsAffected: 0 };
        }),
        select: vi.fn(async (sql: string, bindValues: unknown[] = []) => {
          if (closed) {
            throw new Error(`Selected on closed DB: ${sql.trim()}`);
          }
          execLog.push('SELECT');
          const val = rows.get(String(bindValues[0]));
          return val !== undefined ? ([{ value: val }] as any) : [];
        }),
        close: vi.fn(async () => {
          await new Promise((r) => setTimeout(r, 10));
          closed = true;
          execLog.push('CLOSE_DONE');
        }),
      };

      const raceDriver = new TauriSqliteDriver('sqlite:close_race.db', raceExecutor);
      await raceDriver.init();

      const closePromise = raceDriver.close();
      await Promise.resolve();
      const writePromise = raceDriver.setItem('after_close', 'val');
      const readPromise = raceDriver.getItem('after_close');

      const [, , readVal] = await Promise.all([closePromise, writePromise, readPromise]);
      expect(readVal).toBe('val');
      expect(execLog).toEqual([
        'PRAGMA journal_mode = WAL;',
        'PRAGMA synchronous = NORMAL;',
        'PRAGMA busy_timeout = 5000;',
        'CREATE TABLE IF NOT EXISTS aura_kv_store',
        'CLOSE_DONE',
        'PRAGMA journal_mode = WAL;',
        'PRAGMA synchronous = NORMAL;',
        'PRAGMA busy_timeout = 5000;',
        'CREATE TABLE IF NOT EXISTS aura_kv_store',
        'INSERT INTO',
        'SELECT',
      ]);
    });

    it('serializes close() during in-flight init() followed by concurrent init() and setItem() without deadlock', async () => {
      const execLog: string[] = [];
      let closed = false;

      const slowExecutor: SqlExecutor = {
        execute: vi.fn(async (sql: string, bindValues: unknown[] = []) => {
          const trimmed = sql.trim();
          if (trimmed.startsWith('PRAGMA journal_mode = WAL;')) {
            await new Promise((r) => setTimeout(r, 10));
            closed = false;
            execLog.push('PRAGMA_WAL');
            return { rowsAffected: 0 };
          }
          if (closed) {
            throw new Error(`Executed on closed DB: ${trimmed}`);
          }
          if (trimmed.startsWith('PRAGMA synchronous')) execLog.push('PRAGMA_SYNC');
          else if (trimmed.startsWith('PRAGMA busy_timeout')) execLog.push('PRAGMA_BUSY');
          else if (trimmed.startsWith('CREATE TABLE')) execLog.push('CREATE_TABLE');
          else if (trimmed.startsWith('INSERT INTO')) execLog.push(`INSERT:${String(bindValues[0])}`);
          return { rowsAffected: 1 };
        }),
        select: vi.fn(async () => []),
        close: vi.fn(async () => {
          await new Promise((r) => setTimeout(r, 10));
          closed = true;
          execLog.push('CLOSE_DONE');
        }),
      };

      const d = new TauriSqliteDriver('sqlite:inflight_close.db', slowExecutor);
      await Promise.all([d.init(), d.close(), d.init(), d.setItem('k', 'v')]);

      expect(execLog).toEqual([
        'PRAGMA_WAL',
        'PRAGMA_SYNC',
        'PRAGMA_BUSY',
        'CREATE_TABLE',
        'CLOSE_DONE',
        'PRAGMA_WAL',
        'PRAGMA_SYNC',
        'PRAGMA_BUSY',
        'CREATE_TABLE',
        'INSERT:k',
      ]);
    });

    it('recovers cleanly and re-initializes if executor.close() rejects', async () => {
      let failClose = true;
      let initCount = 0;
      const rows = new Map<string, string>();

      const rejectCloseExecutor: SqlExecutor = {
        execute: vi.fn(async (sql: string, bindValues: unknown[] = []) => {
          const trimmed = sql.trim();
          if (trimmed.startsWith('PRAGMA journal_mode')) {
            initCount++;
          }
          if (trimmed.startsWith('INSERT INTO')) {
            rows.set(String(bindValues[0]), String(bindValues[1]));
          }
          return { rowsAffected: 1 };
        }),
        select: vi.fn(async (_sql: string, bindValues: unknown[] = []) => {
          const v = rows.get(String(bindValues[0]));
          return v !== undefined ? ([{ value: v }] as any) : [];
        }),
        close: vi.fn(async () => {
          if (failClose) {
            failClose = false;
            throw new Error('Close IPC failed');
          }
        }),
      };

      const d = new TauriSqliteDriver('sqlite:reject_close.db', rejectCloseExecutor);
      await d.init();
      expect(initCount).toBe(1);

      await expect(d.close()).rejects.toThrow('Close IPC failed');

      await expect(d.setItem('recovered', '1')).resolves.toBeUndefined();
      expect(initCount).toBe(2);
      expect(await d.getItem('recovered')).toBe('1');
    });

    it('handles concurrent close() calls followed by setItem() cleanly', async () => {
      let initCount = 0;
      let closeCount = 0;
      const rows = new Map<string, string>();

      const multiCloseExecutor: SqlExecutor = {
        execute: vi.fn(async (sql: string, bindValues: unknown[] = []) => {
          const trimmed = sql.trim();
          if (trimmed.startsWith('PRAGMA journal_mode')) {
            initCount++;
          }
          if (trimmed.startsWith('INSERT INTO')) {
            rows.set(String(bindValues[0]), String(bindValues[1]));
          }
          return { rowsAffected: 1 };
        }),
        select: vi.fn(async (_sql: string, bindValues: unknown[] = []) => {
          const v = rows.get(String(bindValues[0]));
          return v !== undefined ? ([{ value: v }] as any) : [];
        }),
        close: vi.fn(async () => {
          await new Promise((r) => setTimeout(r, 5));
          closeCount++;
        }),
      };

      const d = new TauriSqliteDriver('sqlite:multi_close.db', multiCloseExecutor);
      await d.init();
      await Promise.all([d.close(), d.close(), d.setItem('after_multi_close', 'ok')]);

      expect(closeCount).toBe(2);
      expect(initCount).toBe(2);
      expect(await d.getItem('after_multi_close')).toBe('ok');
    });

    it('TauriIpcSqlExecutor closes a loaded handle if close() is called while SqlDatabase.load() is in flight', async () => {
      let resolveLoad!: (db: any) => void;
      const pendingLoad = new Promise((res) => {
        resolveLoad = res;
      });
      const lateMockDb = {
        execute: vi.fn(async () => ({ rowsAffected: 1, lastInsertId: 1 })),
        select: vi.fn(async () => []),
        close: vi.fn(async () => true),
      };
      mockSqlPlugin.load.mockReturnValueOnce(pendingLoad as any);

      const ipcExecutor = new TauriIpcSqlExecutor('sqlite:load_race.db');
      const execPromise = ipcExecutor.execute('SELECT 1');
      await new Promise((r) => setTimeout(r, 0));

      await ipcExecutor.close();
      resolveLoad(lateMockDb);

      await expect(execPromise).rejects.toThrow('SQLite executor closed during load');
      expect(lateMockDb.close).toHaveBeenCalledWith('sqlite:load_race.db');
    });
  });

  describe('storageRegistry & auraZustandStorage', () => {
    it('selects TauriSqliteDriver in Tauri runtime and LocalStorageDriver in browser/Vitest', () => {
      expect(isTauriRuntime()).toBe(false);
      expect(createDefaultStorageDriver().name).toBe('LocalStorageDriver');

      (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
      expect(isTauriRuntime()).toBe(true);
      const tauriDriver = createDefaultStorageDriver();
      expect(tauriDriver.name).toBe('TauriSqliteDriver');
      expect((tauriDriver as TauriSqliteDriver).dbPath).toBe('sqlite:aura.db');
    });

    it('dynamically delegates auraZustandStorage to the active storage driver', async () => {
      const mem = new MemoryDriver();
      setActiveStorageDriver(mem);
      expect(getActiveStorageDriver()).toBe(mem);

      await auraZustandStorage.setItem('test-store', JSON.stringify({ state: { count: 42 } }));
      expect(await auraZustandStorage.getItem('test-store')).toBe(
        JSON.stringify({ state: { count: 42 } })
      );

      await auraZustandStorage.removeItem('test-store');
      expect(await auraZustandStorage.getItem('test-store')).toBeNull();
    });
  });
});
