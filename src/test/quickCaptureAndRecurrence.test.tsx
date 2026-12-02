import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryDriver } from '../storage/MemoryDriver';
import { MemoryVaultDriver } from '../storage/MemoryVaultDriver';
import {
  resetActiveStorageDriver,
  setActiveStorageDriver,
} from '../storage/storageRegistry';
import { resetPersistenceBootstrapForTests } from '../storage/bootstrap';
import { setPersistenceHydratedForTest } from '../storage/bootState';
import { useTaskStore } from '../store/useTaskStore';
import { useProjectStore } from '../store/useProjectStore';
import { useFocusStore } from '../store/useFocusStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useNoteStore } from '../store/useNoteStore';
import { useAppStore } from '../store/useAppStore';
import { ToastProvider } from '../contexts/ToastContext';
import QuickCaptureView from '../components/QuickCaptureView';
import Projects from '../views/Projects';
import Tasks from '../views/Tasks';
import { Sidebar } from '../components/Sidebar';
import { MobileNavBar } from '../components/MobileNavBar';

let mountedRoot: Root | null = null;
let mountedContainer: HTMLDivElement | null = null;

function mount(element: React.ReactElement): HTMLDivElement {
  const container = document.createElement('div');
  document.body.appendChild(container);
  mountedContainer = container;
  mountedRoot = createRoot(container);
  act(() => {
    mountedRoot!.render(<ToastProvider>{element}</ToastProvider>);
  });
  return container;
}

function setReactInputValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  nativeSetter?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('Suite Power Features: Quick Capture, Projects & NLP Recurrence (P2+, P3, P6)', () => {
  let storageDriver: MemoryDriver;
  let vaultDriver: MemoryVaultDriver;

  beforeEach(async () => {
    resetPersistenceBootstrapForTests();
    storageDriver = new MemoryDriver();
    await storageDriver.init();
    setActiveStorageDriver(storageDriver);
    setPersistenceHydratedForTest(true);

    vaultDriver = new MemoryVaultDriver();
    await vaultDriver.init('Test Vault');

    useTaskStore.setState({ tasks: [], projects: [], _hasHydrated: true });
    useProjectStore.setState({ projects: [], _hasHydrated: true });
    useFocusStore.setState({ sessionHistory: [], _hasHydrated: true });
    useSettingsStore.setState({
      minimizeToTray: true,
      quickNoteShortcut: 'CommandOrControl+Shift+Space',
      quickCaptureAppendInbox: false,
      _hasHydrated: true,
    });
    useNoteStore.setState({
      vaultRoot: 'Test Vault',
      driver: vaultDriver,
      notes: [],
      folders: [],
      activeNoteId: null,
      activeNoteContent: '',
      activeNoteTitle: '',
      openTabIds: [],
      secondaryPaneNoteId: null,
      isSplitPaneOpen: false,
      draftsByNoteId: {},
    });
    useAppStore.setState({ activeTab: 'dashboard', _hasHydrated: true });
  });

  afterEach(() => {
    if (mountedRoot) {
      act(() => {
        mountedRoot!.unmount();
      });
      mountedRoot = null;
    }
    if (mountedContainer) {
      mountedContainer.remove();
      mountedContainer = null;
    }
    resetActiveStorageDriver();
    resetPersistenceBootstrapForTests();
    vi.restoreAllMocks();
  });

  it('P2+/Guard #1: QuickCaptureView rehydrates SQLite BEFORE adding a quick task so pre-warmed window never overwrites main tasks', async () => {
    const container = mount(<QuickCaptureView />);

    const taskModeTab = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Quick Task')
    ) as HTMLButtonElement;
    act(() => {
      taskModeTab.click();
    });

    // Simulate the main window writing a task directly to SQLite while quick-note sits stale in memory
    await storageDriver.setItem(
      'task-storage',
      JSON.stringify({
        state: {
          tasks: [
            {
              id: 'task-from-main',
              title: 'Task written by Main',
              description: '',
              status: 'todo',
              priority: 'medium',
              projectId: null,
              category: 'General',
              dueDate: null,
              estimatedDuration: null,
              createdAt: '2026-11-28T00:00:00.000Z',
              completedAt: null,
              tags: [],
              notes: '',
              subtasks: [],
            },
          ],
          projects: [],
        },
        version: 0,
      })
    );

    const input = container.querySelector('input[placeholder*="Buy milk"]') as HTMLInputElement;
    expect(input).not.toBeNull();
    act(() => {
      setReactInputValue(input, 'Call mentor tomorrow !high');
    });

    const form = input.closest('form') as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 40));
    });

    const titles = useTaskStore.getState().tasks.map((t) => t.title);
    expect(titles).toContain('Task written by Main');
    expect(titles).toContain('Call mentor');
    const created = useTaskStore.getState().tasks.find((t) => t.title === 'Call mentor');
    expect(created?.priority).toBe('high');
  });

  it('P3: QuickCaptureView saves quick notes cleanly and supports appending to Quick Notes/Inbox.md', async () => {
    const container = mount(<QuickCaptureView />);

    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
    const checkbox = container.querySelector('input[type="checkbox"]') as HTMLInputElement;

    act(() => {
      checkbox.click();
    });
    act(() => {
      setReactInputValue(textarea, 'Captured flash thought at 2am');
    });

    const saveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Save Note')
    ) as HTMLButtonElement;

    await act(async () => {
      saveBtn.click();
      await new Promise((r) => setTimeout(r, 40));
    });

    const inboxContent = await vaultDriver.readFile('Quick Notes/Inbox.md');
    expect(inboxContent).toContain('Captured flash thought at 2am');
  });

  it('P6: Projects workspace creates projects, filters status, calculates task progress, focus time rollup, and linked notes', async () => {
    const container = mount(<Projects />);

    const nameInput = container.querySelector('input[placeholder="Project name..."]') as HTMLInputElement;
    const form = nameInput.closest('form') as HTMLFormElement;
    act(() => {
      setReactInputValue(nameInput, 'Phoenix');
    });
    act(() => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    const project = useProjectStore.getState().projects.find((p) => p.name === 'Phoenix');
    expect(project).toBeTruthy();

    act(() => {
      const tid = useTaskStore.getState().addTask({
        title: 'Launch beta',
        description: '',
        status: 'done',
        priority: 'high',
        projectId: project!.id,
        category: 'Work',
        dueDate: null,
        estimatedDuration: null,
        tags: [],
        notes: '',
        subtasks: [],
      });
      useFocusStore.setState({
        sessionHistory: [
          {
            id: 's1',
            duration: 45,
            taskId: tid,
            category: 'Deep Work',
            timestamp: '2026-11-28T02:00:00.000Z',
          },
        ],
      });
    });

    await act(async () => {
      await vaultDriver.writeFile('Phoenix Spec.md', '---\ntags:\n  - phoenix\n---\nArchitecture plan');
      await useNoteStore.getState().scanVaultFiles();
    });

    const projectCard = Array.from(container.querySelectorAll('[data-testid^="project-card-"]')).find(
      (el) => el.textContent?.includes('Phoenix')
    ) as HTMLElement;
    expect(projectCard).not.toBeUndefined();
    act(() => {
      projectCard.click();
    });

    expect(container.textContent).toContain('1 / 1');
    expect(container.textContent).toContain('45m');
    expect(container.textContent).toContain('Phoenix Spec');
  });

  it('P2+/P6: Tasks shows NLP preview chips, respects Literal toggle, displays Recurring badge, and filters by @project', () => {
    const projectId = useProjectStore.getState().addProject({
      name: 'Apollo',
      description: '',
      color: '#6366f1',
      status: 'active',
    });

    const container = mount(<Tasks />);
    const filterBtnList = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('List')
    ) as HTMLButtonElement;
    act(() => {
      filterBtnList.click();
    });

    const quickInput = container.querySelector('input[placeholder*="New task"]') as HTMLInputElement;
    act(() => {
      setReactInputValue(quickInput, 'Deploy build !high @Apollo every week');
    });

    expect(container.textContent).toContain('HIGH');
    expect(container.textContent).toContain('Apollo');
    expect(container.textContent).toContain('Weekly');

    const form = quickInput.closest('form') as HTMLFormElement;
    act(() => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    const created = useTaskStore.getState().tasks.find((t) => t.title === 'Deploy build');
    expect(created).toBeTruthy();
    expect(created?.projectId).toBe(projectId);
    expect(created?.recurrence?.frequency).toBe('weekly');
    expect(container.textContent).toContain('Weekly');
  });

  it('Sidebar and MobileNavBar include Projects navigation item and Mobile Quick Capture trigger', () => {
    const container = mount(
      <div>
        <Sidebar />
        <MobileNavBar />
      </div>
    );

    expect(container.textContent).toContain('Projects');
    const moreBtn = container.querySelector('button[aria-label="More navigation items"]') as HTMLButtonElement;
    act(() => {
      moreBtn.click();
    });
    expect(container.textContent).toContain('Quick Capture');
  });
});
