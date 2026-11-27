import type { IStorageDriver } from './IStorageDriver';

/**
 * Browser localStorage driver implementing IStorageDriver with no key prefix.
 * Used strictly in non-Tauri browser dev and Vitest environments.
 */
export class LocalStorageDriver implements IStorageDriver {
  readonly name = 'LocalStorageDriver';

  async init(): Promise<void> {
    // No async setup required for window.localStorage
  }

  async getItem(key: string): Promise<string | null> {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  }

  async setItem(key: string, value: string): Promise<void> {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  }

  async removeItem(key: string): Promise<void> {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(key);
  }

  async getAllKeys(): Promise<string[]> {
    if (typeof localStorage === 'undefined') return [];
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k !== null) {
        keys.push(k);
      }
    }
    return keys.sort();
  }

  async batchSet(entries: Record<string, string>): Promise<void> {
    if (typeof localStorage === 'undefined') return;
    if (!entries || typeof entries !== 'object') return;
    for (const [key, value] of Object.entries(entries)) {
      localStorage.setItem(String(key), String(value));
    }
  }

  async dumpAll(): Promise<Record<string, string>> {
    if (typeof localStorage === 'undefined') return {};
    const result: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k !== null) {
        const val = localStorage.getItem(k);
        if (val !== null) {
          result[k] = val;
        }
      }
    }
    return result;
  }

  async restoreAll(data: Record<string, string>): Promise<void> {
    if (typeof localStorage === 'undefined') return;
    localStorage.clear();
    if (!data || typeof data !== 'object') return;
    for (const [key, value] of Object.entries(data)) {
      localStorage.setItem(String(key), String(value));
    }
  }

  async close(): Promise<void> {
    // No-op for localStorage
  }
}
