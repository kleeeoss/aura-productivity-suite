import type { IStorageDriver } from './IStorageDriver';
import { isTauriRuntime } from './TauriSqliteDriver';

export const SQLITE_MIGRATION_SENTINEL_KEY = 'aura_sqlite_migration_v2_complete';

export const STRUCTURED_STORAGE_KEYS = [
  'settings-storage',
  'app-storage-v2',
  'task-storage',
  'project-storage',
  'habit-storage',
  'journal-storage-v2',
  'focus-storage-v2',
  'activity-storage',
  'aura-sync-store',
] as const;

export type StructuredStorageKey = (typeof STRUCTURED_STORAGE_KEYS)[number];

export const LEGACY_FALLBACK_KEYS: Partial<Record<StructuredStorageKey, readonly string[]>> = {
  'journal-storage-v2': ['journal-storage'],
  'focus-storage-v2': ['focus-storage'],
};

export const EXCLUDED_LEGACY_KEYS = [
  'note-storage',
  'aura_notes_migrated_v12',
  'aura-media-url',
  'aura-oauth-tokens',
  'aura-sync-manifest-backup',
] as const;

const SNAPSHOT_AUXILIARY_KEYS = ['note-storage', 'aura_notes_migrated_v12'] as const;

export type MigrationSnapshotWriter = (filename: string, payload: string) => Promise<string>;

export interface SqliteMigrationOptions {
  snapshotWriter?: MigrationSnapshotWriter;
  requireSnapshot?: boolean;
}

export type SqliteMigrationSkipReason =
  | 'local-storage-driver'
  | 'sentinel-present'
  | 'sqlite-non-empty'
  | 'no-local-storage'
  | 'no-legacy-data';

export interface SqliteMigrationResult {
  migrated: boolean;
  skippedReason?: SqliteMigrationSkipReason;
  snapshotPath: string | null;
  migratedKeys: string[];
  legacyAliasesUsed: Record<string, string>;
}

let testSnapshotWriter: MigrationSnapshotWriter | null = null;

export function setMigrationSnapshotWriterForTest(writer: MigrationSnapshotWriter | null): void {
  testSnapshotWriter = writer;
}

async function tauriInvokeSnapshotWriter(filename: string, payload: string): Promise<string> {
  const { invoke } = await import('@tauri-apps/api/core');
  const path = await invoke<string>('write_migration_snapshot', { filename, payload });
  if (typeof path !== 'string' || path.trim().length === 0) {
    throw new Error('write_migration_snapshot returned an empty path');
  }
  return path;
}

function readLegacyItem(key: string): string | null {
  try {
    const val = localStorage.getItem(key);
    if (val === null || val.trim().length === 0) {
      return null;
    }
    return val;
  } catch {
    return null;
  }
}

