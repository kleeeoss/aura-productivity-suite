import type { IVaultDriver } from '../storage/IVaultDriver';

export interface TombstoneRecord {
  deletedAt: string;
  sha256?: string;
}

export interface SyncManifestRecord {
  manifestVersion: string;
  lastSyncTimestamp: string;
  driveStartPageToken?: string;
  syncFolderId?: string;
  fileHashes: Record<string, string>; // relativePath -> SHA-256
  fileIdIndex: Record<string, string>; // relativePath -> Drive fileId
  tombstones: Record<string, TombstoneRecord>; // relativePath -> tombstone
  etags?: Record<string, string>; // relativePath -> ETag/headRevisionId
}

export const MANIFEST_RELATIVE_PATH = '.aura/sync-manifest.json';
export const LOCAL_MANIFEST_BACKUP_KEY = 'aura-sync-manifest-backup';
export const TOMBSTONE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export class SyncManifestManager {
  private vaultDriver?: IVaultDriver;
  private inMemoryManifest: SyncManifestRecord | null = null;

  constructor(vaultDriver?: IVaultDriver) {
    this.vaultDriver = vaultDriver;
  }

  public setVaultDriver(vaultDriver: IVaultDriver): void {
    this.vaultDriver = vaultDriver;
  }

  /**
   * Initializes a default blank manifest record.
   */
  public createDefaultManifest(): SyncManifestRecord {
    return {
      manifestVersion: '1.0',
      lastSyncTimestamp: new Date().toISOString(),
      fileHashes: {},
      fileIdIndex: {},
      tombstones: {},
      etags: {},
    };
  }

  /**
   * Loads the current manifest from vault driver or local cache.
   */
  public async loadManifest(): Promise<SyncManifestRecord> {
    if (this.inMemoryManifest) {
      return this.inMemoryManifest;
    }

    if (this.vaultDriver) {
      try {
        const raw = await this.vaultDriver.readFile(MANIFEST_RELATIVE_PATH);
        const parsed = JSON.parse(raw);
        this.pruneTombstones(parsed);
        this.inMemoryManifest = parsed;
        return parsed;
      } catch {
        // File does not exist yet in vault
      }
    }

    // Try localStorage fallback
    try {
      const backupRaw = localStorage.getItem(LOCAL_MANIFEST_BACKUP_KEY);
      if (backupRaw) {
        const parsed = JSON.parse(backupRaw);
        this.pruneTombstones(parsed);
        this.inMemoryManifest = parsed;
        return parsed;
      }
    } catch {
      // Ignore
    }

    const defaultManifest = this.createDefaultManifest();
    this.inMemoryManifest = defaultManifest;
    return defaultManifest;
  }

  /**
   * Saves the manifest to .aura/sync-manifest.json and local storage backup.
   */
  public async saveManifest(manifest: SyncManifestRecord): Promise<void> {
    this.pruneTombstones(manifest);
    this.inMemoryManifest = manifest;

    const content = JSON.stringify(manifest, null, 2);

    if (this.vaultDriver) {
      try {
        // Ensure .aura folder exists
        try {
          await this.vaultDriver.createFolder('.aura');
        } catch {
          // Folder already exists
        }
        await this.vaultDriver.writeFile(MANIFEST_RELATIVE_PATH, content);
      } catch (err) {
        console.warn('[SyncManifestManager] Failed to write manifest to vault:', err);
      }
    }

    try {
      localStorage.setItem(LOCAL_MANIFEST_BACKUP_KEY, content);
    } catch (err) {
      console.warn('[SyncManifestManager] Failed to write manifest to localStorage:', err);
    }
  }

  /**
   * Prunes tombstones older than 30 days to keep manifest compact.
   */
  public pruneTombstones(manifest: SyncManifestRecord, maxAgeMs = TOMBSTONE_RETENTION_MS): void {
    if (!manifest.tombstones) {
      manifest.tombstones = {};
      return;
    }

    const cutoff = Date.now() - maxAgeMs;
    for (const [path, tombstone] of Object.entries(manifest.tombstones)) {
      const deletedTime = new Date(tombstone.deletedAt).getTime();
      if (deletedTime < cutoff) {
        delete manifest.tombstones[path];
      }
    }
  }

  /**
   * Records a tombstone for a deleted file.
   */
  public recordTombstone(manifest: SyncManifestRecord, relativePath: string, sha256?: string): void {
    if (!manifest.tombstones) {
      manifest.tombstones = {};
    }
    manifest.tombstones[relativePath] = {
      deletedAt: new Date().toISOString(),
      sha256,
    };
    delete manifest.fileHashes[relativePath];
    delete manifest.fileIdIndex[relativePath];
    if (manifest.etags) {
      delete manifest.etags[relativePath];
    }
  }

  /**
   * Checks whether a relative path has an active tombstone.
   */
  public isTombstoned(manifest: SyncManifestRecord, relativePath: string): boolean {
    return Boolean(manifest.tombstones && manifest.tombstones[relativePath]);
  }
}
