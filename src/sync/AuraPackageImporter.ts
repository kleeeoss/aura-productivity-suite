import JSZip from 'jszip';
import type { IVaultDriver } from '../storage/IVaultDriver';
import { useTaskStore } from '../store/useTaskStore';
import { useProjectStore } from '../store/useProjectStore';
import { useHabitStore } from '../store/useHabitStore';
import { useJournalStore } from '../store/useJournalStore';
import { useFocusStore } from '../store/useFocusStore';
import {
  useSettingsStore,
  DEFAULT_FOCUS_SPACES,
  DEFAULT_DASHBOARD_WIDGETS,
} from '../store/useSettingsStore';
import { useNoteStore } from '../store/useNoteStore';
import { useAppStore } from '../store/useAppStore';
import { useActivityStore } from '../store/useActivityStore';
import { getActiveStorageDriver } from '../storage/storageRegistry';
import { computeSha256 } from './crypto';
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
import type {
  SyncManifest,
  DataPayload,
  SettingsPayload,
  ProfilePayload,
  DiffPreview,
  ImportSafetySnapshot,
} from './types';

export interface ImporterOptions {
  vaultDriver: IVaultDriver;
}

export class AuraPackageImporter {
  private vaultDriver: IVaultDriver;

  constructor(options: ImporterOptions) {
    this.vaultDriver = options.vaultDriver;
  }

  /**
   * Stage 1: Verifies manifest schema and validates SHA-256 checksums of uncompressed files.
   * Rejects tampered or corrupted archives with an explicit error.
   */
  /**
   * Helper to locate an entry in JSZip regardless of Windows backslashes,
   * directory prefixes, or casing.
   */
  private findZipEntry(zip: JSZip, searchPath: string, pathPrefix = ''): JSZip.JSZipObject | null {
    const normDirect = searchPath.replace(/\\/g, '/');
    const normWithPrefix = (pathPrefix + searchPath).replace(/\\/g, '/');

    if (zip.file(normWithPrefix)) return zip.file(normWithPrefix);
    if (zip.file(normDirect)) return zip.file(normDirect);

    for (const [key, file] of Object.entries(zip.files)) {
      if (file.dir || key.endsWith('/')) continue;
      const normKey = key.replace(/\\/g, '/');
      if (normKey === normWithPrefix || normKey === normDirect) {
        return file;
      }
    }

    const lowerWithPrefix = normWithPrefix.toLowerCase();
    const lowerDirect = normDirect.toLowerCase();
    for (const [key, file] of Object.entries(zip.files)) {
      if (file.dir || key.endsWith('/')) continue;
      const lowerKey = key.replace(/\\/g, '/').toLowerCase();
      if (lowerKey === lowerWithPrefix || lowerKey === lowerDirect) {
        return file;
      }
    }

    return null;
  }

  private isIgnoredOsFile(normPath: string): boolean {
    const filename = normPath.split('/').pop() || '';
    return (
      normPath.startsWith('__MACOSX/') ||
      normPath.includes('/__MACOSX/') ||
      normPath.includes('/.git/') ||
      normPath.includes('/.idea/') ||
      normPath.includes('/.vscode/') ||
      normPath.includes('/.obsidian/') ||
      normPath.includes('/.trash/') ||
      normPath.includes('/.Spotlight-V100/') ||
      normPath.includes('/.Trashes/') ||
      filename === '.DS_Store' ||
      filename === 'desktop.ini' ||
      filename === 'Thumbs.db' ||
      filename === 'ehthumbs.db' ||
      filename === '.directory' ||
      filename.startsWith('._')
    );
  }

  private findCommonRootPrefix(zip: JSZip): string {
    // 1. Look for manifest.json with a directory prefix
    for (const key of Object.keys(zip.files)) {
      const norm = key.replace(/\\/g, '/');
      if (this.isIgnoredOsFile(norm)) continue;
      if (norm.endsWith('/manifest.json')) {
        return norm.slice(0, norm.lastIndexOf('/') + 1);
      }
    }

    // 2. Look for data.json with a directory prefix
    for (const key of Object.keys(zip.files)) {
      const norm = key.replace(/\\/g, '/');
      if (this.isIgnoredOsFile(norm)) continue;
      if (norm.endsWith('/data.json')) {
        return norm.slice(0, norm.lastIndexOf('/') + 1);
      }
    }

    // 3. Look for vault/ directory
    for (const key of Object.keys(zip.files)) {
      const norm = key.replace(/\\/g, '/');
      if (this.isIgnoredOsFile(norm)) continue;
      const vaultIdx = norm.indexOf('/vault/');
      if (vaultIdx !== -1) {
        return norm.slice(0, vaultIdx + 1);
      }
    }

    // 4. Check if all non-directory, non-ignored files share the exact same top-level directory
    const fileKeys = Object.keys(zip.files).filter((k) => {
      const norm = k.replace(/\\/g, '/');
      return !zip.files[k].dir && !norm.endsWith('/') && !this.isIgnoredOsFile(norm);
    });

    if (fileKeys.length > 0) {
      const firstSegments = fileKeys.map((k) => k.replace(/\\/g, '/').split('/')[0]);
      if (firstSegments.length > 0 && firstSegments.every((s) => s === firstSegments[0])) {
        if (fileKeys.some((k) => k.replace(/\\/g, '/').includes('/'))) {
          return firstSegments[0] + '/';
        }
      }
    }

    return '';
  }

  private findDataEntry(zip: JSZip, pathPrefix = ''): JSZip.JSZipObject | null {
    const direct = this.findZipEntry(zip, 'data.json', pathPrefix);
    if (direct) return direct;

    // Search for backup JSON files
    for (const [key, file] of Object.entries(zip.files)) {
      if (file.dir || key.endsWith('/') || this.isIgnoredOsFile(key)) continue;
      const norm = key.replace(/\\/g, '/');
      const filename = norm.split('/').pop()?.toLowerCase() || '';
      if (
        filename === 'data.json' ||
        filename.includes('backup') ||
        filename.includes('productivity') ||
        filename.includes('aura-data')
      ) {
        return file;
      }
    }
    return null;
  }

