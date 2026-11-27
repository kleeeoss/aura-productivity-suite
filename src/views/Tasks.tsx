import React, { useState, useMemo, useEffect } from 'react';
import { GlassPanel } from '../components/GlassPanel';
import { useTaskStore, type Task, type TaskStatus } from '../store/useTaskStore';
import { Plus, Trash2, CheckCircle, Circle, Clock, Tag as TagIcon, ListTodo } from 'lucide-react';
import { DndContext, DragOverlay, closestCorners, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import type { DragStartEvent, DragEndEvent } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import TaskDetailsPanel from '../components/TaskDetailsPanel';
import { useToast } from '../contexts/ToastContext';

const COLUMNS: { id: TaskStatus; label: string }[] = [
  { id: 'todo', label: 'To Do' },
  { id: 'in-progress', label: 'In Progress' },
  { id: 'done', label: 'Done' }
];

const SortableTask = React.memo(({ task, onClick, isMobile }: { task: Task, onClick: () => void, isMobile?: boolean }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id });
  const { deleteTask, moveTask } = useTaskStore();
  const { toast } = useToast();

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 10 : 1,
    cursor: 'grab'
  };

  const completedSubtasks = task.subtasks?.filter(s => s.completed).length || 0;
  const totalSubtasks = task.subtasks?.length || 0;

  return (
    <div 
      ref={setNodeRef} 
      style={{ ...style, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: '8px', padding: '12px', background: 'var(--glass-bg)', borderRadius: '8px', border: '1px solid var(--glass-border)' }}
      {...attributes} 
      {...listeners}
      onClick={onClick}
    >
      {task.colorLabel && (
        <div style={{ width: '32px', height: '4px', borderRadius: '2px', background: task.colorLabel, marginBottom: '4px' }} />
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
          >
            {task.status === 'done' ? <CheckCircle color="var(--success)" size={18} /> : <Circle color="var(--text-secondary)" size={18} />}
          </button>
          <span style={{ minWidth: 0, wordBreak: 'break-word', overflowWrap: 'break-word', fontWeight: '500', textDecoration: task.status === 'done' ? 'line-through' : 'none', color: task.status === 'done' ? 'var(--text-secondary)' : 'var(--text-primary)' }}>
            {task.title}
          </span>
        </div>
        <button 
          className="glass-button" 
          style={{ padding: '6px', minWidth: '36px', minHeight: '36px', color: 'var(--danger)', border: 'none', background: 'transparent', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }} 
          onClick={(e) => { 
            e.stopPropagation(); 
            deleteTask(task.id); 
            toast('Task deleted', 'info');
          }}
          title="Delete task"
        >
          <Trash2 size={16} />
        </button>
      </div>

      {isMobile && (
        <div style={{ display: 'flex', gap: '6px', marginTop: '4px', flexWrap: 'wrap' }} onClick={(e) => e.stopPropagation()}>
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
                Start →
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
                ✓ Done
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
                ← To Do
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
                ✓ Done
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
                ↺ In Progress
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
                ← To Do
              </button>
            </>
          )}
        </div>
      )}

      {(task.tags?.length > 0 || totalSubtasks > 0 || task.estimatedDuration || task.dueDate) && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
          {task.dueDate && (
            <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: new Date(task.dueDate) < new Date() ? 'var(--danger)' : 'inherit' }}>
              <Clock size={12} /> {new Date(task.dueDate).toLocaleDateString()}
            </span>
          )}
          {task.estimatedDuration && (
            <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><Clock size={12} /> {task.estimatedDuration}m</span>
          )}
          {totalSubtasks > 0 && (
            <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><ListTodo size={12} /> {completedSubtasks}/{totalSubtasks}</span>
          )}
          {task.tags?.map(tag => (
            <span key={tag} style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'var(--glass-hover)', padding: '2px 6px', borderRadius: '4px' }}>
              <TagIcon size={10} /> {tag}
            </span>
          ))}
        </div>
      )}
    </div>
  );
});

