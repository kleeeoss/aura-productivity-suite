import type { IVaultDriver, VaultFileInfo } from '../storage/IVaultDriver';
import { GoogleDriveClient, googleDriveClient, PreconditionFailedError } from './GoogleDriveClient';
import { SyncManifestManager, type SyncManifestRecord } from './SyncManifestManager';
import { computeSha256 } from './crypto';
import { toLocalDateString } from '../utils/date';
import {
  mergeTasks,
  mergeProjects,
  mergeHabits,
  mergeAchievements,
  mergeJournal,
  mergeFocusSessions,
  mergeDailyFocusHours,
  mergeSettings,
} from './crdt';
import type { DataPayload, SettingsPayload } from './types';
import { useTaskStore } from '../store/useTaskStore';
import { useHabitStore } from '../store/useHabitStore';
import { useJournalStore } from '../store/useJournalStore';
import { useFocusStore } from '../store/useFocusStore';
import { useSettingsStore } from '../store/useSettingsStore';

export interface SyncConflict {
  id: string;
  originalPath: string;
  conflictPath: string;
  timestamp: string;
}

export interface SyncEngineResult {
  uploadedFiles: number;
  downloadedFiles: number;
  conflicts: SyncConflict[];
  structuredDataSynced: boolean;
  isMeteredPaused: boolean;
  errors: string[];
}

export interface SyncEngineOptions {
  vaultDriver?: IVaultDriver;
  driveClient?: GoogleDriveClient;
  manifestManager?: SyncManifestManager;
  deviceName?: string;
  deviceId?: string;
}

export class SyncEngine {
  private vaultDriver?: IVaultDriver;
  private driveClient: GoogleDriveClient;
  private manifestManager: SyncManifestManager;
  private deviceName: string;
  private deviceId: string;

  constructor(options?: SyncEngineOptions) {
    this.vaultDriver = options?.vaultDriver;
    this.driveClient = options?.driveClient || googleDriveClient;
    this.manifestManager = options?.manifestManager || new SyncManifestManager(options?.vaultDriver);
    
    const isAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
    this.deviceName = options?.deviceName || (isAndroid ? 'Android' : 'Desktop');
    this.deviceId = options?.deviceId || crypto.randomUUID();
  }

  public getDeviceId(): string {
    return this.deviceId;
  }

  public getDeviceName(): string {
    return this.deviceName;
  }

  public setVaultDriver(driver: IVaultDriver): void {
    this.vaultDriver = driver;
    this.manifestManager.setVaultDriver(driver);
  }

  /**
   * Evaluates if the current network environment is metered (cellular or Save-Data).
   */
  public isMeteredNetwork(): boolean {
    if (typeof navigator === 'undefined') return false;
    const conn = (navigator as any).connection;
    if (!conn) return false;
    return Boolean(
      conn.saveData ||
      conn.type === 'cellular' ||
      conn.effectiveType === '2g' ||
      conn.effectiveType === 'slow-2g'
    );
  }

  /**
   * Formats a conflict filename according to:
   * ${dir}/${title} (Conflict from ${Device} ${Date}).${ext}
   */
  public generateConflictPath(originalPath: string): string {
    const norm = originalPath.replace(/\\/g, '/');
    const lastSlash = norm.lastIndexOf('/');
    const dir = lastSlash === -1 ? '' : norm.slice(0, lastSlash);
    const filename = lastSlash === -1 ? norm : norm.slice(lastSlash + 1);

    const extDot = filename.lastIndexOf('.');
    const baseName = extDot === -1 ? filename : filename.slice(0, extDot);
    const ext = extDot === -1 ? '' : filename.slice(extDot);

    const dateStr = toLocalDateString() || new Date().toISOString().split('T')[0];
    const conflictFilename = `${baseName} (Conflict from ${this.deviceName} ${dateStr})${ext}`;

    return dir ? `${dir}/${conflictFilename}` : conflictFilename;
  }

