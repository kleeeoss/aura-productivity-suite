import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MobileNavBar } from '../components/MobileNavBar';
import { SyncStatusBadge } from '../components/SyncStatusBadge';
import { useAppStore } from '../store/useAppStore';
import { useSyncStore } from '../store/useSyncStore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('Android Responsive Mobile Navigation & Sync Status Badge', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    useAppStore.setState({ activeTab: 'dashboard' });
    useSyncStore.setState({
      status: 'local-only',
      mode: 'local-only',
      conflicts: [],
      lastSyncedAt: null,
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
  });

  describe('Mobile Responsiveness CSS Media Queries Specification', () => {
    const indexCss = fs.readFileSync(path.resolve(__dirname, '../index.css'), 'utf-8');

    it('hides the desktop 260px sidebar on viewports <= 768px', () => {
      expect(indexCss).toContain('@media (max-width: 768px)');
      expect(indexCss).toContain('.sidebar {');
      expect(indexCss).toContain('display: none !important;');
    });

    it('hides the mobile nav bar on desktop viewports >= 769px', () => {
      expect(indexCss).toContain('@media (min-width: 769px)');
      expect(indexCss).toContain('.mobile-nav-bar {');
      expect(indexCss).toContain('display: none !important;');
    });

    it('enforces mobile scroll padding to clear the bottom navigation bar', () => {
      expect(indexCss).toContain('padding-bottom: 84px !important;');
    });
  });

  describe('MobileNavBar Component Touch Targets & Interactions', () => {
    it('renders all 4 primary navigation tabs (Dashboard, Notes, Tasks, Focus) and More drawer toggle', async () => {
      await act(async () => {
        root.render(<MobileNavBar />);
      });

      const buttons = container.querySelectorAll<HTMLButtonElement>('.mobile-nav-btn');
      expect(buttons).toHaveLength(5);

      const buttonLabels = Array.from(buttons).map((btn) => btn.textContent?.trim());
      expect(buttonLabels).toContain('Dashboard');
      expect(buttonLabels).toContain('Notes');
      expect(buttonLabels).toContain('Tasks');
      expect(buttonLabels).toContain('Focus');
      expect(buttonLabels).toContain('More');
    });

    it('enforces touch targets >= 48px across all mobile navigation buttons', async () => {
      await act(async () => {
        root.render(<MobileNavBar />);
      });

      const buttons = container.querySelectorAll<HTMLButtonElement>('.mobile-nav-btn');
      for (const btn of buttons) {
        expect(btn.style.minWidth).toBe('48px');
        expect(btn.style.minHeight).toBe('48px');
      }
    });

    it('switches activeTab in useAppStore when primary nav buttons are tapped', async () => {
      await act(async () => {
        root.render(<MobileNavBar />);
      });

      const buttons = container.querySelectorAll<HTMLButtonElement>('.mobile-nav-btn');
      const notesBtn = Array.from(buttons).find((b) => b.textContent?.includes('Notes'));
      expect(notesBtn).toBeDefined();

      await act(async () => {
        notesBtn?.click();
      });

      expect(useAppStore.getState().activeTab).toBe('notes');
    });

    it('toggles the quick secondary drawer sheet when More button is clicked', async () => {
      await act(async () => {
        root.render(<MobileNavBar />);
      });

      const buttons = container.querySelectorAll<HTMLButtonElement>('.mobile-nav-btn');
      const moreBtn = Array.from(buttons).find((b) => b.textContent?.includes('More'));
      expect(moreBtn).toBeDefined();

      // Drawer should initially not be in document
      expect(container.querySelector('h3')?.textContent).toBeUndefined();

      // Click "More" to open drawer
      await act(async () => {
        moreBtn?.click();
      });

      // Quick drawer should now be open
      expect(container.textContent).toContain('Workspace Views');
      expect(container.textContent).toContain('Journal');
      expect(container.textContent).toContain('Habits');
      expect(container.textContent).toContain('Statistics');
      expect(container.textContent).toContain('Settings');

      // Click "Journal" inside drawer
      const drawerButtons = container.querySelectorAll<HTMLButtonElement>('.glass-button');
      const journalBtn = Array.from(drawerButtons).find((b) => b.textContent?.includes('Journal'));
      expect(journalBtn).toBeDefined();

      await act(async () => {
        journalBtn?.click();
      });

      expect(useAppStore.getState().activeTab).toBe('journal');
    });
  });

  describe('SyncStatusBadge Header Pill Indicator', () => {
    it('renders "Local Only" status by default', async () => {
      await act(async () => {
        root.render(<SyncStatusBadge />);
      });

      expect(container.textContent).toContain('Local Only');
    });

    it('renders "Synced" status when synchronization succeeds', async () => {
      useSyncStore.setState({
        status: 'synced',
        mode: 'google-drive',
        lastSyncedAt: new Date().toISOString(),
      });

      await act(async () => {
        root.render(<SyncStatusBadge />);
      });

      expect(container.textContent).toContain('Synced');
    });

    it('renders "Syncing..." status with spinning indicator when active', async () => {
      useSyncStore.setState({
        status: 'syncing',
        mode: 'google-drive',
      });

      await act(async () => {
        root.render(<SyncStatusBadge />);
      });

      expect(container.textContent).toContain('Syncing...');
    });

    it('renders "Conflict Detected" and conflict count badge when conflicts exist', async () => {
      useSyncStore.setState({
        status: 'conflict-detected',
        mode: 'google-drive',
        conflicts: [
          {
            id: 'conf-1',
            originalPath: 'Doc.md',
            conflictPath: 'Doc (Conflict from Desktop).md',
            timestamp: new Date().toISOString(),
          },
        ],
      });

      await act(async () => {
        root.render(<SyncStatusBadge />);
      });

      expect(container.textContent).toContain('Conflict Detected');
      expect(container.textContent).toContain('1');
    });

    it('triggers syncNow on click when in google-drive mode', async () => {
      const syncNowSpy = vi.fn().mockResolvedValue(null);
      useSyncStore.setState({
        status: 'synced',
        mode: 'google-drive',
        syncNow: syncNowSpy,
      });

      await act(async () => {
        root.render(<SyncStatusBadge />);
      });

      const badge = container.querySelector<HTMLButtonElement>('.sync-status-badge');
      await act(async () => {
        badge?.click();
      });

      expect(syncNowSpy).toHaveBeenCalled();
    });
  });
});
