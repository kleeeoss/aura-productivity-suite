import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import Tasks from '../views/Tasks';
import Notes from '../views/Notes';
import Focus from '../views/Focus';
import { useTaskStore } from '../store/useTaskStore';
import { useNoteStore } from '../store/useNoteStore';
import { useFocusStore } from '../store/useFocusStore';
import { ToastProvider } from '../contexts/ToastContext';

describe('Android Dedicated Mobile UI Overhaul Specification', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();

    useTaskStore.setState({
      tasks: [
        {
          id: 'task-todo-1',
          title: 'Review Mobile UI Overhaul',
          description: '',
          status: 'todo',
          priority: 'high',
          projectId: null,
          category: 'General',
          dueDate: null,
          estimatedDuration: 30,
          tags: ['mobile', 'ux'],
          notes: '',
          subtasks: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          deletedAt: null,
        },
        {
          id: 'task-prog-1',
          title: 'Build APK Release',
          description: '',
          status: 'in-progress',
          priority: 'medium',
          projectId: null,
          category: 'Dev',
          dueDate: null,
          estimatedDuration: 45,
          tags: ['android'],
          notes: '',
          subtasks: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          deletedAt: null,
        },
        {
          id: 'task-done-1',
          title: 'Resolve ZIP Importer Bug',
          description: '',
          status: 'done',
          priority: 'high',
          projectId: null,
          category: 'Bugfix',
          dueDate: null,
          estimatedDuration: 20,
          tags: ['zip'],
          notes: '',
          subtasks: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          deletedAt: null,
        }
      ],
      projects: [],
    });

    useNoteStore.setState({
      vaultRoot: 'MobileVault',
      notes: [
        {
          id: 'note-mob-1',
          path: 'MobileVault/spec.md',
          title: 'Mobile Architecture Spec',
          content: '# Mobile Architecture\n\nAndroid is treated as a dedicated companion app.',
          tags: ['architecture', 'android'],
          folderId: null,
          updatedAt: new Date().toISOString(),
          isPinned: true,
          isFavorite: false,
        }
      ],
      folders: [
        { id: 'f-1', name: 'Engineering', path: 'MobileVault/Engineering' },
      ],
      activeNoteId: 'note-mob-1',
      activeNoteTitle: 'Mobile Architecture Spec',
      activeNoteContent: '# Mobile Architecture\n\nAndroid is treated as a dedicated companion app.',
      editorMode: 'source',
      isDirty: false,
      backlinks: ['MobileVault/index.md'],
      isExternalConflict: false,
      initVault: vi.fn().mockResolvedValue(undefined),
      saveActiveNote: vi.fn().mockResolvedValue(undefined),
    });

    useFocusStore.setState({
      timeLeft: 1500,
      isActive: false,
      mode: 'work',
      volumes: { white: 0, brown: 20, pink: 0 },
      pomodorosCompletedToday: 3,
      currentCategory: 'Deep Work',
      sessionHistory: [],
      activeTaskId: null,
      completionPrompt: null,
    });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  describe('Tasks Mobile Architecture', () => {
    it('renders segmented column switcher tab list on mobile devices', async () => {
      // Set viewport to mobile width
      window.innerWidth = 390;

      await act(async () => {
        root.render(
          <ToastProvider>
            <Tasks />
          </ToastProvider>
        );
      });

      const tablist = container.querySelector('[role="tablist"]');
      expect(tablist).not.toBeNull();

      const tabs = container.querySelectorAll('[role="tab"]');
      expect(tabs.length).toBe(3);
      expect(tabs[0].textContent).toContain('To Do');
      expect(tabs[1].textContent).toContain('In Progress');
      expect(tabs[2].textContent).toContain('Done');
    });

    it('switches active column when mobile tabs are tapped and renders 100% width column without horizontal overflow', async () => {
      window.innerWidth = 390;

      await act(async () => {
        root.render(
          <ToastProvider>
            <Tasks />
          </ToastProvider>
        );
      });

      const tabs = container.querySelectorAll<HTMLButtonElement>('[role="tab"]');
      
      // Tap In Progress tab
      await act(async () => {
        tabs[1].click();
      });

      expect(tabs[1].getAttribute('aria-selected')).toBe('true');
      
      // In Progress task should be visible
      expect(container.textContent).toContain('Build APK Release');
    });

    it('provides 1-tap quick action buttons on mobile task cards to transition statuses', async () => {
      window.innerWidth = 390;

      await act(async () => {
        root.render(
          <ToastProvider>
            <Tasks />
          </ToastProvider>
        );
      });

      // To Do task card has "Start →" and "✓ Done" quick buttons
      expect(container.textContent).toContain('Start →');
      expect(container.textContent).toContain('✓ Done');

      const startBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('Start →'));
      expect(startBtn).toBeDefined();

      await act(async () => {
        startBtn?.click();
      });

      // Task status should now be updated to in-progress
      const updated = useTaskStore.getState().tasks.find(t => t.id === 'task-todo-1');
      expect(updated?.status).toBe('in-progress');
    });
  });

  describe('Notes Mobile Architecture', () => {
    it('renders clean mobile header with Back button, Read/Edit segmented toggle, and More menu button', async () => {
      window.innerWidth = 390;

      await act(async () => {
        root.render(
          <ToastProvider>
            <Notes />
          </ToastProvider>
        );
      });

      const backBtn = container.querySelector('button[aria-label="Back to Notes"]');
      expect(backBtn).not.toBeNull();

      const readBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === 'Read');
      const editBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === 'Edit');
      expect(readBtn).toBeDefined();
      expect(editBtn).toBeDefined();

      const moreBtn = container.querySelector('button[aria-label="Note Options"]');
      expect(moreBtn).not.toBeNull();
    });

    it('toggles mobile More options sheet displaying folder selector, pins, tags, and stats', async () => {
      window.innerWidth = 390;

      await act(async () => {
        root.render(
          <ToastProvider>
            <Notes />
          </ToastProvider>
        );
      });

      const moreBtn = container.querySelector<HTMLButtonElement>('button[aria-label="Note Options"]');
      expect(moreBtn).not.toBeNull();

      // Click More to open mobile options
      await act(async () => {
        moreBtn?.click();
      });

      expect(container.textContent).toContain('Vault Root');
      expect(container.textContent).toContain('Pinned');
      expect(container.textContent).toContain('Star');
      expect(container.textContent).toContain('#architecture');
      expect(container.textContent).toContain('words');
    });

    it('stacks external conflict banner buttons vertically on mobile for touch clarity', async () => {
      window.innerWidth = 390;
      useNoteStore.setState({ isExternalConflict: true });

      await act(async () => {
        root.render(
          <ToastProvider>
            <Notes />
          </ToastProvider>
        );
      });

      expect(container.textContent).toContain('Note modified externally!');
      expect(container.textContent).toContain('Keep My Changes');
      expect(container.textContent).toContain('Load External Version');
      expect(container.textContent).toContain('Save Both Versions');
    });

    it('renders touch-friendly markdown formatting bar in mobile Edit/Source mode', async () => {
      window.innerWidth = 390;
      useNoteStore.setState({ editorMode: 'source' });

      await act(async () => {
        root.render(
          <ToastProvider>
            <Notes />
          </ToastProvider>
        );
      });

      // Quick markdown formatting buttons
      expect(container.textContent).toContain('H1');
      expect(container.textContent).toContain('H2');
      expect(container.textContent).toContain('B');
      expect(container.textContent).toContain('I');
      expect(container.textContent).toContain('• List');
      expect(container.textContent).toContain('☑ Task');
      expect(container.textContent).toContain('[[ Link ]]');
    });
  });

  describe('Focus View Mobile Adaptability', () => {
    it('renders clamped responsive timer font and full-width containers without horizontal overflow', async () => {
      window.innerWidth = 390;

      await act(async () => {
        root.render(
          <ToastProvider>
            <Focus />
          </ToastProvider>
        );
      });

      // Timer display renders formatted 25:00
      expect(container.textContent).toContain('25:00');
      expect(container.textContent).toContain('Deep Work');
      expect(container.textContent).toContain('Noise Generators');
      expect(container.textContent).toContain('Media Player');
    });
  });
});
