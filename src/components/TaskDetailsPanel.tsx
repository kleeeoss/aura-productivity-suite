import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Calendar, Clock, Tag as TagIcon, AlignLeft, CheckSquare, Plus, Trash2, Palette, FolderKanban, Repeat } from 'lucide-react';
import { useTaskStore, type Task } from '../store/useTaskStore';
import { useProjectStore } from '../store/useProjectStore';
import type { TaskRecurrence } from '../utils/taskParser';
import { Select, Checkbox } from './ui';

interface TaskDetailsPanelProps {
  taskId: string | null;
  onClose: () => void;
}

const RECURRENCE_OPTIONS = [
  { value: 'none', label: 'No Repeat' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekdays', label: 'Weekdays' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'biweekly', label: 'Every 2 weeks' },
  { value: 'monthly', label: 'Monthly' },
];

const TaskDetailsPanel: React.FC<TaskDetailsPanelProps> = ({ taskId, onClose }) => {
  const { tasks, updateTask } = useTaskStore();
  const projects = useProjectStore((s) => s.projects);
  const [newSubtask, setNewSubtask] = useState('');
  
  const task = tasks.find(t => !t.deletedAt && t.id === taskId);

  useEffect(() => {
    if (!taskId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [taskId, onClose]);

  const handleUpdate = (updates: Partial<Task>) => {
    if (!task) return;
    updateTask(task.id, updates);
  };

  const addSubtask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!task || !newSubtask.trim()) return;
    const subtasks = [...(task.subtasks || []), { id: crypto.randomUUID(), title: newSubtask, completed: false }];
    handleUpdate({ subtasks });
    setNewSubtask('');
  };

  const toggleSubtask = (id: string) => {
    if (!task) return;
    const subtasks = (task.subtasks || []).map(s => s.id === id ? { ...s, completed: !s.completed } : s);
    handleUpdate({ subtasks });
  };

  const deleteSubtask = (id: string) => {
    if (!task) return;
    const subtasks = (task.subtasks || []).filter(s => s.id !== id);
    handleUpdate({ subtasks });
  };

  return (
    <AnimatePresence>
      {Boolean(taskId && task) && task && (
        <>
          <motion.div
            key="task-details-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="task-details-backdrop"
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0, 0, 0, 0.5)',
          backdropFilter: 'blur(4px)',
          WebkitBackdropFilter: 'blur(4px)',
          zIndex: 49,
        }}
      />
      <motion.div
        key={`task-details-${task.id}`}
        initial={{ x: '100%', opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: '100%', opacity: 0 }}
        transition={{ type: 'spring', damping: 25, stiffness: 200 }}
        className="task-details-panel"
        style={{
          position: 'fixed',
          top: 0,
          right: 0,
          bottom: 0,
          width: '400px',
          maxWidth: '100%',
          background: 'var(--drawer-bg, rgba(15, 23, 42, 0.98))',
          backdropFilter: 'blur(24px)',
          WebkitBackdropFilter: 'blur(24px)',
          borderLeft: '1px solid var(--glass-border)',
          zIndex: 50,
          boxShadow: '-12px 0 36px rgba(0, 0, 0, 0.45)',
          display: 'flex',
          flexDirection: 'column',
          overflowY: 'auto'
        }}
      >
        <div 
          style={{ 
            padding: '20px', 
            paddingTop: 'max(20px, env(safe-area-inset-top, 0px))',
            paddingBottom: 'max(84px, env(safe-area-inset-bottom, 0px))',
            display: 'flex', 
            flexDirection: 'column', 
            gap: '20px', 
            minHeight: '100%' 
          }}
        >
          
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
            <input 
              value={task.title}
              onChange={(e) => handleUpdate({ title: e.target.value })}
              style={{ fontSize: '1.4rem', fontWeight: 'bold', background: 'transparent', border: 'none', color: 'var(--text-primary)', outline: 'none', width: '100%' }}
              aria-label="Task Title"
            />
            <button 
              className="glass-button" 
              onClick={onClose} 
              style={{ padding: '8px', minWidth: '44px', minHeight: '44px', border: 'none', background: 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
              aria-label="Close task details"
            >
              <X size={22} />
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            
            {/* Properties Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: '12px', alignItems: 'center' }}>
              
              <div style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '8px' }}><Calendar size={16} /> Due Date</div>
              <input 
                type="date"
                className="glass-input"
                style={{ padding: '4px 8px' }}
                value={task.dueDate || ''}
                onChange={(e) => handleUpdate({ dueDate: e.target.value || null })}
              />

              <div style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '8px' }}><Clock size={16} /> Duration (m)</div>
              <input 
                type="number"
                className="glass-input"
                style={{ padding: '4px 8px' }}
                value={task.estimatedDuration || ''}
                placeholder="e.g. 30"
                onChange={(e) => handleUpdate({ estimatedDuration: parseInt(e.target.value) || null })}
              />

              <div style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '8px' }}><TagIcon size={16} /> Priority</div>
              <Select
                ariaLabel="Task Priority"
                value={task.priority}
                onChange={(val) => handleUpdate({ priority: val as Task['priority'] })}
                options={[
                  { value: 'low', label: 'Low' },
                  { value: 'medium', label: 'Medium' },
                  { value: 'high', label: 'High' },
                ]}
              />

              <div style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '8px' }}><FolderKanban size={16} /> Project</div>
              <Select
                ariaLabel="Task Project"
                value={task.projectId || ''}
                onChange={(val) => handleUpdate({ projectId: val || null })}
                options={[
                  { value: '', label: 'None' },
                  ...projects.map((p) => ({ value: p.id, label: p.name })),
                ]}
              />

              <div style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '8px' }}><Repeat size={16} /> Repeat</div>
              <Select
                ariaLabel="Task Recurrence"
                value={task.recurrence?.frequency || 'none'}
                onChange={(val) => {
                  if (val === 'none') {
                    handleUpdate({ recurrence: null });
                    return;
                  }
                  const frequency = val as TaskRecurrence['frequency'];
                  handleUpdate({
                    recurrence: {
                      frequency,
                      interval: frequency === 'biweekly' ? 2 : 1,
                    },
                  });
                }}
                options={RECURRENCE_OPTIONS}
              />
              
              <div style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '8px' }}><Palette size={16} /> Color</div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {['#3b82f6', '#8b5cf6', '#ec4899', '#f43f5e', '#f97316', '#eab308', '#10b981', '#14b8a6', 'transparent'].map(color => (
                  <button 
                    key={color} 
                    onClick={() => handleUpdate({ colorLabel: color === 'transparent' ? undefined : color })}
                    style={{ 
                      width: '24px', height: '24px', borderRadius: '12px', background: color, border: color === 'transparent' ? '1px dashed var(--glass-border)' : 'none', cursor: 'pointer',
                      boxShadow: task.colorLabel === color || (color === 'transparent' && !task.colorLabel) ? `0 0 0 2px var(--bg-primary), 0 0 0 4px var(--text-secondary)` : 'none'
                    }} 
                    title={color === 'transparent' ? 'None' : color}
                  />
                ))}
              </div>
              
            </div>

            {/* Description */}
            <div style={{ marginTop: '8px' }}>
              <div style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}><AlignLeft size={16} /> Description</div>
              <textarea 
                className="glass-input"
                style={{ minHeight: '100px', resize: 'vertical' }}
                placeholder="Add more details..."
                value={task.notes || ''}
                onChange={(e) => handleUpdate({ notes: e.target.value })}
              />
            </div>

            {/* Subtasks */}
            <div style={{ marginTop: '8px' }}>
              <div style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}><CheckSquare size={16} /> Subtasks</div>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
                {(task.subtasks || []).map(subtask => (
                  <div key={subtask.id} style={{ display: 'flex', alignItems: 'center', gap: '12px', background: 'var(--surface-2, var(--glass-bg))', padding: '8px 12px', borderRadius: 'var(--shape-radius-sm, 7px)', border: '1px solid var(--border-color, var(--glass-border))' }}>
                    <Checkbox
                      checked={subtask.completed}
                      onChange={() => toggleSubtask(subtask.id)}
                      ariaLabel={`Toggle subtask ${subtask.title}`}
                    />
                    <span style={{ flex: 1, minWidth: 0, wordBreak: 'break-word', overflowWrap: 'break-word', textDecoration: subtask.completed ? 'line-through' : 'none', color: subtask.completed ? 'var(--text-secondary)' : 'var(--text-primary)' }}>
                      {subtask.title}
                    </span>
                    <button type="button" className="glass-button" onClick={() => deleteSubtask(subtask.id)} style={{ padding: '4px', minBlockSize: '30px', border: 'none', background: 'transparent', color: 'var(--danger)', flexShrink: 0 }} aria-label={`Delete subtask ${subtask.title}`}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>

              <form onSubmit={addSubtask} style={{ display: 'flex', gap: '8px' }}>
                <input 
                  type="text" 
                  className="glass-input" 
                  placeholder="Add a subtask..." 
                  value={newSubtask}
                  onChange={(e) => setNewSubtask(e.target.value)}
                  style={{ padding: '8px 12px' }}
                />
                <button type="submit" className="glass-button"><Plus size={16} /></button>
              </form>
            </div>

          </div>
        </div>
      </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};

export default TaskDetailsPanel;
