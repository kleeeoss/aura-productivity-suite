import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { MemoryDriver } from '../storage/MemoryDriver';
import { MemoryVaultDriver } from '../storage/MemoryVaultDriver';
import { setActiveStorageDriver, resetActiveStorageDriver } from '../storage/storageRegistry';
import { bootstrapAppPersistence, resetPersistenceBootstrapForTests } from '../storage/bootstrap';
import { useProjectStore } from '../store/useProjectStore';
import { useTaskStore } from '../store/useTaskStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { AuraPackageExporter } from '../sync/AuraPackageExporter';
import { AuraPackageImporter } from '../sync/AuraPackageImporter';
import { validateBackupData } from '../utils/productivityMath';

describe('Stage 3 Projects Store, Persistence, Recurrence Guard & Sync Compatibility', () => {
  let driver: MemoryDriver;
  let vault: MemoryVaultDriver;

  beforeEach(async () => {
    resetPersistenceBootstrapForTests();
    resetActiveStorageDriver();
    driver = new MemoryDriver();
    await driver.init();
    setActiveStorageDriver(driver);
    vault = new MemoryVaultDriver();
    await vault.init('/projects-vault');
    useProjectStore.setState({ projects: [], _hasHydrated: false });
    useTaskStore.setState({ tasks: [], projects: [], _hasHydrated: false });
  });

  afterEach(() => {
    resetPersistenceBootstrapForTests();
    resetActiveStorageDriver();
  });

  it('persists useProjectStore via SQLite/driver bootstrap and migrates legacy useTaskStore.projects without losing IDs', async () => {
    await driver.setItem(
      'task-storage',
      JSON.stringify({
        state: {
          tasks: [
            {
              id: 't-legacy-1',
              title: 'Legacy Project Task',
              description: '',
              status: 'todo',
              priority: 'high',
              projectId: 'proj-legacy-1',
              category: 'General',
              dueDate: null,
              estimatedDuration: null,
              tags: [],
              notes: '',
              subtasks: [],
              createdAt: '2026-11-20T10:00:00Z',
              updatedAt: '2026-11-20T10:00:00Z',
              deletedAt: null,
            },
          ],
          projects: [{ id: 'proj-legacy-1', name: 'Apollo Launch', color: '#6366f1' }],
        },
        version: 0,
      })
    );

    await bootstrapAppPersistence({ force: true });

    const projState = useProjectStore.getState();
    expect(projState._hasHydrated).toBe(true);
    expect(projState.projects.some((p) => p.id === 'proj-legacy-1' && p.name === 'Apollo Launch')).toBe(true);

    const addedId = projState.addProject({
      name: 'Notes V3',
      description: 'Obsidian upgrades',
      color: '#10b981',
      status: 'active',
      targetDate: '2026-12-31',
    });

    await new Promise((resolve) => setTimeout(resolve, 25));
    const persistedRaw = await driver.getItem('project-storage');
    expect(persistedRaw).not.toBeNull();
    expect(persistedRaw!).toContain(addedId);
  });

  it('validates project-storage in backup sanitizer and unlinks tasks cleanly on project deletion', () => {
    const check = validateBackupData({
      'project-storage': JSON.stringify({ state: { projects: [] }, version: 0 }),
    });
    expect(check.valid).toBe(true);

    const pid = useProjectStore.getState().addProject({
      name: 'Temp Project',
      description: '',
      color: '#ef4444',
      status: 'active',
      targetDate: null,
    });

    useTaskStore.getState().addTask({
      title: 'Linked Task',
      description: '',
      status: 'todo',
      priority: 'medium',
      projectId: pid,
      category: 'Work',
      dueDate: null,
      estimatedDuration: null,
      tags: [],
      notes: '',
      subtasks: [],
    });

    useProjectStore.getState().deleteProject(pid);
    const remainingProjects = useProjectStore.getState().projects.filter((p) => !p.deletedAt);
    expect(remainingProjects).toHaveLength(0);
    expect(useTaskStore.getState().tasks[0].projectId).toBeNull();
  });

  it('prevents duplicate future occurrences when toggling a completed recurring task back and forth', () => {
    useTaskStore.getState().addTask({
      title: 'Daily Standup',
      description: '',
      status: 'todo',
      priority: 'medium',
      projectId: null,
      category: 'Work',
      dueDate: '2026-11-27',
      estimatedDuration: 15,
      tags: ['work'],
      notes: '',
      subtasks: [{ id: 's1', title: 'Check PRs', completed: true }],
      recurrence: { frequency: 'daily', interval: 1 },
    });

    const original = useTaskStore.getState().tasks[0];
    useTaskStore.getState().moveTask(original.id, 'done');

    let tasks = useTaskStore.getState().tasks;
    expect(tasks).toHaveLength(2);
    const completedOriginal = tasks.find((t) => t.id === original.id)!;
    const spawnedNext = tasks.find((t) => t.id !== original.id)!;
    expect(completedOriginal.recurrenceSpawned).toBe(true);
    expect(spawnedNext.status).toBe('todo');
    expect(spawnedNext.dueDate).toBe('2026-11-28');
    expect(spawnedNext.subtasks[0].completed).toBe(false);

    // Reopen completed task and complete it again -> MUST NOT duplicate next occurrence
    useTaskStore.getState().moveTask(original.id, 'todo');
    useTaskStore.getState().moveTask(original.id, 'done');

    tasks = useTaskStore.getState().tasks;
    expect(tasks).toHaveLength(2);
  });

  it('exports and imports projects, recurrence metadata, and Stage 3 settings in .aura-sync without breaking backward compatibility', async () => {
    await bootstrapAppPersistence({ force: true });
    const pid = useProjectStore.getState().addProject({
      name: 'Portable Roadmap',
      description: 'Cross-device project',
      color: '#8b5cf6',
      status: 'active',
      targetDate: '2026-12-20',
    });
    useTaskStore.getState().addTask({
      title: 'Weekly Review',
      description: '',
      status: 'todo',
      priority: 'high',
      projectId: pid,
      category: 'Planning',
      dueDate: '2026-11-27',
      estimatedDuration: 30,
      tags: ['review'],
      notes: '',
      subtasks: [],
      recurrence: { frequency: 'weekly', interval: 1, dayOfWeek: 5 },
    });
    useSettingsStore.setState({ minimizeToTray: false, quickNoteShortcut: 'Alt+Shift+N' });

    const exporter = new AuraPackageExporter({ vaultDriver: vault });
    const pkgBytes = await exporter.exportPackage();

    // Clear stores cleanly before import
    useProjectStore.setState({ projects: [] });
    useTaskStore.setState({ tasks: [], projects: [] });
    useSettingsStore.setState({ minimizeToTray: true, quickNoteShortcut: 'CommandOrControl+Shift+Space' });

    const importer = new AuraPackageImporter({ vaultDriver: vault });
    await importer.importPackage(pkgBytes, { skipSnapshot: true });

    expect(useProjectStore.getState().projects.some((p) => p.name === 'Portable Roadmap')).toBe(true);
    const importedTask = useTaskStore.getState().tasks.find((t) => t.title === 'Weekly Review');
    expect(importedTask?.recurrence).toEqual({ frequency: 'weekly', interval: 1, dayOfWeek: 5 });
    expect(importedTask?.projectId).toBe(pid);
    expect(useSettingsStore.getState().minimizeToTray).toBe(false);
    expect(useSettingsStore.getState().quickNoteShortcut).toBe('Alt+Shift+N');
  });
});
