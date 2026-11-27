import type Database from '@tauri-apps/plugin-sql';
import type { IStorageDriver } from './IStorageDriver';

export interface SqlQueryResult {
  rowsAffected: number;
}

export interface SqlExecutor {
  execute(sql: string, bindValues?: unknown[]): Promise<SqlQueryResult>;
  select<T = unknown>(sql: string, bindValues?: unknown[]): Promise<T[]>;
  close?(): Promise<void>;
}

export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
  );
}

/**
 * In-memory SQL executor strictly for non-Tauri Vitest/headless direct instantiation
 * and explicit test injection. Never used as a silent fallback inside TauriIpcSqlExecutor.
 */
class InMemorySqlExecutor implements SqlExecutor {
  private rows: Map<string, { value: string; updated_at: number }> = new Map();

  async execute(sql: string, bindValues: unknown[] = []): Promise<SqlQueryResult> {
    const trimmed = sql.trim().toUpperCase();

    if (
      trimmed.startsWith('PRAGMA') ||
      trimmed.startsWith('CREATE TABLE') ||
      trimmed.startsWith('BEGIN') ||
      trimmed.startsWith('COMMIT') ||
      trimmed.startsWith('ROLLBACK')
    ) {
      return { rowsAffected: 0 };
    }

    if (trimmed.startsWith('INSERT INTO') || trimmed.startsWith('INSERT OR REPLACE')) {
      const key = String(bindValues[0]);
      const value = String(bindValues[1]);
      const updatedAt = typeof bindValues[2] === 'number' ? bindValues[2] : Date.now();
      this.rows.set(key, { value, updated_at: updatedAt });
      return { rowsAffected: 1 };
    }

    if (trimmed.startsWith('DELETE FROM')) {
      if (bindValues.length > 0) {
        const key = String(bindValues[0]);
        const existed = this.rows.delete(key);
        return { rowsAffected: existed ? 1 : 0 };
      }
      const count = this.rows.size;
      this.rows.clear();
      return { rowsAffected: count };
    }

    return { rowsAffected: 0 };
  }

  async select<T = unknown>(sql: string, bindValues: unknown[] = []): Promise<T[]> {
    const trimmed = sql.trim().toUpperCase();

    if (trimmed.includes('WHERE KEY =') || trimmed.includes('WHERE KEY=')) {
      const key = String(bindValues[0]);
      const row = this.rows.get(key);
      if (!row) return [];
      return [{ key, value: row.value, updated_at: row.updated_at } as unknown as T];
    }

    if (trimmed.includes('SELECT KEY FROM') || trimmed.includes('SELECT KEY,') || trimmed.includes('SELECT *')) {
      const results: T[] = [];
      const keys = Array.from(this.rows.keys()).sort();
      for (const key of keys) {
        const row = this.rows.get(key)!;
        results.push({ key, value: row.value, updated_at: row.updated_at } as unknown as T);
      }
      return results;
    }

    return [];
  }

  async close(): Promise<void> {
    this.rows.clear();
  }
}

/**
 * Tauri IPC SQL executor backed by `@tauri-apps/plugin-sql`.
 * Propagates all IPC and SQLite errors cleanly — never falls back silently to memory.
 */
export class TauriIpcSqlExecutor implements SqlExecutor {
  readonly dbPath: string;
  private db: Database | null = null;
  private loadPromise: Promise<Database> | null = null;
  private closeEpoch = 0;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
  }

  private async ensureLoaded(): Promise<Database> {
    if (this.db) {
      return this.db;
    }
    const loadEpoch = this.closeEpoch;
    if (!this.loadPromise) {
      this.loadPromise = (async () => {
        const { default: SqlDatabase } = await import('@tauri-apps/plugin-sql');
        const loaded = await SqlDatabase.load(this.dbPath);
        if (this.closeEpoch !== loadEpoch) {
          await loaded.close(this.dbPath).catch(() => {});
          throw new Error('SQLite executor closed during load');
        }
        this.db = loaded;
        return loaded;
      })().catch((err) => {
        if (this.closeEpoch === loadEpoch) {
          this.db = null;
          this.loadPromise = null;
        }
        throw err;
      });
    }
    return this.loadPromise;
  }

  async execute(sql: string, bindValues: unknown[] = []): Promise<SqlQueryResult> {
    const db = await this.ensureLoaded();
    const res = await db.execute(sql, bindValues);
    return { rowsAffected: res.rowsAffected };
  }

  async select<T = unknown>(sql: string, bindValues: unknown[] = []): Promise<T[]> {
    const db = await this.ensureLoaded();
    return await db.select<T[]>(sql, bindValues);
  }

  async close(): Promise<void> {
    this.closeEpoch++;
    const db = this.db;
    this.db = null;
    this.loadPromise = null;
    if (db) {
      await db.close(this.dbPath);
    }
  }
}

/**
 * Tauri SQLite Storage Driver for persistent structured desktop/mobile data.
 * Implements IStorageDriver backed by SQLite KV store table with WAL mode and serialized operations.
 */
