import type { Task, Project, Subtask } from '../store/useTaskStore';
import { normalizeProjectRecord, type ProjectItem } from '../store/useProjectStore';
import type { Habit, Achievement } from '../store/useHabitStore';
import type { JournalEntry } from '../store/useJournalStore';
import type { FocusSessionRecord, SettingsPayload } from './types';
import { calculateStreak } from '../utils/productivityMath';

export interface MergeStats {
  newCount: number;
  updatedCount: number;
}

export function getEffectiveTime(entity: {
  updatedAt?: string | null;
  deletedAt?: string | null;
  createdAt?: string | null;
}): number {
  const updated = entity.updatedAt ? new Date(entity.updatedAt).getTime() : 0;
  const deleted = entity.deletedAt ? new Date(entity.deletedAt).getTime() : 0;
  const created = entity.createdAt ? new Date(entity.createdAt).getTime() : 0;
  return Math.max(updated, deleted, created);
}

/**
 * LWW-Element-Set CRDT Merge for Tasks.
 * Reconciles tasks with LWW and merges subtasks by subtask ID.
 */
export function mergeTasks(
  localTasks: Task[],
  remoteTasks: Task[]
): { merged: Task[]; stats: MergeStats } {
  const localMap = new Map<string, Task>(localTasks.map((t) => [t.id, t]));
  const remoteMap = new Map<string, Task>(remoteTasks.map((t) => [t.id, t]));
  const allIds = new Set<string>([...localMap.keys(), ...remoteMap.keys()]);

  const merged: Task[] = [];
  let newCount = 0;
  let updatedCount = 0;

  for (const id of allIds) {
    const local = localMap.get(id);
    const remote = remoteMap.get(id);

    if (!local && remote) {
      merged.push(remote);
      if (!remote.deletedAt) {
        newCount++;
      }
    } else if (local && !remote) {
      merged.push(local);
    } else if (local && remote) {
      const localTime = getEffectiveTime(local);
      const remoteTime = getEffectiveTime(remote);

      const base = remoteTime > localTime ? remote : local;
      const other = remoteTime > localTime ? local : remote;

      // Element-level CRDT merge for subtasks: union by subtask id with winner taking precedence
      const subtaskMap = new Map<string, Subtask>();
      for (const st of other.subtasks || []) {
        subtaskMap.set(st.id, st);
      }
      for (const st of base.subtasks || []) {
        subtaskMap.set(st.id, st);
      }
      const reconciledSubtasks = Array.from(subtaskMap.values());
      const maxTimeSpent = Math.max(local.timeSpentMinutes || 0, remote.timeSpentMinutes || 0) || undefined;

      const reconciledTask: Task = {
        ...base,
        subtasks: reconciledSubtasks,
        timeSpentMinutes: maxTimeSpent,
        updatedAt: new Date(Math.max(localTime, remoteTime)).toISOString(),
      };

      if (
        remoteTime > localTime ||
        reconciledTask.subtasks.length !== (local.subtasks || []).length ||
        reconciledTask.timeSpentMinutes !== local.timeSpentMinutes ||
        reconciledTask.deletedAt !== local.deletedAt
      ) {
        updatedCount++;
      }

      merged.push(reconciledTask);
    }
  }

  return { merged, stats: { newCount, updatedCount } };
}

/**
 * LWW Merge for Projects (supporting both full ProjectItem and legacy Project records).
 */
export function mergeProjects(
  localProjects: Array<Project | ProjectItem>,
  remoteProjects: Array<Project | ProjectItem>
): ProjectItem[] {
  const map = new Map<string, ProjectItem>();
  for (const raw of localProjects || []) {
    if (!raw?.id || !raw?.name) continue;
    map.set(raw.id, normalizeProjectRecord(raw));
  }
  for (const raw of remoteProjects || []) {
    if (!raw?.id || !raw?.name) continue;
    const normalizedRemote = normalizeProjectRecord(raw);
    const existing = map.get(raw.id);
    if (!existing) {
      map.set(raw.id, normalizedRemote);
    } else if ('updatedAt' in raw && getEffectiveTime(normalizedRemote) > getEffectiveTime(existing)) {
      map.set(raw.id, normalizedRemote);
    }
  }
  return Array.from(map.values());
}

