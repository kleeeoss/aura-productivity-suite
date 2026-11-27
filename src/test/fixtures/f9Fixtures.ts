import JSZip from 'jszip';
import { computeSha256 } from '../../sync/crypto';
import { serializeFrontmatter } from '../../storage/frontmatter';
import type { SyncManifest, DataPayload, SettingsPayload } from '../../sync/types';
import {
  DEFAULT_DASHBOARD_WIDGETS,
  DEFAULT_FOCUS_SPACES,
  type AppTheme,
} from '../../store/useSettingsStore';
import type { Task, Project } from '../../store/useTaskStore';
import type { Habit, Achievement } from '../../store/useHabitStore';
import type { JournalEntry } from '../../store/useJournalStore';
import { OAUTH_STORAGE_KEY } from '../../sync/OAuthManager';
import type { LegacyFolder, LegacyNote } from '../../utils/notesMigration';

export const F9_SAMPLE_AVATAR_BASE64 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

export const F9_LEGACY_PROJECTS: Project[] = [
  { id: 'proj-f9-1', name: 'AURA v2 Migration', color: '#6366f1' },
  { id: 'proj-f9-2', name: 'Deep Work Research', color: '#10b981' },
];

export const F9_LEGACY_TASKS: Task[] = [
  {
    id: 'task-f9-1',
    title: 'Verify SQLite zero-loss snapshot',
    description: 'Ensure pre-migration JSON snapshot is persisted before writes.',
    status: 'in-progress',
    priority: 'high',
    projectId: 'proj-f9-1',
    category: 'Engineering',
    dueDate: '2026-02-01T12:00:00.000Z',
    estimatedDuration: 45,
    tags: ['sqlite', 'migration'],
    notes: 'Check rollback on IPC error.',
    subtasks: [
      { id: 'sub-f9-1', title: 'Write pre-migration snapshot', completed: true },
      { id: 'sub-f9-2', title: 'Verify read-back checksum', completed: false },
    ],
    createdAt: '2026-01-10T08:00:00.000Z',
    updatedAt: '2026-01-12T09:30:00.000Z',
    deletedAt: null,
    timeSpentMinutes: 30,
    colorLabel: '#6366f1',
  },
  {
    id: 'task-f9-2',
    title: 'Archived legacy task',
    description: 'Soft-deleted task preserved across migration',
    status: 'done',
    priority: 'low',
    projectId: null,
    category: 'General',
    dueDate: null,
    estimatedDuration: 15,
    tags: ['archive'],
    notes: '',
    subtasks: [],
    createdAt: '2026-01-05T08:00:00.000Z',
    updatedAt: '2026-01-06T10:00:00.000Z',
    completedAt: '2026-01-06T10:00:00.000Z',
    deletedAt: '2026-01-07T10:00:00.000Z',
  },
];

export const F9_LEGACY_HABITS: Habit[] = [
  {
    id: 'habit-f9-1',
    name: 'Morning Deep Focus',
    color: '#10b981',
    createdAt: '2026-01-01T07:00:00.000Z',
    updatedAt: '2026-01-12T07:00:00.000Z',
    deletedAt: null,
    completedDates: ['2026-01-10', '2026-01-11', '2026-01-12'],
    bestStreak: 7,
  },
];

export const F9_LEGACY_ACHIEVEMENTS: Achievement[] = ['7_day_streak'];

export const F9_LEGACY_JOURNAL_ENTRIES: Record<string, JournalEntry> = {
  '2026-01-12': {
    id: 'journal-f9-1',
    date: '2026-01-12',
    morningIntentions: 'Ship deterministic SQLite persistence without data loss.',
    goals: 'Finish F9 fixtures and verification suite.',
    gratitude: 'Reliable transactional storage.',
    mood: 'great',
    energyLevel: 5,
    sleepHours: 8,
    stressLevel: 2,
    eveningReflections: 'All migration paths verified.',
    wins: 'Zero-loss snapshot tests passing.',
    challenges: 'Concurrent hydration edge cases.',
    lessonsLearned: 'Epoch guards prevent stale rejections.',
    tomorrowPriorities: 'Run dual-target desktop & Android builds.',
    createdAt: '2026-01-12T07:30:00.000Z',
    updatedAt: '2026-01-12T21:00:00.000Z',
    deletedAt: null,
  },
};

export const F9_LEGACY_FOLDERS: LegacyFolder[] = [
  { id: 'folder-f9-work', name: 'Work Notes', color: '#6366f1' },
  { id: 'folder-f9-personal', name: 'Personal' },
];

