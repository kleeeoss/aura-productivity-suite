import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryVaultDriver } from '../storage/MemoryVaultDriver';
import { useNoteStore, type Note } from '../store/useNoteStore';
import {
  extractHeadings,
  extractBacklinkContexts,
  fuzzyScoreNote,
  filterSlashCommands,
  getImageMimeType,
} from '../utils/noteDocumentUtils';
import { QuickSwitcherModal } from '../components/notes/QuickSwitcherModal';
import { NoteTabBar } from '../components/notes/NoteTabBar';
import { NotesInspectorPanel } from '../components/notes/NotesInspectorPanel';
import { SlashCommandMenu } from '../components/notes/SlashCommandMenu';
import { MarkdownRenderer } from '../components/MarkdownRenderer';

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

function setReactInputValue(input: HTMLInputElement, value: string) {
  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  nativeSetter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function resetNoteStoreWithDriver(driver: MemoryVaultDriver) {
  useNoteStore.setState({
    vaultRoot: 'Test Vault',
    driver,
    notes: [],
    folders: [],
    activeNoteId: null,
    activeNoteContent: '',
    activeNoteTitle: '',
    editorMode: 'split',
    isDirty: false,
    backlinks: [],
    isExternalConflict: false,
    isLoading: false,
    unwatch: null,
    openTabIds: [],
    secondaryPaneNoteId: null,
    isSplitPaneOpen: false,
    draftsByNoteId: {},
  });
}

describe('Obsidian-Grade Notes Upgrades (N1-N4)', () => {
  let driver: MemoryVaultDriver;

  beforeEach(() => {
    driver = new MemoryVaultDriver();
    resetNoteStoreWithDriver(driver);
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
    vi.restoreAllMocks();
  });

  it('N2/N3 utils: extracts headings while skipping fenced code blocks, finds backlinks with snippets, scores fuzzy queries, filters slash commands, and maps image MIME types', () => {
    const markdown = [
      '# Architecture Overview',
      'Some intro line referencing [[Target Note|Alias Here]].',
      '```markdown',
      '# Fake Heading Inside Code Block',
      '```',
      '## Database Schema',
      '### Tables',
    ].join('\n');

    const headings = extractHeadings(markdown);
    expect(headings).toHaveLength(3);
    expect(headings[0]).toMatchObject({ level: 1, text: 'Architecture Overview', line: 1 });
    expect(headings[1]).toMatchObject({ level: 2, text: 'Database Schema', line: 6 });
    expect(headings[2]).toMatchObject({ level: 3, text: 'Tables', line: 7 });

    const noteA: Note = {
      id: 'a',
      path: 'Arch.md',
      title: 'Architecture',
      content: markdown,
      tags: ['sys'],
      folderId: null,
      updatedAt: '2026-11-28T00:00:00.000Z',
      frontmatter: { aliases: ['System Design'] },
    };
    const noteB: Note = {
      id: 'b',
      path: 'Target Note.md',
      title: 'Target Note',
      content: 'Body text',
      tags: [],
      folderId: null,
      updatedAt: '2026-11-28T00:00:00.000Z',
    };

    const backlinks = extractBacklinkContexts([noteA, noteB], noteB);
    expect(backlinks).toHaveLength(1);
    expect(backlinks[0].noteId).toBe('a');
    expect(backlinks[0].snippets[0].line).toBe(2);
    expect(backlinks[0].snippets[0].text).toContain('Target Note');

    expect(fuzzyScoreNote(noteA, 'System Design').score).toBeGreaterThan(0);
    expect(fuzzyScoreNote(noteA, 'Database Schema').score).toBeGreaterThan(0);
    expect(fuzzyScoreNote(noteA, 'zzzz-no-match').score).toBe(0);

    expect(filterSlashCommands('call').some((c) => c.id === 'callout')).toBe(true);
    expect(filterSlashCommands('tab').some((c) => c.id === 'table')).toBe(true);

    expect(getImageMimeType('assets/shot.png')).toBe('image/png');
    expect(getImageMimeType('assets/pic.JPEG')).toBe('image/jpeg');
    expect(getImageMimeType('assets/clip.webp')).toBe('image/webp');
    expect(getImageMimeType('assets/anim.gif')).toBe('image/gif');
  });

  it('N1/N4 store: manages multi-tab workspace, split pane, frontmatter updates, and binary image asset paste', async () => {
    await driver.init('Test Vault');
    const id1 = await useNoteStore.getState().addNote('Alpha', null, '# Alpha\nLine 1');
    const id2 = await useNoteStore.getState().addNote('Beta', null, '# Beta\nLine 2');

    expect(useNoteStore.getState().openTabIds).toContain(id1);
    expect(useNoteStore.getState().openTabIds).toContain(id2);
    expect(useNoteStore.getState().activeNoteId).toBe(id2);

    await useNoteStore.getState().cycleNoteTab(-1);
    expect(useNoteStore.getState().activeNoteId).toBe(id1);

    await useNoteStore.getState().openInSecondaryPane(id2);
    expect(useNoteStore.getState().isSplitPaneOpen).toBe(true);
    expect(useNoteStore.getState().secondaryPaneNoteId).toBe(id2);

    await useNoteStore.getState().updateNoteFrontmatter(id1, {
      status: 'reviewed',
      aliases: ['First'],
      tags: ['sprint', 'notes'],
    });
    const raw = await driver.readFile('Alpha.md');
    expect(raw).toContain('status: reviewed');
    expect(raw).toContain('First');

    const assetPath = await useNoteStore
      .getState()
      .savePastedImageAsset(new Uint8Array([137, 80, 78, 71]), 'png');
    expect(assetPath).toMatch(/^assets\/.+\.png$/);
    const savedBytes = await driver.readBinaryAsset(assetPath);
    expect(savedBytes).not.toBeNull();
    expect(Array.from(savedBytes!)).toEqual([137, 80, 78, 71]);

    await useNoteStore.getState().closeNoteTab(id1);
    expect(useNoteStore.getState().openTabIds).not.toContain(id1);
    expect(useNoteStore.getState().activeNoteId).toBe(id2);

    useNoteStore.getState().closeSplitPane();
    expect(useNoteStore.getState().isSplitPaneOpen).toBe(false);
    expect(useNoteStore.getState().secondaryPaneNoteId).toBeNull();
  });

  it('N1: QuickSwitcherModal fuzzy filters, supports Shift+Enter split open, and creates non-existent notes', () => {
    const notes: Note[] = [
      {
        id: '1',
        path: 'Roadmap.md',
        title: 'Product Roadmap',
        content: '# Milestones\nShip v2',
        tags: ['plan'],
        folderId: null,
        updatedAt: '2026-11-28T02:00:00.000Z',
        frontmatter: { aliases: ['Master Plan'] },
      },
      {
        id: '2',
        path: 'Journal.md',
        title: 'Daily Standup',
        content: '# Notes',
        tags: [],
        folderId: null,
        updatedAt: '2026-11-28T01:00:00.000Z',
      },
    ];

    const onOpenNote = vi.fn();
    const onOpenSplit = vi.fn();
    const onCreateNote = vi.fn();
    const onClose = vi.fn();

    const container = mount(
      <QuickSwitcherModal
        isOpen
        notes={notes}
        onOpenNote={onOpenNote}
        onOpenSplit={onOpenSplit}
        onCreateNote={onCreateNote}
        onClose={onClose}
      />
    );

    const input = container.querySelector('input') as HTMLInputElement;
    act(() => {
      setReactInputValue(input, 'Master Plan');
    });
    expect(container.textContent).toContain('Product Roadmap');

    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true }));
    });
    expect(onOpenSplit).toHaveBeenCalledWith('1');

    act(() => {
      setReactInputValue(input, 'Brand New Spec');
    });
    const createBtn = container.querySelector('button[aria-label=\'Create note "Brand New Spec"\']') as HTMLButtonElement;
    expect(createBtn).not.toBeNull();
    act(() => {
      createBtn.click();
    });
    expect(onCreateNote).toHaveBeenCalledWith('Brand New Spec');
  });

  it('N1: NoteTabBar displays open tabs, dirty state, close action, and mobile tab drawer', () => {
    const notes: Note[] = [
      {
        id: 'n1',
        path: 'Alpha.md',
        title: 'Alpha',
        content: '',
        tags: [],
        folderId: null,
        updatedAt: '2026-11-28T00:00:00.000Z',
      },
      {
        id: 'n2',
        path: 'Beta.md',
        title: 'Beta',
        content: '',
        tags: [],
        folderId: null,
        updatedAt: '2026-11-28T00:00:00.000Z',
      },
    ];

    const onSelectTab = vi.fn();
    const onCloseTab = vi.fn();

    const container = mount(
      <NoteTabBar
        notes={notes}
        openTabIds={['n1', 'n2']}
        activeNoteId="n1"
        dirtyNoteIds={new Set(['n1'])}
        isMobile={false}
        isSplitPaneOpen={false}
        isInspectorOpen={false}
        onSelectTab={onSelectTab}
        onCloseTab={onCloseTab}
        onToggleSplit={vi.fn()}
        onToggleInspector={vi.fn()}
      />
    );

    expect(container.querySelector('[data-testid="dirty-dot-n1"]')).not.toBeNull();
    const closeBeta = container.querySelector('button[aria-label="Close tab Beta"]') as HTMLButtonElement;
    act(() => {
      closeBeta.click();
    });
    expect(onCloseTab).toHaveBeenCalledWith('n2');

    act(() => {
      mountedRoot!.render(
        <NoteTabBar
          notes={notes}
          openTabIds={['n1', 'n2']}
          activeNoteId="n1"
          dirtyNoteIds={new Set(['n1'])}
          isMobile
          isSplitPaneOpen={false}
          isInspectorOpen={false}
          onSelectTab={onSelectTab}
          onCloseTab={onCloseTab}
          onToggleSplit={vi.fn()}
          onToggleInspector={vi.fn()}
        />
      );
    });

    const mobileBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Open Tabs (2)')
    ) as HTMLButtonElement;
    expect(mobileBtn).not.toBeUndefined();
    act(() => {
      mobileBtn.click();
    });
    expect(container.textContent).toContain('Beta');
  });

  it('N2/N3: NotesInspectorPanel navigates outline/backlinks, updates frontmatter properties, and SlashCommandMenu inserts blocks', () => {
    const targetNote: Note = {
      id: 't1',
      path: 'Spec.md',
      title: 'Spec',
      content: '# Intro\n## Endpoints\nDetails',
      tags: ['api'],
      folderId: null,
      updatedAt: '2026-11-28T00:00:00.000Z',
      frontmatter: { owner: 'Alice', aliases: ['API Spec'] },
    };
    const linkingNote: Note = {
      id: 'l1',
      path: 'Home.md',
      title: 'Home',
      content: 'See [[Spec]] for contract.',
      tags: [],
      folderId: null,
      updatedAt: '2026-11-28T00:00:00.000Z',
    };

    const onJumpToLine = vi.fn();
    const onOpenNote = vi.fn();
    const onUpdateFrontmatter = vi.fn();
    const onSelectSlash = vi.fn();

    const container = mount(
      <div>
        <NotesInspectorPanel
          note={targetNote}
          liveContent={targetNote.content}
          allNotes={[targetNote, linkingNote]}
          onJumpToLine={onJumpToLine}
          onOpenNote={onOpenNote}
          onUpdateFrontmatter={onUpdateFrontmatter}
        />
        <SlashCommandMenu
          isOpen
          query="cal"
          coords={{ top: 100, left: 120 }}
          onSelect={onSelectSlash}
          onClose={vi.fn()}
        />
      </div>
    );

    const endpointsBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Endpoints')
    ) as HTMLButtonElement;
    act(() => {
      endpointsBtn.click();
    });
    expect(onJumpToLine).toHaveBeenCalledWith(2);

    const backlinksTab = Array.from(container.querySelectorAll('button[role="tab"]')).find((b) =>
      b.textContent?.includes('Backlinks')
    ) as HTMLButtonElement;
    act(() => {
      backlinksTab.click();
    });
    const homeBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Home')
    ) as HTMLButtonElement;
    act(() => {
      homeBtn.click();
    });
    expect(onOpenNote).toHaveBeenCalledWith('l1');

    const propsTab = Array.from(container.querySelectorAll('button[role="tab"]')).find((b) =>
      b.textContent?.includes('Properties')
    ) as HTMLButtonElement;
    act(() => {
      propsTab.click();
    });

    const keyInput = container.querySelector('input[placeholder="Property name"]') as HTMLInputElement;
    const valInput = container.querySelector('input[placeholder="Property value"]') as HTMLInputElement;
    const form = keyInput.closest('form') as HTMLFormElement;
    act(() => {
      setReactInputValue(keyInput, 'priority');
      setReactInputValue(valInput, 'P1');
    });
    act(() => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(onUpdateFrontmatter).toHaveBeenCalledWith(
      expect.objectContaining({ owner: 'Alice', priority: 'P1' })
    );

    const calloutBtn = Array.from(container.querySelectorAll('button[role="option"]')).find((b) =>
      b.textContent?.includes('Callout Block')
    ) as HTMLButtonElement;
    act(() => {
      calloutBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });
    expect(onSelectSlash).toHaveBeenCalledWith(expect.objectContaining({ id: 'callout' }));
  });

  it('N4: MarkdownRenderer resolves vault assets/ images via driver.readBinaryAsset Blob ObjectURL and revokes on unmount', async () => {
    await driver.init('Test Vault');
    await driver.writeBinaryAsset('assets/diagram.png', new Uint8Array([1, 2, 3, 4]));

    const createObjectUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-vault-img');
    const revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const container = mount(<MarkdownRenderer content={'![Diagram](assets/diagram.png)'} />);

    for (let i = 0; i < 15; i++) {
      const img = container.querySelector('img');
      if (img?.getAttribute('src') === 'blob:mock-vault-img') break;
      await act(async () => {
        await new Promise((r) => setTimeout(r, 10));
      });
    }

    const img = container.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('blob:mock-vault-img');
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);

    act(() => {
      mountedRoot!.unmount();
    });
    mountedRoot = null;
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:mock-vault-img');
  });
});
