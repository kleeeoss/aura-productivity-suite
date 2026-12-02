import { create } from 'zustand';
import type { IVaultDriver, VaultFileInfo, VaultWatchEvent } from '../storage/IVaultDriver';
import { TauriVaultDriver } from '../storage/TauriVaultDriver';
import { isPersistenceHydrated } from '../storage/bootState';
import { parseFrontmatter, serializeFrontmatter } from '../storage/frontmatter';
import { migrateLegacyNotes, sanitizeFilename, resolveUniquePath } from '../utils/notesMigration';
import {
  extractHtmlTitle,
  isBinaryWebAssetPath,
  isHtmlNotePath,
  isMarkdownOrTextNotePath,
  isTextWebAssetPath,
  shouldSkipImportPath,
} from '../utils/noteDocumentUtils';
import JSZip from 'jszip';
import { useActivityStore } from './useActivityStore';
import { useSettingsStore } from './useSettingsStore';

export interface ImportFolderEntry {
  relativePath: string;
  isText: boolean;
  text?: string;
  bytes?: Uint8Array;
}

export interface ImportBatchResult {
  importedCount: number;
  assetCount: number;
  skippedCount: number;
  importedPaths: string[];
}

export interface NoteFolder {
  id: string; // Relative folder path e.g. "College/ML"
  name: string; // e.g. "ML"
  color?: string;
  path: string;
}

export interface Note {
  id: string; // Relative path or ID
  path: string; // e.g. "College/ML/CNN.md"
  title: string;
  content: string; // Markdown content
  tags: string[];
  folderId: string | null;
  updatedAt: string;
  isFavorite?: boolean;
  isPinned?: boolean;
  frontmatter?: Record<string, unknown>;
  fileType?: 'markdown' | 'html';
}

export type EditorMode = 'reading' | 'source' | 'split' | 'mindmap';

export interface NoteDraftBuffer {
  title: string;
  content: string;
  isDirty: boolean;
}

interface NoteState {
  vaultRoot: string;
  driver: IVaultDriver;
  notes: Note[];
  folders: NoteFolder[];
  activeNoteId: string | null;
  activeNoteContent: string;
  activeNoteTitle: string;
  editorMode: EditorMode;
  isDirty: boolean;
  backlinks: string[];
  isExternalConflict: boolean;
  isLoading: boolean;
  unwatch: (() => void) | null;
  openTabIds: string[];
  secondaryPaneNoteId: string | null;
  isSplitPaneOpen: boolean;
  draftsByNoteId: Record<string, NoteDraftBuffer>;

  // Actions
  setDriver: (driver: IVaultDriver) => void;
  initVault: (customRoot?: string) => Promise<void>;
  scanVaultFiles: () => Promise<void>;
  setVaultRoot: (path: string) => Promise<void>;
  setEditorMode: (mode: EditorMode) => void;
  cycleEditorMode: () => void;
  setActiveNote: (idOrPath: string | null) => Promise<void>;
  openNoteTab: (idOrPath: string) => Promise<void>;
  closeNoteTab: (id: string) => Promise<void>;
  cycleNoteTab: (direction: 1 | -1) => Promise<void>;
  openInSecondaryPane: (idOrPath: string) => Promise<void>;
  closeSplitPane: () => void;
  setLocalContent: (content: string) => void;
  setLocalTitle: (title: string) => void;
  saveActiveNote: () => Promise<void>;
  updateActiveNoteLayout: (layout: Record<string, unknown>) => Promise<void>;
  updateNoteFrontmatter: (id: string, patch: Record<string, unknown>) => Promise<void>;
  savePastedImageAsset: (bytes: Uint8Array, extension?: string) => Promise<string>;
  addNote: (title?: string, folderId?: string | null, initialContent?: string) => Promise<string>;
  updateNote: (id: string, updates: Partial<Note>) => Promise<void>;
  deleteNote: (id: string) => Promise<void>;
  addFolder: (name: string, parentPath?: string) => Promise<void>;
  deleteFolder: (idOrPath: string) => Promise<void>;
  importFile: (
    filename: string,
    content: string,
    targetFolder?: string,
    options?: { autoSelect?: boolean }
  ) => Promise<string>;
  importEntries: (
    entries: ImportFolderEntry[],
    targetFolder?: string
  ) => Promise<ImportBatchResult>;
  importZipArchive: (
    bytes: Uint8Array,
    targetFolder?: string
  ) => Promise<ImportBatchResult>;
  resolveConflict: (resolution: 'keep-local' | 'load-external' | 'save-copy') => Promise<void>;
}

