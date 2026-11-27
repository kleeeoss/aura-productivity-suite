import { useState, useMemo } from 'react';
import { GlassPanel } from '../components/GlassPanel';
import { SegmentedControl } from '../components/ui';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar, Legend } from 'recharts';
import { useFocusStore } from '../store/useFocusStore';
import { useTaskStore } from '../store/useTaskStore';
import { useHabitStore } from '../store/useHabitStore';
import { getTrendData, getHeatmapData, getCategoryDistribution, buildHeatmapGrid } from '../utils/statisticsAggregator';

const getHeatmapColor = (count: number) => {
  if (count === 0) return 'var(--surface-2, rgba(255, 255, 255, 0.05))';
  if (count < 3) return 'rgba(99, 102, 241, 0.35)';
  if (count < 6) return 'rgba(99, 102, 241, 0.65)';
  return 'var(--accent-primary)';
};

const CATEGORY_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4'];

const Statistics = () => {
  const { pomodorosCompletedToday, sessionHistory, dailyFocusHours, totalFocusTime } = useFocusStore();
  const { tasks } = useTaskStore();
  const { habits } = useHabitStore();
  const activeTasks = useMemo(() => tasks.filter((t) => !t.deletedAt), [tasks]);
  const activeHabits = useMemo(() => habits.filter((h) => !h.deletedAt), [habits]);
  const [timeRange, setTimeRange] = useState<'week' | 'month' | 'year'>('week');

  const completedTasks = activeTasks.filter((t) => t.status === 'done').length;

  const activeChartData = useMemo(
    () => getTrendData(sessionHistory, activeTasks, timeRange),
    [sessionHistory, activeTasks, timeRange]
  );

  const heatmapData = useMemo(() => {
    const habitDates = activeHabits.flatMap((h) => h.completedDates);
    const taskDates = activeTasks
      .filter((t) => t.status === 'done' && t.completedAt)
      .map((t) => t.completedAt as string);
    return getHeatmapData(dailyFocusHours, habitDates, taskDates);
  }, [dailyFocusHours, activeHabits, activeTasks]);

  const heatmapGrid = useMemo(() => buildHeatmapGrid(heatmapData), [heatmapData]);
  const monthByColumn = useMemo(() => {
    const map = new Map<number, string>();
    for (const item of heatmapGrid.monthLabels) {
      map.set(item.colIndex, item.label);
    }
    return map;
  }, [heatmapGrid.monthLabels]);

  const categoryData = useMemo(() => getCategoryDistribution(sessionHistory), [sessionHistory]);

  const pieData = useMemo(
    () =>
      [
        { name: 'To Do', value: activeTasks.filter((t) => t.status === 'todo').length, color: '#f59e0b' },
        { name: 'In Progress', value: activeTasks.filter((t) => t.status === 'in-progress').length, color: '#3b82f6' },
        { name: 'Done', value: completedTasks, color: '#10b981' },
      ].filter((d) => d.value > 0),
    [activeTasks, completedTasks]
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', height: '100%', overflowY: 'auto', paddingBottom: '28px' }}>
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
          paddingBottom: '12px',
          borderBottom: '1px solid var(--border-color, var(--glass-border))',
        }}
      >
        <div>
          <h1 style={{ fontSize: '1.5rem', margin: 0, fontWeight: 600 }}>Statistics</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', margin: '2px 0 0' }}>
            Live analytics from your focus sessions, tasks, and habits.
          </p>
        </div>

        <SegmentedControl
          ariaLabel="Statistics time range"
          value={timeRange}
          onChange={(val) => setTimeRange(val as 'week' | 'month' | 'year')}
          options={[
            { value: 'week', label: 'Week' },
            { value: 'month', label: 'Month' },
            { value: 'year', label: 'Year' },
          ]}
        />
      </header>

      {/* Compact Tabular KPI Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px' }}>
        <GlassPanel style={{ padding: '16px' }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Pomodoros Today
          </div>
          <div className="tabular-nums" style={{ fontSize: '2.1rem', fontWeight: 700, color: 'var(--accent-primary)', marginTop: '6px' }}>
            {pomodorosCompletedToday}
          </div>
        </GlassPanel>

        <GlassPanel style={{ padding: '16px' }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Tasks Completed
          </div>
          <div className="tabular-nums" style={{ fontSize: '2.1rem', fontWeight: 700, color: 'var(--success)', marginTop: '6px' }}>
            {completedTasks}
          </div>
        </GlassPanel>

        <GlassPanel style={{ padding: '16px' }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Total Focus Logged
          </div>
          <div className="tabular-nums" style={{ fontSize: '2.1rem', fontWeight: 700, color: 'var(--warning)', marginTop: '6px' }}>
            {totalFocusTime}m
          </div>
        </GlassPanel>
      </div>

      {/* Charts */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: '16px' }}>
        <GlassPanel style={{ display: 'flex', flexDirection: 'column', padding: '18px' }}>
          <h3 style={{ margin: '0 0 16px 0', fontSize: '0.95rem', fontWeight: 600 }}>
            {timeRange === 'week' ? 'Weekly' : timeRange === 'month' ? 'Monthly' : 'Quarterly'} Activity Trends
          </h3>
          <div style={{ minHeight: '230px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={activeChartData} margin={{ top: 5, right: 12, bottom: 5, left: -12 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color, var(--glass-border))" />
                <XAxis dataKey="name" stroke="var(--text-secondary)" fontSize={12} />
                <YAxis stroke="var(--text-secondary)" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    background: 'var(--surface-2, var(--glass-bg))',
                    border: '1px solid var(--border-color, var(--glass-border))',
                    borderRadius: '8px',
                    color: 'var(--text-primary)',
                  }}
                />
                <Legend />
                <defs>
                  <linearGradient id="colorPomodoros" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--accent-primary)" stopOpacity={0.5} />
                    <stop offset="95%" stopColor="var(--accent-primary)" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="colorTasks" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--success)" stopOpacity={0.5} />
                    <stop offset="95%" stopColor="var(--success)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <Area type="monotone" dataKey="pomodoros" stroke="var(--accent-primary)" fillOpacity={1} fill="url(#colorPomodoros)" strokeWidth={2} />
                <Area type="monotone" dataKey="tasks" stroke="var(--success)" fillOpacity={1} fill="url(#colorTasks)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </GlassPanel>

        <GlassPanel style={{ display: 'flex', flexDirection: 'column', padding: '18px' }}>
          <h3 style={{ margin: '0 0 16px 0', fontSize: '0.95rem', fontWeight: 600 }}>Focus Time (Minutes)</h3>
          <div style={{ minHeight: '230px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={activeChartData} margin={{ top: 5, right: 12, bottom: 5, left: -12 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color, var(--glass-border))" vertical={false} />
                <XAxis dataKey="name" stroke="var(--text-secondary)" fontSize={12} />
                <YAxis stroke="var(--text-secondary)" fontSize={12} />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                  contentStyle={{
                    background: 'var(--surface-2, var(--glass-bg))',
                    border: '1px solid var(--border-color, var(--glass-border))',
                    borderRadius: '8px',
                    color: 'var(--text-primary)',
                  }}
                />
                <Bar dataKey="focusTime" fill="var(--warning)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassPanel>
      </div>

      {/* Distribution + Compact 12px Heatmap */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: '16px' }}>
        <GlassPanel style={{ padding: '18px' }}>
          <h3 style={{ margin: '0 0 14px 0', fontSize: '0.95rem', fontWeight: 600 }}>Task Status Distribution</h3>
          {pieData.length > 0 ? (
            <div style={{ minHeight: '220px', display: 'flex', justifyContent: 'center' }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={pieData} innerRadius={56} outerRadius={84} paddingAngle={4} dataKey="value">
                    {pieData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      background: 'var(--surface-2, var(--glass-bg))',
                      border: '1px solid var(--border-color, var(--glass-border))',
                      borderRadius: '8px',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '220px', color: 'var(--text-secondary)', fontSize: '0.86rem' }}>
              No tasks logged yet.
            </div>
          )}
        </GlassPanel>

        <GlassPanel
          data-testid="statistics-heatmap"
          style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '14px' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600 }}>Deep Work Heatmap (90 Days)</h3>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>Daily intensity</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', width: '100%' }}>
            {/* Top Month Labels */}
            <div style={{ display: 'grid', gridTemplateColumns: '32px minmax(0, 1fr)', gap: '8px', alignItems: 'center' }}>
              <div />
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${Math.max(1, heatmapGrid.columns.length)}, minmax(0, 1fr))`,
                  gap: '4px',
                }}
              >
                {heatmapGrid.columns.map((_, colIdx) => (
                  <span
                    key={colIdx}
                    style={{
                      fontSize: '0.7rem',
                      color: 'var(--text-secondary)',
                      fontWeight: 500,
                      whiteSpace: 'nowrap',
                      overflow: 'visible',
                    }}
                  >
                    {monthByColumn.get(colIdx) || ''}
                  </span>
                ))}
              </div>
            </div>

            {/* Weekday Gutter + Proportional 7-Row Calendar Matrix */}
            <div style={{ display: 'grid', gridTemplateColumns: '32px minmax(0, 1fr)', gap: '8px', alignItems: 'stretch' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateRows: 'repeat(7, minmax(0, 1fr))',
                  gap: '4px',
                  fontSize: '0.68rem',
                  color: 'var(--text-secondary)',
                  alignItems: 'center',
                }}
              >
                {['', 'Mon', '', 'Wed', '', 'Fri', ''].map((dayLabel, rowIdx) => (
                  <span key={rowIdx} style={{ lineHeight: 1 }}>
                    {dayLabel}
                  </span>
                ))}
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${Math.max(1, heatmapGrid.columns.length)}, minmax(0, 1fr))`,
                  gap: '4px',
                  width: '100%',
                }}
              >
                {heatmapGrid.columns.map((column, colIdx) => (
                  <div
                    key={colIdx}
                    style={{
                      display: 'grid',
                      gridTemplateRows: 'repeat(7, minmax(0, 1fr))',
                      gap: '4px',
                    }}
                  >
                    {column.map((day, rowIdx) =>
                      day ? (
                        <div
                          key={day.date}
                          title={`${day.date}: ${day.count} activities (${day.focusMinutes}m focus)`}
                          style={{
                            width: '100%',
                            aspectRatio: '1',
                            minHeight: '10px',
                            background: getHeatmapColor(day.count),
                            borderRadius: '3px',
                            border: '1px solid var(--border-color, var(--glass-border))',
                          }}
                        />
                      ) : (
                        <div
                          key={`empty-${colIdx}-${rowIdx}`}
                          aria-hidden="true"
                          style={{
                            width: '100%',
                            aspectRatio: '1',
                            minHeight: '10px',
                          }}
                        />
                      )
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Aligned Legend Directly Beneath Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: '32px minmax(0, 1fr)', gap: '8px', marginTop: '4px' }}>
              <div />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                <span className="tabular-nums">Last 90 days</span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <span>Less</span>
                  <div style={{ width: '11px', height: '11px', background: getHeatmapColor(0), borderRadius: '2px', border: '1px solid var(--border-color, var(--glass-border))' }} />
                  <div style={{ width: '11px', height: '11px', background: getHeatmapColor(2), borderRadius: '2px' }} />
                  <div style={{ width: '11px', height: '11px', background: getHeatmapColor(5), borderRadius: '2px' }} />
                  <div style={{ width: '11px', height: '11px', background: getHeatmapColor(8), borderRadius: '2px' }} />
                  <span>More</span>
                </div>
              </div>
            </div>
          </div>
        </GlassPanel>
      </div>

      {categoryData.length > 0 && categoryData.some((c) => c.value > 0) && (
        <GlassPanel style={{ padding: '18px' }}>
          <h3 style={{ margin: '0 0 12px 0', fontSize: '0.95rem', fontWeight: 600 }}>Focus Category Distribution</h3>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            {categoryData.map((cat, idx) => (
              <div
                key={cat.name}
                style={{
                  padding: '10px 14px',
                  background: 'var(--surface-2, var(--glass-bg))',
                  borderRadius: 'var(--shape-radius-sm, 7px)',
                  border: '1px solid var(--border-color, var(--glass-border))',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                }}
              >
                <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: CATEGORY_COLORS[idx % CATEGORY_COLORS.length] }} />
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>{cat.name}</div>
                  <div className="tabular-nums" style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    {cat.value} sessions · {cat.minutes}m
                  </div>
                </div>
              </div>
            ))}
          </div>
        </GlassPanel>
      )}
    </div>
  );
};

export default Statistics;