  /**
   * Executes a full bi-directional delta synchronization cycle.
   */
  public async sync(): Promise<SyncEngineResult> {
    const result: SyncEngineResult = {
      uploadedFiles: 0,
      downloadedFiles: 0,
      conflicts: [],
      structuredDataSynced: false,
      isMeteredPaused: false,
      errors: [],
    };

    // 1. Locate or create root AURA Sync folder in Google Drive
    const syncFolderId = await this.driveClient.findOrCreateSyncFolder();
    const manifest = await this.manifestManager.loadManifest();
    manifest.syncFolderId = syncFolderId;

    // 2. Synchronize structured data (tasks, habits, journal, focus, settings)
    try {
      await this.syncStructuredData(syncFolderId, manifest);
      result.structuredDataSynced = true;
    } catch (err: any) {
      result.errors.push(`Structured data sync failed: ${err.message}`);
    }

    // 3. Synchronize Markdown Vault files with 3-way delta comparison
    if (this.vaultDriver) {
      try {
        const vaultFolderId = await this.driveClient.findOrCreateSubpath(['vault'], syncFolderId);
        const vaultResult = await this.syncVaultFiles(vaultFolderId, manifest);
        result.uploadedFiles += vaultResult.uploaded;
        result.downloadedFiles += vaultResult.downloaded;
        result.conflicts.push(...vaultResult.conflicts);
        result.isMeteredPaused = vaultResult.isMeteredPaused;
      } catch (err: any) {
        result.errors.push(`Vault sync failed: ${err.message}`);
      }
    }

    // 4. Update and persist sync manifest
    manifest.lastSyncTimestamp = new Date().toISOString();
    try {
      const startPageToken = await this.driveClient.getStartPageToken();
      manifest.driveStartPageToken = startPageToken;
    } catch {
      // Ignore if changes token fetch fails
    }

    await this.manifestManager.saveManifest(manifest);

    return result;
  }

  /**
   * Synchronizes structured JSON data (data.json and settings.json) using LWW CRDT rules.
   */
  public async syncStructuredData(syncFolderId: string, manifest: SyncManifestRecord): Promise<void> {
    // A. Reconcile data.json
    await this.reconcileDataPayload(syncFolderId, manifest);

    // B. Reconcile settings.json
    await this.reconcileSettingsPayload(syncFolderId, manifest);
  }

