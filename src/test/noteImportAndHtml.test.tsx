import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import JSZip from 'jszip';
import { MemoryVaultDriver } from '../storage/MemoryVaultDriver';
import { resolveUniquePath } from '../utils/notesMigration';
import { useNoteStore } from '../store/useNoteStore';
import { setPersistenceHydratedForTest, setPersistenceBootState } from '../storage/bootState';
import { ToastProvider } from '../contexts/ToastContext';
import Notes from '../views/Notes';
import { HtmlPreviewFrame } from '../components/notes/HtmlPreviewFrame';
import { resolveHtmlBundleForPreview } from '../utils/htmlAssetResolver';
import { resolveVaultRelativePath } from '../utils/noteDocumentUtils';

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

describe('Note Folder Import & HTML Rendering (PC & Android)', () => {
  let driver: MemoryVaultDriver;

  beforeEach(async () => {
    setPersistenceHydratedForTest(true);
    driver = new MemoryVaultDriver();
    await driver.init('Test Vault');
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
    setPersistenceBootState({ isHydrated: false, error: null });
    vi.restoreAllMocks();
  });

  it('resolveUniquePath preserves .html extension and avoids overwriting differing files', async () => {
    const first = await resolveUniquePath(driver, 'Docs', 'Report', '<h1>One</h1>', 'html');
    expect(first.path).toBe('Docs/Report.html');

    await driver.writeFile('Docs/Report.html', '<h1>One</h1>');
    const second = await resolveUniquePath(driver, 'Docs', 'Report', '<h1>Two</h1>', 'html');
    expect(second.path).toBe('Docs/Report (AURA Migrated).html');
  });

  it('useNoteStore imports and saves .html files as raw HTML without YAML frontmatter injection', async () => {
    const htmlDoc = '<!DOCTYPE html><html><head><title>Quarterly Report</title></head><body><h1>Q4</h1></body></html>';
    const path = await useNoteStore.getState().importFile('q4-report.html', htmlDoc, '');

    expect(path).toBe('Quarterly Report.html');
    const stored = await driver.readFile(path);
    expect(stored).toBe(htmlDoc);
    expect(stored.startsWith('---')).toBe(false);

    const active = useNoteStore.getState().notes.find((n) => n.path === path);
    expect(active).toBeTruthy();
    expect(active?.fileType).toBe('html');
    expect(active?.title).toBe('Quarterly Report');

    useNoteStore.getState().setLocalContent('<!DOCTYPE html><html><body><p>Edited</p></body></html>');
    await useNoteStore.getState().saveActiveNote();

    const resaved = await driver.readFile(path);
    expect(resaved).toBe('<!DOCTYPE html><html><body><p>Edited</p></body></html>');
  });

  it('useNoteStore importEntries imports nested folder hierarchy (.md, .html, binary assets) and skips hidden OS/repo files', async () => {
    const result = await useNoteStore.getState().importEntries(
      [
        { relativePath: 'Study/Math/Algebra.md', isText: true, text: '# Linear Algebra\nVectors' },
        { relativePath: 'Study/Web/Guide.html', isText: true, text: '<html><head><title>HTML Guide</title></head><body>Hello</body></html>' },
        { relativePath: 'Study/Assets/diagram.png', isText: false, bytes: new Uint8Array([1, 2, 3, 4]) },
        { relativePath: 'Study/.git/config', isText: true, text: 'secret' },
        { relativePath: 'Study/.DS_Store', isText: false, bytes: new Uint8Array([0]) },
      ],
      ''
    );

    expect(result.importedCount).toBe(2);
    expect(result.assetCount).toBe(1);

    const state = useNoteStore.getState();
    expect(state.folders.some((f) => f.path === 'Study/Math')).toBe(true);
    expect(state.folders.some((f) => f.path === 'Study/Web')).toBe(true);
    expect(state.notes.some((n) => n.path === 'Study/Math/Algebra.md')).toBe(true);
    expect(state.notes.some((n) => n.path === 'Study/Web/HTML Guide.html' && n.fileType === 'html')).toBe(true);
    expect(await driver.readBinaryAsset('Study/Assets/diagram.png')).toEqual(new Uint8Array([1, 2, 3, 4]));
    await expect(driver.readFile('Study/.git/config')).rejects.toThrow();
  });

  it('useNoteStore importZipArchive unpacks folder ZIP archives cleanly (Android & PC fallback)', async () => {
    const zip = new JSZip();
    zip.file('Research/Summary.md', '# Paper Summary\nFindings');
    zip.file('Research/Charts/index.html', '<html><head><title>Chart Page</title></head><body><svg></svg></body></html>');
    const zipBytes = await zip.generateAsync({ type: 'uint8array' });

    const res = await useNoteStore.getState().importZipArchive(zipBytes, 'Imported');
    expect(res.importedCount).toBe(2);

    const state = useNoteStore.getState();
    expect(state.notes.some((n) => n.path === 'Imported/Research/Summary.md')).toBe(true);
    expect(state.notes.some((n) => n.path === 'Imported/Research/Charts/Chart Page.html')).toBe(true);
  });

  it('HtmlPreviewFrame renders sandboxed iframe with scripts enabled cleanly (no allow-same-origin) and HTML document content', () => {
    const container = mount(
      <HtmlPreviewFrame title="Test HTML" htmlContent={'<h1>Rendered Heading</h1><p>Body</p>'} />
    );

    const iframe = container.querySelector('iframe') as HTMLIFrameElement;
    expect(iframe).not.toBeNull();
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts allow-forms allow-popups allow-modals');
    expect(iframe.getAttribute('sandbox')).not.toContain('allow-same-origin');
    expect(iframe.getAttribute('srcdoc') || iframe.srcdoc).toContain('Rendered Heading');
  });

  it('resolveVaultRelativePath resolves sibling, nested, parent, and root-relative paths while blocking traversal and external URLs', () => {
    const notePath = 'Obsidian/College/exam-revision/book.html';
    expect(resolveVaultRelativePath(notePath, 'styles.css')).toBe(
      'Obsidian/College/exam-revision/styles.css'
    );
    expect(resolveVaultRelativePath(notePath, './assets/chart.png?v=2#top')).toBe(
      'Obsidian/College/exam-revision/assets/chart.png'
    );
    expect(resolveVaultRelativePath(notePath, '../shared/tokens.css')).toBe(
      'Obsidian/College/shared/tokens.css'
    );
    expect(resolveVaultRelativePath(notePath, 'https://cdn.jsdelivr.net/npm/katex/katex.min.css')).toBeNull();
    expect(resolveVaultRelativePath(notePath, '//cdn.example.com/lib.js')).toBeNull();
    expect(resolveVaultRelativePath(notePath, '../../../../etc/passwd')).toBeNull();
  });

  it('resolveHtmlBundleForPreview inlines relative CSS (@import + url()), encodes relative JS with defer intact, resolves images, and preserves CDN tags', async () => {
    await driver.writeFile(
      'Course/tokens.css',
      ':root { --accent-book: #38bdf8; } body { background: #111827; }'
    );
    await driver.writeFile(
      'Course/styles.css',
      '@import "./tokens.css"; .hero { background-image: url("./bg.png"); color: var(--accent-book); }'
    );
    await driver.writeBinaryAsset('Course/bg.png', new Uint8Array([137, 80, 78, 71]));
    await driver.writeFile('Course/app.js', 'console.log("loaded ✓");');

    const rawHtml = [
      '<!DOCTYPE html><html><head>',
      '<link rel="stylesheet" href="styles.css">',
      '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/katex.min.css">',
      '<script defer src="https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/katex.min.js"></script>',
      '<script defer src="app.js"></script>',
      '</head><body><h1>DRL Book</h1><img src="./bg.png" alt="Hero"></body></html>',
    ].join('\n');

    const output = await resolveHtmlBundleForPreview(rawHtml, {
      notePath: 'Course/book.html',
      driver,
      themeColors: { background: '#0f172a', color: '#e2e8f0', accent: '#6366f1' },
    });

    // Author CSS + imported tokens + url() image inlined cleanly
    expect(output).toContain('<style data-aura-inlined-src="styles.css">');
    expect(output).toContain('--accent-book: #38bdf8');
    expect(output).toContain('url("data:image/png;base64,iVBORw==")');
    // External CDN links/scripts remain intact
    expect(output).toContain('https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/katex.min.css');
    expect(output).toContain('https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/katex.min.js');
    // Local script preserves defer & embeds UTF-8 payload safely as data URI
    expect(output).toMatch(/<script\s+defer\s+src="data:text\/javascript;charset=utf-8;base64,[^"]+"\s*><\/script>/i);
    // Local image inlined as data URI
    expect(output).toContain('src="data:image/png;base64,iVBORw=="');
    // Zero-specificity base rule + bridge script injected
    expect(output).toContain(':where(body)');
    expect(output).toContain('data-aura-html-bridge');
  });

  it('useNoteStore importZipArchive & importEntries preserve companion CSS, JS, JSON, and font assets for HTML bundles', async () => {
    const zip = new JSZip();
    zip.file(
      'ExamBook/index.html',
      '<!DOCTYPE html><html><head><title>Exam Revision</title><link rel="stylesheet" href="styles.css"><script defer src="app.js"></script></head><body>Main</body></html>'
    );
    zip.file('ExamBook/styles.css', 'body { font-family: Georgia, serif; }');
    zip.file('ExamBook/app.js', 'window.__BOOT = true;');
    zip.file('ExamBook/data/topics.json', '{"topics":["MDP","TD"]}');
    zip.file('ExamBook/fonts/inter.woff2', new Uint8Array([1, 2, 3, 4]));
    const zipBytes = await zip.generateAsync({ type: 'uint8array' });

    const res = await useNoteStore.getState().importZipArchive(zipBytes, '');
    expect(res.importedCount).toBe(1);
    expect(res.assetCount).toBe(4);
    expect(await driver.readFile('ExamBook/styles.css')).toContain('Georgia');
    expect(await driver.readFile('ExamBook/app.js')).toContain('__BOOT');
    expect(await driver.readFile('ExamBook/data/topics.json')).toContain('"MDP"');
    expect(await driver.readBinaryAsset('ExamBook/fonts/inter.woff2')).toEqual(
      new Uint8Array([1, 2, 3, 4])
    );
  });

  it('HtmlPreviewFrame resolves HTML CSS/JS asynchronously via vault driver and serves aura-html-fetch / aura-html-navigate bridge messages', async () => {
    await driver.writeFile('Book/styles.css', '.card { color: #22d3ee; }');
    await driver.writeFile('Book/data.json', '{"ready":true}');
    const onNav = vi.fn();

    let container!: HTMLDivElement;
    await act(async () => {
      container = mount(
        <HtmlPreviewFrame
          title="Book"
          notePath="Book/chapter.html"
          onNavigateRelativePath={onNav}
          htmlContent={'<html><head><link rel="stylesheet" href="styles.css"></head><body><div class="card">Hi</div></body></html>'}
        />
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    const iframe = container.querySelector('iframe[data-testid="html-note-preview"]') as HTMLIFrameElement;
    expect(iframe).not.toBeNull();
    expect(iframe.getAttribute('srcdoc') || iframe.srcdoc).toContain('.card { color: #22d3ee; }');

    const postReplySpy = vi.fn();
    const fakeSource = { postMessage: postReplySpy } as unknown as Window;
    Object.defineProperty(iframe, 'contentWindow', { configurable: true, value: fakeSource });

    await act(async () => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: fakeSource,
          data: { type: 'aura-html-fetch', requestId: 'req-1', href: './data.json' },
        })
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(postReplySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'aura-html-fetch-result',
        requestId: 'req-1',
        ok: true,
        status: 200,
        mimeType: 'application/json',
      }),
      '*'
    );

    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: fakeSource,
          data: { type: 'aura-html-navigate', href: '../other/index.html' },
        })
      );
    });
    expect(onNav).toHaveBeenCalledWith('other/index.html', '../other/index.html');
  });

  it('Notes view exposes Import Files (.html + .zip) & Import Folder controls and renders active HTML note in HtmlPreviewFrame', async () => {
    window.innerWidth = 1280;
    const container = mount(<Notes />);

    // Open Import menu
    const importTrigger = container.querySelector('button[aria-label="Import Notes or Folders"]') as HTMLButtonElement;
    expect(importTrigger).not.toBeNull();
    act(() => {
      importTrigger.click();
    });

    expect(container.textContent).toContain('Import Files');
    expect(container.textContent).toContain('Import Folder');

    const importMenu = container.querySelector('[data-testid="notes-import-menu"]') as HTMLElement;
    expect(importMenu).not.toBeNull();
    expect(importMenu.style.left).toBe('0px');
    expect(importMenu.style.right).toBe('0px');
    expect(importMenu.style.width).toBe('100%');

    const fileInput = container.querySelector('input[data-testid="notes-file-import-input"]') as HTMLInputElement;
    const folderInput = container.querySelector('input[data-testid="notes-folder-import-input"]') as HTMLInputElement;
    expect(fileInput.getAttribute('accept')).toContain('.html');
    expect(fileInput.getAttribute('accept')).toContain('.zip');
    expect(folderInput.hasAttribute('webkitdirectory')).toBe(true);

    // Import an HTML note and ensure Notes renders it with HtmlPreviewFrame
    await act(async () => {
      await useNoteStore.getState().importFile(
        'preview.html',
        '<!DOCTYPE html><html><head><title>Preview Page</title></head><body><h2>Live HTML</h2></body></html>'
      );
    });

    const iframe = container.querySelector('iframe[data-testid="html-note-preview"]') as HTMLIFrameElement;
    expect(iframe).not.toBeNull();
    expect(iframe.getAttribute('srcdoc') || iframe.srcdoc).toContain('Live HTML');
  });
});