/**
 * LWW-Element-Set CRDT Merge for Habits.
 * Preserves completed dates as a Set Union and recalculates streaks.
 */
export function mergeHabits(
  localHabits: Habit[],
  remoteHabits: Habit[]
): { merged: Habit[]; stats: MergeStats } {
  const localMap = new Map<string, Habit>(localHabits.map((h) => [h.id, h]));
  const remoteMap = new Map<string, Habit>(remoteHabits.map((h) => [h.id, h]));
  const allIds = new Set<string>([...localMap.keys(), ...remoteMap.keys()]);

  const merged: Habit[] = [];
  let newCount = 0;
  let updatedCount = 0;

  for (const id of allIds) {
    const local = localMap.get(id);
    const remote = remoteMap.get(id);

    if (!local && remote) {
      merged.push(remote);
      if (!remote.deletedAt) {
        newCount++;
      }
    } else if (local && !remote) {
      merged.push(local);
    } else if (local && remote) {
      const localTime = getEffectiveTime(local);
      const remoteTime = getEffectiveTime(remote);
      const base = remoteTime > localTime ? remote : local;

      // Union of completed dates
      const combinedDates = Array.from(
        new Set([...(local.completedDates || []), ...(remote.completedDates || [])])
      ).sort();

      const streak = calculateStreak(combinedDates);
      const bestStreak = Math.max(local.bestStreak || 0, remote.bestStreak || 0, streak);

      const reconciled: Habit = {
        ...base,
        completedDates: combinedDates,
        bestStreak,
        updatedAt: new Date(Math.max(localTime, remoteTime)).toISOString(),
      };

      if (
        reconciled.completedDates.length !== local.completedDates.length ||
        reconciled.name !== local.name ||
        reconciled.deletedAt !== local.deletedAt
      ) {
        updatedCount++;
      }

      merged.push(reconciled);
    }
  }

  return { merged, stats: { newCount, updatedCount } };
}

/**
 * Union merge for Achievements.
 */
export function mergeAchievements(
  localAchievements: Achievement[],
  remoteAchievements: Achievement[]
): Achievement[] {
  return Array.from(new Set([...(localAchievements || []), ...(remoteAchievements || [])]));
}

/**
 * Field-level non-destructive merge for Journal Entries.
 */
export function mergeJournal(
  localEntries: Record<string, JournalEntry>,
  remoteEntries: Record<string, JournalEntry>
): { merged: Record<string, JournalEntry>; stats: MergeStats } {
  const allDates = new Set<string>([
    ...Object.keys(localEntries || {}),
    ...Object.keys(remoteEntries || {}),
  ]);

  const merged: Record<string, JournalEntry> = {};
  let newCount = 0;
  let updatedCount = 0;

  for (const date of allDates) {
    const local = localEntries[date];
    const remote = remoteEntries[date];

    if (!local && remote) {
      merged[date] = remote;
      if (!remote.deletedAt) {
        newCount++;
      }
    } else if (local && !remote) {
      merged[date] = local;
    } else if (local && remote) {
      const localTime = getEffectiveTime(local);
      const remoteTime = getEffectiveTime(remote);

      const base = remoteTime > localTime ? remote : local;
      const other = remoteTime > localTime ? local : remote;

      // Merge evening reflections non-destructively
      let eveningReflections = base.eveningReflections || '';
      if (other.eveningReflections && other.eveningReflections.trim() !== '') {
        if (!eveningReflections) {
          eveningReflections = other.eveningReflections;
        } else if (!eveningReflections.includes(other.eveningReflections.trim())) {
          eveningReflections = `${eveningReflections}\n${other.eveningReflections}`;
        }
      }

      const reconciled: JournalEntry = {
        ...base,
        morningIntentions: base.morningIntentions || other.morningIntentions || '',
        goals: base.goals || other.goals || '',
        gratitude: base.gratitude || other.gratitude || '',
        mood: base.mood || other.mood || null,
        energyLevel: base.energyLevel ?? other.energyLevel ?? null,
        sleepHours: base.sleepHours ?? other.sleepHours ?? null,
        stressLevel: base.stressLevel ?? other.stressLevel ?? null,
        eveningReflections,
        wins: base.wins || other.wins || '',
        challenges: base.challenges || other.challenges || '',
        lessonsLearned: base.lessonsLearned || other.lessonsLearned || '',
        tomorrowPriorities: base.tomorrowPriorities || other.tomorrowPriorities || '',
        updatedAt: new Date(Math.max(localTime, remoteTime)).toISOString(),
      };

      if (
        reconciled.eveningReflections !== local.eveningReflections ||
        reconciled.morningIntentions !== local.morningIntentions ||
        reconciled.updatedAt !== local.updatedAt
      ) {
        updatedCount++;
      }

      merged[date] = reconciled;
    }
  }

  return { merged, stats: { newCount, updatedCount } };
}