export async function migrateLegacyLocalStorageToSqlite(
  driver: IStorageDriver,
  options?: SqliteMigrationOptions
): Promise<SqliteMigrationResult> {
  if (driver.name === 'LocalStorageDriver') {
    return {
      migrated: false,
      skippedReason: 'local-storage-driver',
      snapshotPath: null,
      migratedKeys: [],
      legacyAliasesUsed: {},
    };
  }

  await driver.init();

  const existingSentinel = await driver.getItem(SQLITE_MIGRATION_SENTINEL_KEY);
  if (existingSentinel !== null && existingSentinel.trim().length > 0) {
    return {
      migrated: false,
      skippedReason: 'sentinel-present',
      snapshotPath: null,
      migratedKeys: [],
      legacyAliasesUsed: {},
    };
  }

  const existingKeys = new Set(await driver.getAllKeys());
  const hasExistingStructuredData = STRUCTURED_STORAGE_KEYS.some((key) => existingKeys.has(key));
  if (hasExistingStructuredData) {
    return {
      migrated: false,
      skippedReason: 'sqlite-non-empty',
      snapshotPath: null,
      migratedKeys: [],
      legacyAliasesUsed: {},
    };
  }

  if (typeof localStorage === 'undefined') {
    return {
      migrated: false,
      skippedReason: 'no-local-storage',
      snapshotPath: null,
      migratedKeys: [],
      legacyAliasesUsed: {},
    };
  }

  const rawEntriesToMigrate: Record<string, string> = {};
  const rawSnapshotStructured: Record<string, string> = {};
  const legacyAliasesUsed: Record<string, string> = {};

  for (const targetKey of STRUCTURED_STORAGE_KEYS) {
    const directVal = readLegacyItem(targetKey);
    if (directVal !== null) {
      rawEntriesToMigrate[targetKey] = directVal;
      rawSnapshotStructured[targetKey] = directVal;
      continue;
    }

    const fallbacks = LEGACY_FALLBACK_KEYS[targetKey];
    if (fallbacks) {
      for (const fallbackKey of fallbacks) {
        const fallbackVal = readLegacyItem(fallbackKey);
        if (fallbackVal !== null) {
          rawEntriesToMigrate[targetKey] = fallbackVal;
          rawSnapshotStructured[fallbackKey] = fallbackVal;
          legacyAliasesUsed[targetKey] = fallbackKey;
          break;
        }
      }
    }
  }

  if (Object.keys(rawEntriesToMigrate).length === 0) {
    return {
      migrated: false,
      skippedReason: 'no-legacy-data',
      snapshotPath: null,
      migratedKeys: [],
      legacyAliasesUsed: {},
    };
  }

  // Include auxiliary non-SQLite keys (excluding OAuth tokens) in the safety snapshot only
  const auxiliaryKeys: Record<string, string> = {};
  for (const auxKey of SNAPSHOT_AUXILIARY_KEYS) {
    const auxVal = readLegacyItem(auxKey);
    if (auxVal !== null) {
      auxiliaryKeys[auxKey] = auxVal;
    }
  }

  const createdAt = new Date().toISOString();
  const timestampSafe = createdAt.replace(/[:.]/g, '-');
  const filename = `pre-sqlite-migration-${timestampSafe}.json`;

  const snapshotPayload = {
    schemaVersion: 2,
    createdAt,
    source: 'localStorage',
    structuredKeys: rawSnapshotStructured,
    legacyAliasesUsed,
    auxiliaryKeys,
  };
  const serializedSnapshot = JSON.stringify(snapshotPayload, null, 2);

  // 1. Write pre-migration disk snapshot FIRST before touching SQLite
  const writer =
    options?.snapshotWriter ??
    testSnapshotWriter ??
    (isTauriRuntime() ? tauriInvokeSnapshotWriter : null);

  let snapshotPath: string | null = null;
  if (writer) {
    try {
      snapshotPath = await writer(filename, serializedSnapshot);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`Migration aborted: failed to write pre-migration safety snapshot (${msg})`);
    }
    if (!snapshotPath || typeof snapshotPath !== 'string' || snapshotPath.trim().length === 0) {
      throw new Error(
        'Migration aborted: pre-migration safety snapshot writer returned an empty path.'
      );
    }
  } else if (options?.requireSnapshot) {
    throw new Error(
      'Migration aborted: pre-migration safety snapshot writer is required but unavailable.'
    );
  }

  // 2. Validate JSON & normalize v1 legacy payloads lacking `.state` wrapper
  const validatedEntries: Record<string, string> = {};
  for (const [targetKey, rawVal] of Object.entries(rawEntriesToMigrate)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawVal);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(
        `Migration aborted: invalid JSON in legacy key "${targetKey}" (${msg}). Pre-migration snapshot preserved.`
      );
    }

    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error(
        `Migration aborted: legacy key "${targetKey}" must be a JSON object. Pre-migration snapshot preserved.`
      );
    }

    const cameFromLegacyAlias = targetKey in legacyAliasesUsed;
    const hasStateWrapper =
      'state' in parsed &&
      typeof (parsed as Record<string, unknown>).state === 'object' &&
      (parsed as Record<string, unknown>).state !== null;

    if (cameFromLegacyAlias && !hasStateWrapper) {
      validatedEntries[targetKey] = JSON.stringify({ state: parsed, version: 0 });
    } else {
      validatedEntries[targetKey] = rawVal;
    }
  }

  // 3. Atomic SQLite transaction write (entries + sentinel together)
  const migratedKeys = Object.keys(validatedEntries);
  const sentinelValue = JSON.stringify({
    completed: true,
    version: 2,
    migratedAt: createdAt,
    migratedKeys,
    snapshotPath,
  });

  const batchEntries: Record<string, string> = {
    ...validatedEntries,
    [SQLITE_MIGRATION_SENTINEL_KEY]: sentinelValue,
  };

  await driver.batchSet(batchEntries);

  // 4. Read-back integrity verification
  const rollbackBatchEntries = async (): Promise<void> => {
    for (const writtenKey of Object.keys(batchEntries)) {
      await driver.removeItem(writtenKey).catch(() => {});
    }
  };

  for (const [key, expected] of Object.entries(batchEntries)) {
    let actual: string | null;
    try {
      actual = await driver.getItem(key);
    } catch (err) {
      await rollbackBatchEntries();
      throw new Error(
        `SQLite migration integrity check failed for key "${key}": read-back error (${
          err instanceof Error ? err.message : String(err)
        }).`
      );
    }
    if (actual !== expected) {
      await rollbackBatchEntries();
      throw new Error(
        `SQLite migration integrity check failed for key "${key}": read-back value mismatch.`
      );
    }
    try {
      JSON.parse(actual);
    } catch (err) {
      await rollbackBatchEntries();
      throw new Error(
        `SQLite migration integrity check failed for key "${key}": invalid JSON on read-back (${
          err instanceof Error ? err.message : String(err)
        }).`
      );
    }
  }

  return {
    migrated: true,
    snapshotPath,
    migratedKeys,
    legacyAliasesUsed,
  };
}
