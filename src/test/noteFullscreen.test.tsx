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
      folders: [
        { id: 'folder-1', name: 'Philosophy', path: 'Philosophy' },
      ],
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

  it('renders standard multi-column layout by default with folders, notes list, and fullscreen button', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <Notes />
        </ToastProvider>
      );
    });

    const foldersPanel = container.querySelector('.vault-folders-panel') as HTMLElement;
    const notesListPanel = container.querySelector('.notes-list-panel') as HTMLElement;
    const editorPanel = container.querySelector('.notes-editor-panel') as HTMLElement;

    expect(foldersPanel).not.toBeNull();
    expect(notesListPanel).not.toBeNull();
    expect(editorPanel).not.toBeNull();

    // Default visible layout
    expect(foldersPanel.style.display).toBe('flex');
    expect(notesListPanel.style.display).toBe('flex');
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(false);

    // Fullscreen toggle button exists
    const fullscreenButton = container.querySelector('button[aria-label="Fullscreen Note"]') as HTMLButtonElement;
    expect(fullscreenButton).not.toBeNull();
    expect(fullscreenButton.title).toContain('Fullscreen Note');
  });

  it('toggles fullscreen mode when clicking the toolbar toggle button, collapsing folders and notes list', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <Notes />
        </ToastProvider>
      );
    });

    const fullscreenButton = container.querySelector('button[aria-label="Fullscreen Note"]') as HTMLButtonElement;
    expect(fullscreenButton).not.toBeNull();

    // Click to enter fullscreen
    await act(async () => {
      fullscreenButton.click();
    });

    const foldersPanel = container.querySelector('.vault-folders-panel') as HTMLElement;
    const notesListPanel = container.querySelector('.notes-list-panel') as HTMLElement;
    const editorPanel = container.querySelector('.notes-editor-panel') as HTMLElement;

    // Both side panels are hidden
    expect(foldersPanel.style.display).toBe('none');
    expect(notesListPanel.style.display).toBe('none');
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(true);

    // Exit Fullscreen buttons are visible
    const exitToolbarBtn = container.querySelector('button[aria-label="Exit Fullscreen"]') as HTMLButtonElement;
    expect(exitToolbarBtn).not.toBeNull();
    expect(exitToolbarBtn.textContent).toContain('Exit Fullscreen');

    // Click Exit Fullscreen
    await act(async () => {
      exitToolbarBtn.click();
    });

    expect(foldersPanel.style.display).toBe('flex');
    expect(notesListPanel.style.display).toBe('flex');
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

    const foldersPanel = container.querySelector('.vault-folders-panel') as HTMLElement;
    const notesListPanel = container.querySelector('.notes-list-panel') as HTMLElement;
    const editorPanel = container.querySelector('.notes-editor-panel') as HTMLElement;

    // Press F11 to enter fullscreen
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F11' }));
    });

    expect(foldersPanel.style.display).toBe('none');
    expect(notesListPanel.style.display).toBe('none');
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(true);

    // Press F11 again to exit fullscreen
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F11' }));
    });

    expect(foldersPanel.style.display).toBe('flex');
    expect(notesListPanel.style.display).toBe('flex');
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(false);

    // Press Ctrl+Shift+F to enter fullscreen
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, shiftKey: true }));
    });

    expect(foldersPanel.style.display).toBe('none');
    expect(notesListPanel.style.display).toBe('none');
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(true);

    // Press Escape to exit fullscreen
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });

    expect(foldersPanel.style.display).toBe('flex');
    expect(notesListPanel.style.display).toBe('flex');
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

    // Deselect active note
    await act(async () => {
      useNoteStore.setState({ activeNoteId: null });
    });

    const foldersPanel = container.querySelector('.vault-folders-panel') as HTMLElement;
    const notesListPanel = container.querySelector('.notes-list-panel') as HTMLElement;

    // Side panels must be restored so user can browse notes
    expect(foldersPanel.style.display).toBe('flex');
    expect(notesListPanel.style.display).toBe('flex');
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

    const foldersPanel = container.querySelector('.vault-folders-panel') as HTMLElement;
    const notesListPanel = container.querySelector('.notes-list-panel') as HTMLElement;
    const editorPanel = container.querySelector('.notes-editor-panel') as HTMLElement;

    expect(foldersPanel.style.display).toBe('none');
    expect(notesListPanel.style.display).toBe('none');
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(true);

    // Switch to reading mode
    await act(async () => {
      useNoteStore.setState({ editorMode: 'reading' });
    });

    expect(foldersPanel.style.display).toBe('none');
    expect(notesListPanel.style.display).toBe('none');
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(true);

    // Switch to mindmap mode
    await act(async () => {
      useNoteStore.setState({ editorMode: 'mindmap' });
    });

    expect(foldersPanel.style.display).toBe('none');
    expect(notesListPanel.style.display).toBe('none');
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

    // Active note removed from notes array (simulating note deletion while activeNoteId lingers)
    await act(async () => {
      useNoteStore.setState({ notes: [] });
    });

    const foldersPanel = container.querySelector('.vault-folders-panel') as HTMLElement;
    const notesListPanel = container.querySelector('.notes-list-panel') as HTMLElement;

    // Both panels must be restored so user is not stuck on an empty screen
    expect(foldersPanel.style.display).toBe('flex');
    expect(notesListPanel.style.display).toBe('flex');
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

    // Simulate Command Palette open by adding its backdrop to the document
    const mockBackdrop = document.createElement('div');
    mockBackdrop.className = 'command-palette-backdrop';
    document.body.appendChild(mockBackdrop);

    try {
      // Press Escape to dismiss Command Palette
      await act(async () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      });

      // Notes editor must STILL remain in fullscreen mode
      expect(editorPanel.classList.contains('fullscreen-mode')).toBe(true);
    } finally {
      mockBackdrop.remove();
    }

    // Now press Escape without Command Palette open -> should exit fullscreen
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(editorPanel.classList.contains('fullscreen-mode')).toBe(false);
  });
});