  private async reconcileDataPayload(syncFolderId: string, manifest: SyncManifestRecord): Promise<void> {
    const DATA_FILE_NAME = 'data.json';
    const existingFileId = manifest.fileIdIndex[DATA_FILE_NAME];
    let remoteFile: { id: string; content: DataPayload; etag?: string } | null = null;

    if (existingFileId) {
      try {
        const meta = await this.driveClient.getFileMetadata(existingFileId);
        if (!meta.trashed) {
          const raw = await this.driveClient.downloadFileContent(existingFileId);
          remoteFile = {
            id: existingFileId,
            content: JSON.parse(raw),
            etag: meta.headRevisionId,
          };
        }
      } catch {
        // File may have been removed or not found
      }
    }

    const taskStore = useTaskStore.getState();
    const habitStore = useHabitStore.getState();
    const journalStore = useJournalStore.getState();
    const focusStore = useFocusStore.getState();

    const localData: DataPayload = {
      tasks: taskStore.tasks,
      projects: taskStore.projects,
      habits: habitStore.habits,
      achievements: habitStore.achievements,
      journal: journalStore.entries,
      focus: {
        sessionHistory: focusStore.sessionHistory.slice(0, 500),
        dailyFocusHours: focusStore.dailyFocusHours,
        totalFocusTime: focusStore.totalFocusTime,
        longestSession: focusStore.longestSession,
        currentStreak: focusStore.currentStreak,
      },
    };

    let mergedData = localData;

    if (remoteFile) {
      // Execute CRDT Merges
      const mergedTasksResult = mergeTasks(localData.tasks, remoteFile.content.tasks || []);
      const mergedProjectsResult = mergeProjects(localData.projects, remoteFile.content.projects || []);
      const mergedHabitsResult = mergeHabits(localData.habits, remoteFile.content.habits || []);
      const mergedAchievementsResult = mergeAchievements(localData.achievements, remoteFile.content.achievements || []);
      const mergedJournalResult = mergeJournal(localData.journal, remoteFile.content.journal || {});
      const mergedFocusSessionsResult = mergeFocusSessions(localData.focus.sessionHistory, remoteFile.content.focus?.sessionHistory || []);
      const mergedDailyHoursResult = mergeDailyFocusHours(localData.focus.dailyFocusHours || {}, remoteFile.content.focus?.dailyFocusHours || {});

      mergedData = {
        tasks: mergedTasksResult.merged,
        projects: mergedProjectsResult,
        habits: mergedHabitsResult.merged,
        achievements: mergedAchievementsResult,
        journal: mergedJournalResult.merged,
        focus: {
          sessionHistory: mergedFocusSessionsResult,
          dailyFocusHours: mergedDailyHoursResult,
          totalFocusTime: Math.max(localData.focus.totalFocusTime || 0, remoteFile.content.focus?.totalFocusTime || 0),
          longestSession: Math.max(localData.focus.longestSession || 0, remoteFile.content.focus?.longestSession || 0),
          currentStreak: Math.max(localData.focus.currentStreak || 0, remoteFile.content.focus?.currentStreak || 0),
        },
      };

      // Write merged state back to local stores
      useTaskStore.setState({ tasks: mergedData.tasks, projects: mergedData.projects });
      useHabitStore.setState({ habits: mergedData.habits, achievements: mergedData.achievements });
      useJournalStore.setState({ entries: mergedData.journal });
      useFocusStore.setState({
        sessionHistory: mergedData.focus.sessionHistory,
        dailyFocusHours: mergedData.focus.dailyFocusHours,
        totalFocusTime: mergedData.focus.totalFocusTime,
        longestSession: mergedData.focus.longestSession,
        currentStreak: mergedData.focus.currentStreak,
      });
    }

    // Upload merged data back to Google Drive with ETag protection
    const uploadContent = JSON.stringify(mergedData, null, 2);
    let attempts = 0;
    while (attempts < 3) {
      try {
        const uploaded = await this.driveClient.uploadFile({
          name: DATA_FILE_NAME,
          content: uploadContent,
          mimeType: 'application/json',
          parentFolderId: syncFolderId,
          existingFileId: remoteFile?.id,
          ifMatchETag: remoteFile?.etag,
        });

        manifest.fileIdIndex[DATA_FILE_NAME] = uploaded.id;
        if (uploaded.headRevisionId) {
          if (!manifest.etags) manifest.etags = {};
          manifest.etags[DATA_FILE_NAME] = uploaded.headRevisionId;
        }
        break;
      } catch (err) {
        if (err instanceof PreconditionFailedError) {
          attempts++;
          // ETag conflict: fetch remote and re-merge
          if (remoteFile?.id) {
            const raw = await this.driveClient.downloadFileContent(remoteFile.id);
            const freshRemote = JSON.parse(raw);
            const meta = await this.driveClient.getFileMetadata(remoteFile.id);
            remoteFile = { id: remoteFile.id, content: freshRemote, etag: meta.headRevisionId };
            // Loop continues and re-uploads with fresh ETag
            continue;
          }
        }
        throw err;
      }
    }
  }