async function writeImportedNoteToVault(
  driver: IVaultDriver,
  filename: string,
  content: string,
  targetFolder = ''
): Promise<{ path: string; id: string }> {
  const isHtml = isHtmlNotePath(filename);
  const now = new Date().toISOString();

  if (isHtml) {
    const ext = filename.toLowerCase().endsWith('.htm') ? 'htm' : 'html';
    const title = extractHtmlTitle(content, filename);
    const { path } = await resolveUniquePath(driver, targetFolder, title, content, ext);
    await driver.writeFile(path, content);
    return { path, id: path };
  }

  const { frontmatter, content: body } = parseFrontmatter(content);
  const title =
    (frontmatter.title as string) ||
    filename.replace(/\.(md|markdown|txt)$/i, '') ||
    'Imported Note';

  const id = (frontmatter.id as string) || crypto.randomUUID();
  const merged = {
    id,
    title,
    tags: Array.isArray(frontmatter.tags) ? frontmatter.tags : [],
    created: frontmatter.created || now,
    updated: frontmatter.updated || now,
    pinned: !!frontmatter.pinned,
    favorite: !!frontmatter.favorite,
    ...frontmatter,
  };

  const finalized = serializeFrontmatter(merged, body);
  const { path } = await resolveUniquePath(driver, targetFolder, title, finalized, 'md');
  await driver.writeFile(path, finalized);
  return { path, id };
}

