import { addDays, addMonths, addWeeks, format, startOfDay } from 'date-fns';
import type { Priority } from '../store/useTaskStore';

export type RecurrenceFrequency = 'daily' | 'weekdays' | 'weekly' | 'biweekly' | 'monthly';

export interface TaskRecurrence {
  frequency: RecurrenceFrequency;
  interval?: number;
  dayOfWeek?: number;
}

export interface ParsedToken {
  kind: 'date' | 'time' | 'priority' | 'tag' | 'project' | 'recurrence';
  raw: string;
  label: string;
}

export interface ParsedTaskResult {
  cleanTitle: string;
  dueDate: string | null;
  dueTime: string | null;
  priority: Priority | null;
  tags: string[];
  projectSlug: string | null;
  recurrence: TaskRecurrence | null;
  matchedTokens: ParsedToken[];
}

const WEEKDAY_MAP: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

function toIsoDate(d: Date): string {
  return format(startOfDay(d), 'yyyy-MM-dd');
}

function nextDayOfWeek(base: Date, targetDow: number): Date {
  const start = startOfDay(base);
  const current = start.getDay();
  let delta = (targetDow - current + 7) % 7;
  if (delta === 0) delta = 7;
  return addDays(start, delta);
}

function parseClockTime(rawHours: string, rawMinutes?: string, meridiem?: string): string | null {
  let hours = parseInt(rawHours, 10);
  const minutes = rawMinutes ? parseInt(rawMinutes, 10) : 0;
  if (Number.isNaN(hours) || Number.isNaN(minutes) || minutes < 0 || minutes > 59) return null;

  if (meridiem) {
    const m = meridiem.toLowerCase();
    if (hours < 1 || hours > 12) return null;
    if (m === 'pm' && hours < 12) hours += 12;
    if (m === 'am' && hours === 12) hours = 0;
  } else if (hours < 0 || hours > 23) {
    return null;
  }

  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/**
 * Deterministic natural-language parser for task quick-add inputs.
 * Extracts dates, times, priorities, #tags, @project slugs, and recurrence rules.
 */
export function parseNaturalTaskInput(
  rawInput: string,
  referenceDate: Date = new Date(),
  enableParsing = true
): ParsedTaskResult {
  const trimmed = rawInput.trim();
  if (!enableParsing || !trimmed) {
    return {
      cleanTitle: trimmed,
      dueDate: null,
      dueTime: null,
      priority: null,
      tags: [],
      projectSlug: null,
      recurrence: null,
      matchedTokens: [],
    };
  }

  let working = ` ${rawInput} `;
  let dueDate: string | null = null;
  let dueTime: string | null = null;
  let priority: Priority | null = null;
  let projectSlug: string | null = null;
  let recurrence: TaskRecurrence | null = null;
  const tags: string[] = [];
  const matchedTokens: ParsedToken[] = [];

  const stripMatch = (regex: RegExp, onMatch: (m: RegExpExecArray) => void) => {
    let safety = 0;
    while (safety++ < 12) {
      const m = regex.exec(working);
      if (!m) break;
      onMatch(m);
      working = `${working.slice(0, m.index)} ${working.slice(m.index + m[0].length)}`;
      regex.lastIndex = 0;
    }
  };

  // 1. Recurrence expressions (check multi-word phrases before standalone keywords)
  stripMatch(/(?:^|\s)(every\s+(\d+)\s+weeks?)(?=\s|$)/i, (m) => {
    const interval = Math.max(1, parseInt(m[2], 10) || 2);
    recurrence = { frequency: interval === 2 ? 'biweekly' : 'weekly', interval };
    matchedTokens.push({ kind: 'recurrence', raw: m[1], label: `Every ${interval}w` });
  });

  stripMatch(/(?:^|\s)(every\s+(\d+)\s+days?)(?=\s|$)/i, (m) => {
    const interval = Math.max(1, parseInt(m[2], 10) || 1);
    recurrence = { frequency: 'daily', interval };
    matchedTokens.push({ kind: 'recurrence', raw: m[1], label: `Every ${interval}d` });
  });

  stripMatch(
    /(?:^|\s)(every\s+(sun|sunday|mon|monday|tue|tues|tuesday|wed|wednesday|thu|thur|thurs|thursday|fri|friday|sat|saturday))(?=\s|$)/i,
    (m) => {
      const dow = WEEKDAY_MAP[m[2].toLowerCase()];
      if (dow !== undefined) {
        recurrence = { frequency: 'weekly', interval: 1, dayOfWeek: dow };
        matchedTokens.push({ kind: 'recurrence', raw: m[1], label: `Every ${WEEKDAY_NAMES[dow]}` });
      }
    }
  );

  stripMatch(/(?:^|\s)(every\s+weekdays?)(?=\s|$)/i, (m) => {
    recurrence = { frequency: 'weekdays', interval: 1 };
    matchedTokens.push({ kind: 'recurrence', raw: m[1], label: 'Weekdays' });
  });

  stripMatch(/(?:^|\s)(every\s+day)(?=\s|$)/i, (m) => {
    recurrence = { frequency: 'daily', interval: 1 };
    matchedTokens.push({ kind: 'recurrence', raw: m[1], label: 'Daily' });
  });

  stripMatch(/(?:^|\s)(every\s+week)(?=\s|$)/i, (m) => {
    recurrence = { frequency: 'weekly', interval: 1 };
    matchedTokens.push({ kind: 'recurrence', raw: m[1], label: 'Weekly' });
  });

  stripMatch(/(?:^|\s)(every\s+month)(?=\s|$)/i, (m) => {
    recurrence = { frequency: 'monthly', interval: 1 };
    matchedTokens.push({ kind: 'recurrence', raw: m[1], label: 'Monthly' });
  });

  if (!recurrence) {
    stripMatch(/(?:^|\s)(weekdays|daily|weekly|monthly)(?=\s|$)/i, (m) => {
      const token = m[1].toLowerCase();
      if (token === 'weekdays') {
        recurrence = { frequency: 'weekdays', interval: 1 };
        matchedTokens.push({ kind: 'recurrence', raw: m[1], label: 'Weekdays' });
      } else if (token === 'daily') {
        recurrence = { frequency: 'daily', interval: 1 };
        matchedTokens.push({ kind: 'recurrence', raw: m[1], label: 'Daily' });
      } else if (token === 'weekly') {
        recurrence = { frequency: 'weekly', interval: 1 };
        matchedTokens.push({ kind: 'recurrence', raw: m[1], label: 'Weekly' });
      } else if (token === 'monthly') {
        recurrence = { frequency: 'monthly', interval: 1 };
        matchedTokens.push({ kind: 'recurrence', raw: m[1], label: 'Monthly' });
      }
    });
  }

  // 2. Date phrases
  stripMatch(/(?:^|\s)(in\s+(\d+)\s+days?)(?=\s|$)/i, (m) => {
    const offset = parseInt(m[2], 10);
    if (!Number.isNaN(offset)) {
      dueDate = toIsoDate(addDays(referenceDate, offset));
      matchedTokens.push({ kind: 'date', raw: m[1], label: dueDate });
    }
  });

  stripMatch(
    /(?:^|\s)(next\s+(sun|sunday|mon|monday|tue|tues|tuesday|wed|wednesday|thu|thur|thurs|thursday|fri|friday|sat|saturday))(?=\s|$)/i,
    (m) => {
      const dow = WEEKDAY_MAP[m[2].toLowerCase()];
      if (dow !== undefined) {
        dueDate = toIsoDate(nextDayOfWeek(referenceDate, dow));
        matchedTokens.push({ kind: 'date', raw: m[1], label: dueDate });
      }
    }
  );

  stripMatch(/(?:^|\s)(today|tomorrow)(?=\s|$)/i, (m) => {
    const word = m[1].toLowerCase();
    dueDate = toIsoDate(word === 'tomorrow' ? addDays(referenceDate, 1) : referenceDate);
    matchedTokens.push({ kind: 'date', raw: m[1], label: word === 'tomorrow' ? 'Tomorrow' : 'Today' });
  });

  stripMatch(
    /(?:^|\s)((jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\s+(\d{1,2}))(?=\s|$)/i,
    (m) => {
      const monthIdx = MONTH_MAP[m[2].toLowerCase()];
      const dayNum = parseInt(m[3], 10);
      if (monthIdx !== undefined && dayNum >= 1 && dayNum <= 31) {
        let candidate = new Date(referenceDate.getFullYear(), monthIdx, dayNum);
        if (candidate < addDays(startOfDay(referenceDate), -1)) {
          candidate = new Date(referenceDate.getFullYear() + 1, monthIdx, dayNum);
        }
        dueDate = toIsoDate(candidate);
        matchedTokens.push({ kind: 'date', raw: m[1], label: dueDate });
      }
    }
  );

  // 3. Clock times (`6pm`, `6:30pm`, `18:00`)
  stripMatch(/(?:^|\s)((\d{1,2})(?::(\d{2}))?\s*(am|pm))(?=\s|$)/i, (m) => {
    const parsed = parseClockTime(m[2], m[3], m[4]);
    if (parsed) {
      dueTime = parsed;
      matchedTokens.push({ kind: 'time', raw: m[1], label: parsed });
    }
  });

  stripMatch(/(?:^|\s)(([01]?\d|2[0-3]):([0-5]\d))(?=\s|$)/i, (m) => {
    const parsed = parseClockTime(m[2], m[3]);
    if (parsed) {
      dueTime = parsed;
      matchedTokens.push({ kind: 'time', raw: m[1], label: parsed });
    }
  });

  // 4. Priority (`!high`, `!med`, `!medium`, `!low`, `p1`, `p2`, `p3`)
  stripMatch(/(?:^|\s)(!high|!med|!medium|!low|p1|p2|p3)(?=\s|$)/i, (m) => {
    const tok = m[1].toLowerCase();
    if (tok === '!high' || tok === 'p1') priority = 'high';
    else if (tok === '!med' || tok === '!medium' || tok === 'p2') priority = 'medium';
    else priority = 'low';
    matchedTokens.push({ kind: 'priority', raw: m[1], label: priority.toUpperCase() });
  });

  // 5. Project `@project-slug`
  stripMatch(/(?:^|\s)(@([a-zA-Z0-9_-]+))(?=\s|$)/g, (m) => {
    projectSlug = m[2];
    matchedTokens.push({ kind: 'project', raw: m[1], label: `@${m[2]}` });
  });

  // 6. Tags `#tag`
  stripMatch(/(?:^|\s)(#([a-zA-Z0-9_-]+))(?=\s|$)/g, (m) => {
    const tag = m[2].toLowerCase();
    if (!tags.includes(tag)) {
      tags.push(tag);
      matchedTokens.push({ kind: 'tag', raw: m[1], label: `#${tag}` });
    }
  });

  const cleanTitle = working.replace(/\s+/g, ' ').trim();
  return {
    cleanTitle: cleanTitle || trimmed,
    dueDate,
    dueTime,
    priority,
    tags,
    projectSlug,
    recurrence,
    matchedTokens,
  };
}

export interface ResolvedNaturalTask {
  title: string;
  dueDate: string | null;
  priority: 'low' | 'medium' | 'high';
  projectId: string | null;
  projectName: string | null;
  tags: string[];
  recurrence: TaskRecurrence | null;
  matchedTokens: ParsedToken[];
}

export function resolveNaturalTaskFields(
  rawInput: string,
  projects: Array<{ id: string; name: string }> = [],
  referenceDate: Date = new Date()
): ResolvedNaturalTask {
  const parsed = parseNaturalTaskInput(rawInput, referenceDate);
  let matchedProject: { id: string; name: string } | undefined;
  if (parsed.projectSlug) {
    const targetSlug = parsed.projectSlug.toLowerCase();
    matchedProject = projects.find((p) => {
      const pName = p.name.trim().toLowerCase();
      const pSlug = pName.replace(/\s+/g, '-');
      return pName === targetSlug || pSlug === targetSlug || p.id.toLowerCase() === targetSlug;
    });
  }
  return {
    title: parsed.cleanTitle || rawInput.trim(),
    dueDate: parsed.dueDate,
    priority: parsed.priority ?? 'medium',
    projectId: matchedProject?.id ?? null,
    projectName: matchedProject?.name ?? parsed.projectSlug,
    tags: parsed.tags,
    recurrence: parsed.recurrence,
    matchedTokens: parsed.matchedTokens,
  };
}

/**
 * Formats a concise human label for a TaskRecurrence definition.
 */
export function formatRecurrenceLabel(recurrence?: TaskRecurrence | null): string {
  if (!recurrence) return '';
  switch (recurrence.frequency) {
    case 'daily':
      return recurrence.interval && recurrence.interval > 1 ? `Every ${recurrence.interval}d` : 'Daily';
    case 'weekdays':
      return 'Weekdays';
    case 'weekly':
      if (recurrence.dayOfWeek !== undefined) {
        return `Every ${WEEKDAY_NAMES[recurrence.dayOfWeek] || 'Week'}`;
      }
      return recurrence.interval && recurrence.interval > 1 ? `Every ${recurrence.interval}w` : 'Weekly';
    case 'biweekly':
      return 'Every 2w';
    case 'monthly':
      return 'Monthly';
    default:
      return 'Recurring';
  }
}

/**
 * Computes the next scheduled YYYY-MM-DD occurrence date when a recurring task completes.
 */
export function computeNextRecurrenceDate(
  currentDueDate: string | null | undefined,
  recurrence: TaskRecurrence,
  fallbackDate: Date = new Date()
): string {
  const baseDate = currentDueDate
    ? new Date(`${currentDueDate.slice(0, 10)}T12:00:00`)
    : startOfDay(fallbackDate);
  const safeBase = Number.isNaN(baseDate.getTime()) ? startOfDay(fallbackDate) : baseDate;

  switch (recurrence.frequency) {
    case 'daily':
      return toIsoDate(addDays(safeBase, Math.max(1, recurrence.interval || 1)));
    case 'weekdays': {
      let next = addDays(safeBase, 1);
      while (next.getDay() === 0 || next.getDay() === 6) {
        next = addDays(next, 1);
      }
      return toIsoDate(next);
    }
    case 'weekly':
      return toIsoDate(addWeeks(safeBase, Math.max(1, recurrence.interval || 1)));
    case 'biweekly':
      return toIsoDate(addWeeks(safeBase, Math.max(2, recurrence.interval || 2)));
    case 'monthly':
      return toIsoDate(addMonths(safeBase, Math.max(1, recurrence.interval || 1)));
    default:
      return toIsoDate(addDays(safeBase, 1));
  }
}