  private async reconcileSettingsPayload(syncFolderId: string, manifest: SyncManifestRecord): Promise<void> {
    const SETTINGS_FILE_NAME = 'settings.json';
    const existingFileId = manifest.fileIdIndex[SETTINGS_FILE_NAME];
    let remoteFile: { id: string; content: SettingsPayload; etag?: string } | null = null;

    if (existingFileId) {
      try {
        const meta = await this.driveClient.getFileMetadata(existingFileId);
        if (!meta.trashed) {
          const raw = await this.driveClient.downloadFileContent(existingFileId);
          remoteFile = {
            id: existingFileId,
            content: JSON.parse(raw),
            etag: meta.headRevisionId,
          };
        }
      } catch {
        // Ignored
      }
    }

    const settingsStore = useSettingsStore.getState();
    const localSettings: SettingsPayload = {
      theme: settingsStore.theme,
      mode: settingsStore.mode,
      font: settingsStore.font,
      tempUnit: settingsStore.tempUnit,
      accentColor: settingsStore.accentColor,
      disableAnimations: settingsStore.disableAnimations,
      reduceMotion: settingsStore.reduceMotion,
      defaultPomodoroLength: settingsStore.defaultPomodoroLength,
      defaultShortBreakLength: settingsStore.defaultShortBreakLength,
      defaultLongBreakLength: settingsStore.defaultLongBreakLength,
      uiScale: settingsStore.uiScale,
      vaultRoot: settingsStore.vaultRoot,
      focusSpaces: settingsStore.focusSpaces,
      activeSpaceId: settingsStore.activeSpaceId,
      dashboardWidgets: settingsStore.dashboardWidgets,
      customClientId: settingsStore.customClientId,
      pauseLargeAttachmentsOnMetered: settingsStore.pauseLargeAttachmentsOnMetered,
      meteredAttachmentThresholdMB: settingsStore.meteredAttachmentThresholdMB,
    };

    let mergedSettings = localSettings;
    if (remoteFile) {
      mergedSettings = mergeSettings(localSettings, remoteFile.content);
      useSettingsStore.setState(mergedSettings as any);
    }

    const uploadContent = JSON.stringify(mergedSettings, null, 2);
    try {
      const uploaded = await this.driveClient.uploadFile({
        name: SETTINGS_FILE_NAME,
        content: uploadContent,
        mimeType: 'application/json',
        parentFolderId: syncFolderId,
        existingFileId: remoteFile?.id,
        ifMatchETag: remoteFile?.etag,
      });

      manifest.fileIdIndex[SETTINGS_FILE_NAME] = uploaded.id;
      if (uploaded.headRevisionId) {
        if (!manifest.etags) manifest.etags = {};
        manifest.etags[SETTINGS_FILE_NAME] = uploaded.headRevisionId;
      }
    } catch (err) {
      console.warn('[SyncEngine] Failed to upload settings.json:', err);
    }
  }

