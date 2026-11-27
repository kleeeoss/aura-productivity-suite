import React, { useState, useEffect, useMemo, useRef } from 'react';
import { GlassPanel } from '../components/GlassPanel';
import { format } from 'date-fns';
import { fetchWeather, type WeatherData, type WeatherConditionType } from '../utils/weather';
import { calculateProductivityScore } from '../utils/productivityMath';
import { toLocalDateString, getYesterdayLocalDateString } from '../utils/date';
import {
  useSettingsStore,
  WIDGET_DEFAULT_SPANS,
  clampWidgetColSpan,
  clampWidgetRowSpan,
  type DashboardWidgetId,
  type DashboardWidgetConfig,
  type WidgetColSpan,
  type WidgetRowSpan,
} from '../store/useSettingsStore';
import { useTaskStore } from '../store/useTaskStore';
import { useHabitStore } from '../store/useHabitStore';
import { useFocusStore } from '../store/useFocusStore';
import { useJournalStore } from '../store/useJournalStore';
import { useActivityStore } from '../store/useActivityStore';
import { useAppStore } from '../store/useAppStore';
import { DashboardCustomizer } from '../components/DashboardCustomizer';
import { CompactCalendar } from '../components/ui';
import LiveClock from '../components/LiveClock';
import {
  CheckCircle,
  Clock,
  FileText,
  BookOpen,
  Activity,
  Calendar as CalendarIcon,
  Plus,
  Play,
  PenTool,
  Flame,
  Target,
  Sliders,
  CheckCircle2,
  GripVertical,
  ArrowUp,
  ArrowDown,
  EyeOff,
  RotateCcw,
  Check,
  Sun,
  CloudSun,
  CloudFog,
  CloudRain,
  CloudSnow,
  CloudLightning,
  Cloud,
} from 'lucide-react';
import {
  DndContext,
  DragOverlay,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { DragStartEvent, DragEndEvent } from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

const WIDTH_PRESETS: Array<{ span: WidgetColSpan; label: string }> = [
  { span: 4, label: 'S' },
  { span: 6, label: 'M' },
  { span: 8, label: 'L' },
  { span: 12, label: 'Full' },
];

const getActivityIcon = (type: string) => {
  switch (type) {
    case 'task': return <CheckCircle size={14} color="var(--success)" />;
    case 'pomodoro': return <Clock size={14} color="var(--warning)" />;
    case 'note': return <FileText size={14} color="var(--accent-primary)" />;
    case 'journal': return <BookOpen size={14} color="var(--accent-secondary)" />;
    case 'habit': return <Activity size={14} color="var(--danger)" />;
    case 'event': return <CalendarIcon size={14} color="var(--text-primary)" />;
    default: return <Activity size={14} />;
  }
};

const renderWeatherIcon = (conditionType?: WeatherConditionType) => {
  const props = { size: 22, strokeWidth: 1.75, style: { color: 'var(--accent-primary)' } };
  switch (conditionType) {
    case 'clear': return <Sun {...props} />;
    case 'partly-cloudy': return <CloudSun {...props} />;
    case 'fog': return <CloudFog {...props} />;
    case 'rain':
    case 'showers': return <CloudRain {...props} />;
    case 'snow': return <CloudSnow {...props} />;
    case 'thunderstorm': return <CloudLightning {...props} />;
    default: return <Cloud {...props} />;
  }
};

const getGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 18) return 'Good Afternoon';
  return 'Good Evening';
};

function resolveWidgetSpans(widget: DashboardWidgetConfig): { colSpan: WidgetColSpan; rowSpan: WidgetRowSpan } {
  const fallback = WIDGET_DEFAULT_SPANS[widget.id] ?? { colSpan: 6 as WidgetColSpan, rowSpan: 1 as WidgetRowSpan };
  return {
    colSpan: widget.colSpan !== undefined ? clampWidgetColSpan(widget.colSpan) : fallback.colSpan,
    rowSpan: widget.rowSpan !== undefined ? clampWidgetRowSpan(widget.rowSpan) : fallback.rowSpan,
  };
}

const PRESET_SPAN_SET = new Set<number>(WIDTH_PRESETS.map((p) => p.span));

