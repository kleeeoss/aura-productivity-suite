import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createAuraStorage, createStoreRehydrateHandler } from '../storage/storageRegistry';
import { useTaskStore, type Project } from './useTaskStore';
import { useActivityStore } from './useActivityStore';

export type ProjectStatus = 'active' | 'on-hold' | 'completed' | 'archived';

export interface ProjectItem {
  id: string;
  name: string;
  description: string;
  color: string;
  status: ProjectStatus;
  targetDate: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export type NewProjectInput = Omit<
  ProjectItem,
  'id' | 'targetDate' | 'createdAt' | 'updatedAt' | 'deletedAt'
> & {
  id?: string;
  targetDate?: string | null;
  createdAt?: string;
  updatedAt?: string;
};

interface ProjectState {
  projects: ProjectItem[];
  _hasHydrated: boolean;
  addProject: (input: NewProjectInput) => string;
  updateProject: (id: string, updates: Partial<ProjectItem>) => void;
  deleteProject: (id: string) => void;
  importLegacyProjects: (legacy: Array<Project | Partial<ProjectItem>>) => void;
}

export function normalizeProjectRecord(raw: Partial<ProjectItem> & { id: string; name: string; color?: string }): ProjectItem {
  const now = new Date().toISOString();
  return {
    id: raw.id,
    name: raw.name,
    description: raw.description ?? '',
    color: raw.color || '#6366f1',
    status: raw.status ?? 'active',
    targetDate: raw.targetDate ?? null,
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || raw.createdAt || now,
    deletedAt: raw.deletedAt ?? null,
  };
}

export const useProjectStore = create<ProjectState>()(
  persist(
    (set) => ({
      projects: [],
      _hasHydrated: false,

      addProject: (input) => {
        const now = new Date().toISOString();
        const id = input.id || crypto.randomUUID();
        const item = normalizeProjectRecord({
          ...input,
          id,
          createdAt: input.createdAt || now,
          updatedAt: input.updatedAt || now,
        });
        set((state) => ({
          projects: [...state.projects, item],
        }));
        useActivityStore.getState().logActivity('task', `Created project: ${item.name}`);
        return id;
      },

      updateProject: (id, updates) =>
        set((state) => ({
          projects: state.projects.map((p) =>
            p.id === id
              ? { ...p, ...updates, updatedAt: updates.updatedAt || new Date().toISOString() }
              : p
          ),
        })),

      deleteProject: (id) => {
        const now = new Date().toISOString();
        set((state) => ({
          projects: state.projects.map((p) =>
            p.id === id ? { ...p, deletedAt: now, updatedAt: now } : p
          ),
        }));
        // Unlink tasks referencing this project cleanly
        const taskStore = useTaskStore.getState();
        const affected = taskStore.tasks.some((t) => t.projectId === id);
        if (affected) {
          useTaskStore.setState({
            tasks: taskStore.tasks.map((t) =>
              t.projectId === id ? { ...t, projectId: null, updatedAt: now } : t
            ),
          });
        }
      },

      importLegacyProjects: (legacy) =>
        set((state) => {
          if (!legacy || legacy.length === 0) return state;
          const existingIds = new Set(state.projects.map((p) => p.id));
          const additions: ProjectItem[] = [];
          for (const raw of legacy) {
            if (!raw.id || !raw.name || existingIds.has(raw.id)) continue;
            existingIds.add(raw.id);
            additions.push(normalizeProjectRecord(raw as Project));
          }
          if (additions.length === 0) return state;
          return { projects: [...state.projects, ...additions] };
        }),
    }),
    {
      name: 'project-storage',
      storage: createAuraStorage(),
      skipHydration: true,
      partialize: (state) => {
        const copy: Record<string, unknown> = { ...state };
        delete copy._hasHydrated;
        return copy as Partial<ProjectState>;
      },
      merge: (persistedState: any, currentState) => {
        const loaded = Array.isArray(persistedState?.projects)
          ? persistedState.projects
              .filter((p: any) => p && typeof p.id === 'string' && typeof p.name === 'string')
              .map((p: any) => normalizeProjectRecord(p))
          : [];
        return {
          ...currentState,
          ...persistedState,
          projects: loaded,
          _hasHydrated: true,
        };
      },
      onRehydrateStorage: createStoreRehydrateHandler('useProjectStore', 'project-storage'),
    }
  )
);