export class TauriSqliteDriver implements IStorageDriver {
  readonly name = 'TauriSqliteDriver';
  readonly dbPath: string;
  private executor: SqlExecutor;
  private isInitialized = false;
  private initPromise: Promise<void> | null = null;
  private pendingCloseCount = 0;
  private opQueue: Promise<void> = Promise.resolve();

  constructor(dbPath = 'sqlite:aura.db', customExecutor?: SqlExecutor) {
    this.dbPath = dbPath;
    if (customExecutor) {
      this.executor = customExecutor;
    } else if (isTauriRuntime()) {
      this.executor = new TauriIpcSqlExecutor(dbPath);
    } else {
      this.executor = new InMemorySqlExecutor();
    }
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.opQueue.then(task, task);
    this.opQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private async initializeInternal(): Promise<void> {
    if (this.isInitialized) return;
    await this.executor.execute('PRAGMA journal_mode = WAL;');
    await this.executor.execute('PRAGMA synchronous = NORMAL;');
    await this.executor.execute('PRAGMA busy_timeout = 5000;');
    await this.executor.execute(`
      CREATE TABLE IF NOT EXISTS aura_kv_store (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
    this.isInitialized = true;
  }

  private runInitialized<T>(task: () => Promise<T>): Promise<T> {
    return this.enqueue(async () => {
      if (!this.isInitialized) {
        await this.initializeInternal();
      }
      return task();
    });
  }

  async init(): Promise<void> {
    if (this.isInitialized && this.pendingCloseCount === 0) return;
    if (!this.initPromise) {
      const promise = this.enqueue(async () => {
        await this.initializeInternal();
      })
        .catch((err) => {
          this.isInitialized = false;
          throw err;
        })
        .finally(() => {
          if (this.initPromise === promise) {
            this.initPromise = null;
          }
        });
      this.initPromise = promise;
    }
    return this.initPromise;
  }

  async getItem(key: string): Promise<string | null> {
    return this.runInitialized(async () => {
      const rows = await this.executor.select<{ value: string }>(
        'SELECT value FROM aura_kv_store WHERE key = ? LIMIT 1;',
        [key]
      );
      if (!rows || rows.length === 0) return null;
      return rows[0].value;
    });
  }

  async setItem(key: string, value: string): Promise<void> {
    return this.runInitialized(async () => {
      const now = Date.now();
      await this.executor.execute(
        `INSERT INTO aura_kv_store (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;`,
        [key, value, now]
      );
    });
  }

  async removeItem(key: string): Promise<void> {
    return this.runInitialized(async () => {
      await this.executor.execute('DELETE FROM aura_kv_store WHERE key = ?;', [key]);
    });
  }

  async getAllKeys(): Promise<string[]> {
    return this.runInitialized(async () => {
      const rows = await this.executor.select<{ key: string }>(
        'SELECT key FROM aura_kv_store ORDER BY key ASC;'
      );
      return rows.map((r) => r.key);
    });
  }

  async batchSet(entries: Record<string, string>): Promise<void> {
    return this.runInitialized(async () => {
      if (!entries || typeof entries !== 'object') return;
      const now = Date.now();
      await this.executor.execute('BEGIN TRANSACTION;');
      try {
        for (const [key, value] of Object.entries(entries)) {
          await this.executor.execute(
            `INSERT INTO aura_kv_store (key, value, updated_at)
             VALUES (?, ?, ?)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;`,
            [String(key), String(value), now]
          );
        }
        await this.executor.execute('COMMIT;');
      } catch (err) {
        await this.executor.execute('ROLLBACK;').catch(() => {});
        throw err;
      }
    });
  }

  async dumpAll(): Promise<Record<string, string>> {
    return this.runInitialized(async () => {
      const rows = await this.executor.select<{ key: string; value: string }>(
        'SELECT key, value FROM aura_kv_store ORDER BY key ASC;'
      );
      const result: Record<string, string> = {};
      for (const row of rows || []) {
        result[row.key] = row.value;
      }
      return result;
    });
  }

  async restoreAll(data: Record<string, string>): Promise<void> {
    return this.runInitialized(async () => {
      if (!data || typeof data !== 'object') return;
      await this.executor.execute('BEGIN TRANSACTION;');
      try {
        await this.executor.execute('DELETE FROM aura_kv_store;');
        const now = Date.now();
        for (const [key, value] of Object.entries(data)) {
          await this.executor.execute(
            `INSERT INTO aura_kv_store (key, value, updated_at)
             VALUES (?, ?, ?)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;`,
            [String(key), String(value), now]
          );
        }
        await this.executor.execute('COMMIT;');
      } catch (err) {
        await this.executor.execute('ROLLBACK;').catch(() => {});
        throw err;
      }
    });
  }

  async close(): Promise<void> {
    this.pendingCloseCount++;
    this.isInitialized = false;
    this.initPromise = null;
    return this.enqueue(async () => {
      try {
        if (this.executor.close) {
          await this.executor.close();
        }
      } finally {
        this.pendingCloseCount = Math.max(0, this.pendingCloseCount - 1);
        this.isInitialized = false;
      }
    });
  }
}
