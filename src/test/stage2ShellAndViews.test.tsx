import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import App from '../App';
import Dashboard from '../views/Dashboard';
import Focus from '../views/Focus';
import Tasks from '../views/Tasks';
import Notes from '../views/Notes';
import Habits from '../views/Habits';
import Journal from '../views/Journal';
import Statistics from '../views/Statistics';
import Settings from '../views/Settings';
import { ToastProvider } from '../contexts/ToastContext';
import { MemoryDriver } from '../storage/MemoryDriver';
import { MemoryVaultDriver } from '../storage/MemoryVaultDriver';
import { setActiveStorageDriver, resetActiveStorageDriver } from '../storage/storageRegistry';
import { bootstrapAppPersistence, resetPersistenceBootstrapForTests } from '../storage/bootstrap';
import { useAppStore } from '../store/useAppStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useTaskStore } from '../store/useTaskStore';
import { useNoteStore } from '../store/useNoteStore';
import { useHabitStore } from '../store/useHabitStore';
import { useJournalStore } from '../store/useJournalStore';
import { useFocusStore } from '../store/useFocusStore';
import { useActivityStore } from '../store/useActivityStore';
import { useSyncStore } from '../store/useSyncStore';
import { getThemeWorld } from '../utils/multiverseTheme';

describe('Stage 2 Shell, Titlebar, Unified Views & Mobile Layouts', () => {
  let container: HTMLDivElement;
  let root: Root;
  let memoryDriver: MemoryDriver;
  let memoryVault: MemoryVaultDriver;

  beforeEach(async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Offline in test')));
    localStorage.clear();
    sessionStorage.clear();
    resetPersistenceBootstrapForTests();
    resetActiveStorageDriver();

    memoryDriver = new MemoryDriver();
    await memoryDriver.init();
    setActiveStorageDriver(memoryDriver);

    memoryVault = new MemoryVaultDriver();
    await memoryVault.init('/stage2-vault');
    useNoteStore.getState().setDriver(memoryVault);
    useNoteStore.setState({
      vaultRoot: '/stage2-vault',
      notes: [
        {
          id: 'n1',
          path: 'Welcome.md',
          title: 'Welcome',
          content: '# Welcome\n\nStage 2 Notes.',
          tags: ['intro'],
          folderId: null,
          updatedAt: new Date().toISOString(),
          isPinned: true,
          isFavorite: false,
        },
      ],
      folders: [{ id: 'f1', name: 'Projects', path: 'Projects' }],
      activeNoteId: null,
      initVault: vi.fn().mockResolvedValue(undefined),
      saveActiveNote: vi.fn().mockResolvedValue(undefined),
    });

    useAppStore.setState({
      activeTab: 'dashboard',
      isFocusModeActive: false,
      userName: 'Alex',
      avatar: null,
    });
    useSettingsStore.setState({
      theme: 'translucent-cockpit',
      mode: 'dark',
      font: 'theme',
      uiScale: 110,
      accentColor: '#6366f1',
    });
    useTaskStore.setState({
      tasks: [
        {
          id: 't1',
          title: 'Design System Audit',
          description: '',
          status: 'todo',
          priority: 'high',
          projectId: null,
          category: 'Design',
          dueDate: null,
          estimatedDuration: 30,
          tags: [],
          notes: '',
          subtasks: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          deletedAt: null,
        },
        {
          id: 't2',
          title: 'Android Inset Testing',
          description: '',
          status: 'done',
          priority: 'medium',
          projectId: null,
          category: 'Mobile',
          dueDate: null,
          estimatedDuration: 20,
          tags: [],
          notes: '',
          subtasks: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          deletedAt: null,
        },
      ],
      projects: [],
    });
    useHabitStore.setState({
      habits: [
        {
          id: 'h1',
          name: 'Deep Reading',
          color: '#10b981',
          completedDates: [],
          bestStreak: 4,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          deletedAt: null,
        },
      ],
      achievements: [],
    });
    useJournalStore.setState({ entries: {} });
    useFocusStore.setState({ totalFocusTime: 60, sessionHistory: [], isActive: false });
    useActivityStore.setState({ activities: [] });
    useSyncStore.setState({ status: 'local-only', mode: 'local-only', conflicts: [] });

    window.innerWidth = 1280;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    resetPersistenceBootstrapForTests();
    resetActiveStorageDriver();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('mounts Titlebar outside uiScale transform wrapper, removes floating sync overlay & corner blobs, and supports sidebar collapse + Search trigger', async () => {
    await bootstrapAppPersistence();
    await act(async () => {
      root.render(<App />);
    });

    // No floating top-right sync overlay or fuzzy corner blobs
    expect(container.querySelector('.app-header-sync')).toBeNull();
    expect(container.querySelector('.bg-shape')).toBeNull();

    // Titlebar exists outside the scaled workspace wrapper
    const titlebar = container.querySelector('.aura-titlebar') as HTMLElement;
    const scaledWrapper = container.querySelector('.aura-scaled-workspace') as HTMLElement;
    expect(titlebar).not.toBeNull();
    expect(titlebar.querySelector('.aura-titlebar-brand')).not.toBeNull();
    expect(titlebar.querySelector('.aura-titlebar-sep')?.textContent).toBe('/');
    expect(titlebar.querySelector('.aura-titlebar-view')?.textContent).toBe('Dashboard');
    expect(scaledWrapper).not.toBeNull();
    expect(scaledWrapper.contains(titlebar)).toBe(false);
    expect(scaledWrapper.style.transform).toContain('scale(1.1)');

    // Window controls are NOT inside a data-tauri-drag-region element
    const closeBtn = titlebar.querySelector('button[aria-label="Close window"]');
    expect(closeBtn).not.toBeNull();
    expect(closeBtn?.closest('[data-tauri-drag-region]')).toBeNull();

    // Sync badge is docked inside sidebar footer
    const sidebar = container.querySelector('.sidebar') as HTMLElement;
    expect(sidebar).not.toBeNull();
    expect(sidebar.querySelector('.sync-status-badge')).not.toBeNull();

    // Sidebar collapse toggle switches to rail mode
    const collapseBtn = sidebar.querySelector('button[aria-label="Collapse sidebar"]') as HTMLButtonElement;
    expect(collapseBtn).not.toBeNull();
    await act(async () => {
      collapseBtn.click();
    });
    expect(sidebar.getAttribute('data-collapsed')).toBe('true');

    // Search (Ctrl+K) trigger opens CommandPalette
    const searchBtn = sidebar.querySelector('button[aria-label="Search commands and notes"]') as HTMLButtonElement;
    expect(searchBtn).not.toBeNull();
    await act(async () => {
      searchBtn.click();
    });
    expect(container.querySelector('.command-palette-backdrop')).not.toBeNull();
  });

  it('Tasks supports Board | List view toggle on desktop and All | To Do | In Progress | Done on mobile', async () => {
    window.innerWidth = 1280;
    await act(async () => {
      root.render(
        <ToastProvider>
          <Tasks />
        </ToastProvider>
      );
    });

    const listBtn = Array.from(container.querySelectorAll('[role="tab"]')).find((el) =>
      el.textContent?.includes('List')
    ) as HTMLButtonElement;
    expect(listBtn).toBeDefined();

    await act(async () => {
      listBtn.click();
    });
    expect(container.querySelector('.tasks-list-view')).not.toBeNull();

    // Mobile 4-tab view with All showing both todo & done tasks
    window.innerWidth = 390;
    await act(async () => {
      window.dispatchEvent(new Event('resize'));
    });

    const mobileTabs = container.querySelectorAll('[role="tab"]');
    expect(mobileTabs).toHaveLength(4);
    expect(mobileTabs[0].textContent).toContain('All');
    expect(container.textContent).toContain('Design System Audit');
    expect(container.textContent).toContain('Android Inset Testing');
  });

  it('Notes merges dual sidebars into one collapsible explorer pane', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <Notes />
        </ToastProvider>
      );
    });

    expect(container.querySelector('.vault-folders-panel')).toBeNull();
    const explorer = container.querySelector('.notes-explorer-panel') as HTMLElement;
    expect(explorer).not.toBeNull();
    expect(explorer.textContent).toContain('Projects');
    expect(explorer.textContent).toContain('Welcome');
  });

  it('Habits hides empty inspector by default and opens slide-over analytics drawer when a habit is selected', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <Habits />
        </ToastProvider>
      );
    });

    expect(container.textContent).not.toContain('Select a Habit');
    expect(container.querySelector('.habit-inspector-drawer')).toBeNull();

    const habitRow = Array.from(container.querySelectorAll('[data-habit-row]')).find((el) =>
      el.textContent?.includes('Deep Reading')
    ) as HTMLElement;
    expect(habitRow).toBeDefined();

    await act(async () => {
      habitRow.click();
    });

    const drawer = container.querySelector('.habit-inspector-drawer');
    expect(drawer).not.toBeNull();
    expect(drawer?.textContent).toContain('Deep Reading');
    expect(drawer?.textContent).toContain('Best Streak');
  });

  it('Journal provides 1-5 pill selectors for Energy and Stress and removes hardcoded border colors', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <Journal />
        </ToastProvider>
      );
    });

    const energyGroup = container.querySelector('[aria-label="Energy Level"]') as HTMLElement;
    const stressGroup = container.querySelector('[aria-label="Stress Level"]') as HTMLElement;
    expect(energyGroup).not.toBeNull();
    expect(stressGroup).not.toBeNull();

    const energy4 = Array.from(energyGroup.querySelectorAll('button')).find((b) => b.textContent?.trim() === '4');
    expect(energy4).toBeDefined();

    await act(async () => {
      energy4?.click();
    });
    expect(energy4?.getAttribute('aria-selected')).toBe('true');
  });

  it('Statistics aligns Week | Month | Year segmented control cleanly', async () => {
    await act(async () => {
      root.render(<Statistics />);
    });

    const tabs = container.querySelectorAll('[role="tab"]');
    expect(tabs).toHaveLength(3);
    expect(container.textContent).toContain('Deep Work Heatmap');
  });

  it('Settings uses two-pane navigation on desktop without Legacy Color Palettes while preserving legacy theme fallback', async () => {
    window.innerWidth = 1280;
    await act(async () => {
      root.render(
        <ToastProvider>
          <Settings />
        </ToastProvider>
      );
    });

    expect(container.textContent).not.toContain('Legacy Color Palettes');
    expect(container.textContent).toContain('Appearance & Multiverse');
    expect(container.textContent).toContain('Sync & Backups');
    expect(container.textContent).toContain('Data & Shortcuts');

    // Legacy ID fallback still resolves cleanly
    expect(getThemeWorld('glass').id).toBe('translucent-cockpit');
    expect(getThemeWorld('midnight').id).toBe('obsidian-monolith');
  });

  it('Stage 2.2: Dashboard places compact KPI cards before Calendar/Weather, sizes Weather tightly, and uses a single Customize trigger', async () => {
    window.innerWidth = 1280;
    await act(async () => {
      root.render(
        <ToastProvider>
          <Dashboard />
        </ToastProvider>
      );
    });

    // Single header customize trigger (no separate secondary sliders-only icon button alongside Edit Layout)
    const customizeBtns = container.querySelectorAll('button[aria-label*="Customize"], button[aria-label*="Done customizing"]');
    expect(customizeBtns).toHaveLength(1);
    expect(container.textContent).not.toContain('Edit Layout');

    // Score (Productivity + Focus Today) appears before Calendar & Weather
    const widgets = Array.from(container.querySelectorAll('.dashboard-widgets-grid > [data-col-span]'));
    expect(widgets.length).toBeGreaterThanOrEqual(4);
    expect(widgets[0].textContent).toContain('Productivity');
    expect(widgets[0].textContent).toContain('Focus Today');

    // Calendar and Weather panels fill their independent widget containers cleanly
    const weatherPanel = container.querySelector('[data-testid="dashboard-weather-card"]') as HTMLElement;
    const calendarPanel = container.querySelector('[data-testid="dashboard-calendar-card"]') as HTMLElement;
    expect(weatherPanel).not.toBeNull();
    expect(calendarPanel).not.toBeNull();
    expect(weatherPanel.style.justifyContent).not.toBe('space-between');
    expect(weatherPanel.style.width).toBe('100%');
    expect(calendarPanel.style.width).toBe('100%');
    expect(calendarPanel.style.maxWidth).toBe('');
  });

  it('Stage 2.2: Settings highlights active world for canonical & legacy IDs, constrains mode/slider widths, and shows rich Visual Matrix Specimen', async () => {
    window.innerWidth = 1280;
    useSettingsStore.setState({ theme: 'midnight' });
    await act(async () => {
      root.render(
        <ToastProvider>
          <Settings />
        </ToastProvider>
      );
    });

    const selectedCards = container.querySelectorAll('[data-theme-card][data-selected="true"]');
    expect(selectedCards).toHaveLength(1);
    expect(selectedCards[0].getAttribute('data-theme-card')).toBe('obsidian-monolith');
    expect(selectedCards[0].textContent).toContain('ACTIVE');

    const modeWrap = container.querySelector('[data-testid="settings-mode-wrap"]') as HTMLElement;
    const scaleWrap = container.querySelector('[data-testid="settings-scale-wrap"]') as HTMLElement;
    expect(modeWrap).not.toBeNull();
    expect(scaleWrap).not.toBeNull();
    expect(parseInt(modeWrap.style.maxWidth, 10)).toBeLessThanOrEqual(300);
    expect(parseInt(scaleWrap.style.maxWidth, 10)).toBeLessThanOrEqual(420);

    const specimen = container.querySelector('[data-testid="visual-matrix-specimen"]') as HTMLElement;
    expect(specimen).not.toBeNull();
    expect(specimen.textContent).toContain('Display');
    expect(specimen.textContent).toContain('Body');
    expect(specimen.textContent).toContain('Mono');
    expect(specimen.textContent).toContain('Accent');
    expect(specimen.querySelector('button.glass-button.primary')).not.toBeNull();
  });

  it('Stage 2.2: Tasks desktop Board hides redundant top quick-add bar and removes dashed column cages', async () => {
    window.innerWidth = 1280;
    useTaskStore.setState({ tasks: [] });
    await act(async () => {
      root.render(
        <ToastProvider>
          <Tasks />
        </ToastProvider>
      );
    });

    // No top "New task title..." quick-add form on desktop Board view
    expect(container.querySelector('input[placeholder="New task title..."]')).toBeNull();
    // No inner dashed rectangle border in empty columns
    const board = container.querySelector('.tasks-board-columns') as HTMLElement;
    expect(board.innerHTML).not.toContain('dashed');
  });

  it('Stage 2.2: Focus unifies Audio & Media without nested collapse toggle and omits idle floating divider line', async () => {
    window.innerWidth = 1280;
    await act(async () => {
      root.render(
        <ToastProvider>
          <Focus />
        </ToastProvider>
      );
    });

    // Single dock immediately exposes media URL input + Noise Generators
    expect(container.querySelector('input[placeholder="Paste YouTube or Spotify URL..."]')).not.toBeNull();
    expect(container.textContent).toContain('Noise Generators');
    // Footer controls strip has no floating borderTop line
    const footer = container.querySelector('[data-testid="focus-cockpit-footer"]') as HTMLElement;
    expect(footer).not.toBeNull();
    expect(footer.style.borderTop).toBe('');
  });

  it('Stage 2.2: Habits widens header input and renders centered empty state with starter actions', async () => {
    window.innerWidth = 1280;
    useHabitStore.setState({ habits: [] });
    await act(async () => {
      root.render(
        <ToastProvider>
          <Habits />
        </ToastProvider>
      );
    });

    const headerForm = container.querySelector('[data-testid="habits-header-form"]') as HTMLElement;
    expect(parseInt(headerForm.style.minWidth, 10)).toBeGreaterThanOrEqual(400);

    const emptyCard = container.querySelector('[data-testid="habits-empty-state"]') as HTMLElement;
    expect(emptyCard).not.toBeNull();
    expect(emptyCard.querySelector('input[type="text"]')).not.toBeNull();
    expect(emptyCard.textContent).toContain('Deep Work');
  });

  it('Stage 2.2: Journal uses 1000px writing canvas and resize:none on all 7 textareas', async () => {
    window.innerWidth = 1280;
    await act(async () => {
      root.render(
        <ToastProvider>
          <Journal />
        </ToastProvider>
      );
    });

    const journalRoot = container.firstElementChild as HTMLElement;
    expect(journalRoot.style.maxWidth).toBe('1000px');

    const textareas = Array.from(container.querySelectorAll('textarea')) as HTMLTextAreaElement[];
    expect(textareas).toHaveLength(7);
    textareas.forEach((ta) => {
      expect(ta.style.resize).toBe('none');
    });
  });

  it('Stage 2.2: Statistics renders proportional Deep Work Heatmap with month headers, Mon/Wed/Fri labels, and aligned legend', async () => {
    window.innerWidth = 1280;
    await act(async () => {
      root.render(<Statistics />);
    });

    const heatmapSection = container.querySelector('[data-testid="statistics-heatmap"]') as HTMLElement;
    expect(heatmapSection).not.toBeNull();
    expect(heatmapSection.textContent).toContain('Mon');
    expect(heatmapSection.textContent).toContain('Wed');
    expect(heatmapSection.textContent).toContain('Fri');
    expect(heatmapSection.textContent).toContain('Less');
    expect(heatmapSection.textContent).toContain('More');
  });

  it('Android mobile scaling: keeps MobileNavBar outside uiScale transform wrapper and never clamps .aura-scaled-workspace max-width on mobile', async () => {
    window.innerWidth = 390;
    const driver = new MemoryDriver();
    await driver.init();
    await driver.setItem(
      'settings-storage',
      JSON.stringify({
        state: {
          theme: 'glass',
          mode: 'dark',
          uiScale: 80,
          vaultRoot: 'Test Vault',
        },
        version: 0,
      })
    );
    setActiveStorageDriver(driver);
    resetPersistenceBootstrapForTests();
    await bootstrapAppPersistence();

    await act(async () => {
      root.render(<App />);
    });

    const scaledWrapper = container.querySelector('.aura-scaled-workspace') as HTMLElement;
    const mobileNav = container.querySelector('.mobile-nav-bar') as HTMLElement;
    expect(scaledWrapper).not.toBeNull();
    expect(mobileNav).not.toBeNull();
    expect(scaledWrapper.style.transform).toContain('scale(0.8)');
    expect(scaledWrapper.style.width).toBe('125%');
    expect(scaledWrapper.style.height).toBe('125%');

    // MobileNavBar must sit outside transform wrapper so position:fixed spans 100% of screen width
    expect(scaledWrapper.contains(mobileNav)).toBe(false);

    // Mobile @media (max-width: 768px) must never clamp .aura-scaled-workspace max-width to 100%
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    const mobileBlock = css.slice(css.indexOf('@media (max-width: 768px)'));
    expect(mobileBlock).not.toMatch(/\.aura-scaled-workspace[\s\S]{0,160}max-width:\s*100%/);
    expect(mobileBlock).toMatch(/\.aura-scaled-workspace\s*\{[^}]*max-width:\s*none\s*!important/);
  });
});
