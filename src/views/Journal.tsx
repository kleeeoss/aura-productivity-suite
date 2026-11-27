import { useState, useEffect, useRef, useCallback } from 'react';
import { useJournalStore } from '../store/useJournalStore';
import type { JournalEntry } from '../store/useJournalStore';
import { GlassPanel } from '../components/GlassPanel';
import { SegmentedControl } from '../components/ui';
import {
  Sunrise,
  Sunset,
  ChevronLeft,
  ChevronRight,
  Smile,
  Frown,
  Meh,
  Heart,
  Coffee,
  Target,
  Zap,
  Moon,
  Trophy,
  AlertTriangle,
  Lightbulb,
  ListTodo,
  Minus,
  Plus,
} from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import { toLocalDateString } from '../utils/date';

const RATING_OPTIONS = [
  { value: '1', label: '1' },
  { value: '2', label: '2' },
  { value: '3', label: '3' },
  { value: '4', label: '4' },
  { value: '5', label: '5' },
];

interface AutoGrowTextareaProps {
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
}

const AutoGrowTextarea: React.FC<AutoGrowTextareaProps> = ({ value, placeholder, onChange }) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const syncHeight = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(88, el.scrollHeight)}px`;
  }, []);

  useEffect(() => {
    syncHeight();
  }, [value, syncHeight]);

  return (
    <textarea
      ref={textareaRef}
      className="glass-input"
      value={value}
      onChange={(e) => {
        onChange(e.target.value);
        syncHeight();
      }}
      placeholder={placeholder}
      style={{
        minHeight: '88px',
        resize: 'none',
        overflow: 'hidden',
        transition: 'height 120ms ease',
      }}
    />
  );
};

const Journal = () => {
  const [currentDate, setCurrentDate] = useState(new Date());
  const dateString = toLocalDateString(currentDate);
  const { toast } = useToast();

  const { getEntryForDate, saveEntry } = useJournalStore();
  const [entry, setEntry] = useState<JournalEntry>({
    id: crypto.randomUUID(),
    date: dateString,
    morningIntentions: '',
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
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  useEffect(() => {
    const existing = getEntryForDate(dateString);
    if (existing) {
      setEntry(existing);
    } else {
      setEntry({
        id: crypto.randomUUID(),
        date: dateString,
        morningIntentions: '',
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
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }
  }, [dateString, getEntryForDate]);

  const handleSave = (updated: Partial<JournalEntry>) => {
    const newEntry = { ...entry, ...updated };
    setEntry(newEntry);
    saveEntry(newEntry);
  };

  const navigateDate = (days: number) => {
    const nextDate = new Date(currentDate);
    nextDate.setDate(nextDate.getDate() + days);
    setCurrentDate(nextDate);
  };

  const moods = [
    { value: 'great', icon: <Heart size={15} />, color: '#10b981', label: 'Great' },
    { value: 'good', icon: <Smile size={15} />, color: '#3b82f6', label: 'Good' },
    { value: 'okay', icon: <Coffee size={15} />, color: '#f59e0b', label: 'Okay' },
    { value: 'bad', icon: <Meh size={15} />, color: '#f97316', label: 'Bad' },
    { value: 'terrible', icon: <Frown size={15} />, color: '#ef4444', label: 'Terrible' },
  ] as const;

  const isToday = toLocalDateString() === dateString;
  const currentSleep = entry.sleepHours ?? 7;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '18px',
        height: '100%',
        overflowY: 'auto',
        width: '100%',
        maxWidth: '1000px',
        marginInline: 'auto',
        paddingBottom: '28px',
      }}
    >
      {/* Editorial Header + Date Stepper + Inline Mood Strip */}
      <header
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
          paddingBottom: '14px',
          borderBottom: '1px solid var(--border-color, var(--glass-border))',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h1 style={{ fontSize: '1.5rem', margin: 0, fontWeight: 600 }}>Daily Journal</h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', margin: '2px 0 0' }}>
              Set morning intentions, record check-in metrics, and reflect cleanly.
            </p>
          </div>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '4px 6px',
              background: 'var(--surface-2, var(--glass-bg))',
              borderRadius: 'var(--shape-radius-sm, 7px)',
              border: '1px solid var(--border-color, var(--glass-border))',
            }}
          >
            <button
              type="button"
              className="glass-button"
              style={{ padding: '4px', minBlockSize: '30px', border: 'none', background: 'transparent' }}
              onClick={() => navigateDate(-1)}
              aria-label="Previous day"
            >
              <ChevronLeft size={16} />
            </button>
            <div style={{ textAlign: 'center', minWidth: '140px' }}>
              <div style={{ fontSize: '0.88rem', fontWeight: 600 }}>
                {currentDate.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
              </div>
              {isToday && (
                <div style={{ fontSize: '0.68rem', color: 'var(--accent-primary)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Today
                </div>
              )}
            </div>
            <button
              type="button"
              className="glass-button"
              style={{ padding: '4px', minBlockSize: '30px', border: 'none', background: 'transparent' }}
              onClick={() => navigateDate(1)}
              disabled={isToday}
              aria-label="Next day"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        {/* Inline Mood Pills */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginRight: '4px' }}>
            Mood:
          </span>
          {moods.map((m) => {
            const isSelected = entry.mood === m.value;
            return (
              <button
                key={m.value}
                type="button"
                onClick={() => {
                  handleSave({ mood: m.value });
                  toast(`Mood set to ${m.label}`, 'success');
                }}
                style={{
                  background: isSelected ? `${m.color}22` : 'var(--surface-2, transparent)',
                  border: `1px solid ${isSelected ? m.color : 'var(--border-color, var(--glass-border))'}`,
                  color: isSelected ? m.color : 'var(--text-secondary)',
                  padding: '5px 11px',
                  borderRadius: '999px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '0.8rem',
                  fontWeight: isSelected ? 600 : 500,
                  cursor: 'pointer',
                  transition: 'all 140ms ease',
                }}
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Check-In Telemetry Strip */}
      <GlassPanel
        style={{
          padding: '14px 18px',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '16px',
          alignItems: 'center',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px', color: 'var(--text-secondary)', fontSize: '0.78rem', fontWeight: 600 }}>
            <Moon size={14} /> Sleep Hours
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              className="glass-button"
              style={{ padding: '4px 8px', minBlockSize: '32px' }}
              onClick={() => handleSave({ sleepHours: Math.max(0, currentSleep - 1) })}
              aria-label="Decrease sleep hours"
            >
              <Minus size={14} />
            </button>
            <span className="tabular-nums" style={{ minWidth: '48px', textAlign: 'center', fontWeight: 600, fontSize: '0.95rem' }}>
              {entry.sleepHours ?? '—'} h
            </span>
            <button
              type="button"
              className="glass-button"
              style={{ padding: '4px 8px', minBlockSize: '32px' }}
              onClick={() => handleSave({ sleepHours: Math.min(24, currentSleep + 1) })}
              aria-label="Increase sleep hours"
            >
              <Plus size={14} />
            </button>
          </div>
        </div>

        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px', color: 'var(--text-secondary)', fontSize: '0.78rem', fontWeight: 600 }}>
            <Zap size={14} /> Energy Level
          </div>
          <SegmentedControl
            ariaLabel="Energy Level"
            value={entry.energyLevel ? String(entry.energyLevel) : ''}
            onChange={(val) => handleSave({ energyLevel: Number(val) })}
            options={RATING_OPTIONS}
          />
        </div>

        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px', color: 'var(--text-secondary)', fontSize: '0.78rem', fontWeight: 600 }}>
            <AlertTriangle size={14} /> Stress Level
          </div>
          <SegmentedControl
            ariaLabel="Stress Level"
            value={entry.stressLevel ? String(entry.stressLevel) : ''}
            onChange={(val) => handleSave({ stressLevel: Number(val) })}
            options={RATING_OPTIONS}
          />
        </div>
      </GlassPanel>

      {/* Calm Two-Column Writing Canvas */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: '16px' }}>
        <GlassPanel style={{ display: 'flex', flexDirection: 'column', gap: '14px', padding: '18px' }}>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0, fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)' }}>
            <Sunrise size={17} style={{ color: 'var(--accent-primary)' }} /> Morning Prep
          </h2>

          <div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px', color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
              <Target size={14} /> Today's Goals
            </label>
            <AutoGrowTextarea
              value={entry.goals}
              onChange={(goals) => handleSave({ goals })}
              placeholder="What 3 outcomes matter most today?"
            />
          </div>

          <div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px', color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
              <Heart size={14} /> Gratitude
            </label>
            <AutoGrowTextarea
              value={entry.gratitude}
              onChange={(gratitude) => handleSave({ gratitude })}
              placeholder="What are you grateful for?"
            />
          </div>

          <div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px', color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
              <Sunrise size={14} /> Morning Intentions
            </label>
            <AutoGrowTextarea
              value={entry.morningIntentions}
              onChange={(morningIntentions) => handleSave({ morningIntentions })}
              placeholder="How do you want to show up today?"
            />
          </div>
        </GlassPanel>

        <GlassPanel style={{ display: 'flex', flexDirection: 'column', gap: '14px', padding: '18px' }}>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0, fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)' }}>
            <Sunset size={17} style={{ color: 'var(--accent-primary)' }} /> Evening Review
          </h2>

          <div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px', color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
              <Trophy size={14} /> Wins & Progress
            </label>
            <AutoGrowTextarea
              value={entry.wins}
              onChange={(wins) => handleSave({ wins })}
              placeholder="What went well today?"
            />
          </div>

          <div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px', color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
              <AlertTriangle size={14} /> Challenges
            </label>
            <AutoGrowTextarea
              value={entry.challenges}
              onChange={(challenges) => handleSave({ challenges })}
              placeholder="What slowed you down?"
            />
          </div>

          <div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px', color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
              <Lightbulb size={14} /> Lessons Learned
            </label>
            <AutoGrowTextarea
              value={entry.lessonsLearned}
              onChange={(lessonsLearned) => handleSave({ lessonsLearned })}
              placeholder="Key insights from today..."
            />
          </div>

          <div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px', color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
              <ListTodo size={14} /> Tomorrow's Priorities
            </label>
            <AutoGrowTextarea
              value={entry.tomorrowPriorities}
              onChange={(tomorrowPriorities) => handleSave({ tomorrowPriorities })}
              placeholder="Top focus for tomorrow..."
            />
          </div>
        </GlassPanel>
      </div>
    </div>
  );
};

export default Journal;