  private parseDataPayload(rawJson: unknown): DataPayload {
    const defaultData: DataPayload = {
      tasks: [],
      projects: [],
      habits: [],
      achievements: [],
      journal: {},
      focus: { sessionHistory: [] },
    };

    if (!rawJson || typeof rawJson !== 'object') return defaultData;

    const obj = rawJson as Record<string, any>;

    // Case 1: Standard DataPayload format
    if (Array.isArray(obj.tasks) || Array.isArray(obj.habits) || obj.journal || obj.focus) {
      const profile = this.parseProfilePayload(obj.profile);
      return {
        tasks: Array.isArray(obj.tasks) ? obj.tasks : [],
        projects: Array.isArray(obj.projects) ? obj.projects : [],
        habits: Array.isArray(obj.habits) ? obj.habits : [],
        achievements: Array.isArray(obj.achievements) ? obj.achievements : [],
        journal: typeof obj.journal === 'object' && obj.journal !== null ? obj.journal : {},
        focus: {
          sessionHistory: Array.isArray(obj.focus?.sessionHistory) ? obj.focus.sessionHistory : [],
          dailyFocusHours: obj.focus?.dailyFocusHours || {},
          totalFocusTime: obj.focus?.totalFocusTime || 0,
          longestSession: obj.focus?.longestSession || 0,
          currentStreak: obj.focus?.currentStreak || 0,
        },
        ...(profile ? { profile } : {}),
      };
    }

    // Case 2: Raw localStorage backup format (e.g. productivity-backup-*.json)
    const result = { ...defaultData };

    if (obj['app-storage-v2']) {
      try {
        const parsed = typeof obj['app-storage-v2'] === 'string' ? JSON.parse(obj['app-storage-v2']) : obj['app-storage-v2'];
        const state = parsed?.state || parsed;
        const profile = this.parseProfilePayload(state);
        if (profile) {
          result.profile = profile;
        }
      } catch {}
    }

    if (obj['task-storage']) {
      try {
        const parsed = typeof obj['task-storage'] === 'string' ? JSON.parse(obj['task-storage']) : obj['task-storage'];
        if (parsed?.state) {
          result.tasks = parsed.state.tasks || [];
          result.projects = parsed.state.projects || [];
        }
      } catch {}
    }

    if (obj['habit-storage']) {
      try {
        const parsed = typeof obj['habit-storage'] === 'string' ? JSON.parse(obj['habit-storage']) : obj['habit-storage'];
        if (parsed?.state) {
          result.habits = parsed.state.habits || [];
          result.achievements = parsed.state.achievements || [];
        }
      } catch {}
    }

    if (obj['journal-storage-v2'] || obj['journal-storage']) {
      try {
        const raw = obj['journal-storage-v2'] || obj['journal-storage'];
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (parsed?.state?.entries) {
          result.journal = parsed.state.entries;
        } else if (parsed?.entries) {
          result.journal = parsed.entries;
        }
      } catch {}
    }

    if (obj['focus-storage-v2'] || obj['focus-storage']) {
      try {
        const raw = obj['focus-storage-v2'] || obj['focus-storage'];
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        const state = parsed?.state || parsed;
        if (state) {
          result.focus = {
            sessionHistory: state.sessionHistory || [],
            dailyFocusHours: state.dailyFocusHours || {},
            totalFocusTime: state.totalFocusTime || 0,
            longestSession: state.longestSession || 0,
            currentStreak: state.currentStreak || 0,
          };
        }
      } catch {}
    }

    return result;
  }

  private parseProfilePayload(rawProfile: unknown): ProfilePayload | undefined {
    if (!rawProfile || typeof rawProfile !== 'object' || Array.isArray(rawProfile)) {
      return undefined;
    }
    const obj = rawProfile as Record<string, unknown>;
    const profile: ProfilePayload = {};
    let hasField = false;

    if (typeof obj.userName === 'string') {
      profile.userName = obj.userName;
      hasField = true;
    }
    if (obj.avatar === null || typeof obj.avatar === 'string') {
      profile.avatar = obj.avatar;
      hasField = true;
    }

    return hasField ? profile : undefined;
  }

  private parseSettingsPayload(rawJson: unknown): SettingsPayload {
    if (!rawJson || typeof rawJson !== 'object' || Array.isArray(rawJson)) {
      return {};
    }
    const obj = rawJson as Record<string, unknown>;
    const allowedKeys: (keyof Omit<SettingsPayload, 'profile'>)[] = [
      'theme',
      'mode',
      'font',
      'tempUnit',
      'accentColor',
      'disableAnimations',
      'reduceMotion',
      'defaultPomodoroLength',
      'defaultShortBreakLength',
      'defaultLongBreakLength',
      'uiScale',
      'vaultRoot',
      'focusSpaces',
      'activeSpaceId',
      'dashboardWidgets',
      'customClientId',
      'pauseLargeAttachmentsOnMetered',
      'meteredAttachmentThresholdMB',
      'minimizeToTray',
      'quickNoteShortcut',
      'quickCaptureAppendInbox',
    ];

    const settings: SettingsPayload = {};
    for (const key of allowedKeys) {
      if (obj[key] !== undefined) {
        (settings as Record<string, unknown>)[key] = obj[key];
      }
    }

    const parsedProfile = this.parseProfilePayload(obj.profile);
    if (parsedProfile) {
      settings.profile = parsedProfile;
    }

    return settings;
  }