export const F9_LEGACY_NOTES: LegacyNote[] = [
  {
    id: 'note-f9-1',
    title: 'Architecture Spec',
    content: '# Architecture Spec\n\nSQLite stores structured keys; Markdown files stay in vault.',
    tags: ['architecture', 'v2'],
    folderId: 'folder-f9-work',
    createdAt: '2026-01-10T10:00:00.000Z',
    updatedAt: '2026-01-12T10:00:00.000Z',
    isPinned: true,
    isFavorite: true,
  },
  {
    id: 'note-f9-2',
    title: 'Reading List',
    content: '- Designing Data-Intensive Applications\n- SQLite Internals',
    tags: ['reading'],
    folderId: 'folder-f9-personal',
    createdAt: '2026-01-11T10:00:00.000Z',
    updatedAt: '2026-01-11T10:00:00.000Z',
    isPinned: false,
    isFavorite: false,
  },
];

/**
 * Codebase-derived legacy localStorage snapshot representing a populated pre-SQLite AURA installation.
 * Includes all 8 structured Zustand stores, transient UI keys, v1 fallback keys, legacy note-storage
 * with folders, OAuth tokens, sync manifest backup, media URL, and an unrelated key.
 */
export const LEGACY_LOCALSTORAGE_SNAPSHOT: Record<string, string> = {
  'settings-storage': JSON.stringify({
    state: {
      theme: 'midnight',
      mode: 'dark',
      font: 'inter',
      tempUnit: 'celsius',
      accentColor: '#38bdf8',
      disableAnimations: false,
      reduceMotion: true,
      defaultPomodoroLength: 50,
      defaultShortBreakLength: 10,
      defaultLongBreakLength: 20,
      uiScale: 105,
      vaultRoot: '/legacy/vault/AURA Notes',
      customClientId: '123456-custom.apps.googleusercontent.com',
      pauseLargeAttachmentsOnMetered: true,
      meteredAttachmentThresholdMB: 30,
      focusSpaces: [
        ...DEFAULT_FOCUS_SPACES,
        {
          id: 'custom-f9-space',
          name: 'Kernel Hacking',
          icon: 'sparkles',
          description: 'Custom 60m systems sprint',
          workDuration: 60,
          breakDuration: 10,
          longBreakDuration: 20,
          noises: { white: 10, brown: 40, pink: 0 },
          category: 'Systems',
          isBuiltIn: false,
        },
      ],
      activeSpaceId: 'custom-f9-space',
      dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS,
      _hasHydrated: true,
    },
    version: 0,
  }),
  'app-storage-v2': JSON.stringify({
    state: {
      activeTab: 'tasks',
      userName: 'Ada Lovelace',
      avatar: F9_SAMPLE_AVATAR_BASE64,
      isFocusModeActive: true,
      _hasHydrated: true,
    },
    version: 0,
  }),
  'task-storage': JSON.stringify({
    state: {
      tasks: F9_LEGACY_TASKS,
      projects: F9_LEGACY_PROJECTS,
      _hasHydrated: true,
    },
    version: 0,
  }),
  'habit-storage': JSON.stringify({
    state: {
      habits: F9_LEGACY_HABITS,
      achievements: F9_LEGACY_ACHIEVEMENTS,
      _hasHydrated: true,
    },
    version: 0,
  }),
  'journal-storage-v2': JSON.stringify({
    state: {
      entries: F9_LEGACY_JOURNAL_ENTRIES,
      _hasHydrated: true,
    },
    version: 0,
  }),
  'focus-storage-v2': JSON.stringify({
    state: {
      workDuration: 50,
      breakDuration: 10,
      longBreakDuration: 20,
      autoStartBreaks: true,
      autoStartPomodoros: false,
      timeLeft: 3000,
      isActive: true,
      mode: 'work',
      activeTaskId: 'task-f9-1',
      completionPrompt: {
        id: 'prompt-transient-1',
        taskId: 'task-f9-1',
        taskTitle: 'Verify SQLite zero-loss snapshot',
        timestamp: '2026-01-12T10:00:00.000Z',
      },
      volumes: {
        lofi: 35,
        rain: 20,
        coffee: 0,
        fireplace: 15,
        ocean: 0,
        wind: 0,
        keyboard: 10,
      },
      pomodorosCompletedToday: 3,
      longestSession: 50,
      currentStreak: 4,
      totalFocusTime: 245,
      dailyFocusHours: {
        '2026-01-11': 120,
        '2026-01-12': 125,
      },
      currentCategory: 'Engineering',
      sessionHistory: [
        {
          id: 'session-f9-1',
          category: 'Engineering',
          duration: 50,
          timestamp: '2026-01-12T09:00:00.000Z',
          taskId: 'task-f9-1',
        },
      ],
      _hasHydrated: true,
    },
    version: 0,
  }),
  'activity-storage': JSON.stringify({
    state: {
      activities: [
        {
          id: 'act-f9-1',
          type: 'task',
          title: 'Created task: Verify SQLite zero-loss snapshot',
          timestamp: '2026-01-10T08:00:00.000Z',
        },
        {
          id: 'act-f9-2',
          type: 'pomodoro',
          title: 'Completed a focus session: Verify SQLite zero-loss snapshot',
          timestamp: '2026-01-12T09:50:00.000Z',
        },
      ],
      _hasHydrated: true,
    },
    version: 0,
  }),
  'aura-sync-store': JSON.stringify({
    state: {
      mode: 'google-drive',
      lastSyncedAt: '2026-01-12T10:15:00.000Z',
      userEmail: 'ada@analytical.engine',
      userDisplayName: 'Ada Lovelace',
      quotaUsageBytes: 2048000,
      quotaTotalBytes: 16106127360,
      conflicts: [],
      _hasHydrated: true,
    },
    version: 0,
  }),
  // Legacy v1 fallback keys (v2 keys above must take precedence)
  'journal-storage': JSON.stringify({
    entries: {
      '2025-11-01': {
        id: 'journal-v1-stale',
        date: '2025-11-01',
        morningIntentions: 'Stale v1 entry overshadowed by v2',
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
        createdAt: '2025-11-01T08:00:00.000Z',
        updatedAt: '2025-11-01T08:00:00.000Z',
      },
    },
  }),
  'focus-storage': JSON.stringify({
    totalFocusTime: 15,
    sessionHistory: [],
  }),
  // Legacy notes + excluded keys
  'note-storage': JSON.stringify({
    state: {
      notes: F9_LEGACY_NOTES,
      folders: F9_LEGACY_FOLDERS,
    },
    version: 0,
  }),
  aura_notes_migrated_v12: 'true',
  [OAUTH_STORAGE_KEY]: JSON.stringify({
    accessToken: 'f9-secret-access-token',
    refreshToken: 'f9-secret-refresh-token',
    expiresAt: 1893456000000,
    scope: 'https://www.googleapis.com/auth/drive.file',
    tokenType: 'Bearer',
  }),
  'aura-sync-manifest-backup': JSON.stringify({
    manifestVersion: '1.0.0',
    fileHashes: { 'data.json': 'abc123' },
  }),
  'aura-media-url': 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
  'unrelated-ui-pref': 'compact-sidebar',
};

