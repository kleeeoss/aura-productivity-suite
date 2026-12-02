import { differenceInCalendarDays, parseISO, startOfDay } from 'date-fns';

/**
 * Calculates the current daily streak for a habit.
 * Streak is active if the habit was completed today or yesterday.
 * Consecutive completions must differ by exactly 1 calendar day.
 */
export const calculateStreak = (
  completedDates: string[],
  referenceDate: Date = new Date()
): number => {
  if (!completedDates || completedDates.length === 0) return 0;

  // Deduplicate and filter valid date strings
  const uniqueDates = Array.from(new Set(completedDates.filter(Boolean)));
  if (uniqueDates.length === 0) return 0;

  // Sort descending (latest date first)
  const sortedDates = uniqueDates.sort((a, b) => {
    return parseISO(b).getTime() - parseISO(a).getTime();
  });

  const refDay = startOfDay(referenceDate);
  const latestCompletedDay = startOfDay(parseISO(sortedDates[0]));

  const diffToLatest = differenceInCalendarDays(refDay, latestCompletedDay);

  // If the last completion was more than 1 calendar day ago, streak is broken
  if (diffToLatest > 1) {
    return 0;
  }

  let streak = 1;

  for (let i = 1; i < sortedDates.length; i++) {
    const current = startOfDay(parseISO(sortedDates[i]));
    const previous = startOfDay(parseISO(sortedDates[i - 1]));

    const dayDiff = differenceInCalendarDays(previous, current);

    if (dayDiff === 1) {
      streak++;
    } else {
      break;
    }
  }

  return streak;
};

export interface ProductivityScoreParams {
  todayCompletedTasksCount: number;
  todayPomodorosCount: number;
  todayCompletedHabitsCount: number;
  hasJournalToday: boolean;
}

/**
 * Computes a standardized daily productivity score (0 - 100).
 * Only activities completed TODAY contribute to the score.
 */
export const calculateProductivityScore = ({
  todayCompletedTasksCount,
  todayPomodorosCount,
  todayCompletedHabitsCount,
  hasJournalToday,
}: ProductivityScoreParams): number => {
  const taskPoints = Math.max(0, todayCompletedTasksCount) * 5;
  const pomodoroPoints = Math.max(0, todayPomodorosCount) * 10;
  const habitPoints = Math.max(0, todayCompletedHabitsCount) * 10;
  const journalPoints = hasJournalToday ? 15 : 0;

  const rawScore = taskPoints + pomodoroPoints + habitPoints + journalPoints;
  return Math.min(100, Math.max(0, Math.round(rawScore)));
};

export interface BackupValidationResult {
  valid: boolean;
  error?: string;
  sanitizedData?: Record<string, string>;
}

const ALLOWED_STORAGE_KEYS = new Set([
  'app-storage-v2',
  'task-storage',
  'project-storage',
  'habit-storage',
  'note-storage',
  'journal-storage-v2',
  'focus-storage-v2',
  'activity-storage',
  'settings-storage',
  // legacy backward compatibility keys that we can migrate
  'focus-storage',
  'journal-storage',
]);

const TRANSIENT_FIELDS_BY_KEY: Record<string, readonly string[]> = {
  'app-storage-v2': ['_hasHydrated', 'isFocusModeActive'],
  'focus-storage-v2': ['_hasHydrated', 'isActive', 'completionPrompt'],
  'settings-storage': ['_hasHydrated'],
  'task-storage': ['_hasHydrated'],
  'project-storage': ['_hasHydrated'],
  'habit-storage': ['_hasHydrated'],
  'journal-storage-v2': ['_hasHydrated'],
  'activity-storage': ['_hasHydrated'],
};

const V1_TO_V2_KEY_MAP: Record<string, string> = {
  'focus-storage': 'focus-storage-v2',
  'journal-storage': 'journal-storage-v2',
};

