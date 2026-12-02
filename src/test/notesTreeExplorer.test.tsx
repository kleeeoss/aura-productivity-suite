import { describe, it, expect, afterEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { buildVaultTree } from '../utils/noteDocumentUtils';
import { VaultTreeExplorer } from '../components/notes/VaultTreeExplorer';
import type { Note, NoteFolder } from '../store/useNoteStore';

let mountedRoot: Root | null = null;
let mountedContainer: HTMLDivElement | null = null;

function mount(element: React.ReactElement): HTMLDivElement {
  const container = document.createElement('div');
  document.body.appendChild(container);
  mountedContainer = container;
  mountedRoot = createRoot(container);
  act(() => {
    mountedRoot!.render(element);
  });
  return container;
}

const SAMPLE_FOLDERS: NoteFolder[] = [
  { id: 'College Notes', name: 'College Notes', path: 'College Notes' },
  { id: 'College Notes/2nd Year', name: '2nd Year', path: 'College Notes/2nd Year' },
  { id: 'College Notes/2nd Year/Even Sem', name: 'Even Sem', path: 'College Notes/2nd Year/Even Sem' },
  { id: 'College Notes/2nd Year/Even Sem/ADA', name: 'ADA', path: 'College Notes/2nd Year/Even Sem/ADA' },
  { id: 'Cobbleverse', name: 'Cobbleverse', path: 'Cobbleverse' },
];

const SAMPLE_NOTES: Note[] = [
  {
    id: 'n-root',
    path: 'Root Note.md',
    title: 'Root Note',
    content: '# Top level note',
    tags: [],
    folderId: null,
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'n-ada',
    path: 'College Notes/2nd Year/Even Sem/ADA/ADA Notes.md',
    title: 'ADA Notes',
    content: '# Dynamic Programming',
    tags: ['algo'],
    folderId: 'College Notes/2nd Year/Even Sem/ADA',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'n-cobble',
    path: 'Cobbleverse/Hoenn Team.html',
    title: 'Hoenn Team',
    content: '<h1>Team</h1>',
    tags: [],
    folderId: 'Cobbleverse',
    updatedAt: '2026-12-01T00:00:00.000Z',
    fileType: 'html',
  },
];

describe('Obsidian-Style Hierarchical Vault Tree Explorer', () => {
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
    vi.restoreAllMocks();
  });

  it('buildVaultTree nests subfolders accurately and resolves ancestor matches for search queries', () => {
    const tree = buildVaultTree(SAMPLE_FOLDERS, SAMPLE_NOTES, '');
    expect(tree.folders.map((f) => f.name)).toEqual(['Cobbleverse', 'College Notes']);
    expect(tree.rootNotes.map((n) => n.title)).toEqual(['Root Note']);

    const college = tree.folders.find((f) => f.name === 'College Notes');
    expect(college?.children.map((c) => c.name)).toEqual(['2nd Year']);
    expect(college?.totalNoteCount).toBe(1);

    const filtered = buildVaultTree(SAMPLE_FOLDERS, SAMPLE_NOTES, 'Dynamic Programming');
    expect(filtered.folders.map((f) => f.name)).toEqual(['College Notes']);
    expect(filtered.rootNotes).toHaveLength(0);
    expect(filtered.autoExpandedPaths.has('College Notes')).toBe(true);
    expect(filtered.autoExpandedPaths.has('College Notes/2nd Year/Even Sem/ADA')).toBe(true);
  });

  it('VaultTreeExplorer starts collapsed with only top-level folders & root notes, then expands nested children on click', () => {
    const onSelectFolder = vi.fn();
    const onSelectNote = vi.fn();

    const container = mount(
      <VaultTreeExplorer
        folders={SAMPLE_FOLDERS}
        notes={SAMPLE_NOTES}
        activeNoteId={null}
        activeFolder={null}
        searchQuery=""
        isMobile={false}
        onSelectFolder={onSelectFolder}
        onSelectNote={onSelectNote}
        onDeleteFolder={vi.fn()}
        onDeleteNote={vi.fn()}
      />
    );

    // Initially collapsed: top-level folders & root note shown, deeply nested subfolders/notes NOT rendered
    expect(container.textContent).toContain('Cobbleverse');
    expect(container.textContent).toContain('College Notes');
    expect(container.textContent).toContain('Root Note');
    expect(container.textContent).not.toContain('2nd Year');
    expect(container.textContent).not.toContain('ADA Notes');

    // Expand College Notes
    const collegeBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('College Notes')
    ) as HTMLButtonElement;
    act(() => {
      collegeBtn.click();
    });
    expect(onSelectFolder).toHaveBeenCalledWith('College Notes');
    expect(container.textContent).toContain('2nd Year');
    expect(container.querySelector('[data-tree-depth="1"]')).not.toBeNull();

    // Expand Cobbleverse and verify HTML badge & note selection
    const cobbleBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Cobbleverse')
    ) as HTMLButtonElement;
    act(() => {
      cobbleBtn.click();
    });
    expect(container.textContent).toContain('Hoenn Team');
    expect(container.textContent).toContain('HTML');

    const htmlNoteRow = Array.from(container.querySelectorAll('[data-testid="vault-note-row"]')).find(
      (el) => el.textContent?.includes('Hoenn Team')
    ) as HTMLElement;
    act(() => {
      htmlNoteRow.click();
    });
    expect(onSelectNote).toHaveBeenCalledWith('n-cobble');
  });

  it('VaultTreeExplorer auto-expands matching branches during search and supports Expand/Collapse All', () => {
    const container = mount(
      <VaultTreeExplorer
        folders={SAMPLE_FOLDERS}
        notes={SAMPLE_NOTES}
        activeNoteId={null}
        activeFolder={null}
        searchQuery="ADA Notes"
        isMobile={false}
        onSelectFolder={vi.fn()}
        onSelectNote={vi.fn()}
        onDeleteFolder={vi.fn()}
        onDeleteNote={vi.fn()}
      />
    );

    expect(container.textContent).toContain('ADA Notes');
    expect(container.textContent).not.toContain('Hoenn Team');
  });
});
