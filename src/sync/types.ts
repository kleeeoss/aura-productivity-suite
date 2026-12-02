import type { Task, Project } from '../store/useTaskStore';
import type { ProjectItem } from '../store/useProjectStore';
import type { Habit, Achievement } from '../store/useHabitStore';
import type { JournalEntry } from '../store/useJournalStore';
import type { FocusSpace, DashboardWidgetConfig, AppTheme, AppMode, FontStyle, TempUnit } from '../store/useSettingsStore';

export interface SyncManifest {
  manifestVersion: string;
  appVersion: string;
  exportedAt: string;
  sourceDeviceId: string;
  sourceDeviceName: string;
  sourcePlatform: string;
  vaultFileCount: number;
  vaultTotalBytes: number;
  fileHashes: Record<string, string>;
  entityCounts: {
    tasks: number;
    projects: number;
    journalEntries: number;
    habits: number;
    focusSessions: number;
  };
}

export interface FocusSessionRecord {
  id: string;
  category: string;
  duration: number;
  timestamp: string;
  taskId?: string;
}

export interface ProfilePayload {
  userName?: string;
  avatar?: string | null;
}

export interface DataPayload {
  tasks: Task[];
  projects: Array<Project | ProjectItem>;
  habits: Habit[];
  achievements: Achievement[];
  journal: Record<string, JournalEntry>;
  focus: {
    sessionHistory: FocusSessionRecord[];
    dailyFocusHours?: Record<string, number>;
    totalFocusTime?: number;
    longestSession?: number;
    currentStreak?: number;
  };
  profile?: ProfilePayload;
}

export interface SettingsPayload {
  theme?: AppTheme;
  mode?: AppMode;
  font?: FontStyle;
  tempUnit?: TempUnit;
  accentColor?: string;
  disableAnimations?: boolean;
  reduceMotion?: boolean;
  defaultPomodoroLength?: number;
  defaultShortBreakLength?: number;
  defaultLongBreakLength?: number;
  uiScale?: number;
  vaultRoot?: string;
  focusSpaces?: FocusSpace[];
  activeSpaceId?: string;
  dashboardWidgets?: DashboardWidgetConfig[];
  customClientId?: string;
  pauseLargeAttachmentsOnMetered?: boolean;
  meteredAttachmentThresholdMB?: number;
  minimizeToTray?: boolean;
  quickNoteShortcut?: string;
  quickCaptureAppendInbox?: boolean;
  profile?: ProfilePayload;
}

export interface ConflictDetail {
  relativePath: string;
  conflictPath: string;
  localSha256: string;
  remoteSha256: string;
}

export interface DiffPreview {
  newNotes: number;
  updatedNotes: number;
  conflictNotes: number;
  identicalNotes: number;
  newTasks: number;
  updatedTasks: number;
  newHabits: number;
  updatedHabits: number;
  newJournalEntries: number;
  updatedJournalEntries: number;
  conflictDetails: ConflictDetail[];
  profileUpdated?: boolean;
}

export interface ImportSafetySnapshot {
  id: string;
  timestamp: string;
  stores: Record<string, string | null>;
  vaultFiles: Record<string, string>;
}
