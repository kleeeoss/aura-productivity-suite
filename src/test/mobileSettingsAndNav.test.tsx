import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import Settings from '../views/Settings';
import Tasks from '../views/Tasks';
import App from '../App';
import { useSettingsStore } from '../store/useSettingsStore';
import { useSyncStore } from '../store/useSyncStore';
import { useTaskStore } from '../store/useTaskStore';
import { useNoteStore } from '../store/useNoteStore';
import { useAppStore } from '../store/useAppStore';
import { ToastProvider } from '../contexts/ToastContext';

describe('Android Mobile UI & Settings Verification Protocol', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Offline in test')));
    localStorage.clear();
    sessionStorage.clear();
    window.innerWidth = 390;

    useSettingsStore.setState({
      theme: 'glass',
      mode: 'dark',
      font: 'theme',
      tempUnit: 'celsius',
      customClientId: '',
    });

    useSyncStore.setState({
      status: 'idle',
      mode: 'local-only',
      userEmail: null,
      errorMessage: null,
      conflicts: [],
      isAuthorizing: false,
    });

    useTaskStore.setState({
      tasks: [
        {
          id: 'task-test-1',
          title: 'Mobile Margin Check Task',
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
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          deletedAt: null,
        },
      ],
      projects: [],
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
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('Settings Mobile Responsive Subpages and Radio Toggles', () => {
    it('renders category filter tabs on mobile viewport', async () => {
      window.innerWidth = 390;

      await act(async () => {
        root.render(
          <ToastProvider>
            <Settings />
          </ToastProvider>
        );
      });

      const tabs = container.querySelectorAll('[role="tab"]');
      expect(tabs.length).toBe(6);
      const tabLabels = Array.from(tabs).map(t => t.textContent?.trim());
      expect(tabLabels).toContain('All');
      expect(tabLabels).toContain('Sync & Cloud');
      expect(tabLabels).toContain('Appearance');
      expect(tabLabels).toContain('Region & Units');
    });

    it('renders vertical radio rows for Temperature Unit on mobile with checkmark on active unit', async () => {
      window.innerWidth = 390;

      await act(async () => {
        root.render(
          <ToastProvider>
            <Settings />
          </ToastProvider>
        );
      });

      // Find Celsius and Fahrenheit buttons
      const celsiusBtn = Array.from(container.querySelectorAll('button')).find(
        b => b.textContent?.includes('Celsius (°C)')
      );
      const fahrenheitBtn = Array.from(container.querySelectorAll('button')).find(
        b => b.textContent?.includes('Fahrenheit (°F)')
      );

      expect(celsiusBtn).toBeDefined();
      expect(fahrenheitBtn).toBeDefined();

      // On mobile, Celsius should have width 100%
      expect(celsiusBtn?.style.width).toBe('100%');
      expect(celsiusBtn?.classList.contains('primary')).toBe(true);

      // Tap Fahrenheit
      await act(async () => {
        fahrenheitBtn?.click();
      });

      expect(useSettingsStore.getState().tempUnit).toBe('fahrenheit');
      expect(fahrenheitBtn?.classList.contains('primary')).toBe(true);
    });

    it('switches subpages when category tabs are clicked on mobile', async () => {
      window.innerWidth = 390;

      await act(async () => {
        root.render(
          <ToastProvider>
            <Settings />
          </ToastProvider>
        );
      });

      const syncTab = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find(
        t => t.textContent?.includes('Sync & Cloud')
      );
      expect(syncTab).toBeDefined();

      await act(async () => {
        syncTab?.click();
      });

      // Sync & Cloud is visible, but Region & Units temperature buttons are hidden
      expect(container.textContent).toContain('Synchronization & Cloud Sync');
      const celsiusBtn = Array.from(container.querySelectorAll('button')).find(
        b => b.textContent?.includes('Celsius (°C)')
      );
      expect(celsiusBtn).toBeUndefined();
    });
  });

  describe('Tasks Mobile Margin Isolation', () => {
    it('does not apply desktop 410px right margin when a task is opened on mobile', async () => {
      window.innerWidth = 390;

      await act(async () => {
        root.render(
          <ToastProvider>
            <Tasks />
          </ToastProvider>
        );
      });

      const tasksContainer = container.querySelector('.tasks-view-container') as HTMLElement;
      expect(tasksContainer).not.toBeNull();
      expect(tasksContainer.style.marginRight).toBe('0px');

      // Click task card
      const taskCard = Array.from(container.querySelectorAll('div')).find(
        el => el.textContent?.includes('Mobile Margin Check Task') && el.getAttribute('tabindex') !== null
      );

      if (taskCard) {
        await act(async () => {
          taskCard.click();
        });

        // On mobile, marginRight must remain 0px to prevent horizontal squashing
        expect(tasksContainer.style.marginRight).toBe('0px');
      }
    });
  });

  describe('App Startup & Android Back Navigation', () => {
    it('initializes vault driver on app boot', async () => {
      const initVaultSpy = vi.spyOn(useNoteStore.getState(), 'initVault');

      await act(async () => {
        root.render(<App />);
      });

      expect(initVaultSpy).toHaveBeenCalled();
    });

    it('handles Android popstate event by deselecting active note or returning to dashboard', async () => {
      await act(async () => {
        root.render(<App />);
      });

      // Set active note
      act(() => {
        useNoteStore.setState({ activeNoteId: 'note-123' });
      });
      expect(useNoteStore.getState().activeNoteId).toBe('note-123');

      // Dispatch popstate event (Android hardware back)
      await act(async () => {
        window.dispatchEvent(new PopStateEvent('popstate'));
      });

      expect(useNoteStore.getState().activeNoteId).toBeNull();

      // Switch to settings tab
      act(() => {
        useAppStore.setState({ activeTab: 'settings' });
      });
      expect(useAppStore.getState().activeTab).toBe('settings');

      // Dispatch popstate event again
      await act(async () => {
        window.dispatchEvent(new PopStateEvent('popstate'));
      });

      expect(useAppStore.getState().activeTab).toBe('dashboard');
    });
  });
});