export interface PreV2FixtureOptions {
  appVersion?: string;
  theme?: AppTheme;
  vaultRoot?: string;
}

/**
 * Deterministically builds a populated pre-v2 .aura-sync ZIP archive (appVersion '1.1.0',
 * no `profile` field in data.json or settings.json, populated entities, and real vault/*.md notes).
 */
export async function createPreV2AuraSyncFixtureBytes(
  options?: PreV2FixtureOptions
): Promise<Uint8Array> {
  const zip = new JSZip();
  const encoder = new TextEncoder();
  const fileHashes: Record<string, string> = {};

  const roadmapNote = serializeFrontmatter(
    {
      id: 'pre-v2-note-roadmap',
      title: 'Pre-v2 Roadmap',
      tags: ['roadmap', 'pre-v2'],
      created: '2026-01-14T09:00:00.000Z',
      updated: '2026-01-15T11:00:00.000Z',
      pinned: true,
      favorite: false,
    },
    '# Pre-v2 Roadmap\n\nLegacy markdown note bundled in a v1.1.0 .aura-sync package.'
  );

  const dailyNote = serializeFrontmatter(
    {
      id: 'pre-v2-note-daily',
      title: '2026-01-15 Daily Log',
      tags: ['daily'],
      created: '2026-01-15T08:00:00.000Z',
      updated: '2026-01-15T18:00:00.000Z',
      pinned: false,
      favorite: true,
    },
    'Completed pre-v2 sync test preparation.'
  );

  const vaultFiles: Record<string, string> = {
    'vault/Projects/Roadmap.md': roadmapNote,
    'vault/Daily/2026-01-15.md': dailyNote,
  };

  let vaultTotalBytes = 0;
  let vaultFileCount = 0;
  for (const [zipPath, content] of Object.entries(vaultFiles)) {
    zip.file(zipPath, content);
    fileHashes[zipPath] = await computeSha256(content);
    vaultTotalBytes += encoder.encode(content).length;
    vaultFileCount++;
  }

  const dataPayload: DataPayload = {
    tasks: [
      {
        id: 'pre-v2-task-1',
        title: 'Pre-v2 Remote Task',
        description: 'Imported from pre-v2 .aura-sync package',
        status: 'todo',
        priority: 'high',
        projectId: 'pre-v2-proj-1',
        category: 'Planning',
        dueDate: '2026-01-20T12:00:00.000Z',
        estimatedDuration: 30,
        tags: ['pre-v2'],
        notes: 'Should merge cleanly with v2 local tasks.',
        subtasks: [{ id: 'pre-v2-sub-1', title: 'Review checklist', completed: false }],
        createdAt: '2026-01-15T09:00:00.000Z',
        updatedAt: '2026-01-15T09:30:00.000Z',
        deletedAt: null,
      },
    ],
    projects: [{ id: 'pre-v2-proj-1', name: 'Pre-v2 Project', color: '#f59e0b' }],
    habits: [
      {
        id: 'pre-v2-habit-1',
        name: 'Pre-v2 Hydration Habit',
        color: '#06b6d4',
        createdAt: '2026-01-14T08:00:00.000Z',
        updatedAt: '2026-01-15T08:00:00.000Z',
        deletedAt: null,
        completedDates: ['2026-01-14', '2026-01-15'],
        bestStreak: 2,
      },
    ],
    achievements: ['7_day_streak'],
    journal: {
      '2026-01-15': {
        id: 'pre-v2-journal-1',
        date: '2026-01-15',
        morningIntentions: 'Pre-v2 journal intention',
        goals: 'Keep backward compatibility intact',
        gratitude: 'Clean schema evolution',
        mood: 'good',
        energyLevel: 4,
        sleepHours: 7.5,
        stressLevel: 2,
        eveningReflections: 'Pre-v2 export completed cleanly.',
        wins: 'Packaged vault + structured data.',
        challenges: '',
        lessonsLearned: '',
        tomorrowPriorities: '',
        createdAt: '2026-01-15T08:00:00.000Z',
        updatedAt: '2026-01-15T20:00:00.000Z',
        deletedAt: null,
      },
    },
    focus: {
      sessionHistory: [
        {
          id: 'pre-v2-fs-1',
          category: 'Planning',
          duration: 25,
          timestamp: '2026-01-15T10:00:00.000Z',
          taskId: 'pre-v2-task-1',
        },
      ],
      dailyFocusHours: {
        '2026-01-15': 25,
      },
      totalFocusTime: 25,
      longestSession: 25,
      currentStreak: 1,
    },
    // Explicitly omit `profile` to simulate pre-v2 archive
  };

  const settingsPayload: SettingsPayload = {
    theme: options?.theme ?? 'ocean',
    mode: 'dark',
    font: 'inter',
    tempUnit: 'celsius',
    accentColor: '#0ea5e9',
    defaultPomodoroLength: 25,
    defaultShortBreakLength: 5,
    defaultLongBreakLength: 15,
    vaultRoot: options?.vaultRoot ?? 'AURA Notes',
    focusSpaces: DEFAULT_FOCUS_SPACES,
    activeSpaceId: 'deep-code',
    dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS,
    // Explicitly omit `profile` to simulate pre-v2 archive
  };

  const dataJson = JSON.stringify(dataPayload, null, 2);
  const settingsJson = JSON.stringify(settingsPayload, null, 2);

  zip.file('data.json', dataJson);
  zip.file('settings.json', settingsJson);
  fileHashes['data.json'] = await computeSha256(dataJson);
  fileHashes['settings.json'] = await computeSha256(settingsJson);

  const manifest: SyncManifest = {
    manifestVersion: '1.0.0',
    appVersion: options?.appVersion ?? '1.1.0',
    exportedAt: '2026-01-15T21:00:00.000Z',
    sourceDeviceId: 'pre-v2-fixture-device',
    sourceDeviceName: 'Legacy Desktop',
    sourcePlatform: 'win32',
    vaultFileCount,
    vaultTotalBytes,
    fileHashes,
    entityCounts: {
      tasks: dataPayload.tasks.length,
      projects: dataPayload.projects.length,
      journalEntries: Object.keys(dataPayload.journal).length,
      habits: dataPayload.habits.length,
      focusSessions: dataPayload.focus.sessionHistory.length,
    },
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));

  return await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