  /**
   * Synchronizes Markdown files in the local vault with remote Drive files.
   */
  private async syncVaultFiles(
    vaultFolderId: string,
    manifest: SyncManifestRecord
  ): Promise<{ uploaded: number; downloaded: number; conflicts: SyncConflict[]; isMeteredPaused: boolean }> {
    if (!this.vaultDriver) {
      return { uploaded: 0, downloaded: 0, conflicts: [], isMeteredPaused: false };
    }

    let uploaded = 0;
    let downloaded = 0;
    const conflicts: SyncConflict[] = [];
    let isMeteredPaused = false;

    const settings = useSettingsStore.getState();
    const isMetered = this.isMeteredNetwork();
    const pauseMetered = settings.pauseLargeAttachmentsOnMetered ?? true;
    const thresholdBytes = (settings.meteredAttachmentThresholdMB || 25) * 1024 * 1024;

    // 1. Scan local vault files and compute hashes
    const localFiles = await this.vaultDriver.scanVault();
    const localFileMap = new Map<string, { info: VaultFileInfo; hash: string }>();

    for (const file of localFiles) {
      if (file.isDirectory) continue;
      const normalizedPath = file.path.replace(/\\/g, '/');
      if (
        normalizedPath.startsWith('.trash') ||
        normalizedPath.startsWith('.git') ||
        normalizedPath.startsWith('.aura') ||
        normalizedPath.includes('.aura-tmp') ||
        file.name === '.DS_Store' ||
        file.name === 'desktop.ini'
      ) {
        continue;
      }

      try {
        const content = await this.vaultDriver.readFile(file.path);
        const hash = await computeSha256(content);
        localFileMap.set(normalizedPath, { info: file, hash });
      } catch (err) {
        console.warn(`[SyncEngine] Unable to read local file ${file.path}:`, err);
      }
    }

    // 2. Discover remote files in vault folder
    const remoteFileMap = new Map<string, { id: string; name: string; path: string; modifiedTime?: string; size: number }>();
    const scanRemoteFolder = async (folderId: string, currentPath = '') => {
      const items = await this.driveClient.listFilesInFolder(folderId);
      for (const item of items) {
        const itemRelPath = currentPath ? `${currentPath}/${item.name}` : item.name;
        if (item.mimeType === 'application/vnd.google-apps.folder') {
          await scanRemoteFolder(item.id, itemRelPath);
        } else {
          remoteFileMap.set(itemRelPath, {
            id: item.id,
            name: item.name,
            path: itemRelPath,
            modifiedTime: item.modifiedTime,
            size: item.size ? parseInt(item.size, 10) : 0,
          });
        }
      }
    };

    await scanRemoteFolder(vaultFolderId);

    // 3. Build comprehensive union of all known paths (Local, Remote, Base)
    const allPaths = new Set<string>([
      ...localFileMap.keys(),
      ...remoteFileMap.keys(),
      ...Object.keys(manifest.fileHashes),
    ]);

    for (const relPath of allPaths) {
      const local = localFileMap.get(relPath);
      const remote = remoteFileMap.get(relPath);
      const baseHash = manifest.fileHashes[relPath];

      // Check metered network attachment skipping (both upload and download)
      const localSize = local?.info.size || 0;
      const remoteSize = remote?.size || 0;
      if (isMetered && pauseMetered) {
        if ((local && localSize >= thresholdBytes) || (remote && remoteSize >= thresholdBytes)) {
          isMeteredPaused = true;
          continue;
        }
      }

      // Case A: Both exist
      if (local && remote) {
        // Read remote content to compute sha256
        const remoteContent = await this.driveClient.downloadFileContent(remote.id);
        const remoteHash = await computeSha256(remoteContent);

        if (local.hash === remoteHash) {
          // Identical versions
          manifest.fileHashes[relPath] = local.hash;
          manifest.fileIdIndex[relPath] = remote.id;
        } else if (!baseHash) {
          // Both created independently -> Conflict
          const conflictPath = this.generateConflictPath(relPath);
          await this.vaultDriver.writeFile(conflictPath, remoteContent);
          const conflictUpload = await this.uploadVaultFile(vaultFolderId, conflictPath, remoteContent);
          manifest.fileIdIndex[conflictPath] = conflictUpload.id;
          manifest.fileHashes[conflictPath] = remoteHash;

          // Keep local version at relPath and update remote
          const localContent = await this.vaultDriver.readFile(relPath);
          await this.uploadVaultFile(vaultFolderId, relPath, localContent, remote.id);
          manifest.fileHashes[relPath] = local.hash;
          manifest.fileIdIndex[relPath] = remote.id;

          conflicts.push({
            id: crypto.randomUUID(),
            originalPath: relPath,
            conflictPath,
            timestamp: new Date().toISOString(),
          });
          uploaded += 2;
        } else if (local.hash === baseHash && remoteHash !== baseHash) {
          // Remote updated, local untouched -> Download
          await this.vaultDriver.writeFile(relPath, remoteContent);
          manifest.fileHashes[relPath] = remoteHash;
          manifest.fileIdIndex[relPath] = remote.id;
          downloaded++;
        } else if (local.hash !== baseHash && remoteHash === baseHash) {
          // Local updated, remote untouched -> Upload
          const localContent = await this.vaultDriver.readFile(relPath);
          await this.uploadVaultFile(vaultFolderId, relPath, localContent, remote.id);
          manifest.fileHashes[relPath] = local.hash;
          manifest.fileIdIndex[relPath] = remote.id;
          uploaded++;
        } else {
          // Both modified differently -> 3-way Conflict!
          const conflictPath = this.generateConflictPath(relPath);
          await this.vaultDriver.writeFile(conflictPath, remoteContent);
          const conflictUpload = await this.uploadVaultFile(vaultFolderId, conflictPath, remoteContent);
          manifest.fileIdIndex[conflictPath] = conflictUpload.id;
          manifest.fileHashes[conflictPath] = remoteHash;

          // Keep local version at relPath and update remote
          const localContent = await this.vaultDriver.readFile(relPath);
          await this.uploadVaultFile(vaultFolderId, relPath, localContent, remote.id);
          manifest.fileHashes[relPath] = local.hash;
          manifest.fileIdIndex[relPath] = remote.id;

          conflicts.push({
            id: crypto.randomUUID(),
            originalPath: relPath,
            conflictPath,
            timestamp: new Date().toISOString(),
          });
          uploaded += 2;
        }
      }
      // Case B: Local exists, Remote does not
      else if (local && !remote) {
        if (!baseHash) {
          // Brand new local file -> Upload
          const localContent = await this.vaultDriver.readFile(relPath);
          const uploadedFile = await this.uploadVaultFile(vaultFolderId, relPath, localContent);
          manifest.fileHashes[relPath] = local.hash;
          manifest.fileIdIndex[relPath] = uploadedFile.id;
          uploaded++;
        } else if (local.hash === baseHash) {
          // File was deleted on remote while untouched locally -> Delete locally
          await this.vaultDriver.deleteFile(relPath);
          delete manifest.fileHashes[relPath];
          delete manifest.fileIdIndex[relPath];
          if (manifest.etags) delete manifest.etags[relPath];
        } else {
          // File was edited locally after being deleted remotely -> Re-upload
          const localContent = await this.vaultDriver.readFile(relPath);
          const uploadedFile = await this.uploadVaultFile(vaultFolderId, relPath, localContent);
          manifest.fileHashes[relPath] = local.hash;
          manifest.fileIdIndex[relPath] = uploadedFile.id;
          uploaded++;
        }
      }
      // Case C: Remote exists, Local does not
      else if (!local && remote) {
        const tombstone = manifest.tombstones?.[relPath];
        const isTombstoned = Boolean(tombstone);
        const remoteModTime = remote.modifiedTime ? new Date(remote.modifiedTime).getTime() : 0;
        const tombstoneTime = tombstone ? new Date(tombstone.deletedAt).getTime() : 0;
        const remoteIsNewerThanTombstone = remoteModTime > tombstoneTime;

        if (isTombstoned && !remoteIsNewerThanTombstone) {
          // File was deleted locally and tombstoned -> Delete remote
          await this.driveClient.deleteFile(remote.id);
          delete manifest.fileHashes[relPath];
          delete manifest.fileIdIndex[relPath];
          if (manifest.etags) delete manifest.etags[relPath];
        } else if (!baseHash || remoteIsNewerThanTombstone) {
          // Brand new remote file (or resurrected by newer remote edit) -> Download
          const remoteContent = await this.driveClient.downloadFileContent(remote.id);
          const remoteHash = await computeSha256(remoteContent);
          // Ensure parent directory exists locally
          const segments = relPath.split('/');
          if (segments.length > 1) {
            const folderPath = segments.slice(0, -1).join('/');
            try {
              await this.vaultDriver.createFolder(folderPath);
            } catch {
              // Folder may already exist
            }
          }
          await this.vaultDriver.writeFile(relPath, remoteContent);
          manifest.fileHashes[relPath] = remoteHash;
          manifest.fileIdIndex[relPath] = remote.id;
          if (manifest.tombstones) delete manifest.tombstones[relPath];
          downloaded++;
        } else {
          // File was deleted locally -> Delete remote
          await this.driveClient.deleteFile(remote.id);
          this.manifestManager.recordTombstone(manifest, relPath, baseHash);
        }
      }
    }

    return { uploaded, downloaded, conflicts, isMeteredPaused };
  }

  /**
   * Helper to upload a vault file resolving subfolder hierarchy in Google Drive.
   */
  private async uploadVaultFile(
    vaultFolderId: string,
    relativePath: string,
    content: string,
    existingFileId?: string
  ) {
    const segments = relativePath.split('/');
    const filename = segments.pop()!;
    const parentFolderId = segments.length > 0
      ? await this.driveClient.findOrCreateSubpath(segments, vaultFolderId)
      : vaultFolderId;

    return await this.driveClient.uploadFile({
      name: filename,
      content,
      mimeType: filename.endsWith('.md') ? 'text/markdown; charset=utf-8' : 'text/plain; charset=utf-8',
      parentFolderId,
      existingFileId,
    });
  }
}
