import { describe, it, expect } from 'vitest';
import {
  parseNaturalTaskInput,
  computeNextRecurrenceDate,
} from '../utils/taskParser';

describe('P6 Natural-Language Task Parser & Recurrence Date Engine', () => {
  const refDate = new Date(2026, 10, 27, 10, 0, 0); // Friday, Nov 27, 2026 (local)

  it('parses today, tomorrow, relative days, weekday, explicit month day, and clock time cleanly', () => {
    const t1 = parseNaturalTaskInput('Ship release build today 6pm !high #release @aura-v2', refDate);
    expect(t1.cleanTitle).toBe('Ship release build');
    expect(t1.dueDate).toBe('2026-11-27');
    expect(t1.dueTime).toBe('18:00');
    expect(t1.priority).toBe('high');
    expect(t1.tags).toEqual(['release']);
    expect(t1.projectSlug).toBe('aura-v2');
    expect(t1.matchedTokens.length).toBeGreaterThanOrEqual(4);

    const t2 = parseNaturalTaskInput('Review metrics tomorrow 09:30 p2 #analytics', refDate);
    expect(t2.cleanTitle).toBe('Review metrics');
    expect(t2.dueDate).toBe('2026-11-28');
    expect(t2.dueTime).toBe('09:30');
    expect(t2.priority).toBe('medium');
    expect(t2.tags).toEqual(['analytics']);

    const t3 = parseNaturalTaskInput('Audit database in 3 days !low', refDate);
    expect(t3.cleanTitle).toBe('Audit database');
    expect(t3.dueDate).toBe('2026-11-30');
    expect(t3.priority).toBe('low');

    const t4 = parseNaturalTaskInput('Team sync next monday p1', refDate);
    expect(t4.cleanTitle).toBe('Team sync');
    expect(t4.dueDate).toBe('2026-11-30');
    expect(t4.priority).toBe('high');

    const t5 = parseNaturalTaskInput('Tax filing Dec 15 #finance #urgent', refDate);
    expect(t5.cleanTitle).toBe('Tax filing');
    expect(t5.dueDate).toBe('2026-12-15');
    expect(t5.tags).toEqual(['finance', 'urgent']);
  });

  it('parses recurrence expressions without leaving dangling tokens in title', () => {
    const daily = parseNaturalTaskInput('Morning triage daily !med', refDate);
    expect(daily.cleanTitle).toBe('Morning triage');
    expect(daily.recurrence).toEqual({ frequency: 'daily', interval: 1 });
    expect(daily.priority).toBe('medium');

    const weekday = parseNaturalTaskInput('Standup every weekday 10:00 #work', refDate);
    expect(weekday.cleanTitle).toBe('Standup');
    expect(weekday.dueTime).toBe('10:00');
    expect(weekday.recurrence).toEqual({ frequency: 'weekdays', interval: 1 });

    const mon = parseNaturalTaskInput('Weekly planning every monday', refDate);
    expect(mon.cleanTitle).toBe('Weekly planning');
    expect(mon.recurrence).toEqual({ frequency: 'weekly', interval: 1, dayOfWeek: 1 });

    const biweekly = parseNaturalTaskInput('Sprint retro every 2 weeks', refDate);
    expect(biweekly.cleanTitle).toBe('Sprint retro');
    expect(biweekly.recurrence).toEqual({ frequency: 'biweekly', interval: 2 });

    const monthly = parseNaturalTaskInput('Pay server bill monthly !high', refDate);
    expect(monthly.cleanTitle).toBe('Pay server bill');
    expect(monthly.recurrence).toEqual({ frequency: 'monthly', interval: 1 });
  });

  it('supports disabling NLP parsing for literal titles', () => {
    const literal = parseNaturalTaskInput('Fix tomorrow bug #123 !high', refDate, false);
    expect(literal.cleanTitle).toBe('Fix tomorrow bug #123 !high');
    expect(literal.dueDate).toBeNull();
    expect(literal.tags).toEqual([]);
    expect(literal.matchedTokens).toEqual([]);
  });

  it('advances recurrence dates accurately across weekends and month boundaries', () => {
    // Daily
    expect(computeNextRecurrenceDate('2026-11-27', { frequency: 'daily', interval: 1 })).toBe('2026-11-28');
    // Weekdays: Friday Nov 27 -> Monday Nov 30
    expect(computeNextRecurrenceDate('2026-11-27', { frequency: 'weekdays', interval: 1 })).toBe('2026-11-30');
    // Biweekly
    expect(computeNextRecurrenceDate('2026-11-27', { frequency: 'biweekly', interval: 2 })).toBe('2026-12-11');
    // Monthly
    expect(computeNextRecurrenceDate('2026-11-30', { frequency: 'monthly', interval: 1 })).toBe('2026-12-30');
  });
});