  private computeMergedProfile(
    localApp: { userName: string; avatar: string | null },
    remoteProfile?: ProfilePayload | null
  ): { userName: string; avatar: string | null } | null {
    if (!remoteProfile) {
      return null;
    }

    const nextUserName =
      typeof remoteProfile.userName === 'string' &&
      remoteProfile.userName.trim().length > 0 &&
      (remoteProfile.userName !== 'User' || localApp.userName === 'User')
        ? remoteProfile.userName
        : localApp.userName;

    const nextAvatar =
      typeof remoteProfile.avatar === 'string' && remoteProfile.avatar.length > 0
        ? remoteProfile.avatar
        : localApp.avatar;

    return { userName: nextUserName, avatar: nextAvatar };
  }

  private stripTransientKeys(
    obj: Record<string, unknown>,
    keysToStrip: readonly string[]
  ): Record<string, unknown> {
    const cleaned: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (keysToStrip.includes(k)) continue;
      if (typeof v === 'function') continue;
      cleaned[k] = v;
    }
    return cleaned;
  }

  private extractRelativeNotePath(normZipPath: string, pathPrefix: string, hasVaultPrefix: boolean): string | null {
    const vaultPrefix = pathPrefix + 'vault/';
    let relativePath: string | null = null;
    if (hasVaultPrefix) {
      if (!normZipPath.startsWith(vaultPrefix)) return null;
      relativePath = normZipPath.slice(vaultPrefix.length);
    } else {
      const stripped = pathPrefix && normZipPath.startsWith(pathPrefix) ? normZipPath.slice(pathPrefix.length) : normZipPath;
      if (
        stripped === 'manifest.json' ||
        stripped === 'data.json' ||
        stripped === 'settings.json' ||
        (stripped.endsWith('.json') && (stripped.includes('backup') || stripped.includes('productivity') || stripped.includes('aura-data')))
      ) {
        return null;
      }
      relativePath = stripped;
      if (relativePath.startsWith('vault/')) {
        relativePath = relativePath.slice('vault/'.length);
      }
    }
    return relativePath && !relativePath.endsWith('/') ? relativePath : null;
  }

  /**
   * Stage 1: Verifies manifest schema and validates SHA-256 checksums of uncompressed files.
   * Also supports standard ZIP archives (e.g. from external tools or file explorers) by
   * auto-discovering notes and synthesizing valid manifest/data structures.
   */
  async verifyArchive(bytes: Uint8Array): Promise<{
    manifest: SyncManifest;
    zip: JSZip;
    data: DataPayload;
    settings: SettingsPayload;
    pathPrefix?: string;
  }> {
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(bytes);
    } catch (err) {
      throw new Error(`Corrupted package: Unable to parse ZIP archive: ${(err as Error).message}`);
    }

    const pathPrefix = this.findCommonRootPrefix(zip);
    const manifestFile = this.findZipEntry(zip, 'manifest.json', pathPrefix);

    let manifest: SyncManifest | null = null;
    let data: DataPayload = {
      tasks: [],
      projects: [],
      habits: [],
      achievements: [],
      journal: {},
      focus: { sessionHistory: [] },
    };
    let settings: SettingsPayload = {};

    // Try parsing manifest if present
    if (manifestFile) {
      try {
        const manifestRaw = await manifestFile.async('string');
        const parsed = JSON.parse(manifestRaw);
        if (
          parsed &&
          typeof parsed.manifestVersion === 'string' &&
          typeof parsed.fileHashes === 'object' &&
          parsed.fileHashes !== null
        ) {
          manifest = parsed;
        }
      } catch {
        // Fall back to auto-synthesis if manifest is malformed
      }
    }

    // Load data payload (from data.json or backup json)
    const dataEntry = this.findDataEntry(zip, pathPrefix);
    let rawBackupSettings: Record<string, unknown> | null = null;
    if (dataEntry) {
      try {
        const raw = await dataEntry.async('string');
        const parsedRaw = JSON.parse(raw);
        data = this.parseDataPayload(parsedRaw);
        if (parsedRaw && typeof parsedRaw === 'object' && !Array.isArray(parsedRaw)) {
          const rawObj = parsedRaw as Record<string, unknown>;
          if (rawObj['settings-storage']) {
            const parsedSettingsStorage =
              typeof rawObj['settings-storage'] === 'string'
                ? JSON.parse(rawObj['settings-storage'])
                : rawObj['settings-storage'];
            if (parsedSettingsStorage && typeof parsedSettingsStorage === 'object') {
              rawBackupSettings = (parsedSettingsStorage as Record<string, unknown>).state
                ? ((parsedSettingsStorage as Record<string, unknown>).state as Record<string, unknown>)
                : (parsedSettingsStorage as Record<string, unknown>);
            }
          }
        }
      } catch {
        // ignore malformed data
      }
    }

    // Load settings payload
    const settingsEntry = this.findZipEntry(zip, 'settings.json', pathPrefix);
    if (settingsEntry) {
      try {
        const raw = await settingsEntry.async('string');
        settings = this.parseSettingsPayload(JSON.parse(raw));
      } catch {
        // ignore malformed settings
      }
    } else if (rawBackupSettings) {
      settings = this.parseSettingsPayload(rawBackupSettings);
    }

    if (data.profile && !settings.profile) {
      settings.profile = data.profile;
    }

    if (!manifest) {
      // Standard ZIP archive without valid AURA manifest.json — auto-synthesize manifest and payload
      const fileHashes: Record<string, string> = {};
      let vaultFileCount = 0;
      let vaultTotalBytes = 0;

      for (const [zipPath, file] of Object.entries(zip.files)) {
        const norm = zipPath.replace(/\\/g, '/');
        if (file.dir || norm.endsWith('/') || this.isIgnoredOsFile(norm)) continue;

        const stripped = pathPrefix && norm.startsWith(pathPrefix) ? norm.slice(pathPrefix.length) : norm;
        const segments = stripped.split('/');
        if (segments.some((s) => s === '..' || s === '.')) {
          throw new Error(`Corrupted package: Path traversal detected in entry: ${zipPath}`);
        }
        if (stripped.startsWith('/') || /^[a-zA-Z]:/.test(stripped)) {
          throw new Error(`Corrupted package: Absolute path detected in entry: ${zipPath}`);
        }

        if (stripped !== 'data.json' && stripped !== 'settings.json') {
          const content = await file.async('uint8array');
          const hash = await computeSha256(content);
          fileHashes[stripped] = hash;
          vaultFileCount++;
          vaultTotalBytes += content.length;
        }
      }

      manifest = {
        manifestVersion: '1.0.0',
        appVersion: '1.2.0',
        exportedAt: new Date().toISOString(),
        sourceDeviceId: 'generic-archive',
        sourceDeviceName: 'Standard ZIP Archive',
        sourcePlatform: 'unknown',
        vaultFileCount,
        vaultTotalBytes,
        fileHashes,
        entityCounts: {
          tasks: data.tasks?.length || 0,
          projects: data.projects?.length || 0,
          journalEntries: Object.keys(data.journal || {}).length,
          habits: data.habits?.length || 0,
          focusSessions: data.focus?.sessionHistory?.length || 0,
        },
      };

      return { manifest, zip, data, settings, pathPrefix };
    }

    // AURA Manifest is present — validate schema & check for Zip Slip
    const normalizedFileHashes: Record<string, string> = {};
    for (const [p, h] of Object.entries(manifest.fileHashes)) {
      const norm = p.replace(/\\/g, '/');
      const segments = norm.split('/');
      if (segments.some((s) => s === '..' || s === '.')) {
        throw new Error(`Corrupted package: Path traversal detected in manifest: ${p}`);
      }
      if (norm.startsWith('/') || /^[a-zA-Z]:/.test(norm)) {
        throw new Error(`Corrupted package: Absolute path detected in manifest: ${p}`);
      }
      normalizedFileHashes[norm] = h;
    }

    // Check for Zip Slip in all archive entries and verify tracked files
    let actualVaultFileCount = 0;
    for (const zipPath of Object.keys(zip.files)) {
      const norm = zipPath.replace(/\\/g, '/');
      if (zip.files[zipPath].dir || norm.endsWith('/')) continue;
      if (this.isIgnoredOsFile(norm)) continue;

      const stripped = pathPrefix && norm.startsWith(pathPrefix) ? norm.slice(pathPrefix.length) : norm;

      const segments = stripped.split('/');
      if (segments.some((s) => s === '..' || s === '.')) {
        throw new Error(`Corrupted package: Path traversal detected in entry: ${zipPath}`);
      }
      if (stripped.startsWith('/') || /^[a-zA-Z]:/.test(stripped)) {
        throw new Error(`Corrupted package: Absolute path detected in entry: ${zipPath}`);
      }
      if (stripped !== 'manifest.json' && !(stripped in normalizedFileHashes)) {
        throw new Error(`Corrupted package: Untracked file detected in archive: ${zipPath}`);
      }
      if (stripped.startsWith('vault/')) {
        actualVaultFileCount++;
      }
    }

    if (actualVaultFileCount !== manifest.vaultFileCount) {
      throw new Error(
        `Corrupted package: Vault file count mismatch (expected: ${manifest.vaultFileCount}, actual: ${actualVaultFileCount})`
      );
    }

    // Verify SHA-256 checksums of all tracked files
    for (const [filePath, expectedHash] of Object.entries(normalizedFileHashes)) {
      const entry = this.findZipEntry(zip, filePath, pathPrefix);
      if (!entry) {
        throw new Error(`Corrupted package: File listed in manifest is missing: ${filePath}`);
      }

      const contentBytes = await entry.async('uint8array');
      const actualHash = await computeSha256(contentBytes);
      if (actualHash !== expectedHash) {
        throw new Error(
          `Corrupted package: Checksum mismatch for ${filePath} (expected: ${expectedHash}, computed: ${actualHash})`
        );
      }
    }

    return { manifest, zip, data, settings, pathPrefix };
  }

  /**
   * Stage 2: Generates a non-destructive dry-run diff preview.
   * Compares remote archive content against current local state without writing.
   */
  async generateDiffPreview(bytes: Uint8Array): Promise<DiffPreview> {
    const { zip, data, settings, pathPrefix = '' } = await this.verifyArchive(bytes);

    let newNotes = 0;
    let updatedNotes = 0;
    let conflictNotes = 0;
    let identicalNotes = 0;
    const conflictDetails: DiffPreview['conflictDetails'] = [];

    // Scan local vault files
    const localVaultFiles = await this.vaultDriver.scanVault();
    const localFileMap = new Map(localVaultFiles.map((f) => [f.path.replace(/\\/g, '/'), f]));

    // Inspect files in the archive (under vault/ if present, or all safe files)
    const vaultPrefix = pathPrefix + 'vault/';
    const hasVaultPrefix = Object.keys(zip.files).some((p) => {
      const norm = p.replace(/\\/g, '/');
      return norm.startsWith(vaultPrefix) && !zip.files[p].dir && !norm.endsWith('/');
    });

    for (const [zipPath, fileEntry] of Object.entries(zip.files)) {
      const normZipPath = zipPath.replace(/\\/g, '/');
      if (fileEntry.dir || normZipPath.endsWith('/') || this.isIgnoredOsFile(normZipPath)) continue;

      const relativePath = this.extractRelativeNotePath(normZipPath, pathPrefix, hasVaultPrefix);
      if (!relativePath) continue;

      const isBinaryAsset = /\.(png|jpe?g|webp|gif|bmp|pdf|svgz)$/i.test(relativePath);
      if (isBinaryAsset && this.vaultDriver.readBinaryAsset) {
        const remoteBytes = await fileEntry.async('uint8array');
        const remoteSha = await computeSha256(remoteBytes);
        const localFile = localFileMap.get(relativePath);
        if (!localFile) {
          newNotes++;
        } else {
          const localBytes = await this.vaultDriver.readBinaryAsset(relativePath);
          const localSha = localBytes ? await computeSha256(localBytes) : '';
          if (localSha === remoteSha) {
            identicalNotes++;
          } else {
            conflictNotes++;
            const conflictPath = this.computeConflictPath(relativePath);
            conflictDetails.push({
              relativePath,
              conflictPath,
              localSha256: localSha,
              remoteSha256: remoteSha,
            });
          }
        }
        continue;
      }

      const remoteContent = await fileEntry.async('string');
      const remoteSha = await computeSha256(remoteContent);

      const localFile = localFileMap.get(relativePath);
      if (!localFile) {
        newNotes++;
      } else {
        try {
          const localContent = await this.vaultDriver.readFile(relativePath);
          const localSha = await computeSha256(localContent);

          if (localSha === remoteSha) {
            identicalNotes++;
          } else {
            conflictNotes++;
            const conflictPath = this.computeConflictPath(relativePath);
            conflictDetails.push({
              relativePath,
              conflictPath,
              localSha256: localSha,
              remoteSha256: remoteSha,
            });
          }
        } catch {
          newNotes++;
        }
      }
    }

    // Inspect structured entities diffs
    const taskDiff = mergeTasks(useTaskStore.getState().tasks, data.tasks || []);
    const habitDiff = mergeHabits(useHabitStore.getState().habits, data.habits || []);
    const journalDiff = mergeJournal(useJournalStore.getState().entries, data.journal || {});

    const appState = useAppStore.getState();
    const mergedProfile = this.computeMergedProfile(
      { userName: appState.userName, avatar: appState.avatar },
      settings.profile
    );
    const profileUpdated = Boolean(
      mergedProfile &&
        (mergedProfile.userName !== appState.userName || mergedProfile.avatar !== appState.avatar)
    );

    return {
      newNotes,
      updatedNotes,
      conflictNotes,
      identicalNotes,
      newTasks: taskDiff.stats.newCount,
      updatedTasks: taskDiff.stats.updatedCount,
      newHabits: habitDiff.stats.newCount,
      updatedHabits: habitDiff.stats.updatedCount,
      newJournalEntries: journalDiff.stats.newCount,
      updatedJournalEntries: journalDiff.stats.updatedCount,
      conflictDetails,
      profileUpdated,
    };
  }

  /**
   * Stage 3: Generates a pre-import safety snapshot (local JSON backup).
   * Backs up all structured stores and current vault files for 1-click restore.
   */
  async createSafetySnapshot(): Promise<ImportSafetySnapshot> {
    const id = crypto.randomUUID();
    const timestamp = new Date().toISOString();

    const appState = useAppStore.getState();
    const taskState = useTaskStore.getState();
    const projectState = useProjectStore.getState();
    const habitState = useHabitStore.getState();
    const journalState = useJournalStore.getState();
    const focusState = useFocusStore.getState();
    const activityState = useActivityStore.getState();
    const settingsState = useSettingsStore.getState();

    const cleanFocusState = this.stripTransientKeys(
      focusState as unknown as Record<string, unknown>,
      ['_hasHydrated', 'isActive', 'completionPrompt']
    );
    const cleanSettingsState = this.stripTransientKeys(
      settingsState as unknown as Record<string, unknown>,
      ['_hasHydrated']
    );

    const stores: Record<string, string | null> = {
      'app-storage-v2': JSON.stringify({
        state: {
          activeTab: appState.activeTab,
          userName: appState.userName,
          avatar: appState.avatar,
        },
        version: 0,
      }),
      'task-storage': JSON.stringify({
        state: { tasks: taskState.tasks, projects: taskState.projects },
        version: 0,
      }),
      'project-storage': JSON.stringify({
        state: { projects: projectState.projects },
        version: 0,
      }),
      'habit-storage': JSON.stringify({
        state: { habits: habitState.habits, achievements: habitState.achievements },
        version: 0,
      }),
      'journal-storage-v2': JSON.stringify({
        state: { entries: journalState.entries },
        version: 0,
      }),
      'focus-storage-v2': JSON.stringify({ state: cleanFocusState, version: 0 }),
      'activity-storage': JSON.stringify({
        state: { activities: activityState.activities },
        version: 0,
      }),
      'settings-storage': JSON.stringify({ state: cleanSettingsState, version: 0 }),
    };

    const vaultFiles: Record<string, string> = {};
    const scanned = await this.vaultDriver.scanVault();
    for (const f of scanned) {
      if (!f.isDirectory) {
        try {
          const normPath = f.path.replace(/\\/g, '/');
          vaultFiles[normPath] = await this.vaultDriver.readFile(f.path);
        } catch {
          // ignore unreadable
        }
      }
    }

    const snapshot: ImportSafetySnapshot = {
      id,
      timestamp,
      stores,
      vaultFiles,
    };

    try {
      const storageDriver = getActiveStorageDriver();
      await storageDriver.init();
      await storageDriver.batchSet({
        [`aura_safety_snapshot_${id}`]: JSON.stringify(snapshot),
        aura_latest_safety_snapshot: id,
      });
    } catch (err) {
      console.warn('[AuraPackageImporter] Could not persist snapshot in storage driver:', err);
    }

    return snapshot;
  }

  /**
   * Restores a pre-import safety snapshot.
   */
  async restoreSafetySnapshot(snapshot: ImportSafetySnapshot): Promise<void> {
    // 1. Restore Zustand states directly (stripping transient keys) and await persistence writes
    const persistPromises: Promise<unknown>[] = [];
    const sanitizedEntries: Record<string, string> = {};
    const keysToRemove: string[] = [];

    const transientByKey: Record<string, readonly string[]> = {
      'app-storage-v2': ['_hasHydrated', 'isFocusModeActive'],
      'focus-storage-v2': ['_hasHydrated', 'isActive', 'completionPrompt'],
      'settings-storage': ['_hasHydrated'],
      'task-storage': ['_hasHydrated'],
      'project-storage': ['_hasHydrated'],
      'habit-storage': ['_hasHydrated'],
      'journal-storage-v2': ['_hasHydrated'],
      'activity-storage': ['_hasHydrated'],
    };

    const resetNullStoreToDefaults = (storeKey: string): Promise<unknown> | null => {
      switch (storeKey) {
        case 'app-storage-v2':
          return Promise.resolve(
            useAppStore.setState({
              activeTab: 'dashboard',
              isFocusModeActive: false,
              userName: 'User',
              avatar: null,
            })
          );
        case 'task-storage':
          return Promise.resolve(useTaskStore.setState({ tasks: [], projects: [] }));
        case 'project-storage':
          return Promise.resolve(useProjectStore.setState({ projects: [] }));
        case 'habit-storage':
          return Promise.resolve(useHabitStore.setState({ habits: [], achievements: [] }));
        case 'journal-storage-v2':
          return Promise.resolve(useJournalStore.setState({ entries: {} }));
        case 'focus-storage-v2':
          return Promise.resolve(
            useFocusStore.setState({
              workDuration: 25,
              breakDuration: 5,
              longBreakDuration: 15,
              autoStartBreaks: false,
              autoStartPomodoros: false,
              timeLeft: 25 * 60,
              isActive: false,
              mode: 'work',
              activeTaskId: null,
              completionPrompt: null,
              volumes: {
                lofi: 0,
                rain: 0,
                coffee: 0,
                fireplace: 0,
                ocean: 0,
                wind: 0,
                keyboard: 0,
              },
              pomodorosCompletedToday: 0,
              longestSession: 0,
              currentStreak: 0,
              totalFocusTime: 0,
              dailyFocusHours: {},
              currentCategory: 'Deep Work',
              sessionHistory: [],
            })
          );
        case 'activity-storage':
          return Promise.resolve(useActivityStore.setState({ activities: [] }));
        case 'settings-storage':
          return Promise.resolve(
            useSettingsStore.setState({
              theme: 'glass',
              mode: 'dark',
              font: 'theme',
              tempUnit: 'fahrenheit',
              accentColor: '#6366f1',
              disableAnimations: false,
              reduceMotion: false,
              defaultPomodoroLength: 25,
              defaultShortBreakLength: 5,
              defaultLongBreakLength: 15,
              uiScale: 100,
              vaultRoot: 'AURA Notes',
              customClientId: '',
              pauseLargeAttachmentsOnMetered: true,
              meteredAttachmentThresholdMB: 25,
              focusSpaces: DEFAULT_FOCUS_SPACES,
              activeSpaceId: 'deep-code',
              dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS,
            })
          );
        default:
          return null;
      }
    };

    for (const [key, value] of Object.entries(snapshot.stores)) {
      if (value === null) {
        keysToRemove.push(key);
        const resetPromise = resetNullStoreToDefaults(key);
        if (resetPromise) {
          persistPromises.push(resetPromise);
        }
        continue;
      }
      try {
        const parsed = JSON.parse(value);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const stripList = transientByKey[key] ?? ['_hasHydrated'];
          const copy = { ...(parsed as Record<string, unknown>) };
          if (copy.state && typeof copy.state === 'object' && !Array.isArray(copy.state)) {
            copy.state = this.stripTransientKeys(copy.state as Record<string, unknown>, stripList);
          }
          sanitizedEntries[key] = JSON.stringify(copy);
        } else {
          sanitizedEntries[key] = value;
        }
      } catch {
        sanitizedEntries[key] = value;
      }
    }

    if (sanitizedEntries['app-storage-v2']) {
      try {
        const parsed = JSON.parse(sanitizedEntries['app-storage-v2']);
        if (parsed?.state) {
          const clean = this.stripTransientKeys(parsed.state, ['_hasHydrated', 'isFocusModeActive']);
          persistPromises.push(Promise.resolve(useAppStore.setState(clean as any)));
        }
      } catch {}
    }
    if (sanitizedEntries['task-storage']) {
      try {
        const parsed = JSON.parse(sanitizedEntries['task-storage']);
        if (parsed?.state) {
          persistPromises.push(
            Promise.resolve(
              useTaskStore.setState({
                tasks: parsed.state.tasks || [],
                projects: parsed.state.projects || [],
              })
            )
          );
        }
      } catch {}
    }
    if (sanitizedEntries['project-storage']) {
      try {
        const parsed = JSON.parse(sanitizedEntries['project-storage']);
        if (parsed?.state) {
          persistPromises.push(
            Promise.resolve(
              useProjectStore.setState({
                projects: parsed.state.projects || [],
              })
            )
          );
        }
      } catch {}
    }
    if (sanitizedEntries['habit-storage']) {
      try {
        const parsed = JSON.parse(sanitizedEntries['habit-storage']);
        if (parsed?.state) {
          persistPromises.push(
            Promise.resolve(
              useHabitStore.setState({
                habits: parsed.state.habits || [],
                achievements: parsed.state.achievements || [],
              })
            )
          );
        }
      } catch {}
    }
    if (sanitizedEntries['journal-storage-v2']) {
      try {
        const parsed = JSON.parse(sanitizedEntries['journal-storage-v2']);
        if (parsed?.state) {
          persistPromises.push(
            Promise.resolve(
              useJournalStore.setState({
                entries: parsed.state.entries || {},
              })
            )
          );
        }
      } catch {}
    }
    if (sanitizedEntries['focus-storage-v2']) {
      try {
        const parsed = JSON.parse(sanitizedEntries['focus-storage-v2']);
        if (parsed?.state) {
          const clean = this.stripTransientKeys(parsed.state, [
            '_hasHydrated',
            'isActive',
            'completionPrompt',
          ]);
          persistPromises.push(Promise.resolve(useFocusStore.setState(clean as any)));
        }
      } catch {}
    }
    if (sanitizedEntries['activity-storage']) {
      try {
        const parsed = JSON.parse(sanitizedEntries['activity-storage']);
        if (parsed?.state) {
          persistPromises.push(
            Promise.resolve(
              useActivityStore.setState({
                activities: parsed.state.activities || [],
              })
            )
          );
        }
      } catch {}
    }
    if (sanitizedEntries['settings-storage']) {
      try {
        const parsed = JSON.parse(sanitizedEntries['settings-storage']);
        if (parsed?.state) {
          const clean = this.stripTransientKeys(parsed.state, ['_hasHydrated']);
          persistPromises.push(Promise.resolve(useSettingsStore.setState(clean as any)));
        }
      } catch {}
    }

    await Promise.all(persistPromises);

    // 2. Persist restored structured stores via active storage driver
    const storageDriver = getActiveStorageDriver();
    await storageDriver.init();
    if (Object.keys(sanitizedEntries).length > 0) {
      await storageDriver.batchSet(sanitizedEntries);
    }
    for (const key of keysToRemove) {
      await storageDriver.removeItem(key);
    }

    if ('settings-storage' in snapshot.stores) {
      useNoteStore.setState({
        vaultRoot: useSettingsStore.getState().vaultRoot || 'AURA Notes',
      });
    }

    // 3. Remove any newly created notes/conflicts that were not in the snapshot
    const currentVaultFiles = await this.vaultDriver.scanVault();
    for (const f of currentVaultFiles) {
      if (!f.isDirectory) {
        const normPath = f.path.replace(/\\/g, '/');
        if (!(normPath in snapshot.vaultFiles)) {
          try {
            await this.vaultDriver.deleteFile(f.path);
          } catch {
            // ignore if unable to delete
          }
        }
      }
    }

    // 4. Restore original vault files
    for (const [path, content] of Object.entries(snapshot.vaultFiles)) {
      await this.vaultDriver.writeFile(path, content);
    }

    // Rescan notes
    try {
      await useNoteStore.getState().scanVaultFiles();
    } catch {}
  }

  /**
   * Stage 4: Executes atomic merge.
   * - Conflicting notes are written non-destructively as `${title} (Import Conflict ${Date}).md`.
   * - Structured data is merged using LWW-Element-Set CRDT.
   */
  async importPackage(
    bytes: Uint8Array,
    options?: { skipSnapshot?: boolean }
  ): Promise<{ diff: DiffPreview; snapshot?: ImportSafetySnapshot }> {
    // Stage 1: Verify Checksums & Manifest
    const { zip, data, settings, pathPrefix = '' } = await this.verifyArchive(bytes);

    // Stage 2: Generate Dry-run Diff Preview
    const diff = await this.generateDiffPreview(bytes);

    // Stage 3: Generate Safety Snapshot
    let snapshot: ImportSafetySnapshot | undefined;
    if (!options?.skipSnapshot) {
      snapshot = await this.createSafetySnapshot();
    }

    // Stage 4: Execute Vault & Structured Merge
    const vaultPrefix = pathPrefix + 'vault/';
    const localVaultFiles = await this.vaultDriver.scanVault();
    const localFileMap = new Map(localVaultFiles.map((f) => [f.path.replace(/\\/g, '/'), f]));

    const hasVaultPrefix = Object.keys(zip.files).some((p) => {
      const norm = p.replace(/\\/g, '/');
      return norm.startsWith(vaultPrefix) && !zip.files[p].dir && !norm.endsWith('/');
    });

    for (const [zipPath, fileEntry] of Object.entries(zip.files)) {
      const normZipPath = zipPath.replace(/\\/g, '/');
      if (fileEntry.dir || normZipPath.endsWith('/') || this.isIgnoredOsFile(normZipPath)) continue;

      const relativePath = this.extractRelativeNotePath(normZipPath, pathPrefix, hasVaultPrefix);
      if (!relativePath) continue;

      const isBinaryAsset = /\.(png|jpe?g|webp|gif|bmp|pdf|svgz)$/i.test(relativePath);
      if (isBinaryAsset && this.vaultDriver.writeBinaryAsset) {
        const remoteBytes = await fileEntry.async('uint8array');
        const localFile = localFileMap.get(relativePath);
        if (!localFile) {
          await this.vaultDriver.writeBinaryAsset(relativePath, remoteBytes);
        } else if (this.vaultDriver.readBinaryAsset) {
          const localBytes = await this.vaultDriver.readBinaryAsset(relativePath);
          const remoteSha = await computeSha256(remoteBytes);
          const localSha = localBytes ? await computeSha256(localBytes) : '';
          if (localSha !== remoteSha) {
            const conflictPath = await this.resolveAvailableConflictPath(relativePath);
            await this.vaultDriver.writeBinaryAsset(conflictPath, remoteBytes);
          }
        }
        continue;
      }

      const remoteContent = await fileEntry.async('string');
      const remoteSha = await computeSha256(remoteContent);

      const localFile = localFileMap.get(relativePath);
      if (!localFile) {
        // Safe creation of new file
        await this.vaultDriver.writeFile(relativePath, remoteContent);
      } else {
        let isIdentical = false;
        try {
          const localContent = await this.vaultDriver.readFile(relativePath);
          const localSha = await computeSha256(localContent);
          if (localSha === remoteSha) {
            isIdentical = true;
          }
        } catch {
          // If read fails, write directly
        }

        if (!isIdentical) {
          // Non-destructive conflict copy: `${title} (Import Conflict ${Date}).md`
          const conflictPath = await this.resolveAvailableConflictPath(relativePath);
          await this.vaultDriver.writeFile(conflictPath, remoteContent);
        }
      }
    }

    // Merge structured stores using LWW-Element-Set CRDT and collect all persistence promises
    const pendingPersistWrites: Promise<unknown>[] = [];
    const currentTaskState = useTaskStore.getState();
    const currentProjectState = useProjectStore.getState();
    const currentHabitState = useHabitStore.getState();
    const currentJournalState = useJournalStore.getState();
    const currentFocusState = useFocusStore.getState();
    const currentSettingsState = useSettingsStore.getState();

    // 1. Tasks & Projects
    const { merged: mergedTasks } = mergeTasks(currentTaskState.tasks, data.tasks || []);
    const baseLocalProjects =
      currentProjectState.projects.length > 0
        ? currentProjectState.projects
        : currentTaskState.projects;
    const mergedProjects = mergeProjects(baseLocalProjects, data.projects || []);
    pendingPersistWrites.push(
      Promise.resolve(useTaskStore.setState({ tasks: mergedTasks })),
      Promise.resolve(useProjectStore.setState({ projects: mergedProjects }))
    );

    // 2. Habits & Achievements
    const { merged: mergedHabits } = mergeHabits(currentHabitState.habits, data.habits || []);
    const mergedAchievements = mergeAchievements(currentHabitState.achievements, data.achievements || []);
    pendingPersistWrites.push(
      Promise.resolve(useHabitStore.setState({ habits: mergedHabits, achievements: mergedAchievements }))
    );

    // 3. Journal
    const { merged: mergedJournal } = mergeJournal(currentJournalState.entries, data.journal || {});
    pendingPersistWrites.push(
      Promise.resolve(useJournalStore.setState({ entries: mergedJournal }))
    );

    // 4. Focus History
    if (data.focus) {
      const mergedSessions = mergeFocusSessions(
        currentFocusState.sessionHistory,
        data.focus.sessionHistory || []
      );
      const mergedDailyHours = mergeDailyFocusHours(
        currentFocusState.dailyFocusHours,
        data.focus.dailyFocusHours || {}
      );
      pendingPersistWrites.push(
        Promise.resolve(
          useFocusStore.setState({
            sessionHistory: mergedSessions,
            dailyFocusHours: mergedDailyHours,
            totalFocusTime: Math.max(currentFocusState.totalFocusTime, data.focus.totalFocusTime || 0),
            longestSession: Math.max(currentFocusState.longestSession, data.focus.longestSession || 0),
            currentStreak: Math.max(currentFocusState.currentStreak, data.focus.currentStreak || 0),
          })
        )
      );
    }

    // 5. Settings & Profile
    const { profile: remoteProfile, ...settingsOnly } = settings || {};
    if (Object.keys(settingsOnly).length > 0) {
      const mergedSettingsState = mergeSettings(currentSettingsState, settingsOnly);
      pendingPersistWrites.push(Promise.resolve(useSettingsStore.setState(mergedSettingsState)));
    }

    if (remoteProfile) {
      const currentAppState = useAppStore.getState();
      const mergedProfile = this.computeMergedProfile(
        { userName: currentAppState.userName, avatar: currentAppState.avatar },
        remoteProfile
      );
      if (
        mergedProfile &&
        (mergedProfile.userName !== currentAppState.userName ||
          mergedProfile.avatar !== currentAppState.avatar)
      ) {
        pendingPersistWrites.push(
          Promise.resolve(
            useAppStore.setState({
              userName: mergedProfile.userName,
              avatar: mergedProfile.avatar,
            })
          )
        );
      }
    }

    await Promise.all(pendingPersistWrites);

    // Refresh active note store
    try {
      await useNoteStore.getState().scanVaultFiles();
    } catch {}

    return { diff, snapshot };
  }

  /**
   * Derives candidate conflict file path `${title} (Import Conflict ${Date}).md`
   */
  computeConflictPath(relativePath: string, date: Date = new Date()): string {
    const dateStr = date.toISOString().slice(0, 10);
    const normalized = relativePath.replace(/\\/g, '/');
    const parts = normalized.split('/');
    const filename = parts[parts.length - 1];
    const folder = parts.length > 1 ? `${parts.slice(0, -1).join('/')}/` : '';

    const extMatch = filename.match(/(\.[^.]+)$/);
    const ext = extMatch ? extMatch[1] : '';
    const baseName = extMatch ? filename.slice(0, -ext.length) : filename;

    return `${folder}${baseName} (Import Conflict ${dateStr})${ext}`;
  }

  /**
   * Finds an available conflict file path that does not collide with existing files.
   */
  private async resolveAvailableConflictPath(relativePath: string): Promise<string> {
    const baseConflict = this.computeConflictPath(relativePath);
    try {
      await this.vaultDriver.readFile(baseConflict);
      // If it exists, append counter
      const extMatch = baseConflict.match(/(\.[^.]+)$/);
      const ext = extMatch ? extMatch[1] : '';
      const prefix = extMatch ? baseConflict.slice(0, -ext.length) : baseConflict;

      let counter = 1;
      while (counter < 100) {
        const candidate = `${prefix} ${counter}${ext}`;
        try {
          await this.vaultDriver.readFile(candidate);
          counter++;
        } catch {
          return candidate;
        }
      }
      return `${prefix} ${Date.now()}${ext}`;
    } catch {
      // Base conflict path does not exist, use it
      return baseConflict;
    }
  }
}