/**
 * Union merge for Focus session history.
 */
export function mergeFocusSessions(
  localSessions: FocusSessionRecord[],
  remoteSessions: FocusSessionRecord[]
): FocusSessionRecord[] {
  const map = new Map<string, FocusSessionRecord>();

  for (const s of localSessions || []) {
    map.set(s.id, s);
  }

  for (const s of remoteSessions || []) {
    const existing = map.get(s.id);
    if (!existing || new Date(s.timestamp).getTime() > new Date(existing.timestamp).getTime()) {
      map.set(s.id, s);
    }
  }

  return Array.from(map.values())
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 500);
}

/**
 * Union merge for daily focus hours.
 */
export function mergeDailyFocusHours(
  localHours: Record<string, number>,
  remoteHours: Record<string, number>
): Record<string, number> {
  const result: Record<string, number> = { ...(localHours || {}) };
  for (const [date, minutes] of Object.entries(remoteHours || {})) {
    result[date] = Math.max(result[date] || 0, minutes);
  }
  return result;
}

/**
 * Merge personal settings while preserving user customizations.
 */
export function mergeSettings(
  localSettings: SettingsPayload,
  remoteSettings: SettingsPayload
): SettingsPayload {
  const { profile: _localProfile, ...cleanLocalSettings } = localSettings;
  const { profile: _remoteProfile, ...cleanRemoteSettings } = remoteSettings;

  // Built-in focus space preservation
  const localSpaces = cleanLocalSettings.focusSpaces || [];
  const remoteSpaces = cleanRemoteSettings.focusSpaces || [];
  const spaceMap = new Map(localSpaces.map((s) => [s.id, s]));
  for (const s of remoteSpaces) {
    if (!spaceMap.has(s.id)) {
      spaceMap.set(s.id, s);
    }
  }

  return {
    ...cleanLocalSettings,
    ...cleanRemoteSettings,
    focusSpaces: Array.from(spaceMap.values()),
    vaultRoot: cleanLocalSettings.vaultRoot || cleanRemoteSettings.vaultRoot,
    customClientId: cleanRemoteSettings.customClientId ?? cleanLocalSettings.customClientId ?? '',
    pauseLargeAttachmentsOnMetered: cleanRemoteSettings.pauseLargeAttachmentsOnMetered ?? cleanLocalSettings.pauseLargeAttachmentsOnMetered ?? true,
    meteredAttachmentThresholdMB: cleanRemoteSettings.meteredAttachmentThresholdMB ?? cleanLocalSettings.meteredAttachmentThresholdMB ?? 25,
    minimizeToTray: cleanRemoteSettings.minimizeToTray ?? cleanLocalSettings.minimizeToTray ?? true,
    quickNoteShortcut: cleanRemoteSettings.quickNoteShortcut || cleanLocalSettings.quickNoteShortcut || 'CommandOrControl+Shift+Space',
    quickCaptureAppendInbox: cleanRemoteSettings.quickCaptureAppendInbox ?? cleanLocalSettings.quickCaptureAppendInbox ?? false,
  };
}
