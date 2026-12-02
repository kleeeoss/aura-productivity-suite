import JSZip from 'jszip';
import type { IVaultDriver } from '../storage/IVaultDriver';
import { useTaskStore } from '../store/useTaskStore';
import { useProjectStore } from '../store/useProjectStore';
import { useHabitStore } from '../store/useHabitStore';
import { useJournalStore } from '../store/useJournalStore';
import { useFocusStore } from '../store/useFocusStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useAppStore } from '../store/useAppStore';
import { computeSha256 } from './crypto';
import type { SyncManifest, DataPayload, SettingsPayload } from './types';

export interface ExporterOptions {
  vaultDriver: IVaultDriver;
  appVersion?: string;
  deviceId?: string;
  deviceName?: string;
  platform?: string;
  dataPayload?: Partial<DataPayload>;
  settingsPayload?: Partial<SettingsPayload>;
}

export class AuraPackageExporter {
  private vaultDriver: IVaultDriver;
  private appVersion: string;
  private deviceId: string;
  private deviceName: string;
  private platform: string;
  private customDataPayload?: Partial<DataPayload>;
  private customSettingsPayload?: Partial<SettingsPayload>;

  constructor(options: ExporterOptions) {
    this.vaultDriver = options.vaultDriver;
    this.appVersion = options.appVersion || '1.2.0';
    this.deviceId = options.deviceId || crypto.randomUUID();
    this.deviceName = options.deviceName || 'AURA Client';
    this.platform = options.platform || (typeof navigator !== 'undefined' ? navigator.platform : 'windows');
    this.customDataPayload = options.dataPayload;
    this.customSettingsPayload = options.settingsPayload;
  }

