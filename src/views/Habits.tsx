import React, { useState, useMemo, useEffect } from 'react';
import { useHabitStore, calculateStreak } from '../store/useHabitStore';
import { GlassPanel } from '../components/GlassPanel';
import { CompactCalendar } from '../components/ui';
import { Plus, Trash2, Calendar as CalendarIcon, Trophy, Check, TrendingUp, Flame, X } from 'lucide-react';
import { format, subDays } from 'date-fns';
import { useToast } from '../contexts/ToastContext';

const Habits = () => {
  const { habits, addHabit, deleteHabit, toggleHabitDate } = useHabitStore();
  const activeHabits = useMemo(() => habits.filter((h) => !h.deletedAt), [habits]);
  const [newHabitName, setNewHabitName] = useState('');
  const [selectedHabitId, setSelectedHabitId] = useState<string | null>(null);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 768 : false
  );
  const { toast } = useToast();

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!selectedHabitId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedHabitId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedHabitId]);

  const today = new Date();
  const last7Days = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = subDays(today, 6 - i);
        return format(d, 'yyyy-MM-dd');
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [format(today, 'yyyy-MM-dd')]
  );

  const createHabitWithTitle = (rawTitle: string) => {
    const trimmed = rawTitle.trim();
    if (!trimmed) return false;
    const colors = ['#6366f1', '#10b981', '#f59e0b', '#06b6d4', '#8b5cf6', '#ec4899', '#14b8a6'];
    const color = colors[activeHabits.length % colors.length];
    addHabit(trimmed, color);
    toast('Habit created', 'success');
    return true;
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (createHabitWithTitle(newHabitName)) {
      setNewHabitName('');
    }
  };

  const selectedHabit = activeHabits.find((h) => h.id === selectedHabitId) || null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', height: '100%', minHeight: 0 }}>
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: isMobile ? 'stretch' : 'center',
          flexDirection: isMobile ? 'column' : 'row',
          gap: '12px',
          paddingBottom: '12px',
          borderBottom: '1px solid var(--border-color, var(--glass-border))',
        }}
      >
        <div>
          <h1 style={{ fontSize: isMobile ? '1.35rem' : '1.5rem', margin: 0, fontWeight: 600 }}>Habits</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', margin: '2px 0 0' }}>
            Build daily consistency across a 7-day rolling window. Click any habit for monthly history.
          </p>
        </div>

        <form
          data-testid="habits-header-form"
          onSubmit={handleAdd}
          style={{
            display: 'flex',
            gap: '8px',
            minWidth: isMobile ? '100%' : '420px',
            maxWidth: isMobile ? '100%' : '480px',
            flex: isMobile ? undefined : '0 1 440px',
          }}
        >
          <input
            type="text"
            className="glass-input"
            placeholder="New habit (e.g. Deep Reading)"
            value={newHabitName}
            onChange={(e) => setNewHabitName(e.target.value)}
            style={{ flex: 1, minWidth: isMobile ? 0 : '280px' }}
          />
          <button type="submit" className="glass-button primary" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
            <Plus size={16} /> Add Habit
          </button>
        </form>
      </header>

      {/* Main Full-Width Habits Tracker */}
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        {activeHabits.length === 0 ? (
          <div style={{ minHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 0' }}>
            <GlassPanel
              data-testid="habits-empty-state"
              style={{
                maxWidth: '480px',
                width: '100%',
                padding: '36px 28px',
                textAlign: 'center',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '16px',
              }}
            >
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '12px',
                  background: 'var(--surface-2, var(--glass-bg))',
                  border: '1px solid var(--border-color, var(--glass-border))',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--accent-primary)',
                }}
              >
                <Flame size={22} />
              </div>
              <div>
                <h2 style={{ margin: '0 0 6px', fontSize: '1.15rem', fontWeight: 600 }}>Build your daily streak</h2>
                <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.86rem', lineHeight: 1.5 }}>
                  Track recurring rituals across a 7-day window and inspect monthly consistency.
                </p>
              </div>
              <form onSubmit={handleAdd} style={{ display: 'flex', gap: '8px', width: '100%' }}>
                <input
                  type="text"
                  className="glass-input"
                  placeholder="Habit name (e.g. Deep Reading)"
                  value={newHabitName}
                  onChange={(e) => setNewHabitName(e.target.value)}
                  style={{ flex: 1, minWidth: 0 }}
                />
                <button type="submit" className="glass-button primary" style={{ whiteSpace: 'nowrap' }}>
                  <Plus size={15} /> Create Habit
                </button>
              </form>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
                <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>Quick starters:</span>
                {['Deep Work 60m', 'Read 20 Pages', 'Morning Walk'].map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    className="glass-button"
                    style={{ fontSize: '0.76rem', padding: '5px 10px', minBlockSize: '30px' }}
                    onClick={() => createHabitWithTitle(starter)}
                  >
                    + {starter}
                  </button>
                ))}
              </div>
            </GlassPanel>
          </div>
        ) : isMobile ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {activeHabits.map((habit) => {
              const streak = calculateStreak(habit.completedDates);
              return (
                <GlassPanel
                  key={habit.id}
                  data-habit-row={habit.id}
                  onClick={() => setSelectedHabitId(habit.id)}
                  style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '12px', cursor: 'pointer' }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                      <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: habit.color, flexShrink: 0 }} />
                      <span style={{ fontWeight: 600, fontSize: '0.96rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {habit.name}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }} onClick={(e) => e.stopPropagation()}>
                      <span className="tabular-nums" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.86rem', fontWeight: 600 }}>
                        <Flame size={14} style={{ color: 'var(--warning)' }} /> {streak}
                      </span>
                      <button
                        type="button"
                        className="glass-button"
                        style={{ padding: '4px', minBlockSize: '32px', border: 'none', background: 'transparent', color: 'var(--text-secondary)' }}
                        onClick={() => {
                          deleteHabit(habit.id);
                          toast('Habit deleted', 'info');
                        }}
                        aria-label={`Delete ${habit.name}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: '6px' }} onClick={(e) => e.stopPropagation()}>
                    {last7Days.map((date) => {
                      const completed = habit.completedDates.includes(date);
                      return (
                        <button
                          key={date}
                          type="button"
                          onClick={() => {
                            toggleHabitDate(habit.id, date);
                            if (!completed) toast(`Completed ${habit.name}`, 'success');
                          }}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '3px',
                            padding: '6px 2px',
                            borderRadius: 'var(--shape-radius-sm, 7px)',
                            border: `1px solid ${completed ? habit.color : 'var(--border-color, var(--glass-border))'}`,
                            background: completed ? `${habit.color}28` : 'var(--surface-2, var(--glass-bg))',
                            color: completed ? habit.color : 'var(--text-secondary)',
                            cursor: 'pointer',
                            fontSize: '0.7rem',
                          }}
                          aria-label={`${habit.name} ${date}`}
                        >
                          <span>{format(new Date(`${date}T12:00:00`), 'EEEEE')}</span>
                          {completed ? <Check size={14} strokeWidth={2.5} /> : <span className="tabular-nums">{format(new Date(`${date}T12:00:00`), 'd')}</span>}
                        </button>
                      );
                    })}
                  </div>
                </GlassPanel>
              );
            })}
          </div>
        ) : (
          <GlassPanel style={{ padding: 0, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-color, var(--glass-border))', background: 'var(--surface-2, rgba(255,255,255,0.02))' }}>
                  <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-secondary)' }}>
                    Habit
                  </th>
                  {last7Days.map((date) => (
                    <th key={date} style={{ padding: '10px 8px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.75rem', width: '64px' }}>
                      <div>{format(new Date(`${date}T12:00:00`), 'EEE')}</div>
                      <div className="tabular-nums" style={{ fontSize: '0.92rem', color: 'var(--text-primary)', fontWeight: 600 }}>
                        {format(new Date(`${date}T12:00:00`), 'd')}
                      </div>
                    </th>
                  ))}
                  <th style={{ padding: '12px 16px', textAlign: 'center', fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-secondary)', width: '96px' }}>
                    Streak
                  </th>
                  <th style={{ padding: '12px 16px', textAlign: 'right', fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-secondary)', width: '72px' }}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {activeHabits.map((habit) => {
                  const streak = calculateStreak(habit.completedDates);
                  const isSelected = selectedHabitId === habit.id;
                  return (
                    <tr
                      key={habit.id}
                      data-habit-row={habit.id}
                      onClick={() => setSelectedHabitId(habit.id)}
                      style={{
                        borderBottom: '1px solid var(--border-color, var(--glass-border))',
                        background: isSelected ? 'var(--glass-hover)' : 'transparent',
                        cursor: 'pointer',
                        transition: 'background 140ms ease',
                      }}
                    >
                      <td style={{ padding: '12px 16px', fontWeight: 500 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: habit.color, flexShrink: 0 }} />
                          <span>{habit.name}</span>
                        </div>
                      </td>
                      {last7Days.map((date) => {
                        const completed = habit.completedDates.includes(date);
                        return (
                          <td key={date} style={{ padding: '10px 8px', textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              style={{
                                width: '30px',
                                height: '30px',
                                borderRadius: 'var(--shape-radius-sm, 7px)',
                                background: completed ? habit.color : 'var(--surface-2, var(--glass-bg))',
                                border: `1px solid ${completed ? habit.color : 'var(--border-color, var(--glass-border))'}`,
                                color: completed ? 'var(--text-on-accent, #ffffff)' : 'transparent',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                cursor: 'pointer',
                                transition: 'background 140ms ease',
                              }}
                              onClick={() => {
                                toggleHabitDate(habit.id, date);
                                if (!completed) toast(`Completed ${habit.name}`, 'success');
                              }}
                              aria-label={`Toggle ${habit.name} on ${date}`}
                            >
                              <Check size={15} strokeWidth={2.5} />
                            </button>
                          </td>
                        );
                      })}
                      <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                        <span className="tabular-nums" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 600 }}>
                          <Flame size={15} style={{ color: streak > 0 ? 'var(--warning)' : 'var(--text-secondary)' }} />
                          {streak}
                        </span>
                      </td>
                      <td style={{ padding: '12px 16px', textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="glass-button"
                          style={{ padding: '5px', minBlockSize: '30px', color: 'var(--text-secondary)', border: 'none', background: 'transparent' }}
                          onClick={() => {
                            if (selectedHabitId === habit.id) setSelectedHabitId(null);
                            deleteHabit(habit.id);
                            toast('Habit deleted', 'info');
                          }}
                          aria-label={`Delete ${habit.name}`}
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </GlassPanel>
        )}
      </div>

      {/* Slide-Over Habit Inspector Drawer */}
      {selectedHabit && (
        <>
          <div
            onClick={() => setSelectedHabitId(null)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0, 0, 0, 0.45)',
              backdropFilter: 'blur(3px)',
              zIndex: 49,
            }}
          />
          <aside
            className="habit-inspector-drawer"
            aria-label={`${selectedHabit.name} analytics`}
            style={{
              position: 'fixed',
              top: 0,
              right: 0,
              bottom: 0,
              width: '400px',
              maxWidth: '100vw',
              background: 'var(--drawer-bg, var(--surface-1))',
              borderLeft: '1px solid var(--border-color, var(--glass-border))',
              zIndex: 50,
              padding: '20px',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '18px',
              boxShadow: '-12px 0 32px rgba(0, 0, 0, 0.45)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <span style={{ width: '14px', height: '14px', borderRadius: '4px', background: selectedHabit.color, flexShrink: 0 }} />
                <h2 style={{ fontSize: '1.2rem', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {selectedHabit.name}
                </h2>
              </div>
              <button
                type="button"
                className="glass-button"
                style={{ padding: '6px', minBlockSize: '32px', border: 'none', background: 'transparent' }}
                onClick={() => setSelectedHabitId(null)}
                aria-label="Close habit inspector"
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div style={{ padding: '14px', background: 'var(--surface-2, var(--glass-bg))', borderRadius: 'var(--shape-radius-sm, 7px)', border: '1px solid var(--border-color, var(--glass-border))' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-secondary)', fontSize: '0.78rem' }}>
                  <TrendingUp size={14} /> Current Streak
                </div>
                <div className="tabular-nums" style={{ fontSize: '1.6rem', fontWeight: 700, marginTop: '6px' }}>
                  {calculateStreak(selectedHabit.completedDates)}{' '}
                  <span style={{ fontSize: '0.82rem', fontWeight: 400, color: 'var(--text-secondary)' }}>days</span>
                </div>
              </div>

              <div style={{ padding: '14px', background: 'var(--surface-2, var(--glass-bg))', borderRadius: 'var(--shape-radius-sm, 7px)', border: '1px solid var(--border-color, var(--glass-border))' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-secondary)', fontSize: '0.78rem' }}>
                  <Trophy size={14} /> Best Streak
                </div>
                <div className="tabular-nums" style={{ fontSize: '1.6rem', fontWeight: 700, marginTop: '6px' }}>
                  {selectedHabit.bestStreak}{' '}
                  <span style={{ fontSize: '0.82rem', fontWeight: 400, color: 'var(--text-secondary)' }}>days</span>
                </div>
              </div>

              <div style={{ padding: '14px', background: 'var(--surface-2, var(--glass-bg))', borderRadius: 'var(--shape-radius-sm, 7px)', border: '1px solid var(--border-color, var(--glass-border))' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-secondary)', fontSize: '0.78rem' }}>
                  <Check size={14} /> Total Completions
                </div>
                <div className="tabular-nums" style={{ fontSize: '1.4rem', fontWeight: 700, marginTop: '6px' }}>
                  {selectedHabit.completedDates.length}
                </div>
              </div>

              <div style={{ padding: '14px', background: 'var(--surface-2, var(--glass-bg))', borderRadius: 'var(--shape-radius-sm, 7px)', border: '1px solid var(--border-color, var(--glass-border))' }}>
                <div style={{ color: 'var(--text-secondary)', fontSize: '0.78rem' }}>Consistency</div>
                <div className="tabular-nums" style={{ fontSize: '1.4rem', fontWeight: 700, marginTop: '6px' }}>
                  {Math.min(
                    100,
                    Math.round(
                      (selectedHabit.completedDates.length /
                        Math.max(1, (new Date().getTime() - new Date(selectedHabit.createdAt).getTime()) / (1000 * 60 * 60 * 24))) *
                        100
                    )
                  )}
                  %
                </div>
              </div>
            </div>

            <div>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '0 0 10px 0', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                <CalendarIcon size={15} /> Completion History
              </h3>
              <GlassPanel style={{ padding: '14px' }}>
                <CompactCalendar
                  value={today}
                  highlightedDates={selectedHabit.completedDates}
                  highlightColor={selectedHabit.color}
                  onChange={(d) => {
                    const iso = format(d, 'yyyy-MM-dd');
                    toggleHabitDate(selectedHabit.id, iso);
                  }}
                />
              </GlassPanel>
            </div>
          </aside>
        </>
      )}
    </div>
  );
};

export default Habits;
