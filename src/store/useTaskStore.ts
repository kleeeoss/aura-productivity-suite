import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createAuraStorage, createStoreRehydrateHandler } from '../storage/storageRegistry';
import { useActivityStore } from './useActivityStore';
import { computeNextRecurrenceDate, type TaskRecurrence } from '../utils/taskParser';

export type Priority = 'low' | 'medium' | 'high';
export type TaskStatus = 'todo' | 'in-progress' | 'done';

export interface Subtask {
  id: string;
  title: string;
  completed: boolean;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  projectId: string | null;
  category: string;
  dueDate: string | null; // ISO string
  estimatedDuration: number | null; // in minutes
  tags: string[];
  notes: string;
  subtasks: Subtask[];
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  completedAt?: string; // ISO string when finished
  timeSpentMinutes?: number; // Total focus minutes logged
  colorLabel?: string; // Optional hex color code
  recurrence?: TaskRecurrence | null;
  recurrenceSpawned?: boolean;
  nextOccurrenceId?: string | null;
}

function buildNextRecurringOccurrence(task: Task, nowIso: string): Task | null {
  if (!task.recurrence) return null;
  const nextDue = computeNextRecurrenceDate(task.dueDate, task.recurrence, new Date(nowIso));
  return {
    ...task,
    id: crypto.randomUUID(),
    status: 'todo',
    dueDate: nextDue,
    completedAt: undefined,
    timeSpentMinutes: 0,
    recurrenceSpawned: false,
    nextOccurrenceId: null,
    subtasks: (task.subtasks || []).map((s) => ({ ...s, completed: false })),
    createdAt: nowIso,
    updatedAt: nowIso,
    deletedAt: null,
  };
}

function applyTaskUpdateList(tasks: Task[], id: string, updates: Partial<Task>): Task[] {
  const existing = tasks.find((t) => t.id === id);
  if (!existing) return tasks;

  const isMarkingDone = updates.status === 'done' && existing.status !== 'done';
  const isUnmarkingDone = updates.status !== undefined && updates.status !== 'done' && existing.status === 'done';

  if (isMarkingDone) {
    useActivityStore.getState().logActivity('task', `Completed task: ${existing.title}`);
  }

  const nowIso = updates.updatedAt || new Date().toISOString();
  const shouldSpawn = isMarkingDone && Boolean(existing.recurrence) && !existing.recurrenceSpawned;
  const spawned = shouldSpawn ? buildNextRecurringOccurrence({ ...existing, ...updates }, nowIso) : null;

  const completionUpdates: Partial<Task> = isMarkingDone
    ? {
        completedAt: updates.completedAt || nowIso,
        recurrenceSpawned: spawned ? true : existing.recurrenceSpawned,
        nextOccurrenceId: spawned ? spawned.id : existing.nextOccurrenceId,
      }
    : isUnmarkingDone
    ? { completedAt: undefined }
    : {};

  const updatedList = tasks.map((t) =>
    t.id === id ? { ...t, ...updates, ...completionUpdates, updatedAt: nowIso } : t
  );
  if (spawned) {
    updatedList.push(spawned);
  }
  return updatedList;
}

export interface Project {
  id: string;
  name: string;
  color: string;
}

interface TaskState {
  tasks: Task[];
  projects: Project[];
  _hasHydrated: boolean;
  addTask: (task: Omit<Task, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & { updatedAt?: string; deletedAt?: string | null }) => string;
  updateTask: (id: string, updates: Partial<Task>) => void;
  deleteTask: (id: string) => void;
  moveTask: (id: string, status: TaskStatus) => void;
  addTimeSpent: (id: string, minutes: number) => void;
  
  addProject: (name: string, color: string) => void;
  deleteProject: (id: string) => void;
}

export const useTaskStore = create<TaskState>()(
  persist(
    (set) => ({
      tasks: [],
      projects: [],
      _hasHydrated: false,
      addTask: (task) => {
        const now = new Date().toISOString();
        const id = crypto.randomUUID();
        set((state) => ({
          tasks: [
            ...state.tasks,
            {
              ...task,
              id,
              createdAt: now,
              updatedAt: task.updatedAt || now,
              deletedAt: task.deletedAt ?? null,
            },
          ],
        }));
        useActivityStore.getState().logActivity('task', `Created task: ${task.title}`);
        return id;
      },
      updateTask: (id, updates) =>
        set((state) => ({
          tasks: applyTaskUpdateList(state.tasks, id, updates),
        })),
      deleteTask: (id) =>
        set((state) => {
          const now = new Date().toISOString();
          return {
            tasks: state.tasks.map((t) =>
              t.id === id
                ? { ...t, deletedAt: now, updatedAt: now }
                : t
            ),
          };
        }),
      moveTask: (id, status) =>
        set((state) => ({
          tasks: applyTaskUpdateList(state.tasks, id, { status }),
        })),
      addTimeSpent: (id, minutes) =>
        set((state) => {
          const now = new Date().toISOString();
          return {
            tasks: state.tasks.map((t) =>
              t.id === id
                ? { ...t, timeSpentMinutes: (t.timeSpentMinutes || 0) + minutes, updatedAt: now }
                : t
            ),
          };
        }),
      addProject: (name, color) => 
        set((state) => ({
          projects: [...state.projects, { id: crypto.randomUUID(), name, color }]
        })),
      deleteProject: (id) =>
        set((state) => {
          const now = new Date().toISOString();
          return {
            projects: state.projects.filter(p => p.id !== id),
            tasks: state.tasks.map(t => t.projectId === id ? { ...t, projectId: null, updatedAt: now } : t)
          };
        })
    }),
    {
      name: 'task-storage',
      storage: createAuraStorage(),
      skipHydration: true,
      partialize: (state) => {
        const copy = { ...state };
        delete (copy as Partial<TaskState>)._hasHydrated;
        return copy;
      },
      merge: (persistedState: any, currentState) => {
        const loadedTasks: Task[] = (persistedState?.tasks || []).map((t: any) => ({
          ...t,
          updatedAt: t.updatedAt || t.createdAt || new Date().toISOString(),
          deletedAt: t.deletedAt ?? null,
        }));
        return {
          ...currentState,
          ...persistedState,
          tasks: loadedTasks,
          _hasHydrated: true,
        };
      },
      onRehydrateStorage: createStoreRehydrateHandler('useTaskStore', 'task-storage'),
    }
  )
);