  /**
   * Bundles the current workspace into an .aura-sync (ZIP) Uint8Array archive.
   */
  async exportPackage(): Promise<Uint8Array> {
    const zip = new JSZip();
    const fileHashes: Record<string, string> = {};
    let vaultTotalBytes = 0;
    let vaultFileCount = 0;

    // 1. Traverse and bundle vault files
    const allFiles = await this.vaultDriver.scanVault();
    for (const file of allFiles) {
      if (file.isDirectory) continue;
      const normalizedPath = file.path.replace(/\\/g, '/');
      // Skip trash, tmp, and OS junk
      if (
        normalizedPath.startsWith('.trash') ||
        normalizedPath.startsWith('.git') ||
        normalizedPath.includes('.aura-tmp') ||
        file.name === '.DS_Store' ||
        file.name === 'desktop.ini'
      ) {
        continue;
      }

      try {
        const zipPath = `vault/${normalizedPath}`;
        const isBinaryAsset = /\.(png|jpe?g|webp|gif|bmp|pdf|svgz)$/i.test(normalizedPath);
        if (isBinaryAsset && this.vaultDriver.readBinaryAsset) {
          const bytes = await this.vaultDriver.readBinaryAsset(file.path);
          if (bytes) {
            zip.file(zipPath, bytes);
            fileHashes[zipPath] = await computeSha256(bytes);
            vaultTotalBytes += bytes.byteLength;
            vaultFileCount++;
            continue;
          }
        }
        const content = await this.vaultDriver.readFile(file.path);
        zip.file(zipPath, content);

        const sha256 = await computeSha256(content);
        fileHashes[zipPath] = sha256;

        vaultTotalBytes += new TextEncoder().encode(content).length;
        vaultFileCount++;
      } catch (err) {
        console.warn(`[AuraPackageExporter] Could not bundle vault file ${file.path}:`, err);
      }
    }

    // 2. Prepare and bundle structured data.json
    const taskState = useTaskStore.getState();
    const projectState = useProjectStore.getState();
    const habitState = useHabitStore.getState();
    const journalState = useJournalStore.getState();
    const focusState = useFocusStore.getState();

    const combinedProjects = projectState.projects.length > 0 ? projectState.projects : taskState.projects;

    const data: DataPayload = {
      tasks: this.customDataPayload?.tasks ?? taskState.tasks,
      projects: this.customDataPayload?.projects ?? combinedProjects,
      habits: this.customDataPayload?.habits ?? habitState.habits,
      achievements: this.customDataPayload?.achievements ?? habitState.achievements,
      journal: this.customDataPayload?.journal ?? journalState.entries,
      focus: {
        sessionHistory: this.customDataPayload?.focus?.sessionHistory ?? focusState.sessionHistory.slice(0, 500),
        dailyFocusHours: this.customDataPayload?.focus?.dailyFocusHours ?? focusState.dailyFocusHours,
        totalFocusTime: this.customDataPayload?.focus?.totalFocusTime ?? focusState.totalFocusTime,
        longestSession: this.customDataPayload?.focus?.longestSession ?? focusState.longestSession,
        currentStreak: this.customDataPayload?.focus?.currentStreak ?? focusState.currentStreak,
      },
    };

    const dataJson = JSON.stringify(data, null, 2);
    zip.file('data.json', dataJson);
    fileHashes['data.json'] = await computeSha256(dataJson);

    // 3. Prepare and bundle scrubbed settings.json (Strict secret & token exclusion)
    const settingsState = useSettingsStore.getState();
    const appState = useAppStore.getState();
    const settings: SettingsPayload = {
      theme: this.customSettingsPayload?.theme ?? settingsState.theme,
      mode: this.customSettingsPayload?.mode ?? settingsState.mode,
      font: this.customSettingsPayload?.font ?? settingsState.font,
      tempUnit: this.customSettingsPayload?.tempUnit ?? settingsState.tempUnit,
      accentColor: this.customSettingsPayload?.accentColor ?? settingsState.accentColor,
      disableAnimations: this.customSettingsPayload?.disableAnimations ?? settingsState.disableAnimations,
      reduceMotion: this.customSettingsPayload?.reduceMotion ?? settingsState.reduceMotion,
      defaultPomodoroLength: this.customSettingsPayload?.defaultPomodoroLength ?? settingsState.defaultPomodoroLength,
      defaultShortBreakLength: this.customSettingsPayload?.defaultShortBreakLength ?? settingsState.defaultShortBreakLength,
      defaultLongBreakLength: this.customSettingsPayload?.defaultLongBreakLength ?? settingsState.defaultLongBreakLength,
      uiScale: this.customSettingsPayload?.uiScale ?? settingsState.uiScale,
      vaultRoot: this.customSettingsPayload?.vaultRoot ?? settingsState.vaultRoot,
      focusSpaces: this.customSettingsPayload?.focusSpaces ?? settingsState.focusSpaces,
      activeSpaceId: this.customSettingsPayload?.activeSpaceId ?? settingsState.activeSpaceId,
      dashboardWidgets: this.customSettingsPayload?.dashboardWidgets ?? settingsState.dashboardWidgets,
      customClientId: this.customSettingsPayload?.customClientId ?? settingsState.customClientId,
      pauseLargeAttachmentsOnMetered: this.customSettingsPayload?.pauseLargeAttachmentsOnMetered ?? settingsState.pauseLargeAttachmentsOnMetered,
      meteredAttachmentThresholdMB: this.customSettingsPayload?.meteredAttachmentThresholdMB ?? settingsState.meteredAttachmentThresholdMB,
      minimizeToTray: this.customSettingsPayload?.minimizeToTray ?? settingsState.minimizeToTray,
      quickNoteShortcut: this.customSettingsPayload?.quickNoteShortcut ?? settingsState.quickNoteShortcut,
      quickCaptureAppendInbox: this.customSettingsPayload?.quickCaptureAppendInbox ?? settingsState.quickCaptureAppendInbox,
      profile: {
        userName: this.customSettingsPayload?.profile?.userName ?? appState.userName,
        avatar:
          this.customSettingsPayload?.profile?.avatar !== undefined
            ? this.customSettingsPayload.profile.avatar
            : appState.avatar,
      },
    };

    const settingsJson = JSON.stringify(settings, null, 2);
    zip.file('settings.json', settingsJson);
    fileHashes['settings.json'] = await computeSha256(settingsJson);

    // 4. Generate manifest.json
    const manifest: SyncManifest = {
      manifestVersion: '1.0.0',
      appVersion: this.appVersion,
      exportedAt: new Date().toISOString(),
      sourceDeviceId: this.deviceId,
      sourceDeviceName: this.deviceName,
      sourcePlatform: this.platform,
      vaultFileCount,
      vaultTotalBytes,
      fileHashes,
      entityCounts: {
        tasks: data.tasks.length,
        projects: data.projects.length,
        journalEntries: Object.keys(data.journal).length,
        habits: data.habits.length,
        focusSessions: data.focus.sessionHistory.length,
      },
    };

    const manifestJson = JSON.stringify(manifest, null, 2);
    zip.file('manifest.json', manifestJson);

    // 5. Generate deterministic ZIP package bytes
    return await zip.generateAsync({
      type: 'uint8array',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });
  }
}