const WeatherCalendarWidget: React.FC<{
  colSpan: WidgetColSpan;
  isMobile: boolean;
  calendarDate: Date;
  onCalendarChange: (date: Date) => void;
  weather: WeatherData | null;
  weatherError: string | null;
  tempUnit: 'celsius' | 'fahrenheit';
}> = ({ colSpan, isMobile, calendarDate, onCalendarChange, weather, weatherError, tempUnit }) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [measuredWidth, setMeasuredWidth] = useState(0);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const syncWidth = () => setMeasuredWidth(el.clientWidth);
    syncWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const obs = new ResizeObserver(syncWidth);
      obs.observe(el);
      return () => obs.disconnect();
    }
  }, []);

  // Keep Calendar + Weather side-by-side at compact 4-5+ col desktop sizes; stack only when truly narrow or mobile
  const stackInner = isMobile || (measuredWidth > 0 ? measuredWidth < 400 : colSpan < 4);

  return (
    <div
      ref={wrapperRef}
      data-testid="weather-widget-grid"
      style={{
        display: 'grid',
        gridTemplateColumns: stackInner ? '1fr' : 'minmax(225px, 270px) minmax(150px, 1fr)',
        gap: '14px',
        alignItems: 'start',
      }}
    >
      <GlassPanel
        data-testid="dashboard-calendar-card"
        style={{ padding: '16px', width: '100%', maxWidth: '320px' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
          <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600 }}>Calendar</h3>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            {format(calendarDate, 'MMM d, yyyy')}
          </span>
        </div>
        <CompactCalendar value={calendarDate} onChange={onCalendarChange} />
      </GlassPanel>

      <GlassPanel
        data-testid="dashboard-weather-card"
        style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '14px', alignSelf: 'start' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600 }}>Weather</h3>
          {weather?.isOffline && (
            <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', padding: '2px 7px', borderRadius: '4px', background: 'var(--surface-2, var(--glass-bg))', border: '1px solid var(--border-color, var(--glass-border))' }}>
              {weather.isCachedOffline ? 'Cached' : 'Offline'}
            </span>
          )}
        </div>
        {weather ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '18px', flexWrap: 'wrap' }}>
              <div>
                <div style={{ color: 'var(--text-secondary)', fontSize: '0.82rem' }}>{weather.city}</div>
                <div className="tabular-nums" style={{ fontSize: '2.2rem', fontWeight: 700, lineHeight: 1.15 }}>
                  {weather.temp}°{tempUnit === 'celsius' ? 'C' : 'F'}
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '4px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.92rem', fontWeight: 500 }}>
                  {renderWeatherIcon(weather.conditionType)}
                  <span>{weather.condition}</span>
                </div>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Feels like {weather.feelsLike}°</span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap', paddingTop: '12px', borderTop: '1px solid var(--border-color, var(--glass-border))' }}>
              <div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>Humidity</div>
                <div className="tabular-nums" style={{ fontWeight: 500, fontSize: '0.88rem' }}>{weather.humidity}%</div>
              </div>
              <div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>Wind</div>
                <div className="tabular-nums" style={{ fontWeight: 500, fontSize: '0.88rem' }}>{weather.windSpeed} km/h</div>
              </div>
            </div>
          </div>
        ) : weatherError ? (
          <p style={{ color: 'var(--danger)', margin: 0, fontSize: '0.85rem' }}>Weather unavailable offline.</p>
        ) : (
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Loading weather...</p>
        )}
      </GlassPanel>
    </div>
  );
};

interface SortableWidgetProps {
  widget: DashboardWidgetConfig;
  index: number;
  totalWidgets: number;
  isEditMode: boolean;
  isMobile: boolean;
  gridContainerRef: React.RefObject<HTMLDivElement | null>;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onToggleVisibility: () => void;
  onResize: (colSpan: WidgetColSpan, rowSpan: WidgetRowSpan) => void;
  children: (spans: { colSpan: WidgetColSpan; rowSpan: WidgetRowSpan }) => React.ReactNode;
}

