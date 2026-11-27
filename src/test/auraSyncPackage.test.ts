import { describe, it, expect, beforeEach } from 'vitest';
import JSZip from 'jszip';
import { MemoryVaultDriver } from '../storage/MemoryVaultDriver';
import { useTaskStore, type Task } from '../store/useTaskStore';
import { useHabitStore, type Habit } from '../store/useHabitStore';
import { useJournalStore, type JournalEntry } from '../store/useJournalStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useFocusStore } from '../store/useFocusStore';
import { AuraPackageExporter } from '../sync/AuraPackageExporter';
import { AuraPackageImporter } from '../sync/AuraPackageImporter';
import { computeSha256 } from '../sync/crypto';
import type { SyncManifest } from '../sync/types';

describe('AURA Layer 1 — Portable Sync & State Normalization Engine', () => {
  let memoryVault: MemoryVaultDriver;

  beforeEach(async () => {
    localStorage.clear();
    memoryVault = new MemoryVaultDriver();
    await memoryVault.init('/test/vault');

    // Reset Zustand stores
    useTaskStore.setState({ tasks: [], projects: [] });
    useHabitStore.setState({ habits: [], achievements: [] });
    useJournalStore.setState({ entries: {} });
    useFocusStore.setState({
      sessionHistory: [],
      dailyFocusHours: {},
      pomodorosCompletedToday: 0,
      totalFocusTime: 0,
      longestSession: 0,
      currentStreak: 0,
    });
    useSettingsStore.setState({
      theme: 'glass',
      vaultRoot: 'AURA Notes',
    });
  });

  describe('1. State Normalization', () => {
    it('sets updatedAt on task creation and updates it on modification', () => {
      const taskStore = useTaskStore.getState();
      taskStore.addTask({
        title: 'Normalize State',
        description: 'Test task',
        status: 'todo',
        priority: 'high',
        projectId: null,
        category: 'Work',
        dueDate: null,
        estimatedDuration: 30,
        tags: ['sync'],
        notes: '',
        subtasks: [],
      });

      const tasks = useTaskStore.getState().tasks;
      expect(tasks.length).toBe(1);
      const createdTask = tasks[0];
      expect(createdTask.createdAt).toBeDefined();
      expect(createdTask.updatedAt).toBeDefined();
      expect(createdTask.deletedAt).toBeNull();

      // Modify task
      const firstUpdate = createdTask.updatedAt;
      useTaskStore.getState().updateTask(createdTask.id, { title: 'Normalized Task V2' });
      const updatedTask = useTaskStore.getState().tasks.find((t) => t.id === createdTask.id)!;
      expect(updatedTask.title).toBe('Normalized Task V2');
      expect(new Date(updatedTask.updatedAt).getTime()).toBeGreaterThanOrEqual(new Date(firstUpdate).getTime());
    });

    it('sets tombstone deletedAt and updatedAt on task deletion', () => {
      const taskStore = useTaskStore.getState();
      taskStore.addTask({
        title: 'To be deleted',
        description: '',
        status: 'todo',
        priority: 'medium',
        projectId: null,
        category: 'General',
        dueDate: null,
        estimatedDuration: null,
        tags: [],
        notes: '',
        subtasks: [],
      });

      const taskId = useTaskStore.getState().tasks[0].id;
      taskStore.deleteTask(taskId);

      const task = useTaskStore.getState().tasks.find((t) => t.id === taskId);
      expect(task).toBeDefined();
      expect(task?.deletedAt).toBeDefined();
      expect(typeof task?.deletedAt).toBe('string');
      expect(task?.updatedAt).toBeDefined();
    });

    it('sets updatedAt and handles tombstones on habit creation, toggle, and deletion', () => {
      const habitStore = useHabitStore.getState();
      habitStore.addHabit('Hydration', '#10b981');

      const habit = useHabitStore.getState().habits[0];
      expect(habit.createdAt).toBeDefined();
      expect(habit.updatedAt).toBeDefined();
      expect(habit.deletedAt).toBeNull();

      // Toggle habit
      habitStore.toggleHabitDate(habit.id, '2026-09-25');
      const toggled = useHabitStore.getState().habits[0];
      expect(toggled.completedDates).toContain('2026-09-25');
      expect(toggled.updatedAt).toBeDefined();

      // Delete habit
      habitStore.deleteHabit(habit.id);
      const deleted = useHabitStore.getState().habits.find((h) => h.id === habit.id);
      expect(deleted).toBeDefined();
      expect(deleted?.deletedAt).toBeDefined();
      expect(deleted?.updatedAt).toBeDefined();
    });

    it('persists vaultRoot in settings store across configuration updates', () => {
      const settingsStore = useSettingsStore.getState();
      expect(settingsStore.vaultRoot).toBe('AURA Notes');

      settingsStore.setVaultRoot('/custom/absolute/path/vault');
      expect(useSettingsStore.getState().vaultRoot).toBe('/custom/absolute/path/vault');
    });

    it('sets tombstone on journal deletion and filters it from getEntryForDate', () => {
      const journalStore = useJournalStore.getState();
      journalStore.saveEntry({
        id: 'j-tombstone',
        date: '2026-09-25',
        morningIntentions: 'Test Tombstones',
        goals: '',
        gratitude: '',
        mood: 'good',
        energyLevel: 4,
        sleepHours: 7,
        stressLevel: 2,
        eveningReflections: '',
        wins: '',
        challenges: '',
        lessonsLearned: '',
        tomorrowPriorities: '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      expect(useJournalStore.getState().getEntryForDate('2026-09-25')).toBeDefined();

      // Delete entry
      journalStore.deleteEntry('2026-09-25');
      const entryInStore = useJournalStore.getState().entries['2026-09-25'];
      expect(entryInStore.deletedAt).toBeDefined();
      expect(useJournalStore.getState().getEntryForDate('2026-09-25')).toBeUndefined();
    });

    it('persists customClientId and metered connection settings and bundles them in export', async () => {
      const settingsStore = useSettingsStore.getState();
      settingsStore.setCustomClientId('my-custom-client-id.apps.googleusercontent.com');
      settingsStore.setPauseLargeAttachmentsOnMetered(true);
      settingsStore.setMeteredAttachmentThresholdMB(50);

      expect(useSettingsStore.getState().customClientId).toBe('my-custom-client-id.apps.googleusercontent.com');
      expect(useSettingsStore.getState().pauseLargeAttachmentsOnMetered).toBe(true);
      expect(useSettingsStore.getState().meteredAttachmentThresholdMB).toBe(50);

      const exporter = new AuraPackageExporter({ vaultDriver: memoryVault });
      const bytes = await exporter.exportPackage();

      const zip = await JSZip.loadAsync(bytes);
      const settingsJson = await zip.file('settings.json')!.async('string');
      const parsedSettings = JSON.parse(settingsJson);
      expect(parsedSettings.customClientId).toBe('my-custom-client-id.apps.googleusercontent.com');
      expect(parsedSettings.meteredAttachmentThresholdMB).toBe(50);
    });
  });

  describe('2. AuraPackageExporter (Packaging & Secret Scrubbing)', () => {
    it('creates a valid .aura-sync zip archive containing manifest, data, settings, and vault files', async () => {
      // Setup vault files
      await memoryVault.writeFile('Daily/2026-09-25.md', '# Morning Plan\nFocus on portable sync.');
      await memoryVault.writeFile('College/ML/CNN.md', '# Convolutional Neural Networks\nLayers and kernels.');
      await memoryVault.writeFile('attachments/diagram.png', 'binary_data_mock');

      // Setup structured stores
      useTaskStore.getState().addTask({
        title: 'Export Testing',
        description: 'Check package integrity',
        status: 'todo',
        priority: 'high',
        projectId: null,
        category: 'Dev',
        dueDate: null,
        estimatedDuration: 45,
        tags: ['sync', 'test'],
        notes: '',
        subtasks: [{ id: 'sub-1', title: 'Write tests', completed: true }],
      });

      useHabitStore.getState().addHabit('Daily Meditation', '#6366f1');
      useJournalStore.getState().saveEntry({
        id: 'journal-1',
        date: '2026-09-25',
        morningIntentions: 'Complete Phase 1',
        goals: 'Zero regressions',
        gratitude: 'Fast Vitest runner',
        mood: 'great',
        energyLevel: 5,
        sleepHours: 8,
        stressLevel: 2,
        eveningReflections: 'Phase 1 implemented cleanly.',
        wins: 'All tests green',
        challenges: 'None',
        lessonsLearned: 'LWW-Element-Set CRDT is rock solid',
        tomorrowPriorities: 'Phase 2',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      const exporter = new AuraPackageExporter({
        vaultDriver: memoryVault,
        appVersion: '1.2.1',
        deviceId: 'test-device-uuid',
        deviceName: 'Vitest Runner',
        platform: 'windows',
      });

      const packageBytes = await exporter.exportPackage();
      expect(packageBytes).toBeInstanceOf(Uint8Array);
      expect(packageBytes.length).toBeGreaterThan(0);

      // Unpack and inspect archive
      const zip = await JSZip.loadAsync(packageBytes);
      expect(zip.file('manifest.json')).not.toBeNull();
      expect(zip.file('data.json')).not.toBeNull();
      expect(zip.file('settings.json')).not.toBeNull();
      expect(zip.file('vault/Daily/2026-09-25.md')).not.toBeNull();
      expect(zip.file('vault/College/ML/CNN.md')).not.toBeNull();
      expect(zip.file('vault/attachments/diagram.png')).not.toBeNull();

      // Validate manifest.json
      const manifestRaw = await zip.file('manifest.json')!.async('string');
      const manifest: SyncManifest = JSON.parse(manifestRaw);
      expect(manifest.manifestVersion).toBe('1.0.0');
      expect(manifest.appVersion).toBe('1.2.1');
      expect(manifest.vaultFileCount).toBe(3);
      expect(manifest.entityCounts.tasks).toBe(1);
      expect(manifest.entityCounts.habits).toBe(1);
      expect(manifest.entityCounts.journalEntries).toBe(1);

      // Validate file SHA-256 hashes
      const cnnRaw = await zip.file('vault/College/ML/CNN.md')!.async('string');
      const cnnExpectedHash = await computeSha256(cnnRaw);
      expect(manifest.fileHashes['vault/College/ML/CNN.md']).toBe(cnnExpectedHash);
    });

    it('strictly scrubs sensitive secrets, OAuth tokens, and ephemeral caches from export', async () => {
      // Simulate dirty localStorage with tokens and credentials
      localStorage.setItem('google_oauth_token', 'SECRET_OAUTH_ACCESS_TOKEN');
      localStorage.setItem('google_refresh_token', 'SECRET_REFRESH_TOKEN');
      localStorage.setItem('aura_api_key', 'CRITICAL_KEY');

      const exporter = new AuraPackageExporter({
        vaultDriver: memoryVault,
        appVersion: '1.2.1',
      });

      const packageBytes = await exporter.exportPackage();
      const zip = await JSZip.loadAsync(packageBytes);

      const settingsRaw = await zip.file('settings.json')!.async('string');
      const dataRaw = await zip.file('data.json')!.async('string');

      expect(settingsRaw).not.toContain('SECRET_OAUTH_ACCESS_TOKEN');
      expect(settingsRaw).not.toContain('SECRET_REFRESH_TOKEN');
      expect(settingsRaw).not.toContain('CRITICAL_KEY');
      expect(dataRaw).not.toContain('SECRET_OAUTH_ACCESS_TOKEN');
    });
  });

  describe('3. AuraPackageImporter (Verification, Diff, Safety Snapshot & Atomic Merge)', () => {
    it('Stage 1: rejects tampered or corrupted archives when checksum mismatches', async () => {
      await memoryVault.writeFile('notes/test.md', 'Authentic content');
      const exporter = new AuraPackageExporter({ vaultDriver: memoryVault });
      const validBytes = await exporter.exportPackage();

      // Tamper with the zip: change file content without updating manifest hash
      const zip = await JSZip.loadAsync(validBytes);
      zip.file('vault/notes/test.md', 'TAMPERED MALICIOUS CONTENT');
      const tamperedBytes = await zip.generateAsync({ type: 'uint8array' });

      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      await expect(importer.verifyArchive(tamperedBytes)).rejects.toThrow(/Checksum mismatch|Corrupted package/i);
    });

    it('Stage 2: computes accurate dry-run diff preview without modifying local state', async () => {
      // Local state: 1 note
      await memoryVault.writeFile('Notes/Existing.md', 'Local version of existing note');

      // Remote archive: 1 existing note (conflict), 1 new note
      const remoteVault = new MemoryVaultDriver();
      await remoteVault.init('/remote/vault');
      await remoteVault.writeFile('Notes/Existing.md', 'Remote modified version');
      await remoteVault.writeFile('Notes/BrandNew.md', 'A brand new remote note');

      const exporter = new AuraPackageExporter({ vaultDriver: remoteVault });
      const packageBytes = await exporter.exportPackage();

      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      const preview = await importer.generateDiffPreview(packageBytes);

      expect(preview.newNotes).toBe(1); // BrandNew.md
      expect(preview.conflictNotes).toBe(1); // Existing.md
      expect(preview.identicalNotes).toBe(0);

      // Verify local file was untouched during preview
      const localContent = await memoryVault.readFile('Notes/Existing.md');
      expect(localContent).toBe('Local version of existing note');
    });

    it('Stage 3: generates a pre-import safety snapshot allowing 1-click restoration', async () => {
      // Local setup
      await memoryVault.writeFile('Notes/LocalWork.md', 'Important initial thoughts');
      useTaskStore.getState().addTask({
        title: 'Original Task',
        description: '',
        status: 'todo',
        priority: 'medium',
        projectId: null,
        category: 'Work',
        dueDate: null,
        estimatedDuration: null,
        tags: [],
        notes: '',
        subtasks: [],
      });

      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      const snapshot = await importer.createSafetySnapshot();

      expect(snapshot).toBeDefined();
      expect(snapshot.vaultFiles['Notes/LocalWork.md']).toBe('Important initial thoughts');
      expect(snapshot.stores['task-storage']).toBeDefined();

      // Modify local state and add a new file that shouldn't persist after restore
      await memoryVault.writeFile('Notes/LocalWork.md', 'Accidentally modified!');
      await memoryVault.writeFile('Notes/UnwantedNewFile.md', 'Should be removed by restore');
      useTaskStore.setState({ tasks: [] });

      // Restore snapshot
      await importer.restoreSafetySnapshot(snapshot);

      expect(await memoryVault.readFile('Notes/LocalWork.md')).toBe('Important initial thoughts');
      expect(useTaskStore.getState().tasks.length).toBe(1);
      expect(useTaskStore.getState().tasks[0].title).toBe('Original Task');

      // Verify newly created file was cleaned up on restore
      const remainingFiles = await memoryVault.scanVault();
      expect(remainingFiles.some((f) => f.path.includes('UnwantedNewFile'))).toBe(false);
    });

    it('Stage 4: writes non-destructive conflict files on note collisions (${title} (Import Conflict ${Date}).md)', async () => {
      // Local note
      await memoryVault.writeFile('Projects/AI/Roadmap.md', '# Local Roadmap\nFocus on desktop app.');

      // Remote note with differing content
      const remoteVault = new MemoryVaultDriver();
      await remoteVault.init('/remote/vault');
      await remoteVault.writeFile('Projects/AI/Roadmap.md', '# Remote Roadmap\nFocus on Android companion.');

      const exporter = new AuraPackageExporter({ vaultDriver: remoteVault });
      const packageBytes = await exporter.exportPackage();

      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      await importer.importPackage(packageBytes);

      // Verify local file is preserved without silent overwrite
      const localOriginal = await memoryVault.readFile('Projects/AI/Roadmap.md');
      expect(localOriginal).toBe('# Local Roadmap\nFocus on desktop app.');

      // Verify conflict copy was created
      const vaultFiles = await memoryVault.scanVault();
      const conflictFile = vaultFiles.find((f) => f.path.includes('Roadmap (Import Conflict'));
      expect(conflictFile).toBeDefined();

      const conflictContent = await memoryVault.readFile(conflictFile!.path);
      expect(conflictContent).toBe('# Remote Roadmap\nFocus on Android companion.');
    });

    it('Stage 4: executes LWW-Element-Set CRDT merge for tasks, habits, and journal entries', async () => {
      const now = Date.now();
      const t1 = new Date(now - 10000).toISOString();
      const t2 = new Date(now).toISOString();

      // 1. Task CRDT: Remote has newer update
      const localTask: Task = {
        id: 'task-crdt-1',
        title: 'Local Older Title',
        description: 'Description',
        status: 'todo',
        priority: 'low',
        projectId: null,
        category: 'Dev',
        dueDate: null,
        estimatedDuration: null,
        tags: [],
        notes: '',
        subtasks: [],
        createdAt: t1,
        updatedAt: t1,
        deletedAt: null,
      };

      const remoteTask: Task = {
        ...localTask,
        title: 'Remote Newer Title',
        updatedAt: t2,
      };

      // 2. Task Tombstone CRDT: Local deleted after remote edit
      const localDeletedTask: Task = {
        id: 'task-crdt-2',
        title: 'Task deleted locally',
        description: '',
        status: 'done',
        priority: 'low',
        projectId: null,
        category: 'Dev',
        dueDate: null,
        estimatedDuration: null,
        tags: [],
        notes: '',
        subtasks: [],
        createdAt: t1,
        updatedAt: t2,
        deletedAt: t2, // Tombstone newer than remote
      };

      const remoteOlderTask: Task = {
        ...localDeletedTask,
        title: 'Remote Task Still Alive',
        updatedAt: t1,
        deletedAt: null,
      };

      // 3. Habit CRDT: Union of completion dates and streak recalculation
      const localHabit: Habit = {
        id: 'habit-crdt-1',
        name: 'Exercise',
        color: '#10b981',
        createdAt: t1,
        updatedAt: t1,
        deletedAt: null,
        completedDates: ['2026-09-20', '2026-09-21'],
        bestStreak: 2,
      };

      const remoteHabit: Habit = {
        ...localHabit,
        updatedAt: t2,
        completedDates: ['2026-09-22', '2026-09-23'],
        bestStreak: 2,
      };

      // 4. Journal CRDT: Field-level merge for morning intentions and evening reflections
      const localJournal: JournalEntry = {
        id: 'journal-1',
        date: '2026-09-25',
        morningIntentions: 'Morning focus on architecture',
        goals: 'Pass all tests',
        gratitude: 'Local coffee',
        mood: 'great',
        energyLevel: 5,
        sleepHours: 8,
        stressLevel: 2,
        eveningReflections: '',
        wins: '',
        challenges: '',
        lessonsLearned: '',
        tomorrowPriorities: '',
        createdAt: t1,
        updatedAt: t1,
        deletedAt: null,
      };

      const remoteJournal: JournalEntry = {
        id: 'journal-1',
        date: '2026-09-25',
        morningIntentions: '',
        goals: '',
        gratitude: '',
        mood: null,
        energyLevel: null,
        sleepHours: null,
        stressLevel: null,
        eveningReflections: 'Evening reflection from mobile phone',
        wins: 'Sync completed',
        challenges: 'None',
        lessonsLearned: 'Testing works',
        tomorrowPriorities: 'Ship v1.2.1',
        createdAt: t1,
        updatedAt: t2,
        deletedAt: null,
      };

      // Setup local stores
      useTaskStore.setState({ tasks: [localTask, localDeletedTask], projects: [] });
      useHabitStore.setState({ habits: [localHabit], achievements: [] });
      useJournalStore.setState({ entries: { '2026-09-25': localJournal } });

      // Build remote package
      const remoteVault = new MemoryVaultDriver();
      await remoteVault.init('/remote/vault');
      const exporter = new AuraPackageExporter({
        vaultDriver: remoteVault,
        dataPayload: {
          tasks: [remoteTask, remoteOlderTask],
          projects: [],
          habits: [remoteHabit],
          achievements: [],
          journal: { '2026-09-25': remoteJournal },
          focus: { sessionHistory: [], dailyFocusHours: {} },
        },
      });
      const packageBytes = await exporter.exportPackage();

      // Import and merge
      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      await importer.importPackage(packageBytes);

      // Verify Task 1: Remote newer title wins
      const mergedTask1 = useTaskStore.getState().tasks.find((t) => t.id === 'task-crdt-1');
      expect(mergedTask1?.title).toBe('Remote Newer Title');

      // Verify Task 2: Local tombstone wins because deletedAt (t2) > remote updatedAt (t1)
      const mergedTask2 = useTaskStore.getState().tasks.find((t) => t.id === 'task-crdt-2');
      expect(mergedTask2?.deletedAt).toBe(t2);

      // Verify Habit: completedDates is union of both sets
      const mergedHabit = useHabitStore.getState().habits.find((h) => h.id === 'habit-crdt-1');
      expect(mergedHabit?.completedDates).toEqual(
        expect.arrayContaining(['2026-09-20', '2026-09-21', '2026-09-22', '2026-09-23'])
      );

      // Verify Journal: Non-destructive combination
      const mergedJournal = useJournalStore.getState().entries['2026-09-25'];
      expect(mergedJournal.morningIntentions).toBe('Morning focus on architecture');
      expect(mergedJournal.eveningReflections).toBe('Evening reflection from mobile phone');
      expect(mergedJournal.wins).toBe('Sync completed');
    });

    it('Edge Case: handles resurrection of a tombstone when remote update is newer than local deletion', async () => {
      const now = Date.now();
      const t1 = new Date(now - 50000).toISOString();
      const t2 = new Date(now - 10000).toISOString(); // Local deletion at t2
      const t3 = new Date(now).toISOString(); // Remote edit at t3 > t2

      const localTombstoneTask: Task = {
        id: 'resurrect-task-1',
        title: 'Initial Title',
        description: '',
        status: 'todo',
        priority: 'medium',
        projectId: null,
        category: 'Work',
        dueDate: null,
        estimatedDuration: null,
        tags: [],
        notes: '',
        subtasks: [],
        createdAt: t1,
        updatedAt: t2,
        deletedAt: t2,
      };

      const remoteEditedTask: Task = {
        ...localTombstoneTask,
        title: 'Resurrected and Updated on Mobile',
        updatedAt: t3,
        deletedAt: null, // Remote user restored/edited the task
      };

      useTaskStore.setState({ tasks: [localTombstoneTask], projects: [] });

      const remoteVault = new MemoryVaultDriver();
      await remoteVault.init('/remote/vault');
      const exporter = new AuraPackageExporter({
        vaultDriver: remoteVault,
        dataPayload: { tasks: [remoteEditedTask], projects: [], habits: [], achievements: [], journal: {}, focus: { sessionHistory: [] } },
      });
      const bytes = await exporter.exportPackage();

      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      await importer.importPackage(bytes);

      const merged = useTaskStore.getState().tasks.find((t) => t.id === 'resurrect-task-1');
      expect(merged?.deletedAt).toBeNull();
      expect(merged?.title).toBe('Resurrected and Updated on Mobile');
    });

    it('Edge Case: appends incrementing counter if a conflict file already exists', async () => {
      // Local file
      await memoryVault.writeFile('Docs/Guide.md', 'Version A');
      // Existing first conflict file
      const dateStr = new Date().toISOString().slice(0, 10);
      await memoryVault.writeFile(`Docs/Guide (Import Conflict ${dateStr}).md`, 'Existing Conflict 1');

      // Remote file with Version B
      const remoteVault = new MemoryVaultDriver();
      await remoteVault.init('/remote/vault');
      await remoteVault.writeFile('Docs/Guide.md', 'Version B');

      const exporter = new AuraPackageExporter({ vaultDriver: remoteVault });
      const bytes = await exporter.exportPackage();

      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      await importer.importPackage(bytes);

      // Verify second conflict file Guide (Import Conflict YYYY-MM-DD) 1.md was created
      const secondConflict = await memoryVault.readFile(`Docs/Guide (Import Conflict ${dateStr}) 1.md`);
      expect(secondConflict).toBe('Version B');
      // Verify original file remained intact
      expect(await memoryVault.readFile('Docs/Guide.md')).toBe('Version A');
    });

    it('Stage 4: merges subtasks by subtask ID without clobbering unmentioned subtasks', async () => {
      const now = Date.now();
      const t1 = new Date(now - 10000).toISOString();
      const t2 = new Date(now).toISOString();

      const localTask: Task = {
        id: 'task-subtask-merge',
        title: 'Project Setup',
        description: '',
        status: 'in-progress',
        priority: 'high',
        projectId: null,
        category: 'Dev',
        dueDate: null,
        estimatedDuration: 60,
        tags: [],
        notes: '',
        subtasks: [
          { id: 'sub-1', title: 'Local Subtask 1', completed: false },
          { id: 'sub-2', title: 'Local Subtask 2', completed: true },
        ],
        createdAt: t1,
        updatedAt: t1,
        deletedAt: null,
      };

      const remoteTask: Task = {
        ...localTask,
        title: 'Project Setup (Renamed on Mobile)',
        subtasks: [
          { id: 'sub-1', title: 'Local Subtask 1', completed: true }, // completed on mobile
          { id: 'sub-3', title: 'Remote Subtask 3', completed: false }, // added on mobile
        ],
        updatedAt: t2,
      };

      useTaskStore.setState({ tasks: [localTask], projects: [] });

      const remoteVault = new MemoryVaultDriver();
      await remoteVault.init('/remote/vault');
      const exporter = new AuraPackageExporter({
        vaultDriver: remoteVault,
        dataPayload: { tasks: [remoteTask], projects: [], habits: [], achievements: [], journal: {}, focus: { sessionHistory: [] } },
      });
      const bytes = await exporter.exportPackage();

      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      await importer.importPackage(bytes);

      const merged = useTaskStore.getState().tasks.find((t) => t.id === 'task-subtask-merge')!;
      expect(merged.title).toBe('Project Setup (Renamed on Mobile)');
      expect(merged.subtasks.length).toBe(3); // sub-1, sub-2, and sub-3 all preserved!
      expect(merged.subtasks.find((s) => s.id === 'sub-1')?.completed).toBe(true);
      expect(merged.subtasks.find((s) => s.id === 'sub-2')?.completed).toBe(true);
      expect(merged.subtasks.find((s) => s.id === 'sub-3')?.completed).toBe(false);
    });

    it('Stage 1: rejects archives containing path traversal (Zip Slip) or untracked files', async () => {
      await memoryVault.writeFile('notes/safe.md', 'Safe content');
      const exporter = new AuraPackageExporter({ vaultDriver: memoryVault });
      const validBytes = await exporter.exportPackage();

      // Test Zip Slip in manifest
      const zipSlip = await JSZip.loadAsync(validBytes);
      const manifestFile = zipSlip.file('manifest.json')!;
      const manifest = JSON.parse(await manifestFile.async('string'));
      manifest.fileHashes['vault/../../evil.txt'] = 'badhash';
      zipSlip.file('manifest.json', JSON.stringify(manifest, null, 2));
      const slipBytes = await zipSlip.generateAsync({ type: 'uint8array' });

      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      await expect(importer.verifyArchive(slipBytes)).rejects.toThrow(/Path traversal detected/i);

      // Test untracked file
      const zipRogue = await JSZip.loadAsync(validBytes);
      zipRogue.file('vault/rogue_file.md', 'Not in manifest');
      const rogueBytes = await zipRogue.generateAsync({ type: 'uint8array' });
      await expect(importer.verifyArchive(rogueBytes)).rejects.toThrow(/Untracked file detected|count mismatch/i);
    });

    it('Stage 2: does not count tombstoned entities as new in diff preview', async () => {
      const now = new Date().toISOString();
      const deletedTask: Task = {
        id: 'del-task-1',
        title: 'Deleted Task',
        description: '',
        status: 'done',
        priority: 'low',
        projectId: null,
        category: 'Dev',
        dueDate: null,
        estimatedDuration: null,
        tags: [],
        notes: '',
        subtasks: [],
        createdAt: now,
        updatedAt: now,
        deletedAt: now,
      };

      const deletedHabit: Habit = {
        id: 'del-habit-1',
        name: 'Deleted Habit',
        color: '#ff0000',
        completedDates: [],
        bestStreak: 0,
        createdAt: now,
        updatedAt: now,
        deletedAt: now,
      };

      const deletedJournal: JournalEntry = {
        id: 'del-journal-1',
        date: '2026-09-20',
        morningIntentions: '',
        goals: '',
        gratitude: '',
        mood: null,
        energyLevel: null,
        sleepHours: null,
        stressLevel: null,
        eveningReflections: '',
        wins: '',
        challenges: '',
        lessonsLearned: '',
        tomorrowPriorities: '',
        createdAt: now,
        updatedAt: now,
        deletedAt: now,
      };

      const remoteVault = new MemoryVaultDriver();
      await remoteVault.init('/remote/vault');
      const exporter = new AuraPackageExporter({
        vaultDriver: remoteVault,
        dataPayload: {
          tasks: [deletedTask],
          projects: [],
          habits: [deletedHabit],
          achievements: [],
          journal: { '2026-09-20': deletedJournal },
          focus: { sessionHistory: [] },
        },
      });
      const bytes = await exporter.exportPackage();

      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      const diff = await importer.generateDiffPreview(bytes);

      expect(diff.newTasks).toBe(0);
      expect(diff.newHabits).toBe(0);
      expect(diff.newJournalEntries).toBe(0);
    });

    it('handles Windows backslash paths cleanly in computeConflictPath', () => {
      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      const conflictPath = importer.computeConflictPath('Projects\\AI\\Roadmap.md', new Date('2026-09-25'));
      expect(conflictPath).toBe('Projects/AI/Roadmap (Import Conflict 2026-09-25).md');
    });

    it('Edge Case: handles empty workspace export and import cleanly', async () => {
      const emptyVault = new MemoryVaultDriver();
      await emptyVault.init('/empty/vault');

      const exporter = new AuraPackageExporter({ vaultDriver: emptyVault });
      const bytes = await exporter.exportPackage();

      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      const diff = await importer.generateDiffPreview(bytes);
      expect(diff.newNotes).toBe(0);
      expect(diff.conflictNotes).toBe(0);

      await importer.importPackage(bytes);
      expect(useTaskStore.getState().tasks.length).toBe(0);
      expect(useHabitStore.getState().habits.length).toBe(0);
    });

    it('tolerates OS junk entries (__MACOSX, .DS_Store, desktop.ini, Thumbs.db) in ZIP without throwing untracked error', async () => {
      const exporter = new AuraPackageExporter({ vaultDriver: memoryVault });
      const originalBytes = await exporter.exportPackage();

      // Simulate an archive modified by macOS Archive Utility or Windows Explorer
      const zip = await JSZip.loadAsync(originalBytes);
      zip.file('__MACOSX/._data.json', 'binary-junk');
      zip.file('.DS_Store', 'binary-junk');
      zip.file('desktop.ini', '[ViewState]\nFolderType=Generic\n');
      zip.file('Thumbs.db', 'cache');

      const modifiedBytes = await zip.generateAsync({ type: 'uint8array' });

      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      const { manifest } = await importer.verifyArchive(modifiedBytes);
      expect(manifest.manifestVersion).toBe('1.0.0');

      const diff = await importer.generateDiffPreview(modifiedBytes);
      expect(diff).toBeDefined();
    });

    it('verifies standard PKZIP magic bytes (PK 03 04) on export', async () => {
      const exporter = new AuraPackageExporter({ vaultDriver: memoryVault });
      const bytes = await exporter.exportPackage();

      // Check PKZIP signature: 0x50, 0x4B, 0x03, 0x04
      expect(bytes[0]).toBe(0x50);
      expect(bytes[1]).toBe(0x4b);
      expect(bytes[2]).toBe(0x03);
      expect(bytes[3]).toBe(0x04);
    });

    it('successfully verifies and unpacks real user package aura-workspace-2026-09-29.zip if present', async () => {
      const fs = await import('fs');
      const userFilePath = 'C:/Users/User/Downloads/aura-workspace-2026-09-29.zip';
      if (!fs.existsSync(userFilePath)) return;

      const bytes = new Uint8Array(fs.readFileSync(userFilePath));
      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      const { manifest, data } = await importer.verifyArchive(bytes);

      expect(manifest.appVersion).toBe('1.2.1');
      expect(manifest.manifestVersion).toBe('1.0.0');
      expect(data.tasks.length).toBeGreaterThan(0);

      const diff = await importer.generateDiffPreview(bytes);
      expect(diff).toBeDefined();

      const result = await importer.importPackage(bytes);
      expect(result).toBeDefined();
      expect(useTaskStore.getState().tasks.length).toBeGreaterThan(0);
    });

    it('tolerates and unpacks packages wrapped in a top-level directory prefix', async () => {
      const JSZip = (await import('jszip')).default;
      const innerZip = new JSZip();
      const folder = innerZip.folder('my-aura-export');
      
      const testData = { tasks: [{ id: 'prefixed-task-1', title: 'Prefixed task', status: 'todo' }] };
      const testSettings = { theme: 'ocean' };
      const dataStr = JSON.stringify(testData);
      const settingsStr = JSON.stringify(testSettings);
      const { computeSha256 } = await import('../sync/crypto');

      const dataHash = await computeSha256(dataStr);
      const settingsHash = await computeSha256(settingsStr);

      const manifest = {
        manifestVersion: '1.0.0',
        appVersion: '1.2.0',
        exportedAt: new Date().toISOString(),
        sourceDeviceId: 'dev-1',
        sourceDeviceName: 'Test',
        sourcePlatform: 'windows',
        vaultFileCount: 0,
        vaultTotalBytes: 0,
        fileHashes: {
          'data.json': dataHash,
          'settings.json': settingsHash,
        },
        entityCounts: { tasks: 1, projects: 0, journalEntries: 0, habits: 0, focusSessions: 0 },
      };

      folder!.file('manifest.json', JSON.stringify(manifest));
      folder!.file('data.json', dataStr);
      folder!.file('settings.json', settingsStr);

      const bytes = await innerZip.generateAsync({ type: 'uint8array' });
      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      const verified = await importer.verifyArchive(bytes);

      expect(verified.manifest.entityCounts.tasks).toBe(1);
      expect(verified.data.tasks[0].id).toBe('prefixed-task-1');

      const diff = await importer.generateDiffPreview(bytes);
      expect(diff.newTasks).toBe(1);

      await importer.importPackage(bytes);
      expect(useTaskStore.getState().tasks.some(t => t.id === 'prefixed-task-1')).toBe(true);
    });

    it('successfully imports standard ZIP archives without manifest.json or vault/ folder prefix', async () => {
      const JSZip = (await import('jszip')).default;
      const genericZip = new JSZip();

      // Standard notes folder created by user or external note app
      genericZip.file('Welcome.md', '# Welcome\nThis is a standard markdown file.');
      genericZip.file('College/Lecture1.md', '# Lecture 1\nNotes taken on mobile.');

      const bytes = await genericZip.generateAsync({ type: 'uint8array' });
      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });

      // Verify should synthesize valid manifest
      const verified = await importer.verifyArchive(bytes);
      expect(verified.manifest.vaultFileCount).toBe(2);
      expect(verified.manifest.fileHashes['Welcome.md']).toBeDefined();
      expect(verified.manifest.fileHashes['College/Lecture1.md']).toBeDefined();

      // Diff preview should find 2 new notes
      const diff = await importer.generateDiffPreview(bytes);
      expect(diff.newNotes).toBe(2);

      // Import should cleanly write both files to vault
      await importer.importPackage(bytes);
      const vaultFiles = await memoryVault.scanVault();
      const paths = vaultFiles.map((f) => f.path.replace(/\\/g, '/'));
      expect(paths).toContain('Welcome.md');
      expect(paths).toContain('College/Lecture1.md');
      expect(await memoryVault.readFile('Welcome.md')).toBe('# Welcome\nThis is a standard markdown file.');
    });

    it('successfully imports archives created with Windows backslash entry keys', async () => {
      const JSZip = (await import('jszip')).default;
      const winZip = new JSZip();

      // Simulate Windows Explorer archiving with backslashes
      winZip.file('vault\\Projects\\Spec.md', '# Windows Spec\nCreated on PC.');
      winZip.file('data.json', JSON.stringify({ tasks: [{ id: 'win-task-1', title: 'Task from Windows ZIP', status: 'todo' }] }));
      winZip.file('settings.json', JSON.stringify({ theme: 'translucent-cockpit' }));

      const bytes = await winZip.generateAsync({ type: 'uint8array' });
      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });

      const diff = await importer.generateDiffPreview(bytes);
      expect(diff.newNotes).toBe(1);
      expect(diff.newTasks).toBe(1);

      await importer.importPackage(bytes);
      const content = await memoryVault.readFile('Projects/Spec.md');
      expect(content).toBe('# Windows Spec\nCreated on PC.');
      expect(useTaskStore.getState().tasks.some((t) => t.id === 'win-task-1')).toBe(true);
    });

    it('successfully imports the user workspace aura-workspace-2026-09-29.zip from Downloads if present', async () => {
      const fs = await import('fs');
      const userFilePath = 'C:/Users/User/Downloads/aura-workspace-2026-09-29.zip';
      if (!fs.existsSync(userFilePath)) return;

      const bytes = new Uint8Array(fs.readFileSync(userFilePath));
      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      const diff = await importer.generateDiffPreview(bytes);

      expect(diff.newNotes).toBeGreaterThanOrEqual(1);
      expect(diff.newTasks).toBeGreaterThanOrEqual(1);

      await importer.importPackage(bytes);
      const vaultFiles = await memoryVault.scanVault();
      expect(vaultFiles.length).toBeGreaterThan(0);
      expect(useTaskStore.getState().tasks.length).toBeGreaterThan(0);
    });

    it('successfully unpickles raw localStorage backup format from a standard ZIP', async () => {
      const JSZip = (await import('jszip')).default;
      const backupZip = new JSZip();

      const rawBackup = {
        'task-storage': JSON.stringify({
          state: {
            tasks: [{ id: 'raw-task-1', title: 'Task from Raw Backup', status: 'todo' }],
            projects: [],
          },
        }),
        'habit-storage': JSON.stringify({
          state: {
            habits: [{ id: 'raw-habit-1', title: 'Read 20 pages', completedDates: [] }],
            achievements: [],
          },
        }),
      };

      backupZip.file('productivity-backup.json', JSON.stringify(rawBackup));
      backupZip.file('Notes/Journal.md', '# Daily Reflection');

      const bytes = await backupZip.generateAsync({ type: 'uint8array' });
      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      const diff = await importer.generateDiffPreview(bytes);

      expect(diff.newTasks).toBe(1);
      expect(diff.newHabits).toBe(1);
      expect(diff.newNotes).toBe(1);

      await importer.importPackage(bytes);
      expect(useTaskStore.getState().tasks.some((t) => t.id === 'raw-task-1')).toBe(true);
      expect(useHabitStore.getState().habits.some((h) => h.id === 'raw-habit-1')).toBe(true);
      expect(await memoryVault.readFile('Notes/Journal.md')).toBe('# Daily Reflection');
    });

    it('falls back cleanly to standard ZIP synthesis if manifest.json is not an AURA manifest', async () => {
      const JSZip = (await import('jszip')).default;
      const genericZip = new JSZip();

      // Third-party manifest like a Chrome extension or npm manifest
      genericZip.file('manifest.json', JSON.stringify({ name: 'my-plugin', version: '2.0.0' }));
      genericZip.file('docs/guide.md', '# Guide\nNon-AURA manifest ZIP');

      const bytes = await genericZip.generateAsync({ type: 'uint8array' });
      const importer = new AuraPackageImporter({ vaultDriver: memoryVault });
      const verified = await importer.verifyArchive(bytes);

      expect(verified.manifest.sourceDeviceId).toBe('generic-archive');
      const diff = await importer.generateDiffPreview(bytes);
      expect(diff.newNotes).toBe(1);

      await importer.importPackage(bytes);
      expect(await memoryVault.readFile('docs/guide.md')).toBe('# Guide\nNon-AURA manifest ZIP');
    });
  });
});