const STRUCTURED_STORE_KEYS = new Set([
  'app-storage-v2',
  'task-storage',
  'project-storage',
  'habit-storage',
  'journal-storage-v2',
  'focus-storage-v2',
  'activity-storage',
  'settings-storage',
]);

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function stripTransientFields(
  obj: Record<string, unknown>,
  fieldsToStrip: readonly string[]
): { cleaned: Record<string, unknown>; modified: boolean } {
  let modified = false;
  const cleaned: Record<string, unknown> = { ...obj };
  for (const field of fieldsToStrip) {
    if (field in cleaned) {
      delete cleaned[field];
      modified = true;
    }
  }
  if (
    cleaned.state &&
    typeof cleaned.state === 'object' &&
    !Array.isArray(cleaned.state)
  ) {
    const innerCopy: Record<string, unknown> = { ...(cleaned.state as Record<string, unknown>) };
    let innerModified = false;
    for (const field of fieldsToStrip) {
      if (field in innerCopy) {
        delete innerCopy[field];
        innerModified = true;
      }
    }
    if (innerModified) {
      cleaned.state = innerCopy;
      modified = true;
    }
  }
  return { cleaned, modified };
}

/**
 * Validates and sanitizes a JSON backup prior to writing to storage.
 */
export const validateBackupData = (rawInput: unknown): BackupValidationResult => {
  if (!isPlainObject(rawInput)) {
    return { valid: false, error: 'Backup data must be a valid JSON object.' };
  }

  const rawObj = rawInput;
  const keys = Object.keys(rawObj);

  if (keys.length === 0) {
    return { valid: false, error: 'Backup file contains no data.' };
  }

  const sanitized: Record<string, string> = {};
  let validKeyCount = 0;

  for (const [key, value] of Object.entries(rawObj)) {
    if (!ALLOWED_STORAGE_KEYS.has(key)) {
      continue; // Skip unrecognized keys safely
    }

    // Value should be a JSON string or a plain object that can be serialized
    let parsedVal: unknown;
    let stringVal: string;
    if (typeof value === 'string') {
      try {
        parsedVal = JSON.parse(value); // ensure it's valid JSON
        stringVal = value;
      } catch {
        return { valid: false, error: `Invalid JSON content in key: ${key}` };
      }
    } else if (isPlainObject(value)) {
      parsedVal = value;
      stringVal = JSON.stringify(value);
    } else {
      return { valid: false, error: `Unexpected data type in key: ${key}` };
    }

    if (!isPlainObject(parsedVal)) {
      return { valid: false, error: `Unexpected data type in key: ${key}` };
    }

    // Map legacy keys to v2
    const targetKey = V1_TO_V2_KEY_MAP[key] ?? key;
    const isLegacyV1Key = key in V1_TO_V2_KEY_MAP;

    if ((STRUCTURED_STORE_KEYS.has(targetKey) || targetKey === 'note-storage') && 'state' in parsedVal) {
      if (!isPlainObject(parsedVal.state)) {
        return { valid: false, error: `Invalid state object in key: ${key}` };
      }
    }

    if (targetKey === 'app-storage-v2') {
      const stateObj = isPlainObject(parsedVal.state) ? parsedVal.state : parsedVal;
      if ('userName' in stateObj && stateObj.userName !== undefined && typeof stateObj.userName !== 'string') {
        return { valid: false, error: 'Invalid userName in app-storage-v2' };
      }
      if (
        'avatar' in stateObj &&
        stateObj.avatar !== undefined &&
        stateObj.avatar !== null &&
        typeof stateObj.avatar !== 'string'
      ) {
        return { valid: false, error: 'Invalid avatar in app-storage-v2' };
      }
    }

    // Deterministic v2 precedence: never let a v1 key overwrite a canonical v2 key in the same backup
    if (isLegacyV1Key && targetKey in rawObj) {
      continue;
    }

    const transientFields = TRANSIENT_FIELDS_BY_KEY[targetKey];
    if ((isLegacyV1Key || STRUCTURED_STORE_KEYS.has(targetKey)) && !('state' in parsedVal)) {
      const { cleaned } = transientFields
        ? stripTransientFields(parsedVal, transientFields)
        : { cleaned: parsedVal };
      stringVal = JSON.stringify({ state: cleaned, version: 0 });
    } else if (transientFields) {
      const { cleaned, modified } = stripTransientFields(parsedVal, transientFields);
      if (modified) {
        stringVal = JSON.stringify(cleaned);
      }
    }

    sanitized[targetKey] = stringVal;
    validKeyCount++;
  }

  if (validKeyCount === 0) {
    return { valid: false, error: 'Backup does not contain any recognized AURA data stores.' };
  }

  return { valid: true, sanitizedData: sanitized };
};