const SortableWidget: React.FC<SortableWidgetProps> = ({
  widget,
  index,
  totalWidgets,
  isEditMode,
  isMobile,
  gridContainerRef,
  onMoveUp,
  onMoveDown,
  onToggleVisibility,
  onResize,
  children,
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: widget.id,
    disabled: !isEditMode,
  });

  const { colSpan, rowSpan } = resolveWidgetSpans(widget);
  const [liveResize, setLiveResize] = useState<{ colSpan: WidgetColSpan; rowSpan: WidgetRowSpan } | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const activeColSpan = liveResize?.colSpan ?? colSpan;
  const activeRowSpan = liveResize?.rowSpan ?? rowSpan;

  const spanStyle: React.CSSProperties = isMobile
    ? { gridColumn: '1 / -1' }
    : {
        gridColumn: `span ${activeColSpan}`,
        gridRow: `span ${activeRowSpan}`,
      };

  const handleCornerResizeStart = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    const initialCol = colSpan;
    const initialRow = rowSpan;

    const gridWidth = gridContainerRef.current?.clientWidth || 1080;
    const colWidth = gridWidth / 12;
    const cardHeight = cardRef.current?.clientHeight || 240;
    const singleRowHeight = initialRow === 2 ? cardHeight / 2 : cardHeight;

    const target = e.currentTarget;
    target.setPointerCapture?.(e.pointerId);

    let latestCol: WidgetColSpan = initialCol;
    let latestRow: WidgetRowSpan = initialRow;
    setLiveResize({ colSpan: latestCol, rowSpan: latestRow });

    const onPointerMove = (moveEvt: PointerEvent) => {
      const dx = moveEvt.clientX - startX;
      const dy = moveEvt.clientY - startY;
      const estimatedCols = initialCol + dx / Math.max(40, colWidth);
      const estimatedRows = initialRow + dy / Math.max(120, singleRowHeight);
      latestCol = clampWidgetColSpan(Math.round(estimatedCols));
      latestRow = clampWidgetRowSpan(Math.round(estimatedRows));
      setLiveResize({ colSpan: latestCol, rowSpan: latestRow });
    };

    const onPointerEnd = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
      setLiveResize(null);
      onResize(latestCol, latestRow);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);
  };

  return (
    <div
      ref={(el) => {
        setNodeRef(el);
        cardRef.current = el;
      }}
      data-col-span={activeColSpan}
      data-row-span={activeRowSpan}
      style={{
        ...spanStyle,
        transform: CSS.Translate.toString(transform),
        transition,
        opacity: isDragging ? 0.35 : 1,
        position: 'relative',
        zIndex: isDragging || liveResize ? 50 : 1,
        minWidth: 0,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 'var(--shape-radius, 10px)',
        border: isEditMode ? '1.5px dashed var(--accent-primary)' : 'none',
        padding: isEditMode ? '8px' : 0,
      }}
    >
      {isEditMode && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '6px',
            padding: '6px 10px',
            marginBottom: '8px',
            background: 'var(--surface-2, var(--glass-bg))',
            borderRadius: 'var(--shape-radius-sm, 7px)',
            border: '1px solid var(--border-color, var(--glass-border))',
          }}
        >
          <div
            {...attributes}
            {...listeners}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              cursor: isDragging ? 'grabbing' : 'grab',
              userSelect: 'none',
              touchAction: 'none',
              color: 'var(--text-primary)',
              fontWeight: 500,
              fontSize: '0.8rem',
            }}
            title="Drag to rearrange"
          >
            <GripVertical size={14} style={{ color: 'var(--accent-primary)' }} />
            <span>{index + 1}. {widget.label}</span>
          </div>

          <div
            style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {!isMobile && (
              <>
                <div
                  role="group"
                  aria-label={`${widget.label} width`}
                  style={{ display: 'inline-flex', gap: '2px', marginRight: '4px', alignItems: 'center' }}
                >
                  {!PRESET_SPAN_SET.has(activeColSpan) && (
                    <span
                      data-testid={`custom-span-${widget.id}`}
                      className="tabular-nums"
                      style={{
                        padding: '2px 7px',
                        minBlockSize: '26px',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        borderRadius: 'var(--shape-radius-sm, 6px)',
                        background: 'var(--accent-primary)',
                        color: 'var(--text-on-accent, #ffffff)',
                        display: 'inline-flex',
                        alignItems: 'center',
                      }}
                      title={`Custom dragged width: ${activeColSpan} columns`}
                    >
                      {activeColSpan}c
                    </span>
                  )}
                  {WIDTH_PRESETS.map((preset) => {
                    const isActivePreset = activeColSpan === preset.span;
                    return (
                      <button
                        key={preset.span}
                        type="button"
                        onClick={() => onResize(preset.span, activeRowSpan)}
                        className={`glass-button ${isActivePreset ? 'primary' : ''}`}
                        style={{ padding: '2px 7px', minBlockSize: '26px', fontSize: '0.72rem' }}
                        title={`${preset.span} columns`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => onResize(activeColSpan, activeRowSpan === 2 ? 1 : 2)}
                  className={`glass-button ${activeRowSpan === 2 ? 'primary' : ''}`}
                  style={{ padding: '2px 7px', minBlockSize: '26px', fontSize: '0.72rem', marginRight: '4px' }}
                  title="Toggle 1x / 2x row height"
                >
                  {activeRowSpan}x
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onMoveUp}
              disabled={index === 0}
              className="glass-button"
              style={{ padding: '3px 5px', minBlockSize: '26px', opacity: index === 0 ? 0.35 : 1 }}
              aria-label={`Move ${widget.label} up`}
            >
              <ArrowUp size={12} />
            </button>
            <button
              type="button"
              onClick={onMoveDown}
              disabled={index === totalWidgets - 1}
              className="glass-button"
              style={{ padding: '3px 5px', minBlockSize: '26px', opacity: index === totalWidgets - 1 ? 0.35 : 1 }}
              aria-label={`Move ${widget.label} down`}
            >
              <ArrowDown size={12} />
            </button>
            <button
              type="button"
              onClick={onToggleVisibility}
              className="glass-button"
              style={{ padding: '3px 5px', minBlockSize: '26px', color: 'var(--danger)' }}
              aria-label={`Hide ${widget.label}`}
            >
              <EyeOff size={12} />
            </button>
          </div>
        </div>
      )}

      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {children({ colSpan: activeColSpan, rowSpan: activeRowSpan })}
      </div>

      {isEditMode && !isMobile && (
        <button
          type="button"
          data-testid={`resize-handle-${widget.id}`}
          aria-label={`Drag to resize ${widget.label}`}
          onPointerDown={handleCornerResizeStart}
          title="Drag corner to snap width & height"
          style={{
            position: 'absolute',
            right: '10px',
            bottom: '10px',
            width: '20px',
            height: '20px',
            border: '1px solid var(--border-color, var(--glass-border))',
            borderRadius: '4px',
            background: 'var(--surface-2, var(--glass-bg))',
            color: 'var(--accent-primary)',
            cursor: 'nwse-resize',
            touchAction: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '10px',
            zIndex: 5,
          }}
        >
          ◢
        </button>
      )}

      {liveResize && (
        <div
          className="tabular-nums"
          style={{
            position: 'absolute',
            right: '36px',
            bottom: '10px',
            padding: '2px 8px',
            borderRadius: '4px',
            background: 'var(--accent-primary)',
            color: 'var(--text-on-accent, #ffffff)',
            fontSize: '0.72rem',
            fontWeight: 600,
            pointerEvents: 'none',
            zIndex: 6,
          }}
        >
          {liveResize.colSpan} cols × {liveResize.rowSpan} row
        </div>
      )}
    </div>
  );
};

const Dashboard: React.FC = () => {
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [calendarDate, setCalendarDate] = useState<Date>(new Date());
  const [isCustomizerOpen, setIsCustomizerOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [activeDragId, setActiveDragId] = useState<DashboardWidgetId | null>(null);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 768 : false
  );
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const {
    tempUnit,
    dashboardWidgets,
    savedCustomDashboardWidgets,
    reorderWidgets,
    resizeWidget,
    toggleWidgetVisibility,
    saveCustomDashboardPreset,
    applyCustomDashboardPreset,
    resetDashboardWidgets,
  } = useSettingsStore();

  const { tasks } = useTaskStore();
  const { habits } = useHabitStore();
  const activeTasks = useMemo(() => tasks.filter((t) => !t.deletedAt), [tasks]);
  const activeHabits = useMemo(() => habits.filter((h) => !h.deletedAt), [habits]);
  const { pomodorosCompletedToday, dailyFocusHours } = useFocusStore();
  const { entries } = useJournalStore();
  const { activities } = useActivityStore();
  const { setActiveTab, userName, avatar } = useAppStore();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const visibleWidgets = useMemo(() => {
    return [...dashboardWidgets]
      .sort((a, b) => a.order - b.order)
      .filter((w) => w.visible && w.id !== 'clock' && w.id !== 'quote');
  }, [dashboardWidgets]);

  const hiddenWidgets = useMemo(
    () => [...dashboardWidgets].sort((a, b) => a.order - b.order).filter((w) => !w.visible),
    [dashboardWidgets]
  );

  const pendingTasks = activeTasks.filter((t) => t.status !== 'done');
  const todayDateStr = toLocalDateString();

  const completedTaskActivitiesToday = activities.filter(
    (a) =>
      a.type === 'task' &&
      toLocalDateString(a.timestamp) === todayDateStr &&
      a.title.toLowerCase().includes('completed')
  ).length;

  const tasksWithTodayCompletion = activeTasks.filter(
    (t) =>
      t.status === 'done' &&
      (t as { completedAt?: string }).completedAt &&
      toLocalDateString((t as { completedAt: string }).completedAt) === todayDateStr
  ).length;

  const todayCompletedTasksCount = Math.max(tasksWithTodayCompletion, completedTaskActivitiesToday);
  const completedHabitsCount = activeHabits.filter((h) => h.completedDates.includes(todayDateStr)).length;
  const totalHabits = activeHabits.length;

  const todayFocusMinutes = dailyFocusHours[todayDateStr] || 0;
  const hasJournalToday = !!entries[todayDateStr] && !entries[todayDateStr].deletedAt;

  const prodScore = calculateProductivityScore({
    todayCompletedTasksCount,
    todayPomodorosCount: pomodorosCompletedToday,
    todayCompletedHabitsCount: completedHabitsCount,
    hasJournalToday,
  });

  const getProdStatus = (score: number) => {
    if (score >= 80) return { text: 'Excellent', color: 'var(--success)' };
    if (score >= 50) return { text: 'On Track', color: 'var(--warning)' };
    return { text: 'Getting Started', color: 'var(--text-secondary)' };
  };
  const prodStatus = getProdStatus(prodScore);

  const yesterdayDateStr = getYesterdayLocalDateString();
  const activitiesToday = activities.filter((a) => toLocalDateString(a.timestamp) === todayDateStr).length;
  const activitiesYesterday = activities.filter((a) => toLocalDateString(a.timestamp) === yesterdayDateStr).length;

  let activityComparison = 'Even with yesterday';
  if (activitiesToday > activitiesYesterday) {
    activityComparison = `+${activitiesToday - activitiesYesterday} vs yesterday`;
  } else if (activitiesToday < activitiesYesterday) {
    activityComparison = `-${activitiesYesterday - activitiesToday} vs yesterday`;
  }

  useEffect(() => {
    setWeatherError(null);
    fetchWeather(tempUnit)
      .then((data) => setWeather(data))
      .catch((err) => setWeatherError(err.toString()));
  }, [tempUnit]);

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(event.active.id as DashboardWidgetId);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveDragId(null);
    if (!over || active.id === over.id) return;
    reorderWidgets(active.id as DashboardWidgetId, over.id as DashboardWidgetId);
    saveCustomDashboardPreset();
  };

  const handleWidgetResize = (id: DashboardWidgetId, nextCol: WidgetColSpan, nextRow: WidgetRowSpan) => {
    resizeWidget(id, nextCol, nextRow);
    saveCustomDashboardPreset();
  };

  const renderScoreWidget = (colSpan: WidgetColSpan) => {
    const stackInner = isMobile || colSpan <= 4;
    return (
      <div style={{ display: 'grid', gridTemplateColumns: stackInner ? '1fr' : '1fr 1fr', gap: '14px', height: '100%' }}>
        <GlassPanel style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '18px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Productivity
            </span>
            <Target size={16} style={{ color: prodStatus.color }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
            <span className="tabular-nums" style={{ fontSize: '2.3rem', fontWeight: 700, lineHeight: 1, color: 'var(--text-primary)' }}>
              {prodScore}
            </span>
            <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>/ 100 · {prodStatus.text}</span>
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            {activityComparison}
          </div>
          <div style={{ marginTop: 'auto', height: '4px', background: 'rgba(148,163,184,0.2)', borderRadius: '2px', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${prodScore}%`, background: 'var(--accent-primary)', transition: 'width 300ms ease' }} />
          </div>
        </GlassPanel>

        <GlassPanel style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '18px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Focus Today
            </span>
            <Flame size={16} style={{ color: 'var(--warning)' }} />
          </div>
          <div>
            <div className="tabular-nums" style={{ fontSize: '2rem', fontWeight: 700, lineHeight: 1.1 }}>
              {pomodorosCompletedToday}{' '}
              <span style={{ fontSize: '0.88rem', fontWeight: 400, color: 'var(--text-secondary)' }}>sessions</span>
            </div>
            <div className="tabular-nums" style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
              {(todayFocusMinutes / 60).toFixed(1)} hrs logged
            </div>
          </div>
          <button
            type="button"
            className="glass-button primary"
            onClick={() => setActiveTab('focus')}
            style={{ width: '100%', marginTop: 'auto', fontSize: '0.82rem', justifyContent: 'center' }}
          >
            <Play size={14} /> Start Focus
          </button>
        </GlassPanel>
      </div>
    );
  };

  const renderHabitsWidget = () => (
    <GlassPanel style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%', padding: '18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600 }}>Daily Overview</h3>
        <button
          type="button"
          onClick={() => setActiveTab('habits')}
          style={{ background: 'transparent', border: 'none', color: 'var(--accent-primary)', fontSize: '0.8rem', cursor: 'pointer', padding: '2px 4px' }}
        >
          Open Habits
        </button>
      </div>
      <div style={{ marginTop: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem' }}>
          <span style={{ color: 'var(--text-secondary)' }}>Tasks Pending</span>
          <span className="tabular-nums" style={{ fontWeight: 600 }}>{pendingTasks.length}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem' }}>
          <span style={{ color: 'var(--text-secondary)' }}>Habits Done</span>
          <span className="tabular-nums" style={{ fontWeight: 600 }}>{completedHabitsCount} / {totalHabits}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem' }}>
          <span style={{ color: 'var(--text-secondary)' }}>Journal</span>
          <span style={{ fontWeight: 600, color: hasJournalToday ? 'var(--success)' : 'var(--text-secondary)' }}>
            {hasJournalToday ? 'Logged' : 'Pending'}
          </span>
        </div>
      </div>
      <div style={{ marginTop: '14px', paddingTop: '10px', borderTop: '1px solid var(--border-color, var(--glass-border))', display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}>
        <span style={{ color: 'var(--text-secondary)' }}>Habit Completion</span>
        <span className="tabular-nums" style={{ fontWeight: 600 }}>
          {totalHabits > 0 ? Math.round((completedHabitsCount / totalHabits) * 100) : 0}%
        </span>
      </div>
    </GlassPanel>
  );

  const renderTasksWidget = (rowSpan: WidgetRowSpan) => (
    <GlassPanel style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: '18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
        <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600 }}>Target Tasks</h3>
        <button
          type="button"
          onClick={() => setActiveTab('tasks')}
          style={{ background: 'transparent', border: 'none', color: 'var(--accent-primary)', fontSize: '0.8rem', cursor: 'pointer', padding: '2px 4px' }}
        >
          View All ({pendingTasks.length})
        </button>
      </div>
      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {pendingTasks.length === 0 ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)', fontSize: '0.86rem' }}>
            All tasks completed.
          </div>
        ) : (
          pendingTasks.slice(0, rowSpan === 2 ? 10 : 5).map((t) => (
            <div
              key={t.id}
              onClick={() => setActiveTab('tasks')}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '9px 12px',
                background: 'var(--surface-2, var(--glass-bg))',
                borderRadius: 'var(--shape-radius-sm, 7px)',
                border: '1px solid var(--border-color, var(--glass-border))',
                cursor: 'pointer',
                gap: '10px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                <CheckCircle2 size={15} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
                <span style={{ fontWeight: 500, fontSize: '0.88rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {t.title}
                </span>
              </div>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'capitalize', flexShrink: 0 }}>
                {t.priority}
              </span>
            </div>
          ))
        )}
      </div>
    </GlassPanel>
  );

  const renderActivityWidget = (rowSpan: WidgetRowSpan) => (
    <GlassPanel style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: '18px' }}>
      <h3 style={{ margin: '0 0 12px 0', fontSize: '0.95rem', fontWeight: 600 }}>Recent Activity</h3>
      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {activities.length === 0 ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)', fontSize: '0.86rem' }}>
            No recent activity logged today.
          </div>
        ) : (
          activities.slice(0, rowSpan === 2 ? 12 : 6).map((activity) => (
            <div key={activity.id} style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
              <div
                style={{
                  marginTop: '2px',
                  background: 'var(--surface-2, var(--glass-bg))',
                  padding: '5px',
                  borderRadius: '50%',
                  border: '1px solid var(--border-color, var(--glass-border))',
                  display: 'flex',
                }}
              >
                {getActivityIcon(activity.type)}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 500, fontSize: '0.84rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {activity.title}
                </div>
                <div className="tabular-nums" style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                  {format(new Date(activity.timestamp), 'h:mm a')}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </GlassPanel>
  );

  const renderWidgetContent = (
    widget: DashboardWidgetConfig,
    colSpan: WidgetColSpan,
    rowSpan: WidgetRowSpan
  ) => {
    switch (widget.id) {
      case 'score': return renderScoreWidget(colSpan);
      case 'habits': return renderHabitsWidget();
      case 'tasks': return renderTasksWidget(rowSpan);
      case 'activity': return renderActivityWidget(rowSpan);
      case 'weather':
        return (
          <WeatherCalendarWidget
            colSpan={colSpan}
            isMobile={isMobile}
            calendarDate={calendarDate}
            onCalendarChange={setCalendarDate}
            weather={weather}
            weatherError={weatherError}
            tempUnit={tempUnit}
          />
        );
      default: return null;
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', height: '100%', paddingBottom: '28px', overflowY: 'auto' }}>
      {/* Compact Merged Greeting & Actions Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: isMobile ? 'stretch' : 'center',
          flexDirection: isMobile ? 'column' : 'row',
          gap: '14px',
          paddingBottom: '14px',
          borderBottom: '1px solid var(--border-color, var(--glass-border))',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
          <div
            style={{
              width: isMobile ? '36px' : '40px',
              height: isMobile ? '36px' : '40px',
              borderRadius: '9999px',
              background: avatar ? `url(${avatar}) center/cover` : 'var(--surface-3)',
              border: '1px solid var(--border-color, var(--glass-border))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '0.95rem',
              fontWeight: 600,
              color: 'var(--text-primary)',
              flexShrink: 0,
            }}
          >
            {!avatar && userName.charAt(0).toUpperCase()}
          </div>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: isMobile ? '1.25rem' : '1.45rem', margin: 0, fontWeight: 600, letterSpacing: '-0.01em' }}>
              {getGreeting()}, {userName}
            </h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '2px', flexWrap: 'wrap' }}>
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
                {format(new Date(), isMobile ? 'EEE, MMM d' : 'EEEE, MMMM d, yyyy')}
              </span>
              <span style={{ color: 'var(--text-secondary)', opacity: 0.4 }}>•</span>
              <LiveClock />
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(4, auto)',
              gap: '8px',
              width: isMobile ? '100%' : 'auto',
            }}
          >
            <button type="button" className="glass-button primary" onClick={() => setActiveTab('tasks')}>
              <Plus size={15} /> New Task
            </button>
            <button type="button" className="glass-button" onClick={() => setActiveTab('focus')}>
              <Play size={15} /> Focus
            </button>
            <button type="button" className="glass-button" onClick={() => setActiveTab('notes')}>
              <PenTool size={15} /> Note
            </button>
            <button type="button" className="glass-button" onClick={() => setActiveTab('journal')}>
              <BookOpen size={15} /> Journal
            </button>
          </div>
          {!isMobile && (
            <button
              type="button"
              className={`glass-button ${isEditMode ? 'primary' : ''}`}
              onClick={() => setIsEditMode(!isEditMode)}
              aria-label={isEditMode ? 'Done customizing dashboard' : 'Customize dashboard'}
              title={isEditMode ? 'Finish customizing layout' : 'Customize dashboard widgets and layout'}
            >
              {isEditMode ? <Check size={14} /> : <Sliders size={14} />}
              {isEditMode ? 'Done' : 'Customize'}
            </button>
          )}
        </div>
      </div>

      {isEditMode && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
            padding: '10px 14px',
            background: 'var(--surface-2, var(--glass-bg))',
            border: '1px solid var(--accent-primary)',
            borderRadius: 'var(--shape-radius-sm, 7px)',
          }}
        >
          <span style={{ fontSize: '0.84rem', color: 'var(--text-primary)' }}>
            Drag cards to reorder, or use S/M/L/Full and the bottom-right corner handle to resize.
          </span>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {hiddenWidgets
              .filter((w) => w.id !== 'clock' && w.id !== 'quote')
              .map((hw) => (
                <button
                  key={hw.id}
                  type="button"
                  onClick={() => toggleWidgetVisibility(hw.id)}
                  className="glass-button"
                  style={{ fontSize: '0.78rem', padding: '4px 10px' }}
                >
                  <Plus size={12} /> {hw.label}
                </button>
              ))}
            <button
              type="button"
              onClick={() => setIsCustomizerOpen(true)}
              className="glass-button"
              style={{ fontSize: '0.8rem' }}
            >
              <Sliders size={13} /> Visibility & Order
            </button>
            {savedCustomDashboardWidgets && (
              <button
                type="button"
                onClick={applyCustomDashboardPreset}
                className="glass-button"
                style={{ fontSize: '0.8rem' }}
                title="Restore your last custom dragged layout"
              >
                Restore Custom Preset
              </button>
            )}
            <button type="button" onClick={resetDashboardWidgets} className="glass-button" style={{ fontSize: '0.8rem' }}>
              <RotateCcw size={13} /> Reset Layout
            </button>
            <button type="button" onClick={() => setIsEditMode(false)} className="glass-button primary" style={{ fontSize: '0.8rem' }}>
              <Check size={13} /> Done
            </button>
          </div>
        </div>
      )}

      {visibleWidgets.length === 0 ? (
        <GlassPanel style={{ textAlign: 'center', padding: '40px 24px' }}>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '14px', fontSize: '0.92rem' }}>
            All dashboard panels are currently hidden.
          </p>
          <button type="button" onClick={resetDashboardWidgets} className="glass-button primary">
            <RotateCcw size={15} /> Restore Default Layout
          </button>
        </GlassPanel>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setActiveDragId(null)}
        >
          <SortableContext items={visibleWidgets.map((w) => w.id)} strategy={rectSortingStrategy}>
            <div
              ref={gridRef}
              className="dashboard-widgets-grid"
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? '1fr' : 'repeat(12, minmax(0, 1fr))',
                gridAutoRows: isMobile ? undefined : 'minmax(240px, auto)',
                gridAutoFlow: isMobile ? undefined : 'dense',
                gap: isMobile ? '12px' : '16px',
                alignItems: 'stretch',
                width: '100%',
              }}
            >
              {visibleWidgets.map((widget, index) => (
                <SortableWidget
                  key={widget.id}
                  widget={widget}
                  index={index}
                  totalWidgets={visibleWidgets.length}
                  isEditMode={isEditMode}
                  isMobile={isMobile}
                  gridContainerRef={gridRef}
                  onMoveUp={() => {
                    if (index > 0) {
                      reorderWidgets(widget.id, visibleWidgets[index - 1].id);
                      saveCustomDashboardPreset();
                    }
                  }}
                  onMoveDown={() => {
                    if (index < visibleWidgets.length - 1) {
                      reorderWidgets(widget.id, visibleWidgets[index + 1].id);
                      saveCustomDashboardPreset();
                    }
                  }}
                  onToggleVisibility={() => {
                    toggleWidgetVisibility(widget.id);
                    saveCustomDashboardPreset();
                  }}
                  onResize={(nextCol, nextRow) => handleWidgetResize(widget.id, nextCol, nextRow)}
                >
                  {({ colSpan, rowSpan }) => renderWidgetContent(widget, colSpan, rowSpan)}
                </SortableWidget>
              ))}
            </div>
          </SortableContext>

          <DragOverlay>
            {activeDragId ? (
              <div
                style={{
                  padding: '12px 16px',
                  background: 'var(--surface-2, var(--glass-bg))',
                  border: '1px solid var(--accent-primary)',
                  borderRadius: 'var(--shape-radius, 10px)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  color: 'var(--text-primary)',
                  fontWeight: 600,
                  fontSize: '0.88rem',
                  pointerEvents: 'none',
                }}
              >
                <GripVertical size={16} color="var(--accent-primary)" />
                <span>{dashboardWidgets.find((w) => w.id === activeDragId)?.label || 'Widget'}</span>
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      <DashboardCustomizer
        isOpen={isCustomizerOpen}
        onClose={() => setIsCustomizerOpen(false)}
        onEnterEditMode={() => setIsEditMode(true)}
      />
    </div>
  );
};

export default Dashboard;
