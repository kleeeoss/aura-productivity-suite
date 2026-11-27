import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import Notes from '../views/Notes';
import { useNoteStore } from '../store/useNoteStore';
import { ToastProvider } from '../contexts/ToastContext';

describe('Note Editor Fullscreen & Distraction-Free Mode Protocol', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.innerWidth = 1280;

    useNoteStore.setState({
      vaultRoot: 'Vault',
      notes: [
        {
          id: 'note-1',
          path: 'deep-work.md',
          title: 'Deep Work Protocol',
          content: '# Deep Work\n\nFocus without distraction is rare and valuable.',
          tags: ['focus', 'strategy'],
          folderId: null,
          updatedAt: new Date().toISOString(),
          isPinned: false,
          isFavorite: false,
        },
      ],
      folders: [{ id: 'folder-1', name: 'Philosophy', path: 'Philosophy' }],
      activeNoteId: 'note-1',
      activeNoteTitle: 'Deep Work Protocol',
      activeNoteContent: '# Deep Work\n\nFocus without distraction is rare and valuable.',
      editorMode: 'source',
      isDirty: false,
      backlinks: [],
      isExternalConflict: false,
      initVault: vi.fn().mockResolvedValue(undefined),
      saveActiveNote: vi.fn().mockResolvedValue(undefined),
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

  it('renders unified explorer layout by default with folders, notes list, and fullscreen button', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <Notes />
        </ToastProvider>
      );
    });

    const explorerPanel = container.querySelector('.notes-explorer-panel') as HTMLElement;
    const editorPanel = container.querySelector('.notes-editor-panel') as HTMLElement;

    expect(explorerPanel).not.toBeNull();
    expect(editorPanel).not.toBeNull();
    expect(explorerPanel.textContent).toContain('Philosophy');
    expect(explorerPanel.textContent).toContain('Deep Work Protocol');
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(false);

    const fullscreenButton = container.querySelector('button[aria-label="Fullscreen Note"]') as HTMLButtonElement;
    expect(fullscreenButton).not.toBeNull();
    expect(fullscreenButton.title).toContain('Fullscreen Note');
  });

  it('toggles fullscreen mode when clicking the toolbar toggle button, collapsing the unified explorer', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <Notes />
        </ToastProvider>
      );
    });

    const fullscreenButton = container.querySelector('button[aria-label="Fullscreen Note"]') as HTMLButtonElement;
    expect(fullscreenButton).not.toBeNull();

    await act(async () => {
      fullscreenButton.click();
    });

    const editorPanel = container.querySelector('.notes-editor-panel') as HTMLElement;
    expect(container.querySelector('.notes-explorer-panel')).toBeNull();
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(true);

    const exitToolbarBtn = container.querySelector('button[aria-label="Exit Fullscreen"]') as HTMLButtonElement;
    expect(exitToolbarBtn).not.toBeNull();
    expect(exitToolbarBtn.textContent).toContain('Exit Fullscreen');

    await act(async () => {
      exitToolbarBtn.click();
    });

    expect(container.querySelector('.notes-explorer-panel')).not.toBeNull();
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(false);
  });

  it('toggles fullscreen mode with keyboard shortcuts F11 and Ctrl+Shift+F', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <Notes />
        </ToastProvider>
      );
    });

    const editorPanel = container.querySelector('.notes-editor-panel') as HTMLElement;

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F11' }));
    });

    expect(container.querySelector('.notes-explorer-panel')).toBeNull();
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(true);

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F11' }));
    });

    expect(container.querySelector('.notes-explorer-panel')).not.toBeNull();
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(false);

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, shiftKey: true }));
    });

    expect(container.querySelector('.notes-explorer-panel')).toBeNull();
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(true);

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });

    expect(container.querySelector('.notes-explorer-panel')).not.toBeNull();
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(false);
  });

  it('automatically resets fullscreen mode if the active note is closed or deselected', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <Notes />
        </ToastProvider>
      );
    });

    const fullscreenButton = container.querySelector('button[aria-label="Fullscreen Note"]') as HTMLButtonElement;
    await act(async () => {
      fullscreenButton.click();
    });

    const editorPanel = container.querySelector('.notes-editor-panel') as HTMLElement;
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(true);

    await act(async () => {
      useNoteStore.setState({ activeNoteId: null });
    });

    expect(container.querySelector('.notes-explorer-panel')).not.toBeNull();
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(false);
  });

  it('maintains fullscreen layout across editor mode transitions (reading, source, mindmap)', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <Notes />
        </ToastProvider>
      );
    });

    const fullscreenButton = container.querySelector('button[aria-label="Fullscreen Note"]') as HTMLButtonElement;
    await act(async () => {
      fullscreenButton.click();
    });

    const editorPanel = container.querySelector('.notes-editor-panel') as HTMLElement;
    expect(container.querySelector('.notes-explorer-panel')).toBeNull();
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(true);

    await act(async () => {
      useNoteStore.setState({ editorMode: 'reading' });
    });

    expect(container.querySelector('.notes-explorer-panel')).toBeNull();
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(true);

    await act(async () => {
      useNoteStore.setState({ editorMode: 'mindmap' });
    });

    expect(container.querySelector('.notes-explorer-panel')).toBeNull();
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(true);
  });

  it('automatically resets fullscreen mode if active note is deleted or missing from notes list', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <Notes />
        </ToastProvider>
      );
    });

    const fullscreenButton = container.querySelector('button[aria-label="Fullscreen Note"]') as HTMLButtonElement;
    await act(async () => {
      fullscreenButton.click();
    });

    const editorPanel = container.querySelector('.notes-editor-panel') as HTMLElement;
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(true);

    await act(async () => {
      useNoteStore.setState({ notes: [] });
    });

    expect(container.querySelector('.notes-explorer-panel')).not.toBeNull();
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(false);
  });

  it('does not exit note fullscreen on Escape when Command Palette modal is open', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <Notes />
        </ToastProvider>
      );
    });

    const fullscreenButton = container.querySelector('button[aria-label="Fullscreen Note"]') as HTMLButtonElement;
    await act(async () => {
      fullscreenButton.click();
    });

    const editorPanel = container.querySelector('.notes-editor-panel') as HTMLElement;
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(true);

    const mockBackdrop = document.createElement('div');
    mockBackdrop.className = 'command-palette-backdrop';
    document.body.appendChild(mockBackdrop);

    try {
      await act(async () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      });
      expect(editorPanel.classList.contains('fullscreen-mode')).toBe(true);
    } finally {
      mockBackdrop.remove();
    }

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(false);
  });
});
