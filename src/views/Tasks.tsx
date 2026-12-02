import React, { useState, useMemo, useEffect } from 'react';
import { GlassPanel } from '../components/GlassPanel';
import { useTaskStore, type Task, type TaskStatus } from '../store/useTaskStore';
import { useProjectStore } from '../store/useProjectStore';
import { formatRecurrenceLabel, resolveNaturalTaskFields } from '../utils/taskParser';
import {
  Plus,
  Trash2,
  CheckCircle,
  Circle,
  Clock,
  Tag as TagIcon,
  ListTodo,
  Search,
  Check,
  ArrowRight,
  ArrowLeft,
  RotateCcw,
  Repeat,
} from 'lucide-react';
import { DndContext, DragOverlay, closestCorners, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import type { DragStartEvent, DragEndEvent } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import TaskDetailsPanel from '../components/TaskDetailsPanel';
import { useToast } from '../contexts/ToastContext';
import { SegmentedControl, Select } from '../components/ui';

const COLUMNS: { id: TaskStatus; label: string }[] = [
  { id: 'todo', label: 'To Do' },
  { id: 'in-progress', label: 'In Progress' },
  { id: 'done', label: 'Done' },
];

type MobileTaskTab = 'all' | TaskStatus;

const PRIORITY_FILTER_OPTIONS = [
  { value: 'all', label: 'All Priorities' },
  { value: 'high', label: 'High Priority' },
  { value: 'medium', label: 'Medium Priority' },
  { value: 'low', label: 'Low Priority' },
];

const PRIORITY_COLORS: Record<Task['priority'], string> = {
  high: '#ef4444',
  medium: '#f59e0b',
  low: '#64748b',
};

const SortableTask = React.memo(({ task, onClick, isMobile }: { task: Task; onClick: () => void; isMobile?: boolean }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id });
  const { deleteTask, moveTask } = useTaskStore();
  const projects = useProjectStore((s) => s.projects);
  const { toast } = useToast();
  const project = projects.find((p) => p.id === task.projectId);

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.45 : 1,
    zIndex: isDragging ? 10 : 1,
    cursor: 'grab',
  };

  const completedSubtasks = task.subtasks?.filter((s) => s.completed).length || 0;
  const totalSubtasks = task.subtasks?.length || 0;

  return (
    <div
      ref={setNodeRef}
      style={{
        ...style,
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        padding: '11px 12px',
        background: 'var(--surface-2, var(--glass-bg))',
        borderRadius: 'var(--shape-radius-sm, 7px)',
        border: '1px solid var(--border-color, var(--glass-border))',
      }}
      {...attributes}
      {...listeners}
      onClick={onClick}
    >
      {task.colorLabel && (
        <div style={{ width: '28px', height: '3px', borderRadius: '2px', background: task.colorLabel }} />
      )}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
          <button
            type="button"
            style={{ flexShrink: 0, display: 'flex', alignItems: 'center', background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px' }}
            onClick={(e) => {
              e.stopPropagation();
              const nextStatus = task.status === 'done' ? 'todo' : 'done';
              moveTask(task.id, nextStatus);
              toast(nextStatus === 'done' ? 'Task completed' : 'Task reopened', 'info');
            }}
            title={task.status === 'done' ? 'Mark To Do' : 'Mark Done'}
            aria-label={task.status === 'done' ? `Reopen ${task.title}` : `Complete ${task.title}`}
          >
            {task.status === 'done' ? (
              <CheckCircle color="var(--success)" size={16} />
            ) : (
              <Circle color="var(--text-secondary)" size={16} />
            )}
          </button>
          <span
            style={{
              minWidth: 0,
              wordBreak: 'break-word',
              overflowWrap: 'break-word',
              fontWeight: 500,
              fontSize: '0.9rem',
              textDecoration: task.status === 'done' ? 'line-through' : 'none',
              color: task.status === 'done' ? 'var(--text-secondary)' : 'var(--text-primary)',
            }}
          >
            {task.title}
          </span>
        </div>
        <button
          type="button"
          className="glass-button"
          style={{
            padding: '4px',
            minWidth: '30px',
            minHeight: '30px',
            minBlockSize: '30px',
            color: 'var(--text-secondary)',
            border: 'none',
            background: 'transparent',
            flexShrink: 0,
          }}
          onClick={(e) => {
            e.stopPropagation();
            deleteTask(task.id);
            toast('Task deleted', 'info');
          }}
          title="Delete task"
          aria-label={`Delete ${task.title}`}
        >
          <Trash2 size={14} />
        </button>
      </div>

      {isMobile && (
        <div style={{ display: 'flex', gap: '6px', marginTop: '2px', flexWrap: 'wrap' }} onClick={(e) => e.stopPropagation()}>
          {task.status === 'todo' && (
            <>
              <button
                type="button"
                className="glass-button"
                style={{ padding: '4px 10px', fontSize: '0.78rem', minHeight: '36px' }}
                onClick={() => {
                  moveTask(task.id, 'in-progress');
                  toast('Moved to In Progress', 'info');
                }}
              >
                <ArrowRight size={13} /> Start
              </button>
              <button
                type="button"
                className="glass-button primary"
                style={{ padding: '4px 10px', fontSize: '0.78rem', minHeight: '36px' }}
                onClick={() => {
                  moveTask(task.id, 'done');
                  toast('Task completed', 'success');
                }}
              >
                <Check size={13} /> Done
              </button>
            </>
          )}
          {task.status === 'in-progress' && (
            <>
              <button
                type="button"
                className="glass-button"
                style={{ padding: '4px 10px', fontSize: '0.78rem', minHeight: '36px' }}
                onClick={() => {
                  moveTask(task.id, 'todo');
                  toast('Moved back to To Do', 'info');
                }}
              >
                <ArrowLeft size={13} /> To Do
              </button>
              <button
                type="button"
                className="glass-button primary"
                style={{ padding: '4px 10px', fontSize: '0.78rem', minHeight: '36px' }}
                onClick={() => {
                  moveTask(task.id, 'done');
                  toast('Task completed', 'success');
                }}
              >
                <Check size={13} /> Done
              </button>
            </>
          )}
          {task.status === 'done' && (
            <>
              <button
                type="button"
                className="glass-button"
                style={{ padding: '4px 10px', fontSize: '0.78rem', minHeight: '36px' }}
                onClick={() => {
                  moveTask(task.id, 'in-progress');
                  toast('Reopened to In Progress', 'info');
                }}
              >
                <RotateCcw size={13} /> In Progress
              </button>
              <button
                type="button"
                className="glass-button"
                style={{ padding: '4px 10px', fontSize: '0.78rem', minHeight: '36px' }}
                onClick={() => {
                  moveTask(task.id, 'todo');
                  toast('Moved to To Do', 'info');
                }}
              >
                <ArrowLeft size={13} /> To Do
              </button>
            </>
          )}
        </div>
      )}

      {(task.tags?.length > 0 || totalSubtasks > 0 || task.estimatedDuration || task.dueDate || task.priority !== 'medium' || task.recurrence || project) && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              textTransform: 'capitalize',
            }}
          >
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: PRIORITY_COLORS[task.priority] }} />
            {task.priority}
          </span>
          {project && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', background: 'var(--surface-3, var(--glass-hover))', padding: '1px 6px', borderRadius: '4px' }}>
              <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: project.color }} />
              {project.name}
            </span>
          )}
          {task.recurrence && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', background: 'var(--surface-3, var(--glass-hover))', padding: '1px 6px', borderRadius: '4px', color: 'var(--accent-primary)' }}>
              <Repeat size={10} /> {formatRecurrenceLabel(task.recurrence)}
            </span>
          )}
          {task.dueDate && (
            <span className="tabular-nums" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: new Date(task.dueDate) < new Date() ? 'var(--danger)' : 'inherit' }}>
              <Clock size={11} /> {new Date(task.dueDate).toLocaleDateString()}
            </span>
          )}
          {task.estimatedDuration && (
            <span className="tabular-nums" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <Clock size={11} /> {task.estimatedDuration}m
            </span>
          )}
          {totalSubtasks > 0 && (
            <span className="tabular-nums" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <ListTodo size={11} /> {completedSubtasks}/{totalSubtasks}
            </span>
          )}
          {task.tags?.map((tag) => (
            <span key={tag} style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', background: 'var(--surface-3, var(--glass-hover))', padding: '1px 6px', borderRadius: '4px' }}>
              <TagIcon size={10} /> {tag}
            </span>
          ))}
        </div>
      )}
    </div>
  );
});