export const useNoteStore = create<NoteState>((set, get) => ({
  vaultRoot: 'AURA Notes',
  driver: new TauriVaultDriver(),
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

  setDriver: (driver: IVaultDriver) => {
    const { unwatch } = get();
    if (unwatch) unwatch();
    set({ driver, unwatch: null });
  },

  initVault: async (customRoot?: string) => {
    if (!customRoot && !isPersistenceHydrated()) {
      console.warn('[useNoteStore] initVault() skipped: persistence not yet hydrated.');
      return;
    }
    const { unwatch: existingUnwatch } = get();
    if (existingUnwatch) {
      existingUnwatch();
    }
    const root = customRoot || useSettingsStore.getState().vaultRoot || get().vaultRoot || 'AURA Notes';
    if (customRoot && customRoot !== useSettingsStore.getState().vaultRoot) {
      useSettingsStore.getState().setVaultRoot(root);
    }
    set({ isLoading: true, vaultRoot: root, unwatch: null });

    const driver = get().driver;
    await driver.init(root);

    // Run legacy notes migration once if legacy note-storage exists
    try {
      await migrateLegacyNotes(driver);
    } catch (err) {
      console.warn('Note migration notice:', err);
    }

    // Set up recursive file watch listener
    const unwatch = driver.onWatchEvent((event: VaultWatchEvent) => {
      const state = get();
      const currentActive = state.notes.find((n) => n.id === state.activeNoteId);

      // Rescan vault to reflect any external file/folder additions or deletions
      state.scanVaultFiles().then(() => {
        if (currentActive && (event.path === currentActive.path || event.path === currentActive.id)) {
          if (!state.isDirty) {
            // Safe clean hot-reload
            state.driver.readFile(currentActive.path).then((raw) => {
              const { frontmatter, content } = parseFrontmatter(raw);
              set({
                activeNoteContent: content,
                activeNoteTitle: (frontmatter.title as string) || currentActive.title,
                isExternalConflict: false,
              });
            });
          } else {
            // Unsaved changes collide with external edit: show conflict banner
            set({ isExternalConflict: true });
          }
        }
      });
    });

    set({ unwatch });
    await (get() as any).scanVaultFiles();

    // Select first note if available and none selected
    const { notes, activeNoteId } = get();
    if (!activeNoteId && notes.length > 0) {
      await get().setActiveNote(notes[0].id);
    }

    set({ isLoading: false });
  },

  setVaultRoot: async (path: string) => {
    useSettingsStore.getState().setVaultRoot(path);
    await get().initVault(path);
  },

  scanVaultFiles: async () => {
    const driver = get().driver;
    const fileInfos: VaultFileInfo[] = await driver.scanVault();

    const folders: NoteFolder[] = [];
    const notes: Note[] = [];

    for (const info of fileInfos) {
      if (info.isDirectory) {
        folders.push({
          id: info.path,
          name: info.name,
          path: info.path,
          color: '#6366f1',
        });
      } else if (/\.(md|markdown|html|htm)$/i.test(info.name)) {
        const isHtml = isHtmlNotePath(info.name);
        let content = '';
        let frontmatter = info.frontmatter || {};
        try {
          const raw = await driver.readFile(info.path);
          if (isHtml) {
            content = raw;
            frontmatter = {};
          } else {
            const parsed = parseFrontmatter(raw);
            content = parsed.content;
            frontmatter = { ...parsed.frontmatter, ...frontmatter };
          }
        } catch {
          // Fallback if read fails
        }

        const parts = info.path.split('/');
        const folderId = parts.length > 1 ? parts.slice(0, -1).join('/') : null;
        const title = isHtml
          ? extractHtmlTitle(content, info.name)
          : (frontmatter.title as string) || info.name.replace(/\.(md|markdown)$/i, '');
        const id = isHtml ? info.path : (frontmatter.id as string) || info.path;
        const tags = Array.isArray(frontmatter.tags) ? (frontmatter.tags as string[]) : [];

        notes.push({
          id,
          path: info.path,
          title,
          content,
          tags,
          folderId,
          updatedAt: info.updatedAt,
          isPinned: !!frontmatter.pinned,
          isFavorite: !!frontmatter.favorite,
          frontmatter,
          fileType: isHtml ? 'html' : 'markdown',
        });
      }
    }

    // Sort notes: pinned first, then favorites, then updated
    notes.sort((a, b) => {
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      if (a.isFavorite && !b.isFavorite) return -1;
      if (!a.isFavorite && b.isFavorite) return 1;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

    set({ folders, notes });
  },

  setEditorMode: (editorMode: EditorMode) => set({ editorMode }),

  cycleEditorMode: () => {
    const modes: EditorMode[] = ['reading', 'source', 'split'];
    const current = get().editorMode;
    const nextIdx = (modes.indexOf(current) + 1) % modes.length;
    set({ editorMode: modes[nextIdx] });
  },

  setActiveNote: async (idOrPath: string | null) => {
    const { isDirty, activeNoteId } = get();
    if (isDirty && activeNoteId && activeNoteId !== idOrPath) {
      await get().saveActiveNote();
    }

    if (!idOrPath) {
      set({
        activeNoteId: null,
        activeNoteContent: '',
        activeNoteTitle: '',
        isDirty: false,
        backlinks: [],
        isExternalConflict: false,
      });
      return;
    }

    const { notes, driver, openTabIds, draftsByNoteId } = get();
    const note = notes.find((n) => n.id === idOrPath || n.path === idOrPath);

    if (note) {
      const nextTabs = openTabIds.includes(note.id) ? openTabIds : [...openTabIds, note.id];
      const existingDraft = draftsByNoteId[note.id];
      if (existingDraft && existingDraft.isDirty) {
        const backlinks = await driver.getBacklinks(note.title).catch(() => []);
        set({
          activeNoteId: note.id,
          activeNoteContent: existingDraft.content,
          activeNoteTitle: existingDraft.title,
          isDirty: true,
          backlinks,
          isExternalConflict: false,
          openTabIds: nextTabs,
        });
        return;
      }

      try {
        const raw = await driver.readFile(note.path);
        const { frontmatter, content } = parseFrontmatter(raw);
        const backlinks = await driver.getBacklinks(note.title);

        set({
          activeNoteId: note.id,
          activeNoteContent: content,
          activeNoteTitle: (frontmatter.title as string) || note.title,
          isDirty: false,
          backlinks,
          isExternalConflict: false,
          openTabIds: nextTabs,
        });
      } catch {
        set({
          activeNoteId: note.id,
          activeNoteContent: note.content,
          activeNoteTitle: note.title,
          isDirty: false,
          backlinks: [],
          isExternalConflict: false,
          openTabIds: nextTabs,
        });
      }
    }
  },

  openNoteTab: async (idOrPath: string) => {
    await get().setActiveNote(idOrPath);
  },

  closeNoteTab: async (id: string) => {
    const { activeNoteId, isDirty, openTabIds, secondaryPaneNoteId } = get();
    if (activeNoteId === id && isDirty) {
      await get().saveActiveNote();
    }

    const remainingTabs = openTabIds.filter((tabId) => tabId !== id);
    const closedIdx = openTabIds.indexOf(id);
    const nextDrafts = { ...get().draftsByNoteId };
    delete nextDrafts[id];

    const nextSecondary = secondaryPaneNoteId === id ? null : secondaryPaneNoteId;
    set({
      openTabIds: remainingTabs,
      draftsByNoteId: nextDrafts,
      secondaryPaneNoteId: nextSecondary,
      isSplitPaneOpen: nextSecondary ? get().isSplitPaneOpen : false,
    });

    if (activeNoteId === id) {
      if (remainingTabs.length > 0) {
        const fallbackIdx = Math.min(Math.max(0, closedIdx - 1), remainingTabs.length - 1);
        await get().setActiveNote(remainingTabs[fallbackIdx]);
      } else {
        await get().setActiveNote(null);
      }
    }
  },

  cycleNoteTab: async (direction: 1 | -1) => {
    const { openTabIds, activeNoteId } = get();
    if (openTabIds.length <= 1) return;
    const currentIdx = activeNoteId ? openTabIds.indexOf(activeNoteId) : 0;
    const baseIdx = currentIdx === -1 ? 0 : currentIdx;
    const nextIdx = (baseIdx + direction + openTabIds.length) % openTabIds.length;
    await get().setActiveNote(openTabIds[nextIdx]);
  },

  openInSecondaryPane: async (idOrPath: string) => {
    const { notes, openTabIds } = get();
    const note = notes.find((n) => n.id === idOrPath || n.path === idOrPath);
    if (!note) return;
    const nextTabs = openTabIds.includes(note.id) ? openTabIds : [...openTabIds, note.id];
    set({
      secondaryPaneNoteId: note.id,
      isSplitPaneOpen: true,
      openTabIds: nextTabs,
    });
  },

  closeSplitPane: () => {
    set({
      secondaryPaneNoteId: null,
      isSplitPaneOpen: false,
    });
  },

  setLocalContent: (content: string) => {
    const { activeNoteId, activeNoteTitle, draftsByNoteId } = get();
    const nextDrafts = activeNoteId
      ? {
          ...draftsByNoteId,
          [activeNoteId]: {
            title: activeNoteTitle,
            content,
            isDirty: true,
          },
        }
      : draftsByNoteId;
    set({ activeNoteContent: content, isDirty: true, draftsByNoteId: nextDrafts });
  },

  setLocalTitle: (title: string) => {
    const { activeNoteId, activeNoteContent, draftsByNoteId } = get();
    const nextDrafts = activeNoteId
      ? {
          ...draftsByNoteId,
          [activeNoteId]: {
            title,
            content: activeNoteContent,
            isDirty: true,
          },
        }
      : draftsByNoteId;
    set({ activeNoteTitle: title, isDirty: true, draftsByNoteId: nextDrafts });
  },

  saveActiveNote: async () => {
    const { activeNoteId, activeNoteContent, activeNoteTitle, notes, driver, draftsByNoteId } = get();
    if (!activeNoteId) return;

    const note = notes.find((n) => n.id === activeNoteId);
    if (!note) return;

    const isHtml = note.fileType === 'html' || isHtmlNotePath(note.path);
    if (isHtml) {
      await driver.writeFile(note.path, activeNoteContent);
      const nextDrafts = { ...draftsByNoteId };
      delete nextDrafts[activeNoteId];
      set({ isDirty: false, isExternalConflict: false, draftsByNoteId: nextDrafts });
      await (get() as any).scanVaultFiles();
      set({ activeNoteId: note.id });
      return;
    }

    const now = new Date().toISOString();
    const frontmatter = {
      ...(note.frontmatter || {}),
      id: note.id,
      title: activeNoteTitle,
      tags: note.tags,
      updated: now,
      pinned: !!note.isPinned,
      favorite: !!note.isFavorite,
    };

    const fullMarkdown = serializeFrontmatter(frontmatter, activeNoteContent);
    await driver.writeFile(note.path, fullMarkdown);

    // If title changed, rename file to match title
    const cleanTitle = sanitizeFilename(activeNoteTitle);
    const expectedName = `${cleanTitle}.md`;
    const parts = note.path.split('/');
    const currentName = parts[parts.length - 1];

    if (expectedName !== currentName) {
      const folderPrefix = parts.length > 1 ? `${parts.slice(0, -1).join('/')}/` : '';
      const newPath = `${folderPrefix}${expectedName}`;
      try {
        await driver.renameFile(note.path, newPath);
      } catch (err) {
        console.warn('Rename file collision notice:', err);
      }
    }

    const nextDrafts = { ...draftsByNoteId };
    delete nextDrafts[activeNoteId];
    set({ isDirty: false, isExternalConflict: false, draftsByNoteId: nextDrafts });
    await (get() as any).scanVaultFiles();
    set({ activeNoteId: note.id });
  },

  updateNoteFrontmatter: async (id: string, patch: Record<string, unknown>) => {
    const { notes, driver, activeNoteId, activeNoteContent, activeNoteTitle } = get();
    const note = notes.find((n) => n.id === id);
    if (!note) return;

    const now = new Date().toISOString();
    const mergedFrontmatter: Record<string, unknown> = {
      ...(note.frontmatter || {}),
      ...patch,
      id: note.id,
      updated: now,
    };

    const nextTitle =
      typeof mergedFrontmatter.title === 'string' && mergedFrontmatter.title.trim()
        ? mergedFrontmatter.title
        : id === activeNoteId
          ? activeNoteTitle
          : note.title;
    const nextTags = Array.isArray(mergedFrontmatter.tags)
      ? mergedFrontmatter.tags.map(String).filter(Boolean)
      : note.tags;
    const nextPinned =
      typeof mergedFrontmatter.pinned === 'boolean' ? mergedFrontmatter.pinned : !!note.isPinned;
    const nextFavorite =
      typeof mergedFrontmatter.favorite === 'boolean'
        ? mergedFrontmatter.favorite
        : !!note.isFavorite;

    mergedFrontmatter.title = nextTitle;
    mergedFrontmatter.tags = nextTags;
    mergedFrontmatter.pinned = nextPinned;
    mergedFrontmatter.favorite = nextFavorite;

    const bodyContent = id === activeNoteId ? activeNoteContent : note.content;
    const fullMarkdown = serializeFrontmatter(mergedFrontmatter, bodyContent);
    await driver.writeFile(note.path, fullMarkdown);

    await (get() as any).scanVaultFiles();
    if (id === activeNoteId) {
      set({ activeNoteTitle: nextTitle });
    }
  },

  savePastedImageAsset: async (bytes: Uint8Array, extension = 'png') => {
    const { driver } = get();
    if (!driver.writeBinaryAsset) {
      throw new Error('Active vault driver does not support binary image assets.');
    }
    const cleanExt = extension.toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
    const stamp = Date.now();
    const shortRand = crypto.randomUUID().slice(0, 6);
    const relativePath = `assets/img-${stamp}-${shortRand}.${cleanExt}`;
    await driver.writeBinaryAsset(relativePath, bytes);
    return relativePath;
  },

  updateActiveNoteLayout: async (layout: Record<string, unknown>) => {
    const { activeNoteId, notes, driver, activeNoteContent, activeNoteTitle } = get();
    if (!activeNoteId) return;

    const note = notes.find((n) => n.id === activeNoteId);
    if (!note) return;

    const updatedFrontmatter = {
      ...(note.frontmatter || {}),
      mindmapLayout: layout,
    };
    note.frontmatter = updatedFrontmatter;

    const updatedNotes = notes.map((n) =>
      n.id === activeNoteId ? { ...n, frontmatter: updatedFrontmatter } : n
    );
    set({ notes: updatedNotes });

    const now = new Date().toISOString();
    const frontmatter = {
      ...updatedFrontmatter,
      id: note.id,
      title: activeNoteTitle,
      tags: note.tags,
      updated: now,
      pinned: !!note.isPinned,
      favorite: !!note.isFavorite,
    };

    const fullMarkdown = serializeFrontmatter(frontmatter, activeNoteContent);
    await driver.writeFile(note.path, fullMarkdown);
  },

  addNote: async (title = 'Untitled Note', folderId = null, initialContent = '') => {
    const { driver } = get();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const cleanTitle = sanitizeFilename(title);

    const frontmatter = {
      id,
      title,
      tags: [],
      created: now,
      updated: now,
      pinned: false,
      favorite: false,
    };

    const fullMarkdown = serializeFrontmatter(frontmatter, initialContent);
    const { path } = await resolveUniquePath(driver, folderId || '', cleanTitle, fullMarkdown);

    await driver.writeFile(path, fullMarkdown);
    useActivityStore.getState().logActivity('note', `Created note: ${title}`);

    await (get() as any).scanVaultFiles();
    await get().setActiveNote(id);
    return id;
  },

  updateNote: async (id: string, updates: Partial<Note>) => {
    const { notes, driver } = get();
    const note = notes.find((n) => n.id === id);
    if (!note) return;

    const updatedNote: Note = { ...note, ...updates, updatedAt: new Date().toISOString() };
    const isHtml = updatedNote.fileType === 'html' || isHtmlNotePath(updatedNote.path);
    if (isHtml) {
      await driver.writeFile(updatedNote.path, updatedNote.content);
      await (get() as any).scanVaultFiles();
      return;
    }
    const frontmatter = {
      ...(updatedNote.frontmatter || {}),
      id: updatedNote.id,
      title: updatedNote.title,
      tags: updatedNote.tags,
      updated: updatedNote.updatedAt,
      pinned: !!updatedNote.isPinned,
      favorite: !!updatedNote.isFavorite,
    };

    const fullMarkdown = serializeFrontmatter(frontmatter, updatedNote.content);
    await driver.writeFile(updatedNote.path, fullMarkdown);

    await (get() as any).scanVaultFiles();
  },

  deleteNote: async (id: string) => {
    const { notes, driver, activeNoteId, openTabIds, secondaryPaneNoteId, draftsByNoteId } = get();
    const note = notes.find((n) => n.id === id);
    if (!note) return;

    await driver.deleteFile(note.path);
    const nextTabs = openTabIds.filter((tabId) => tabId !== id);
    const nextDrafts = { ...draftsByNoteId };
    delete nextDrafts[id];
    const nextSecondary = secondaryPaneNoteId === id ? null : secondaryPaneNoteId;

    set({
      openTabIds: nextTabs,
      draftsByNoteId: nextDrafts,
      secondaryPaneNoteId: nextSecondary,
      isSplitPaneOpen: nextSecondary ? get().isSplitPaneOpen : false,
    });

    if (activeNoteId === id) {
      set({
        activeNoteId: null,
        activeNoteContent: '',
        activeNoteTitle: '',
        isDirty: false,
        backlinks: [],
      });
    }

    await (get() as any).scanVaultFiles();
  },

  addFolder: async (name: string, parentPath = '') => {
    const { driver } = get();
    const clean = sanitizeFilename(name);
    const path = parentPath ? `${parentPath.replace(/\/+$/, '')}/${clean}` : clean;
    await driver.createFolder(path);
    await (get() as any).scanVaultFiles();
  },

  deleteFolder: async (idOrPath: string) => {
    const { driver } = get();
    await driver.deleteFolder(idOrPath);
    await (get() as any).scanVaultFiles();
  },

  importFile: async (
    filename: string,
    content: string,
    targetFolder = '',
    options?: { autoSelect?: boolean }
  ) => {
    const { driver } = get();
    const { path, id } = await writeImportedNoteToVault(driver, filename, content, targetFolder);

    await (get() as any).scanVaultFiles();
    if (options?.autoSelect !== false) {
      await get().setActiveNote(id);
    }
    return path;
  },

  importEntries: async (entries: ImportFolderEntry[], targetFolder = '') => {
    const { driver } = get();
    const baseClean = targetFolder.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
    const createdFolders = new Set<string>();
    const importedPaths: string[] = [];
    let firstImportedId: string | null = null;
    let importedCount = 0;
    let assetCount = 0;
    let skippedCount = 0;

    const ensureFolderPath = async (folderPath: string) => {
      if (!folderPath) return;
      const parts = folderPath.split('/').filter(Boolean);
      let acc = '';
      for (const seg of parts) {
        acc = acc ? `${acc}/${seg}` : seg;
        if (!createdFolders.has(acc)) {
          await driver.createFolder(acc).catch(() => {});
          createdFolders.add(acc);
        }
      }
    };

    for (const entry of entries) {
      const rel = entry.relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
      if (shouldSkipImportPath(rel)) {
        skippedCount++;
        continue;
      }

      const combined = baseClean ? `${baseClean}/${rel}` : rel;
      const segments = combined.split('/').filter(Boolean);
      const fileName = segments.pop();
      if (!fileName) {
        skippedCount++;
        continue;
      }

      const folderPath = segments.join('/');
      if (isMarkdownOrTextNotePath(fileName) || isHtmlNotePath(fileName)) {
        await ensureFolderPath(folderPath);
        const text =
          entry.text ??
          (entry.bytes ? new TextDecoder('utf-8').decode(entry.bytes) : '');
        const { path, id } = await writeImportedNoteToVault(
          driver,
          fileName,
          text,
          folderPath
        );
        importedPaths.push(path);
        if (!firstImportedId) firstImportedId = id;
        importedCount++;
      } else if (isTextWebAssetPath(fileName)) {
        await ensureFolderPath(folderPath);
        const text =
          entry.text ??
          (entry.bytes ? new TextDecoder('utf-8').decode(entry.bytes) : '');
        await driver.writeFile(combined, text);
        assetCount++;
      } else if (isBinaryWebAssetPath(fileName) && entry.bytes && driver.writeBinaryAsset) {
        await ensureFolderPath(folderPath);
        await driver.writeBinaryAsset(combined, entry.bytes);
        assetCount++;
      } else {
        skippedCount++;
      }
    }

    await (get() as any).scanVaultFiles();
    if (firstImportedId) {
      await get().setActiveNote(firstImportedId);
    }

    return { importedCount, assetCount, skippedCount, importedPaths };
  },

  importZipArchive: async (bytes: Uint8Array, targetFolder = '') => {
    const zip = await JSZip.loadAsync(bytes);
    const entries: ImportFolderEntry[] = [];

    for (const [zipPath, fileObj] of Object.entries(zip.files)) {
      if (fileObj.dir || zipPath.endsWith('/')) continue;
      if (shouldSkipImportPath(zipPath)) continue;

      if (
        isMarkdownOrTextNotePath(zipPath) ||
        isHtmlNotePath(zipPath) ||
        isTextWebAssetPath(zipPath)
      ) {
        const text = await fileObj.async('string');
        entries.push({ relativePath: zipPath, isText: true, text });
      } else if (isBinaryWebAssetPath(zipPath)) {
        const bin = await fileObj.async('uint8array');
        entries.push({ relativePath: zipPath, isText: false, bytes: bin });
      }
    }

    return get().importEntries(entries, targetFolder);
  },

  resolveConflict: async (resolution: 'keep-local' | 'load-external' | 'save-copy') => {
    const { activeNoteId, activeNoteTitle, activeNoteContent, notes, driver } = get();
    if (!activeNoteId) return;

    const note = notes.find((n) => n.id === activeNoteId);
    if (!note) return;

    if (resolution === 'keep-local') {
      // Overwrite file with local version
      await get().saveActiveNote();
    } else if (resolution === 'load-external') {
      // Discard local edits and reload from disk
      const raw = await driver.readFile(note.path);
      const { frontmatter, content } = parseFrontmatter(raw);
      set({
        activeNoteContent: content,
        activeNoteTitle: (frontmatter.title as string) || note.title,
        isDirty: false,
        isExternalConflict: false,
      });
    } else if (resolution === 'save-copy') {
      const copyContent = activeNoteContent;
      const copyTitle = `${activeNoteTitle} (Local Copy)`;
      set({ isDirty: false, isExternalConflict: false });
      // Save local buffer as copy with local content
      await get().addNote(copyTitle, note.folderId, copyContent);
      // Reload original note from disk
      await get().setActiveNote(note.id);
    }
  },
}));
