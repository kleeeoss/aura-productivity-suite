import { useEffect, useState } from 'react';
import { GlassPanel } from '../components/GlassPanel';
import { useFocusStore } from '../store/useFocusStore';
import { useAppStore } from '../store/useAppStore';
import { useTaskStore } from '../store/useTaskStore';
import { useJournalStore } from '../store/useJournalStore';
import { useToast } from '../contexts/ToastContext';
import {
  Play,
  Pause,
  SkipForward,
  Maximize,
  Minimize,
  Waves,
  Target,
  CheckCircle2,
  BookOpen,
  X,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { audioEngine } from '../utils/audioEngine';
import { AudioVisualizer } from '../components/AudioVisualizer';
import EmbeddedMediaPlayer from '../components/EmbeddedMediaPlayer';
import { SpaceSwitcher } from '../components/SpaceSwitcher';
import { Select, Slider } from '../components/ui';
import { format } from 'date-fns';
import { toLocalDateString } from '../utils/date';
import { useSettingsStore } from '../store/useSettingsStore';
import { renderThemeTelemetry } from '../utils/multiverseTheme';

const noises = [
  { id: 'white', label: 'White Noise' },
  { id: 'brown', label: 'Brown Noise' },
  { id: 'pink', label: 'Pink Noise' },
] as const;

const FOCUS_CATEGORIES = [
  { value: 'Deep Work', label: 'Deep Work' },
  { value: 'Coding', label: 'Coding' },
  { value: 'Reading', label: 'Reading' },
  { value: 'Writing', label: 'Writing' },
  { value: 'Studying', label: 'Studying' },
];

const Focus = () => {
  const {
    timeLeft,
    isActive,
    setIsActive,
    setTimeLeft,
    mode,
    volumes,
    setVolume,
    pomodorosCompletedToday,
    currentStreak,
    currentCategory,
    setCurrentCategory,
    sessionHistory,
    activeTaskId,
    setActiveTaskId,
    completionPrompt,
    dismissCompletionPrompt,
    workDuration,
    breakDuration,
    longBreakDuration,
  } = useFocusStore();

  const { theme } = useSettingsStore();
  const { isFocusModeActive, setFocusMode } = useAppStore();
  const { tasks, updateTask } = useTaskStore();
  const { appendReflection } = useJournalStore();
  const { toast } = useToast();

  const [reflectionInput, setReflectionInput] = useState('');
  const [showAudioTray, setShowAudioTray] = useState(true);

  const activeTasks = tasks.filter((t) => !t.deletedAt && t.status !== 'done');
  const linkedTask = tasks.find((t) => !t.deletedAt && t.id === activeTaskId);

  const totalDuration = ((mode === 'work' ? workDuration : mode === 'shortBreak' ? breakDuration : longBreakDuration) || 25) * 60;
  const progressPercent = totalDuration > 0 ? ((totalDuration - timeLeft) / totalDuration) * 100 : 0;
  const telemetry = renderThemeTelemetry(progressPercent, theme);

  useEffect(() => {
    audioEngine.init();
    noises.forEach((noise) => {
      audioEngine.registerNoise(noise.id);
      audioEngine.setNoiseVolume(noise.id, volumes[noise.id] || 0);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    noises.forEach((noise) => {
      audioEngine.setNoiseVolume(noise.id, volumes[noise.id] || 0);
    });
  }, [volumes]);

  const toggleTimer = () => {
    audioEngine.resume();
    setIsActive(!isActive);
  };

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleVolumeChange = (id: string, val: number) => {
    audioEngine.resume();
    setVolume(id, val);
  };

  const handleSaveReflection = () => {
    if (!reflectionInput.trim()) return;
    const today = toLocalDateString();
    appendReflection(today, reflectionInput);
    toast('Saved reflection to daily journal!', 'success');
    setReflectionInput('');
    dismissCompletionPrompt();
  };

  const handleCompleteLinkedTask = (taskId: string, title?: string) => {
    updateTask(taskId, { status: 'done' });
    toast(`Completed task: "${title || 'Linked task'}"`, 'success');
    if (activeTaskId === taskId) {
      setActiveTaskId(null);
    }
  };

  const taskOptions = [
    { value: '', label: 'No Target Task' },
    ...activeTasks.map((t) => ({
      value: t.id,
      label: `${t.title}${t.timeSpentMinutes ? ` (${t.timeSpentMinutes}m)` : ''}`,
    })),
  ];

  const todaySessions = sessionHistory.filter(
    (s) => toLocalDateString(s.timestamp) === toLocalDateString()
  );

  const activeNoiseCount = noises.filter((n) => (volumes[n.id] || 0) > 0).length;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        width: '100%',
        maxWidth: '920px',
        marginInline: 'auto',
        paddingBottom: '28px',
      }}
    >
      {completionPrompt && (
        <GlassPanel style={{ border: '1px solid var(--accent-primary)', padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CheckCircle2 size={18} style={{ color: 'var(--success)' }} />
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Focus Session Completed</h3>
            </div>
            <button
              type="button"
              onClick={dismissCompletionPrompt}
              style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '4px' }}
              aria-label="Dismiss completion prompt"
            >
              <X size={16} />
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {completionPrompt.taskId && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', background: 'var(--surface-2, var(--glass-bg))', borderRadius: 'var(--shape-radius-sm, 7px)', border: '1px solid var(--border-color, var(--glass-border))' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Target size={15} color="var(--accent-primary)" />
                  <span style={{ fontSize: '0.88rem' }}>
                    Worked on: <strong>{completionPrompt.taskTitle || 'Target Task'}</strong>
                  </span>
                </div>
                <button
                  type="button"
                  className="glass-button primary"
                  style={{ padding: '4px 12px', minBlockSize: '32px', fontSize: '0.8rem' }}
                  onClick={() => handleCompleteLinkedTask(completionPrompt.taskId!, completionPrompt.taskTitle)}
                >
                  <CheckCircle2 size={13} /> Mark Done
                </button>
              </div>
            )}

            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                type="text"
                className="glass-input"
                placeholder="Log a 1-sentence recap for today's journal..."
                value={reflectionInput}
                onChange={(e) => setReflectionInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveReflection();
                }}
                style={{ flex: 1 }}
              />
              <button type="button" className="glass-button" onClick={handleSaveReflection}>
                <BookOpen size={15} /> Save Recap
              </button>
            </div>
          </div>
        </GlassPanel>
      )}

      {/* Centered Pomodoro Cockpit */}
      <GlassPanel
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          padding: '24px 20px',
          gap: '16px',
        }}
      >
        <div style={{ width: '100%', display: 'flex', justifyContent: 'center' }}>
          <SpaceSwitcher />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', flexWrap: 'wrap', width: '100%' }}>
          <span
            style={{
              fontSize: '0.78rem',
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: 'var(--text-secondary)',
              padding: '4px 10px',
              borderRadius: '999px',
              border: '1px solid var(--border-color, var(--glass-border))',
              background: 'var(--surface-2, var(--glass-bg))',
            }}
          >
            {mode.replace(/([A-Z])/g, ' $1').trim()}
          </span>

          <div style={{ width: '160px' }}>
            <Select
              ariaLabel="Focus Category"
              value={currentCategory}
              onChange={setCurrentCategory}
              options={FOCUS_CATEGORIES}
            />
          </div>

          <div style={{ width: '210px' }}>
            <Select
              ariaLabel="Target Task"
              value={activeTaskId || ''}
              onChange={(val) => setActiveTaskId(val || null)}
              options={taskOptions}
            />
          </div>
        </div>

        {linkedTask && (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem', color: 'var(--accent-primary)' }}>
            <Target size={14} />
            <span>Focusing on: <strong>{linkedTask.title}</strong></span>
          </div>
        )}

        <div
          className="tabular-nums"
          style={{
            fontSize: 'clamp(3.2rem, 12vw, 5.2rem)',
            fontWeight: 700,
            fontFamily: 'var(--font-mono)',
            letterSpacing: '-0.04em',
            lineHeight: 1,
            marginTop: '4px',
          }}
        >
          {formatTime(timeLeft)}
        </div>

        {/* Multiverse Telemetry Indicator */}
        <div style={{ width: '100%', maxWidth: '360px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          {telemetry.type === 'ascii' && (
            <div style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-primary)', fontSize: '1.05rem', letterSpacing: '2px', fontWeight: 700 }}>
              {telemetry.rendered}
            </div>
          )}
          {telemetry.type === 'segmented' && (
            <div style={{ display: 'flex', gap: '4px', width: '100%' }}>
              {Array.from({ length: telemetry.segmentsTotal || 10 }).map((_, i) => (
                <div
                  key={i}
                  style={{
                    flex: 1,
                    height: '8px',
                    background: i < (telemetry.segmentsActive || 0) ? 'var(--accent-primary)' : 'rgba(148,163,184,0.16)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '2px',
                  }}
                />
              ))}
            </div>
          )}
          {telemetry.type === '8bit' && (
            <div style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-primary)', fontSize: '0.85rem' }}>
              {telemetry.rendered}
            </div>
          )}
          {telemetry.type === 'caliper' && (
            <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: 'var(--accent-primary)' }}>
                <span>000</span>
                <span>{telemetry.rendered}</span>
                <span>100</span>
              </div>
              <div style={{ height: '4px', width: '100%', background: 'rgba(148,163,184,0.2)', borderRadius: '2px', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${telemetry.percent}%`, background: 'var(--accent-primary)', transition: 'width 0.2s linear' }} />
              </div>
            </div>
          )}
          {(telemetry.type === 'hud-arc' || telemetry.type === 'laser-ring' || telemetry.type === 'ink-sweep' || telemetry.type === 'water-ripple') && (
            <div style={{ width: '100%', height: '5px', background: 'rgba(148, 163, 184, 0.16)', borderRadius: '999px', overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${telemetry.percent}%`,
                  background: 'var(--accent-primary)',
                  borderRadius: '999px',
                  transition: 'width var(--motion-duration) var(--motion-timing)',
                }}
              />
            </div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: '12px' }}>
          <button
            type="button"
            className="glass-button primary"
            style={{ minWidth: '132px', borderRadius: '999px', padding: '10px 22px', fontSize: '0.92rem' }}
            onClick={toggleTimer}
          >
            {isActive ? <Pause size={18} /> : <Play size={18} />}
            {isActive ? 'Pause' : 'Start Focus'}
          </button>
          <button
            type="button"
            className="glass-button"
            style={{ borderRadius: '999px', padding: '10px 14px' }}
            onClick={() => setTimeLeft(0)}
            aria-label="Skip phase"
            title="Complete / Skip phase"
          >
            <SkipForward size={18} />
          </button>
        </div>

        <div style={{ width: '100%', maxWidth: '520px', display: 'flex', justifyContent: 'center' }}>
          <AudioVisualizer active={isActive || activeNoiseCount > 0} />
        </div>

        <div
          data-testid="focus-cockpit-footer"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            width: '100%',
            alignItems: 'center',
            fontSize: '0.84rem',
            color: 'var(--text-secondary)',
            flexWrap: 'wrap',
            gap: '10px',
            paddingTop: '8px',
          }}
        >
          <div className="tabular-nums" style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
            <span>Pomodoros today: <strong style={{ color: 'var(--text-primary)' }}>{pomodorosCompletedToday}</strong></span>
            <span>Streak: <strong style={{ color: 'var(--text-primary)' }}>{currentStreak || 0}</strong></span>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              className="glass-button"
              style={{ padding: '6px 12px', minBlockSize: '34px', fontSize: '0.8rem' }}
              onClick={() => setShowAudioTray((prev) => !prev)}
            >
              <Waves size={14} />
              Audio & Media {activeNoiseCount > 0 ? `(${activeNoiseCount})` : ''}
              {showAudioTray ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
            <button
              type="button"
              className="glass-button"
              style={{ padding: '6px 12px', minBlockSize: '34px', fontSize: '0.8rem' }}
              onClick={() => setFocusMode(!isFocusModeActive)}
            >
              {isFocusModeActive ? <Minimize size={14} /> : <Maximize size={14} />}
              {isFocusModeActive ? 'Exit Zen' : 'Zen Mode'}
            </button>
          </div>
        </div>
      </GlassPanel>

      {/* Collapsible Noise & Media Dock (single top-level toggle reveals both directly) */}
      {showAudioTray && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <EmbeddedMediaPlayer alwaysExpanded />

          <GlassPanel className="focus-mixer" style={{ width: '100%', padding: '16px' }}>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '0 0 14px 0', fontSize: '0.95rem', fontWeight: 600 }}>
              <Waves size={17} style={{ color: 'var(--accent-primary)' }} /> Noise Generators
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '16px' }}>
              {noises.map((noise) => (
                <Slider
                  key={noise.id}
                  label={noise.label}
                  value={volumes[noise.id] || 0}
                  min={0}
                  max={100}
                  step={1}
                  formatValue={(v) => `${v}%`}
                  onChange={(val) => handleVolumeChange(noise.id, val)}
                />
              ))}
            </div>
          </GlassPanel>
        </div>
      )}

      {/* Session History */}
      {!isFocusModeActive && (
        <GlassPanel className="focus-mixer" style={{ padding: '16px' }}>
          <h3 style={{ margin: '0 0 12px 0', fontSize: '0.95rem', fontWeight: 600 }}>Today's Sessions</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '180px', overflowY: 'auto' }}>
            {todaySessions.length === 0 ? (
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', margin: 0 }}>
                No sessions completed today yet.
              </p>
            ) : (
              todaySessions.map((session) => (
                <div
                  key={session.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '9px 12px',
                    background: 'var(--surface-2, var(--glass-bg))',
                    borderRadius: 'var(--shape-radius-sm, 7px)',
                    border: '1px solid var(--border-color, var(--glass-border))',
                    fontSize: '0.86rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{ fontWeight: 500 }}>{session.category}</span>
                    <span className="tabular-nums" style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      {session.duration} min
                    </span>
                  </div>
                  <span className="tabular-nums" style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    {format(new Date(session.timestamp), 'h:mm a')}
                  </span>
                </div>
              ))
            )}
          </div>
        </GlassPanel>
      )}
    </div>
  );
};

export default Focus;
