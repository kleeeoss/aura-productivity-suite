import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle,
  Circle,
  Clock,
  FileText,
  FolderKanban,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { GlassPanel } from '../components/GlassPanel';
import { SegmentedControl } from '../components/ui';
import { useProjectStore, type ProjectItem, type ProjectStatus } from '../store/useProjectStore';
import { useTaskStore } from '../store/useTaskStore';
import { useFocusStore } from '../store/useFocusStore';
import { useNoteStore } from '../store/useNoteStore';
import { useAppStore } from '../store/useAppStore';
import { useToast } from '../contexts/ToastContext';

const PROJECT_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#3b82f6', '#8b5cf6', '#14b8a6'];

function formatMinutes(totalMinutes: number): string {
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

const Projects: React.FC = () => {
  const { projects, addProject, updateProject, deleteProject } = useProjectStore();
  const { tasks, addTask, moveTask } = useTaskStore();
  const sessionHistory = useFocusStore((s) => s.sessionHistory);
  const notes = useNoteStore((s) => s.notes);
  const setActiveNote = useNoteStore((s) => s.setActiveNote);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const { toast } = useToast();

  const [statusFilter, setStatusFilter] = useState<'all' | ProjectStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newColor, setNewColor] = useState(PROJECT_COLORS[0]);
  const [inlineTaskTitle, setInlineTaskTitle] = useState('');

  const activeTasks = useMemo(() => tasks.filter((t) => !t.deletedAt), [tasks]);

  const projectStats = useMemo(() => {
    const map = new Map<
      string,
      { totalTasks: number; doneTasks: number; focusMinutes: number }
    >();

    for (const p of projects) {
      const linkedTasks = activeTasks.filter((t) => t.projectId === p.id);
      const taskIdSet = new Set(linkedTasks.map((t) => t.id));
      const focusMinutes = sessionHistory
        .filter((s) => s.taskId && taskIdSet.has(s.taskId))
        .reduce((acc, s) => acc + (s.duration || 0), 0);

      map.set(p.id, {
        totalTasks: linkedTasks.length,
        doneTasks: linkedTasks.filter((t) => t.status === 'done').length,
        focusMinutes,
      });
    }
    return map;
  }, [projects, activeTasks, sessionHistory]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (q && !p.name.toLowerCase().includes(q) && !(p.description || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [projects, statusFilter, searchQuery]);

  const selectedProject: ProjectItem | null =
    projects.find((p) => p.id === selectedProjectId) || null;

  const selectedLinkedTasks = useMemo(() => {
    if (!selectedProject) return [];
    return activeTasks.filter((t) => t.projectId === selectedProject.id);
  }, [activeTasks, selectedProject]);

  const selectedLinkedNotes = useMemo(() => {
    if (!selectedProject) return [];
    const slug = selectedProject.name.trim().toLowerCase().replace(/\s+/g, '-');
    const plain = selectedProject.name.trim().toLowerCase();
    return notes.filter((n) => {
      const tagHit = (n.tags || []).some(
        (tag) => tag.toLowerCase() === plain || tag.toLowerCase() === slug
      );
      const contentHit =
        n.content.toLowerCase().includes(`#${plain}`) ||
        n.content.toLowerCase().includes(`@${plain}`);
      return tagHit || contentHit || n.title.toLowerCase().includes(plain);
    });
  }, [notes, selectedProject]);

  const handleCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    addProject({
      name: newName.trim(),
      description: newDesc.trim(),
      color: newColor,
      status: 'active',
    });
    setNewName('');
    setNewDesc('');
    toast('Project created', 'success');
  };

  const handleAddLinkedTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProject || !inlineTaskTitle.trim()) return;
    addTask({
      title: inlineTaskTitle.trim(),
      description: '',
      status: 'todo',
      priority: 'medium',
      projectId: selectedProject.id,
      category: selectedProject.name,
      dueDate: null,
      estimatedDuration: null,
      tags: [],
      notes: '',
      subtasks: [],
    });
    setInlineTaskTitle('');
    toast(`Task added to ${selectedProject.name}`, 'success');
  };

  if (selectedProject) {
    const stats = projectStats.get(selectedProject.id) || {
      totalTasks: 0,
      doneTasks: 0,
      focusMinutes: 0,
    };
    const progressPct =
      stats.totalTasks > 0 ? Math.round((stats.doneTasks / stats.totalTasks) * 100) : 0;

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', height: '100%', minHeight: 0 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
            paddingBottom: '12px',
            borderBottom: '1px solid var(--border-color, var(--glass-border))',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <button
              type="button"
              className="glass-button"
              onClick={() => setSelectedProjectId(null)}
              style={{ padding: '6px 10px', minBlockSize: '34px' }}
            >
              <ArrowLeft size={15} /> Back
            </button>
            <span
              style={{
                width: '12px',
                height: '12px',
                borderRadius: '50%',
                background: selectedProject.color,
                flexShrink: 0,
              }}
            />
            <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700 }}>{selectedProject.name}</h1>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <SegmentedControl
              ariaLabel="Project status"
              value={selectedProject.status}
              onChange={(val) => updateProject(selectedProject.id, { status: val as ProjectStatus })}
              options={[
                { value: 'active', label: 'Active' },
                { value: 'on-hold', label: 'On Hold' },
                { value: 'completed', label: 'Done' },
                { value: 'archived', label: 'Archived' },
              ]}
            />
            <button
              type="button"
              className="glass-button"
              style={{ color: 'var(--danger)' }}
              aria-label={`Delete project ${selectedProject.name}`}
              onClick={() => {
                deleteProject(selectedProject.id);
                setSelectedProjectId(null);
                toast('Project deleted (linked tasks unlinked)', 'info');
              }}
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px' }}>
          <GlassPanel style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
              Task Completion
            </span>
            <span className="tabular-nums" style={{ fontSize: '1.35rem', fontWeight: 700 }}>
              {stats.doneTasks} / {stats.totalTasks} ({progressPct}%)
            </span>
            <div style={{ height: '5px', borderRadius: '3px', background: 'var(--surface-2)', overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${progressPct}%`, background: selectedProject.color }} />
            </div>
          </GlassPanel>

          <GlassPanel style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
              Focus Time Logged
            </span>
            <span className="tabular-nums" style={{ fontSize: '1.35rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Clock size={16} style={{ color: 'var(--accent-primary)' }} />
              {formatMinutes(stats.focusMinutes)}
            </span>
          </GlassPanel>

          <GlassPanel style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
              Linked Notes
            </span>
            <span className="tabular-nums" style={{ fontSize: '1.35rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <FileText size={16} style={{ color: 'var(--accent-primary)' }} />
              {selectedLinkedNotes.length}
            </span>
          </GlassPanel>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px', flex: 1, minHeight: 0, overflowY: 'auto' }}>
          <GlassPanel style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h2 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 600 }}>Project Tasks</h2>
            <form onSubmit={handleAddLinkedTask} style={{ display: 'flex', gap: '6px' }}>
              <input
                type="text"
                className="glass-input"
                value={inlineTaskTitle}
                onChange={(e) => setInlineTaskTitle(e.target.value)}
                placeholder="Add task to this project..."
                style={{ flex: 1 }}
              />
              <button type="submit" className="glass-button primary">
                <Plus size={14} /> Add Task
              </button>
            </form>
            {selectedLinkedTasks.length === 0 ? (
              <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', padding: '12px 0' }}>
                No tasks linked yet. Add one above or tag a task with @{selectedProject.name}.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {selectedLinkedTasks.map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => moveTask(task.id, task.status === 'done' ? 'todo' : 'done')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 10px',
                      borderRadius: 'var(--shape-radius-sm, 7px)',
                      background: 'var(--surface-2, var(--glass-hover))',
                      border: '1px solid var(--border-color, var(--glass-border))',
                      color: 'var(--text-primary)',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    {task.status === 'done' ? (
                      <CheckCircle size={15} color="var(--success)" />
                    ) : (
                      <Circle size={15} color="var(--text-secondary)" />
                    )}
                    <span
                      style={{
                        flex: 1,
                        textDecoration: task.status === 'done' ? 'line-through' : 'none',
                        opacity: task.status === 'done' ? 0.6 : 1,
                      }}
                    >
                      {task.title}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </GlassPanel>

          <GlassPanel style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h2 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 600 }}>Linked Notes</h2>
            {selectedLinkedNotes.length === 0 ? (
              <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', padding: '12px 0' }}>
                Tag any Markdown note with #{selectedProject.name.toLowerCase().replace(/\s+/g, '-')} to see it here.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {selectedLinkedNotes.map((note) => (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => {
                      void setActiveNote(note.id);
                      setActiveTab('notes');
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      padding: '8px 10px',
                      borderRadius: 'var(--shape-radius-sm, 7px)',
                      background: 'var(--surface-2, var(--glass-hover))',
                      border: '1px solid var(--border-color, var(--glass-border))',
                      color: 'var(--text-primary)',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <span style={{ fontWeight: 600 }}>{note.title}</span>
                    <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>{note.path}</span>
                  </button>
                ))}
              </div>
            )}
          </GlassPanel>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', height: '100%', minHeight: 0 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px',
          flexWrap: 'wrap',
          paddingBottom: '12px',
          borderBottom: '1px solid var(--border-color, var(--glass-border))',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <FolderKanban size={20} style={{ color: 'var(--accent-primary)' }} />
          <div>
            <h1 style={{ margin: 0, fontSize: '1.45rem', fontWeight: 600 }}>Projects</h1>
            <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              {projects.filter((p) => p.status === 'active').length} active projects
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
            <input
              type="text"
              className="glass-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search projects..."
              style={{ paddingLeft: '30px', minWidth: '170px' }}
            />
          </div>
          <SegmentedControl
            ariaLabel="Filter projects by status"
            value={statusFilter}
            onChange={(val) => setStatusFilter(val as 'all' | ProjectStatus)}
            options={[
              { value: 'all', label: 'All' },
              { value: 'active', label: 'Active' },
              { value: 'on-hold', label: 'On Hold' },
              { value: 'completed', label: 'Done' },
              { value: 'archived', label: 'Archived' },
            ]}
          />
        </div>
      </div>

      <GlassPanel style={{ padding: '14px' }}>
        <form onSubmit={handleCreateProject} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            className="glass-input"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Project name..."
            style={{ flex: '1 1 180px' }}
          />
          <input
            type="text"
            className="glass-input"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Short summary..."
            style={{ flex: '2 1 220px' }}
          />
          <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
            {PROJECT_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={`Color ${color}`}
                onClick={() => setNewColor(color)}
                style={{
                  width: '20px',
                  height: '20px',
                  borderRadius: '50%',
                  background: color,
                  border: newColor === color ? '2px solid var(--text-primary)' : 'none',
                  cursor: 'pointer',
                }}
              />
            ))}
          </div>
          <button type="submit" className="glass-button primary">
            <Plus size={15} /> Create Project
          </button>
        </form>
      </GlassPanel>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
          gap: '14px',
          overflowY: 'auto',
          paddingBottom: '12px',
        }}
      >
        {filteredProjects.map((project) => {
          const stats = projectStats.get(project.id) || {
            totalTasks: 0,
            doneTasks: 0,
            focusMinutes: 0,
          };
          const pct = stats.totalTasks > 0 ? Math.round((stats.doneTasks / stats.totalTasks) * 100) : 0;

          return (
            <GlassPanel
              key={project.id}
              data-testid={`project-card-${project.id}`}
              onClick={() => setSelectedProjectId(project.id)}
              style={{
                padding: '16px',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                borderTop: `3px solid ${project.color}`,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontWeight: 700, fontSize: '1rem' }}>{project.name}</span>
                <span
                  style={{
                    fontSize: '0.72rem',
                    padding: '2px 8px',
                    borderRadius: '999px',
                    background: 'var(--surface-2, var(--glass-hover))',
                    textTransform: 'capitalize',
                  }}
                >
                  {project.status}
                </span>
              </div>
              {project.description && (
                <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                  {project.description}
                </p>
              )}
              <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                  <span className="tabular-nums">{stats.doneTasks} / {stats.totalTasks} tasks</span>
                  <span className="tabular-nums">{formatMinutes(stats.focusMinutes)}</span>
                </div>
                <div style={{ height: '4px', borderRadius: '2px', background: 'var(--surface-2)', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${pct}%`, background: project.color }} />
                </div>
              </div>
            </GlassPanel>
          );
        })}

        {filteredProjects.length === 0 && (
          <GlassPanel style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '32px', color: 'var(--text-secondary)' }}>
            No projects yet. Create one above to organize tasks, focus time, and notes together.
          </GlassPanel>
        )}
      </div>
    </div>
  );
};

export default Projects;