const Tasks = () => {
  const { tasks, addTask, moveTask } = useTaskStore();
  const activeTasks = useMemo(() => tasks.filter((t) => !t.deletedAt), [tasks]);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeDetailsId, setActiveDetailsId] = useState<string | null>(null);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 768 : false
  );
  const [activeMobileTab, setActiveMobileTab] = useState<TaskStatus>('todo');
  const { toast } = useToast();

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    addTask({
      title: newTaskTitle,
      description: '',
      status: isMobile ? activeMobileTab : 'todo',
      priority: 'medium',
      projectId: null,
      category: 'General',
      dueDate: null,
      estimatedDuration: null,
      tags: [],
      notes: '',
      subtasks: []
    });
    setNewTaskTitle('');
    toast('Task created successfully', 'success');
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);
    if (!over) return;

    const activeId = active.id;
    const overId = over.id;

    // Find if we dropped over a column directly or over a task in a column
    const overIsColumn = COLUMNS.some(c => c.id === overId);
    let targetStatus = overIsColumn ? overId as TaskStatus : activeTasks.find(t => t.id === overId)?.status;

    if (targetStatus && activeId !== overId) {
       moveTask(activeId as string, targetStatus);
    }
  };

  const activeTask = activeTasks.find(t => t.id === activeId);

  return (
    <div 
      className={`tasks-view-container ${activeDetailsId ? 'details-open' : ''}`}
      style={{ 
        display: 'flex', 
        flexDirection: 'column', 
        gap: isMobile ? '16px' : '24px', 
        height: '100%',
        minHeight: 0,
        width: '100%',
        maxWidth: '100%',
        marginRight: (!isMobile && activeDetailsId) ? '410px' : '0px',
        transition: 'margin-right 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
      }}
    >
      <header style={{ flexShrink: 0 }}>
        <h1 style={{ fontSize: 'clamp(1.75rem, 5vw, 2.5rem)', marginBottom: '8px' }}>Project Board</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: isMobile ? '0.9rem' : '1rem' }}>
          Manage your tasks, projects, and deadlines seamlessly.
        </p>
      </header>
      
      <form onSubmit={handleAddTask} style={{ display: 'flex', gap: '8px', flexShrink: 0, width: '100%' }}>
        <input 
          type="text" 
          className="glass-input" 
          placeholder={isMobile ? `Add task to ${COLUMNS.find(c => c.id === activeMobileTab)?.label}...` : "What needs to be done?"} 
          value={newTaskTitle}
          onChange={(e) => setNewTaskTitle(e.target.value)}
          style={{ minHeight: '44px', flex: 1, minWidth: 0 }}
        />
        <button type="submit" className="glass-button primary" style={{ whiteSpace: 'nowrap', minHeight: '44px', padding: '0 16px', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Plus size={18} />
          <span>Add</span>
        </button>
      </form>

      {/* Mobile Segmented Column Tabs */}
      {isMobile && (
        <div
          role="tablist"
          aria-label="Task board columns"
          style={{
            display: 'flex',
            gap: '6px',
            background: 'var(--glass-bg)',
            padding: '4px',
            borderRadius: '12px',
            border: '1px solid var(--glass-border)',
            width: '100%',
            flexShrink: 0,
          }}
        >
          {COLUMNS.map((col) => {
            const count = activeTasks.filter((t) => t.status === col.id).length;
            const isSelected = activeMobileTab === col.id;
            return (
              <button
                key={col.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveMobileTab(col.id)}
                className={`glass-button ${isSelected ? 'primary' : ''}`}
                style={{
                  flex: 1,
                  minHeight: '44px',
                  justifyContent: 'center',
                  padding: '6px 8px',
                  fontSize: '0.85rem',
                  fontWeight: isSelected ? '600' : 'normal',
                  border: isSelected ? 'none' : '1px solid transparent',
                  borderRadius: '8px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <span>{col.label}</span>
                <span
                  style={{
                    fontSize: '0.75rem',
                    padding: '2px 6px',
                    borderRadius: '10px',
                    background: isSelected ? 'rgba(255,255,255,0.25)' : 'var(--glass-hover)',
                  }}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div 
        className="tasks-board-columns"
        style={{ 
          display: 'flex', 
          gap: isMobile ? '12px' : '24px', 
          flex: 1, 
          minHeight: 0,
          width: '100%',
          overflowX: isMobile ? 'hidden' : 'auto', 
          paddingBottom: '12px',
          alignItems: 'stretch'
        }}
      >
        <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
          {COLUMNS.map(column => {
            const columnTasks = activeTasks.filter(t => t.status === column.id);
            const isVisible = !isMobile || column.id === activeMobileTab;
            return (
              <GlassPanel 
                key={column.id} 
                style={{ 
                  flex: isMobile ? '1 1 100%' : '1 1 320px', 
                  minWidth: isMobile ? '0px' : '280px', 
                  maxWidth: isMobile ? '100%' : '500px',
                  width: isMobile ? '100%' : undefined,
                  display: isVisible ? 'flex' : 'none',
                  flexDirection: 'column', 
                  gap: '16px',
                  height: '100%',
                  maxHeight: '100%',
                  minHeight: 0,
                  overflow: 'hidden'
                }}
              >
                {!isMobile && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--glass-border)', paddingBottom: '12px', flexShrink: 0 }}>
                    <h3 style={{ textTransform: 'uppercase', fontSize: '0.9rem', letterSpacing: '1px' }}>{column.label}</h3>
                    <span style={{ background: 'var(--glass-hover)', padding: '2px 8px', borderRadius: '12px', fontSize: '0.8rem' }}>{columnTasks.length}</span>
                  </div>
                )}
                
                <SortableContext items={columnTasks.map(t => t.id)}>
                  <div 
                    className="task-column-scroll"
                    style={{ 
                      display: 'flex', 
                      flexDirection: 'column', 
                      gap: '12px', 
                      flex: 1, 
                      minHeight: '120px',
                      overflowY: 'auto',
                      paddingRight: '6px'
                    }}
                  >
                    {columnTasks.length === 0 ? (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', minHeight: '120px', border: '1px dashed var(--glass-border)', borderRadius: '8px', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                        No tasks in {column.label}
                      </div>
                    ) : (
                      columnTasks.map(task => (
                        <SortableTask key={task.id} task={task} onClick={() => setActiveDetailsId(task.id)} isMobile={isMobile} />
                      ))
                    )}
                  </div>
                </SortableContext>
              </GlassPanel>
            );
          })}
          
          <DragOverlay>
            {activeTask ? (
              <div style={{ padding: '12px', background: 'var(--glass-bg)', borderRadius: '8px', border: '1px solid var(--glass-border)', opacity: 0.9 }}>
                <div style={{ fontWeight: '500' }}>{activeTask.title}</div>
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      </div>

      <TaskDetailsPanel 
        taskId={activeDetailsId} 
        onClose={() => setActiveDetailsId(null)} 
      />
    </div>
  );
};

export default Tasks;
