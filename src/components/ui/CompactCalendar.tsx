import React, { useMemo, useState } from 'react';
import {
  addDays,
  addMonths,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface CompactCalendarProps {
  value: Date;
  onChange?: (date: Date) => void;
  highlightedDates?: string[];
  highlightColor?: string;
  className?: string;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export const CompactCalendar: React.FC<CompactCalendarProps> = ({
  value,
  onChange,
  highlightedDates = [],
  highlightColor = 'var(--accent-primary)',
  className = '',
}) => {
  const [viewMonth, setViewMonth] = useState<Date>(() => startOfMonth(value));
  const today = useMemo(() => new Date(), []);
  const highlightSet = useMemo(() => new Set(highlightedDates), [highlightedDates]);

  const days = useMemo(() => {
    const monthStart = startOfMonth(viewMonth);
    const monthEnd = endOfMonth(monthStart);
    const gridStart = startOfWeek(monthStart, { weekStartsOn: 0 });
    const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 0 });

    const list: Date[] = [];
    let cursor = gridStart;
    while (cursor <= gridEnd) {
      list.push(cursor);
      cursor = addDays(cursor, 1);
    }
    return list;
  }, [viewMonth]);

  return (
    <div className={`aura-calendar ${className}`}>
      <div className="aura-calendar-header">
        <button
          type="button"
          className="aura-calendar-nav-btn"
          aria-label="Previous month"
          onClick={() => setViewMonth((m) => subMonths(m, 1))}
        >
          <ChevronLeft size={16} strokeWidth={1.75} />
        </button>
        <span className="aura-calendar-title tabular-nums">
          {format(viewMonth, 'MMMM yyyy')}
        </span>
        <button
          type="button"
          className="aura-calendar-nav-btn"
          aria-label="Next month"
          onClick={() => setViewMonth((m) => addMonths(m, 1))}
        >
          <ChevronRight size={16} strokeWidth={1.75} />
        </button>
      </div>

      <div className="aura-calendar-weekdays" aria-hidden="true">
        {WEEKDAYS.map((day) => (
          <span key={day} className="aura-calendar-weekday">
            {day}
          </span>
        ))}
      </div>

      <div className="aura-calendar-grid" role="grid" aria-label={format(viewMonth, 'MMMM yyyy')}>
        {days.map((day) => {
          const iso = format(day, 'yyyy-MM-dd');
          const inMonth = isSameMonth(day, viewMonth);
          const isSelected = isSameDay(day, value);
          const isToday = isSameDay(day, today);
          const isHighlighted = highlightSet.has(iso);

          return (
            <button
              key={iso}
              type="button"
              onClick={() => onChange?.(day)}
              aria-label={format(day, 'MMMM d, yyyy')}
              aria-pressed={isSelected}
              className={`aura-calendar-day tabular-nums ${!inMonth ? 'is-outside' : ''} ${
                isSelected ? 'is-selected' : ''
              } ${isToday ? 'is-today' : ''} ${isHighlighted ? 'is-highlighted' : ''}`}
              style={
                isHighlighted && !isSelected
                  ? ({ '--calendar-highlight': highlightColor } as React.CSSProperties)
                  : undefined
              }
            >
              {format(day, 'd')}
            </button>
          );
        })}
      </div>
    </div>
  );
};