const Tasks = () => {
  const { tasks, addTask, moveTask, deleteTask } = useTaskStore();
  const projects = useProjectStore((s) => s.projects);
  const activeTasks = useMemo(() => tasks.filter((t) => !t.deletedAt), [tasks]);

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [literalInputMode, setLiteralInputMode] = useState(false);
  const [inlineDraftColumn, setInlineDraftColumn] = useState<TaskStatus | null>(null);
  const [inlineDraftTitle, setInlineDraftTitle] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [projectFilter, setProjectFilter] = useState('all');
  const [viewMode, setViewMode] = useState<'board' | 'list'>('board');

  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeDetailsId, setActiveDetailsId] = useState<string | null>(null);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 768 : false
  );
  const [activeMobileTab, setActiveMobileTab] = useState<MobileTaskTab>('all');
  const { toast } = useToast();

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const projectFilterOptions = useMemo(
    () => [
      { value: 'all', label: 'All Projects' },
      { value: 'none', label: 'No Project' },
      ...projects.map((p) => ({ value: p.id, label: p.name })),
    ],
    [projects]
  );

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeTasks.filter((t) => {
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (projectFilter === 'none' && t.projectId !== null) return false;
      if (projectFilter !== 'all' && projectFilter !== 'none' && t.projectId !== projectFilter) {
        return false;
      }
      if (q && !t.title.toLowerCase().includes(q) && !t.category.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [activeTasks, priorityFilter, projectFilter, searchQuery]);

  const parsedQuickTask = useMemo(() => {
    if (literalInputMode || !newTaskTitle.trim()) return null;
    return resolveNaturalTaskFields(newTaskTitle, projects);
  }, [newTaskTitle, literalInputMode, projects]);

  const createTaskInStatus = (rawTitle: string, status: TaskStatus) => {
    if (!rawTitle.trim()) return;
    if (literalInputMode) {
      addTask({
        title: rawTitle.trim(),
        description: '',
        status,
        priority: 'medium',
        projectId: null,
        category: 'General',
        dueDate: null,
        estimatedDuration: null,
        tags: [],
        notes: '',
        subtasks: [],
        recurrence: null,
      });
    } else {
      const parsed = resolveNaturalTaskFields(rawTitle, projects);
      addTask({
        title: parsed.title || rawTitle.trim(),
        description: '',
        status,
        priority: parsed.priority,
        projectId: parsed.projectId,
        category: parsed.projectName || 'General',
        dueDate: parsed.dueDate,
        estimatedDuration: null,
        tags: parsed.tags,
        notes: '',
        subtasks: [],
        recurrence: parsed.recurrence,
      });
    }
    toast('Task created', 'success');
  };

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    const targetStatus: TaskStatus = isMobile
      ? activeMobileTab === 'all'
        ? 'todo'
        : activeMobileTab
      : 'todo';
    createTaskInStatus(newTaskTitle, targetStatus);
    setNewTaskTitle('');
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);
    if (!over) return;

    const dragId = active.id as string;
    const overId = over.id as string;
    const overIsColumn = COLUMNS.some((c) => c.id === overId);
    const targetStatus = overIsColumn
      ? (overId as TaskStatus)
      : activeTasks.find((t) => t.id === overId)?.status;

    if (targetStatus && dragId !== overId) {
      moveTask(dragId, targetStatus);
    }
  };

  const activeTask = activeTasks.find((t) => t.id === activeId);

  const mobileVisibleTasks = useMemo(() => {
    if (activeMobileTab === 'all') return filteredTasks;
    return filteredTasks.filter((t) => t.status === activeMobileTab);
  }, [filteredTasks, activeMobileTab]);

  return (
    <div
      className={`tasks-view-container ${activeDetailsId ? 'details-open' : ''}`}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        height: '100%',
        minHeight: 0,
        width: '100%',
        maxWidth: '100%',
        marginRight: !isMobile && activeDetailsId ? '410px' : '0px',
        transition: 'margin-right 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
      }}
    >
      {/* Unified Header + Controls */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: isMobile ? 'stretch' : 'center',
          flexDirection: isMobile ? 'column' : 'row',
          gap: '12px',
          flexShrink: 0,
          paddingBottom: '12px',
          borderBottom: '1px solid var(--border-color, var(--glass-border))',
        }}
      >
        <div>
          <h1 style={{ fontSize: isMobile ? '1.35rem' : '1.5rem', margin: 0, fontWeight: 600 }}>Tasks</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', margin: '2px 0 0' }}>
            {activeTasks.filter((t) => t.status !== 'done').length} open · {activeTasks.filter((t) => t.status === 'done').length} completed
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', minWidth: isMobile ? '100%' : '190px', flex: isMobile ? '1 1 100%' : undefined }}>
            <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
            <input
              type="text"
              className="glass-input"
              placeholder="Filter tasks..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ paddingLeft: '30px' }}
              aria-label="Filter tasks"
            />
          </div>

          <div style={{ width: isMobile ? '100%' : '155px' }}>
            <Select
              ariaLabel="Filter by priority"
              value={priorityFilter}
              onChange={setPriorityFilter}
              options={PRIORITY_FILTER_OPTIONS}
            />
          </div>

          <div style={{ width: isMobile ? '100%' : '155px' }}>
            <Select
              ariaLabel="Filter by project"
              value={projectFilter}
              onChange={setProjectFilter}
              options={projectFilterOptions}
            />
          </div>

          {!isMobile && (
            <SegmentedControl
              ariaLabel="Tasks layout mode"
              value={viewMode}
              onChange={(v) => setViewMode(v as 'board' | 'list')}
              options={[
                { value: 'board', label: 'Board' },
                { value: 'list', label: 'List' },
              ]}
            />
          )}
        </div>
      </div>

      {/* Quick Add Input (Mobile & Desktop List view — Desktop Board uses column header + Add) */}
      {(isMobile || viewMode === 'list') && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flexShrink: 0, width: '100%' }}>
          <form onSubmit={handleAddTask} style={{ display: 'flex', gap: '8px', width: '100%' }}>
            <input
              type="text"
              className="glass-input"
              placeholder={
                isMobile && activeMobileTab !== 'all'
                  ? `Add task to ${COLUMNS.find((c) => c.id === activeMobileTab)?.label}...`
                  : 'New task title (supports tomorrow !high @Project #tag every week)...'
              }
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              style={{ flex: 1, minWidth: 0 }}
            />
            <button
              type="button"
              className={`glass-button ${literalInputMode ? 'primary' : ''}`}
              onClick={() => setLiteralInputMode((v) => !v)}
              title="Toggle Literal mode (disable smart date/priority/project parsing)"
              style={{ whiteSpace: 'nowrap', fontSize: '0.78rem' }}
            >
              Literal
            </button>
            <button type="submit" className="glass-button primary" style={{ whiteSpace: 'nowrap' }}>
              <Plus size={16} /> Add Task
            </button>
          </form>
          {parsedQuickTask && parsedQuickTask.matchedTokens.length > 0 && (
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
              {parsedQuickTask.dueDate && (
                <span style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '999px', background: 'var(--surface-2)', border: '1px solid var(--border-color)' }}>
                  Due: {parsedQuickTask.dueDate}
                </span>
              )}
              {parsedQuickTask.priority !== 'medium' && (
                <span style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '999px', background: 'var(--surface-2)', border: '1px solid var(--border-color)' }}>
                  {parsedQuickTask.priority.toUpperCase()}
                </span>
              )}
              {parsedQuickTask.projectName && (
                <span style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '999px', background: 'var(--surface-2)', border: '1px solid var(--border-color)' }}>
                  @{parsedQuickTask.projectName}
                </span>
              )}
              {parsedQuickTask.tags.map((tag) => (
                <span key={tag} style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '999px', background: 'var(--surface-2)' }}>
                  #{tag}
                </span>
              ))}
              {parsedQuickTask.recurrence && (
                <span style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '999px', background: 'var(--surface-2)', border: '1px solid var(--accent-primary)' }}>
                  {formatRecurrenceLabel(parsedQuickTask.recurrence)}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Mobile 4-tab Filter Bar (All | To Do | In Progress | Done) */}
      {isMobile && (
        <div style={{ flexShrink: 0 }}>
          <SegmentedControl
            ariaLabel="Task board columns"
            value={activeMobileTab}
            onChange={(val) => setActiveMobileTab(val as MobileTaskTab)}
            options={[
              { value: 'all', label: `All (${filteredTasks.length})` },
              ...COLUMNS.map((col) => ({
                value: col.id,
                label: `${col.label} (${filteredTasks.filter((t) => t.status === col.id).length})`,
              })),
            ]}
          />
        </div>
      )}

      {/* Content Area */}
      {isMobile ? (
        <div
          className="task-column-scroll"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
          }}
        >
          {mobileVisibleTasks.length === 0 ? (
            <GlassPanel style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
              No matching tasks.
            </GlassPanel>
          ) : (
            <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
              <SortableContext items={mobileVisibleTasks.map((t) => t.id)}>
                {mobileVisibleTasks.map((task) => (
                  <SortableTask key={task.id} task={task} onClick={() => setActiveDetailsId(task.id)} isMobile />
                ))}
              </SortableContext>
            </DndContext>
          )}
        </div>
      ) : viewMode === 'list' ? (
        <GlassPanel className="tasks-list-view" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '8px' }}>
          {filteredTasks.length === 0 ? (
            <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
              No tasks match the current filter.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {filteredTasks.map((task, idx) => {
                const project = projects.find((p) => p.id === task.projectId);
                return (
                <div
                  key={task.id}
                  onClick={() => setActiveDetailsId(task.id)}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'auto 1fr 120px 100px 40px',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '10px 14px',
                    borderBottom: idx < filteredTasks.length - 1 ? '1px solid var(--border-color, var(--glass-border))' : 'none',
                    cursor: 'pointer',
                  }}
                >
                  <button
                    type="button"
                    style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px', display: 'flex' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      moveTask(task.id, task.status === 'done' ? 'todo' : 'done');
                    }}
                    aria-label={task.status === 'done' ? `Reopen ${task.title}` : `Complete ${task.title}`}
                  >
                    {task.status === 'done' ? (
                      <CheckCircle size={16} color="var(--success)" />
                    ) : (
                      <Circle size={16} color="var(--text-secondary)" />
                    )}
                  </button>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    <span
                      style={{
                        fontWeight: 500,
                        fontSize: '0.9rem',
                        textDecoration: task.status === 'done' ? 'line-through' : 'none',
                        color: task.status === 'done' ? 'var(--text-secondary)' : 'var(--text-primary)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {task.title}
                    </span>
                    {project && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.72rem', color: 'var(--text-secondary)', background: 'var(--surface-2)', padding: '1px 6px', borderRadius: '4px', flexShrink: 0 }}>
                        <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: project.color }} />
                        {project.name}
                      </span>
                    )}
                    {task.recurrence && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '0.72rem', color: 'var(--accent-primary)', background: 'var(--surface-2)', padding: '1px 6px', borderRadius: '4px', flexShrink: 0 }}>
                        <Repeat size={10} /> {formatRecurrenceLabel(task.recurrence)}
                      </span>
                    )}
                  </div>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    {COLUMNS.find((c) => c.id === task.status)?.label}
                  </span>
                  <span style={{ fontSize: '0.78rem', textTransform: 'capitalize', color: PRIORITY_COLORS[task.priority] }}>
                    {task.priority}
                  </span>
                  <button
                    type="button"
                    className="glass-button"
                    style={{ border: 'none', background: 'transparent', padding: '4px', minBlockSize: '30px', color: 'var(--text-secondary)' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteTask(task.id);
                    }}
                    aria-label={`Delete ${task.title}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                );
              })}
            </div>
          )}
        </GlassPanel>
      ) : (
        <div
          className="tasks-board-columns"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: '16px',
            flex: 1,
            minHeight: 0,
            width: '100%',
            alignItems: 'stretch',
          }}
        >
          <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
            {COLUMNS.map((column) => {
              const columnTasks = filteredTasks.filter((t) => t.status === column.id);
              return (
                <GlassPanel
                  key={column.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                    height: '100%',
                    minHeight: 0,
                    overflow: 'hidden',
                    padding: '14px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      paddingBottom: '8px',
                      borderBottom: '1px solid var(--border-color, var(--glass-border))',
                      flexShrink: 0,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <h3 style={{ margin: 0, textTransform: 'uppercase', fontSize: '0.78rem', letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
                        {column.label}
                      </h3>
                      <span className="tabular-nums" style={{ background: 'var(--surface-2, var(--glass-hover))', padding: '1px 7px', borderRadius: '999px', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                        {columnTasks.length}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="glass-button"
                      style={{ padding: '4px 8px', minBlockSize: '28px', fontSize: '0.76rem', border: 'none', background: 'transparent' }}
                      onClick={() => {
                        setInlineDraftColumn(column.id);
                        setInlineDraftTitle('');
                      }}
                      title={`Add task to ${column.label}`}
                    >
                      <Plus size={14} /> Add
                    </button>
                  </div>

                  {inlineDraftColumn === column.id && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        createTaskInStatus(inlineDraftTitle, column.id);
                        setInlineDraftTitle('');
                        setInlineDraftColumn(null);
                      }}
                      style={{ display: 'flex', gap: '6px', flexShrink: 0 }}
                    >
                      <input
                        autoFocus
                        type="text"
                        className="glass-input"
                        placeholder={`Add to ${column.label}...`}
                        value={inlineDraftTitle}
                        onChange={(e) => setInlineDraftTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setInlineDraftColumn(null);
                        }}
                      />
                      <button type="submit" className="glass-button primary" style={{ padding: '6px 10px' }}>
                        <Plus size={14} />
                      </button>
                    </form>
                  )}

                  <SortableContext items={columnTasks.map((t) => t.id)}>
                    <div
                      className="task-column-scroll"
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px',
                        flex: 1,
                        minHeight: '120px',
                        overflowY: 'auto',
                        paddingRight: '4px',
                      }}
                    >
                      {columnTasks.length === 0 ? (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            height: '100%',
                            minHeight: '100px',
                            padding: '24px 12px',
                            color: 'var(--text-secondary)',
                            fontSize: '0.82rem',
                          }}
                        >
                          No tasks in {column.label}
                        </div>
                      ) : (
                        columnTasks.map((task) => (
                          <SortableTask key={task.id} task={task} onClick={() => setActiveDetailsId(task.id)} />
                        ))
                      )}
                    </div>
                  </SortableContext>
                </GlassPanel>
              );
            })}

            <DragOverlay>
              {activeTask ? (
                <div style={{ padding: '10px 12px', background: 'var(--surface-2, var(--glass-bg))', borderRadius: 'var(--shape-radius-sm, 7px)', border: '1px solid var(--accent-primary)' }}>
                  <div style={{ fontWeight: 500, fontSize: '0.9rem' }}>{activeTask.title}</div>
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        </div>
      )}

      <TaskDetailsPanel taskId={activeDetailsId} onClose={() => setActiveDetailsId(null)} />
    </div>
  );
};

export default Tasks;
