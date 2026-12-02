import React, { useState, useEffect, useMemo, useRef } from 'react';
import { GlassPanel } from '../components/GlassPanel';
import { useNoteStore } from '../store/useNoteStore';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { CodeMirrorEditor, type SlashTriggerPayload } from '../components/CodeMirrorEditor';
import { QuickSwitcherModal } from '../components/notes/QuickSwitcherModal';
import { NoteTabBar } from '../components/notes/NoteTabBar';
import { NotesInspectorPanel } from '../components/notes/NotesInspectorPanel';
import { SlashCommandMenu } from '../components/notes/SlashCommandMenu';
import { HtmlPreviewFrame } from '../components/notes/HtmlPreviewFrame';
import { VaultTreeExplorer } from '../components/notes/VaultTreeExplorer';
import { MindMapCanvas } from '../extensions/mindmap';
import { Select, SegmentedControl } from '../components/ui';
import {
  Plus,
  Search,
  Tag as TagIcon,
  FileText,
  FolderPlus,
  Folder as FolderIcon,
  BookOpen,
  Code,
  Columns,
  Upload,
  FolderOpen,
  Link as LinkIcon,
  Clock,
  AlertTriangle,
  Network,
  ArrowLeft,
  Maximize2,
  Minimize2,
  MoreVertical,
  Pin,
  Star,
  PanelLeftClose,
  PanelLeftOpen,
  CheckSquare,
  ImagePlus,
  X,
} from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import { usePersistenceBootState } from '../storage/bootstrap';
import {
  isBinaryWebAssetPath,
  isHtmlNotePath,
  isMarkdownOrTextNotePath,
  isTextWebAssetPath,
  type SlashCommandItem,
} from '../utils/noteDocumentUtils';
import type { ImportFolderEntry } from '../store/useNoteStore';

const Notes: React.FC = () => {
  const { isHydrated } = usePersistenceBootState();
  const {
    vaultRoot,
    notes,
    folders,
    activeNoteId,
    activeNoteContent,
    activeNoteTitle,
    editorMode,
    isDirty,
    backlinks,
    isExternalConflict,
    openTabIds,
    secondaryPaneNoteId,
    isSplitPaneOpen,
    draftsByNoteId,
    initVault,
    setVaultRoot,
    setEditorMode,
    cycleEditorMode,
    setActiveNote,
    openNoteTab,
    closeNoteTab,
    cycleNoteTab,
    openInSecondaryPane,
    closeSplitPane,
    setLocalContent,
    setLocalTitle,
    saveActiveNote,
    updateActiveNoteLayout,
    updateNoteFrontmatter,
    savePastedImageAsset,
    addNote,
    updateNote,
    deleteNote,
    addFolder,
    deleteFolder,
    importFile,
    importEntries,
    importZipArchive,
    resolveConflict,
  } = useNoteStore();

  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isAddingFolder, setIsAddingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [isSwitchingWorkspace, setIsSwitchingWorkspace] = useState(false);
  const [workspaceInput, setWorkspaceInput] = useState('');
  const [isExplorerCollapsed, setIsExplorerCollapsed] = useState(false);
  const [isImportMenuOpen, setIsImportMenuOpen] = useState(false);
  const [isQuickSwitcherOpen, setIsQuickSwitcherOpen] = useState(false);
  const [isInspectorOpen, setIsInspectorOpen] = useState(false);
  const [scrollToLine, setScrollToLine] = useState<number | null>(null);
  const [slashTrigger, setSlashTrigger] = useState<SlashTriggerPayload | null>(null);
  const insertHelperRef = useRef<((from: number, to: number, snippet: string) => void) | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const importMenuContainerRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();
  const [isFullscreen, setIsFullscreen] = useState(false);
  const activeNote = notes.find((n) => n.id === activeNoteId);
  const secondaryNote = notes.find((n) => n.id === secondaryPaneNoteId);
  const isHtmlActive = Boolean(
    activeNote && (activeNote.fileType === 'html' || isHtmlNotePath(activeNote.path))
  );

  const dirtyNoteIds = useMemo(() => {
    const ids = new Set<string>();
    if (activeNoteId && isDirty) ids.add(activeNoteId);
    for (const [id, draft] of Object.entries(draftsByNoteId)) {
      if (draft.isDirty) ids.add(id);
    }
    return ids;
  }, [activeNoteId, isDirty, draftsByNoteId]);

  const handleImageUploadFile = async (file: File) => {
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const extFromName = file.name.split('.').pop();
      const extFromType = file.type.split('/')[1];
      const ext = extFromName || extFromType || 'png';
      const relPath = await savePastedImageAsset(bytes, ext);
      const altText = file.name ? file.name.replace(/\.[^.]+$/, '') : 'pasted-image';
      const markdownSnippet = `![${altText}](${relPath})`;
      setLocalContent(
        activeNoteContent +
          (activeNoteContent.length > 0 && !activeNoteContent.endsWith('\n') ? '\n' : '') +
          markdownSnippet
      );
      toast(`Embedded image (${relPath})`, 'success');
    } catch (err) {
      console.error('Image embed error:', err);
      toast('Failed to embed image into vault', 'error');
    }
  };

  const handleSelectSlashItem = (item: SlashCommandItem) => {
    if (slashTrigger && insertHelperRef.current) {
      insertHelperRef.current(slashTrigger.from, slashTrigger.to, item.snippet);
      setSlashTrigger(null);
      return;
    }
    handleInsertMarkdown(item.snippet);
    setSlashTrigger(null);
  };

  useEffect(() => {
    if ((!activeNoteId || !activeNote) && isFullscreen) {
      setIsFullscreen(false);
    }
  }, [activeNoteId, activeNote, isFullscreen]);

  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 768 : false
  );
  const [isMobileMoreOpen, setIsMobileMoreOpen] = useState(false);

  const handleInsertMarkdown = (prefix: string, suffix: string = '') => {
    const newContent =
      activeNoteContent +
      (activeNoteContent.length > 0 && !activeNoteContent.endsWith('\n') ? '\n' : '') +
      prefix +
      suffix;
    setLocalContent(newContent);
  };

  useEffect(() => {
    if (isMobile && editorMode === 'split') {
      setEditorMode(isHtmlActive ? 'reading' : 'source');
    }
  }, [isMobile, editorMode, setEditorMode, isHtmlActive]);

  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth <= 768;
      setIsMobile(mobile);
      if (mobile && editorMode === 'split') {
        setEditorMode(isHtmlActive ? 'reading' : 'source');
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [editorMode, setEditorMode, isHtmlActive]);

  useEffect(() => {
    if (!isImportMenuOpen) return;
    const handlePointerDown = (evt: MouseEvent) => {
      if (
        importMenuContainerRef.current &&
        !importMenuContainerRef.current.contains(evt.target as Node)
      ) {
        setIsImportMenuOpen(false);
      }
    };
    const handleKey = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') {
        setIsImportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isImportMenuOpen]);

  useEffect(() => {
    if (!isHydrated) return;
    initVault();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHydrated]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        setIsQuickSwitcherOpen(true);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'w') {
        if (activeNoteId) {
          e.preventDefault();
          void closeNoteTab(activeNoteId);
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key === 'Tab') {
        e.preventDefault();
        void cycleNoteTab(e.shiftKey ? -1 : 1);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        cycleEditorMode();
        return;
      }

      if (
        activeNoteId &&
        (e.key === 'F11' ||
          ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f'))
      ) {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
        return;
      }

      if (e.key === 'Escape' && isFullscreen) {
        if (
          document.querySelector('.command-palette-backdrop') ||
          document.querySelector('.import-modal-backdrop') ||
          document.querySelector('.cm-tooltip') ||
          document.querySelector('.cm-panel')
        ) {
          return;
        }

        if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
          (document.activeElement as HTMLElement).blur();
          return;
        }

        e.preventDefault();
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cycleEditorMode, activeNoteId, isFullscreen, closeNoteTab, cycleNoteTab]);

  useEffect(() => {
    if (!isDirty || !activeNoteId) return;
    const timer = setTimeout(() => {
      saveActiveNote();
    }, 500);
    return () => clearTimeout(timer);
  }, [activeNoteContent, activeNoteTitle, isDirty, activeNoteId, saveActiveNote]);

  const wordCount = useMemo(() => {
    const words = activeNoteContent.trim().split(/\s+/).filter(Boolean);
    return words.length;
  }, [activeNoteContent]);

  const charCount = activeNoteContent.length;
  const readingTime = Math.max(1, Math.ceil(wordCount / 200));

  const breadcrumbSegments = useMemo(() => {
    if (!activeNote) return [];
    const segments = [vaultRoot || 'Vault'];
    if (activeNote.path) {
      segments.push(...activeNote.path.split('/'));
    } else {
      segments.push(activeNote.title);
    }
    return segments;
  }, [activeNote, vaultRoot]);

  const handleAddFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    await addFolder(newFolderName.trim(), activeFolder || '');
    setNewFolderName('');
    setIsAddingFolder(false);
    toast('Folder created', 'success');
  };

  const handleAddTag = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && e.currentTarget.value.trim() && activeNoteId && activeNote) {
      const tag = e.currentTarget.value.trim().toLowerCase();
      if (!activeNote.tags.includes(tag)) {
        updateNote(activeNoteId, { tags: [...activeNote.tags, tag] });
      }
      e.currentTarget.value = '';
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    if (activeNoteId && activeNote) {
      updateNote(activeNoteId, { tags: activeNote.tags.filter((t) => t !== tagToRemove) });
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setIsImportMenuOpen(false);

    let importedNotes = 0;
    let importedAssets = 0;
    let openedHtml = false;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (/\.zip$/i.test(file.name)) {
        const buffer = await file.arrayBuffer();
        const batch = await importZipArchive(new Uint8Array(buffer), activeFolder || '');
        importedNotes += batch.importedCount;
        importedAssets += batch.assetCount;
        if (batch.importedPaths.some((p) => isHtmlNotePath(p))) {
          openedHtml = true;
        }
      } else {
        const text = await file.text();
        await importFile(file.name, text, activeFolder || '');
        importedNotes++;
        if (isHtmlNotePath(file.name)) {
          openedHtml = true;
        }
      }
    }

    if (isMobile && openedHtml) {
      setEditorMode('reading');
    }

    const detail =
      importedAssets > 0
        ? `Imported ${importedNotes} note(s) and ${importedAssets} asset(s)`
        : `Imported ${importedNotes} file(s)`;
    toast(detail, 'success');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFolderImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setIsImportMenuOpen(false);

    const entries: ImportFolderEntry[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const relPath =
        (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      if (
        isMarkdownOrTextNotePath(file.name) ||
        isHtmlNotePath(file.name) ||
        isTextWebAssetPath(file.name)
      ) {
        const text = await file.text();
        entries.push({ relativePath: relPath, isText: true, text });
      } else if (isBinaryWebAssetPath(file.name)) {
        const buf = await file.arrayBuffer();
        entries.push({ relativePath: relPath, isText: false, bytes: new Uint8Array(buf) });
      }
    }

    if (entries.length === 0) {
      toast('No Markdown, text, HTML, or image files found in folder', 'info');
    } else {
      const batch = await importEntries(entries, activeFolder || '');
      if (isMobile && batch.importedPaths.some((p) => isHtmlNotePath(p))) {
        setEditorMode('reading');
      }
      toast(
        batch.assetCount > 0
          ? `Imported ${batch.importedCount} note(s) and ${batch.assetCount} asset(s)`
          : `Imported ${batch.importedCount} note(s) from folder`,
        'success'
      );
    }

    if (folderInputRef.current) folderInputRef.current.value = '';
  };

  const handleSwitchWorkspaceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceInput.trim()) return;
    await setVaultRoot(workspaceInput.trim());
    setIsSwitchingWorkspace(false);
    setWorkspaceInput('');
    toast('Workspace opened', 'success');
  };

  const handleNavigateWikiLink = async (targetName: string) => {
    const clean = targetName.toLowerCase().replace(/\.(md|markdown|html|htm)$/i, '');
    const matched = notes.find(
      (n) =>
        n.title.toLowerCase() === clean ||
        n.path.toLowerCase().replace(/\.(md|markdown|html|htm)$/i, '').endsWith(clean) ||
        n.id.toLowerCase() === clean
    );
    if (matched) {
      await setActiveNote(matched.id);
    } else {
      const newId = await addNote(targetName, activeFolder);
      toast(`Created linked note: ${targetName}`, 'info');
      await setActiveNote(newId);
    }
  };

  const handleNavigateHtmlRelativePath = async (
    resolvedPath: string | null,
    rawHref: string,
    useSecondary = false
  ) => {
    if (!resolvedPath) {
      toast(`Cannot resolve linked file: ${rawHref}`, 'info');
      return;
    }

    const lowerTarget = resolvedPath.toLowerCase();
    const matched =
      notes.find(
        (n) => n.path.toLowerCase() === lowerTarget || n.id.toLowerCase() === lowerTarget
      ) ||
      notes.find((n) => {
        const stem = lowerTarget.replace(/\.(md|markdown|html|htm)$/i, '');
        return n.path.toLowerCase().replace(/\.(md|markdown|html|htm)$/i, '') === stem;
      });

    if (matched) {
      if (useSecondary) {
        await openInSecondaryPane(matched.id);
      } else {
        await setActiveNote(matched.id);
      }
      return;
    }

    toast(`Linked file is not an editable note: ${resolvedPath}`, 'info');
  };

  const folderOptions = [
    { value: '', label: 'Vault Root' },
    ...folders.map((f) => ({ value: f.id, label: f.name })),
  ];

  const showExplorer = (!isFullscreen && (!isMobile || !activeNoteId)) && !isExplorerCollapsed;

  return (
    <div className="notes-container" style={{ display: 'flex', gap: '16px', height: '100%', minWidth: 0 }}>
      <input
        type="file"
        data-testid="notes-file-import-input"
        ref={fileInputRef}
        accept=".md,.markdown,.txt,.html,.htm,.zip"
        multiple
        style={{ display: 'none' }}
        onChange={handleFileImport}
      />
      <input
        type="file"
        data-testid="notes-folder-import-input"
        ref={folderInputRef}
        multiple
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        style={{ display: 'none' }}
        onChange={handleFolderImport}
      />

      {/* Unified Collapsible Vault & Notes Explorer */}
      {showExplorer && (
        <GlassPanel
          className="notes-explorer-panel"
          style={{
            width: isMobile ? '100%' : '290px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            minWidth: 0,
            height: '100%',
            padding: '14px',
            flexShrink: 0,
          }}
        >
          {/* Explorer Header */}
          <div
            ref={importMenuContainerRef}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              position: 'relative',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 600 }}>Notes</h2>
              <span className="tabular-nums" style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                {notes.length}
              </span>
            </div>
            <div style={{ display: 'flex', gap: '4px' }}>
              <button
                type="button"
                className="glass-button"
                style={{ padding: '6px', minBlockSize: '32px', border: 'none', background: 'transparent' }}
                onClick={() => setIsAddingFolder((v) => !v)}
                title="New Folder"
                aria-label="New Folder"
              >
                <FolderPlus size={15} />
              </button>
              <button
                type="button"
                className={`glass-button ${isImportMenuOpen ? 'primary' : ''}`}
                style={{ padding: '6px', minBlockSize: '32px', border: 'none', background: isImportMenuOpen ? undefined : 'transparent' }}
                onClick={() => setIsImportMenuOpen((v) => !v)}
                title="Import Notes, HTML, or Folders"
                aria-label="Import Notes or Folders"
                aria-expanded={isImportMenuOpen}
              >
                <Upload size={15} />
              </button>
              {isImportMenuOpen && (
                <div
                  role="menu"
                  data-testid="notes-import-menu"
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 8px)',
                    left: 0,
                    right: 0,
                    width: '100%',
                    padding: '6px',
                    borderRadius: 'var(--shape-radius-sm, 8px)',
                    background: 'var(--surface-1, var(--glass-bg))',
                    border: '1px solid var(--border-color, var(--glass-border))',
                    boxShadow: '0 12px 28px rgba(0, 0, 0, 0.38)',
                    zIndex: 60,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px',
                    boxSizing: 'border-box',
                  }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="aura-nav-item"
                    onClick={() => {
                      setIsImportMenuOpen(false);
                      fileInputRef.current?.click();
                    }}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      minHeight: '36px',
                      alignItems: 'center',
                      gap: '10px',
                      textAlign: 'left',
                    }}
                  >
                    <FileText size={15} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} />
                    <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                      <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                        Import Files
                      </span>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                        .md, .txt, .html, .zip
                      </span>
                    </div>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="aura-nav-item"
                    onClick={() => {
                      setIsImportMenuOpen(false);
                      folderInputRef.current?.click();
                    }}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      minHeight: '36px',
                      alignItems: 'center',
                      gap: '10px',
                      textAlign: 'left',
                    }}
                  >
                    <FolderOpen size={15} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} />
                    <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                      <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                        Import Folder
                      </span>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                        Preserve subfolders &amp; HTML
                      </span>
                    </div>
                  </button>
                  <div
                    style={{
                      padding: '6px 10px 4px',
                      fontSize: '0.7rem',
                      color: 'var(--text-secondary)',
                      lineHeight: 1.35,
                      borderTop: '1px solid var(--border-color, var(--glass-border))',
                    }}
                  >
                    Tip: Pick a folder directly on PC, or choose a <code>.zip</code> archive on Android/PC.
                  </div>
                </div>
              )}
              <button
                type="button"
                className="glass-button"
                style={{ padding: '6px', minBlockSize: '32px', border: 'none', background: 'transparent' }}
                onClick={async () => {
                  const id = await addNote(
                    'Untitled Mind Map',
                    activeFolder,
                    '# Central Idea\n\n## Subtopic 1\n- Idea 1\n- Idea 2\n\n## Subtopic 2\n- Idea 3\n- Idea 4\n'
                  );
                  toast('New mind map created', 'success');
                  await setActiveNote(id);
                  setEditorMode('mindmap');
                }}
                title="Create Mind Map"
                aria-label="Create Mind Map"
              >
                <Network size={15} />
              </button>
              <button
                type="button"
                className="glass-button primary"
                style={{ padding: '6px 8px', minBlockSize: '32px' }}
                onClick={async () => {
                  const id = await addNote('Untitled Note', activeFolder);
                  toast('New note created', 'success');
                  setActiveNote(id);
                }}
                title="Create New Note"
                aria-label="Create New Note"
              >
                <Plus size={15} />
              </button>
              {!isMobile && (
                <button
                  type="button"
                  className="glass-button"
                  style={{ padding: '6px', minBlockSize: '32px', border: 'none', background: 'transparent' }}
                  onClick={() => setIsExplorerCollapsed(true)}
                  title="Collapse explorer"
                  aria-label="Collapse notes explorer"
                >
                  <PanelLeftClose size={15} />
                </button>
              )}
            </div>
          </div>

          {/* Vault Root Indicator */}
          <div
            style={{
              fontSize: '0.75rem',
              color: 'var(--text-secondary)',
              background: 'var(--surface-2, var(--glass-hover))',
              padding: '5px 9px',
              borderRadius: 'var(--shape-radius-sm, 7px)',
              border: '1px solid var(--border-color, var(--glass-border))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '6px',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={vaultRoot}>
              <FolderIcon size={13} style={{ flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{vaultRoot}</span>
            </span>
            <button
              type="button"
              style={{ background: 'transparent', border: 'none', color: 'var(--accent-primary)', cursor: 'pointer', padding: '2px', flexShrink: 0 }}
              onClick={() => {
                setWorkspaceInput(vaultRoot);
                setIsSwitchingWorkspace((v) => !v);
              }}
              title="Open / Switch Markdown Workspace"
              aria-label="Switch Vault"
            >
              <FolderOpen size={13} />
            </button>
          </div>

          {isSwitchingWorkspace && (
            <form onSubmit={handleSwitchWorkspaceSubmit}>
              <input
                type="text"
                className="glass-input"
                placeholder="Vault directory path..."
                value={workspaceInput}
                onChange={(e) => setWorkspaceInput(e.target.value)}
                autoFocus
                onBlur={() => setIsSwitchingWorkspace(false)}
              />
            </form>
          )}

          {isAddingFolder && (
            <form onSubmit={handleAddFolder}>
              <input
                type="text"
                className="glass-input"
                placeholder="Folder name..."
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                autoFocus
                onBlur={() => setIsAddingFolder(false)}
              />
            </form>
          )}

          {/* Search */}
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
            <input
              type="text"
              className="glass-input"
              placeholder="Search notes..."
              style={{ paddingLeft: '30px' }}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search notes"
            />
          </div>

          {/* Obsidian-Style Hierarchical Vault Explorer */}
          <VaultTreeExplorer
            folders={folders}
            notes={notes}
            activeNoteId={activeNoteId}
            activeFolder={activeFolder}
            searchQuery={searchQuery}
            isMobile={isMobile}
            onSelectFolder={setActiveFolder}
            onSelectNote={(id) => void setActiveNote(id)}
            onDeleteFolder={(folderId) => {
              deleteFolder(folderId);
              toast('Folder deleted', 'info');
            }}
            onDeleteNote={(noteId) => {
              deleteNote(noteId);
              toast('Note moved to .trash', 'info');
            }}
          />
        </GlassPanel>
      )}

      {/* Editor & Reading Panel */}
      <GlassPanel
        className={`notes-editor-panel ${isFullscreen ? 'fullscreen-mode' : ''}`}
        style={{
          flex: 1,
          width: isMobile || isFullscreen ? '100%' : undefined,
          display: isMobile && !activeNoteId ? 'none' : 'flex',
          flexDirection: 'column',
          gap: '12px',
          minWidth: 0,
          height: '100%',
          overflow: 'hidden',
          padding: isMobile ? '14px' : '18px',
        }}
      >
        <input
          type="file"
          ref={imageInputRef}
          accept="image/png,image/jpeg,image/webp,image/gif"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleImageUploadFile(file);
            e.target.value = '';
          }}
        />

        {(openTabIds.length > 0 || activeNoteId) && (
          <NoteTabBar
            notes={notes}
            openTabIds={openTabIds}
            activeNoteId={activeNoteId}
            dirtyNoteIds={dirtyNoteIds}
            isMobile={isMobile}
            isSplitPaneOpen={isSplitPaneOpen}
            isInspectorOpen={isInspectorOpen}
            onSelectTab={(id) => void openNoteTab(id)}
            onCloseTab={(id) => void closeNoteTab(id)}
            onToggleSplit={() => {
              if (isSplitPaneOpen) {
                closeSplitPane();
              } else {
                const candidate = notes.find((n) => n.id !== activeNoteId) || activeNote;
                if (candidate) void openInSecondaryPane(candidate.id);
              }
            }}
            onToggleInspector={() => setIsInspectorOpen((v) => !v)}
            onOpenQuickSwitcher={() => setIsQuickSwitcherOpen(true)}
          />
        )}

        {activeNoteId && activeNote ? (
          <>
            {/* Mobile Header */}
            {isMobile && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  paddingBottom: '8px',
                  borderBottom: '1px solid var(--border-color, var(--glass-border))',
                }}
              >
                <button
                  type="button"
                  className="glass-button"
                  style={{ minHeight: '44px', padding: '6px 10px' }}
                  onClick={() => {
                    setActiveNote(null);
                    setIsMobileMoreOpen(false);
                  }}
                  aria-label="Back to Notes"
                >
                  <ArrowLeft size={16} />
                  <span>Notes</span>
                </button>

                <SegmentedControl
                  ariaLabel="Mobile editor mode"
                  value={editorMode === 'split' ? 'source' : editorMode}
                  onChange={(v) => setEditorMode(v as 'reading' | 'source' | 'mindmap')}
                  options={[
                    { value: 'reading', label: 'Read' },
                    { value: 'source', label: 'Edit' },
                    { value: 'mindmap', label: 'Map' },
                  ]}
                />

                <button
                  type="button"
                  className={`glass-button ${isMobileMoreOpen ? 'primary' : ''}`}
                  style={{ minHeight: '44px', minWidth: '44px', padding: '8px', justifyContent: 'center' }}
                  onClick={() => setIsMobileMoreOpen(!isMobileMoreOpen)}
                  aria-label="Note Options"
                >
                  <MoreVertical size={17} />
                </button>
              </div>
            )}

            {/* External Conflict Banner */}
            {isExternalConflict && (
              <div
                style={{
                  background: 'rgba(239, 68, 68, 0.12)',
                  border: '1px solid var(--danger)',
                  borderRadius: 'var(--shape-radius-sm, 7px)',
                  padding: '10px 14px',
                  display: 'flex',
                  flexDirection: isMobile ? 'column' : 'row',
                  alignItems: isMobile ? 'stretch' : 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  fontSize: '0.84rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--danger)' }}>
                  <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                  <span><strong>Note modified externally.</strong> Unsaved local edits exist.</span>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button type="button" className="glass-button" onClick={() => resolveConflict('keep-local')}>
                    Keep Mine
                  </button>
                  <button type="button" className="glass-button" onClick={() => resolveConflict('load-external')}>
                    Load External
                  </button>
                  <button type="button" className="glass-button primary" onClick={() => resolveConflict('save-copy')}>
                    Save Both
                  </button>
                </div>
              </div>
            )}

            {/* Desktop Note Header */}
            {!isMobile && (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: '0.78rem',
                      color: 'var(--text-secondary)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
                      {isExplorerCollapsed && !isFullscreen && (
                        <button
                          type="button"
                          className="glass-button"
                          style={{ padding: '3px 7px', minBlockSize: '26px', marginRight: '4px' }}
                          onClick={() => setIsExplorerCollapsed(false)}
                          aria-label="Expand notes explorer"
                        >
                          <PanelLeftOpen size={14} />
                        </button>
                      )}
                      {breadcrumbSegments.map((seg, idx) => (
                        <React.Fragment key={idx}>
                          {idx > 0 && <span style={{ opacity: 0.45 }}>/</span>}
                          <span
                            style={{
                              fontWeight: idx === breadcrumbSegments.length - 1 ? 600 : 400,
                              color: idx === breadcrumbSegments.length - 1 ? 'var(--text-primary)' : 'inherit',
                            }}
                          >
                            {seg}
                          </span>
                        </React.Fragment>
                      ))}
                    </div>

                    {isFullscreen && (
                      <button
                        type="button"
                        className="glass-button primary"
                        style={{ padding: '4px 10px', minBlockSize: '28px', fontSize: '0.75rem', flexShrink: 0 }}
                        onClick={() => setIsFullscreen(false)}
                        title="Exit Fullscreen (F11, Ctrl+Shift+F, or Esc)"
                        aria-label="Exit Fullscreen"
                      >
                        <Minimize2 size={13} />
                        <span>Exit Fullscreen</span>
                      </button>
                    )}
                  </div>

                  {/* Title & Top Toolbar */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                    <input
                      type="text"
                      className="glass-input"
                      style={{
                        flex: 1,
                        fontSize: '1.5rem',
                        fontWeight: 700,
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        minWidth: 0,
                      }}
                      value={activeNoteTitle}
                      onChange={(e) => setLocalTitle(e.target.value)}
                      placeholder="Note Title"
                    />

                    <div
                      style={{
                        display: 'flex',
                        background: 'var(--surface-2, var(--glass-bg))',
                        borderRadius: 'var(--shape-radius-sm, 7px)',
                        border: '1px solid var(--border-color, var(--glass-border))',
                        padding: '2px',
                        gap: '2px',
                      }}
                    >
                      <button
                        type="button"
                        className="glass-button"
                        style={{ padding: '5px 9px', minBlockSize: '30px', border: 'none', background: editorMode === 'reading' ? 'var(--glass-hover)' : 'transparent' }}
                        onClick={() => setEditorMode('reading')}
                        title="Reading Mode (Ctrl+E)"
                      >
                        <BookOpen size={15} />
                      </button>
                      <button
                        type="button"
                        className="glass-button"
                        style={{ padding: '5px 9px', minBlockSize: '30px', border: 'none', background: editorMode === 'source' ? 'var(--glass-hover)' : 'transparent' }}
                        onClick={() => setEditorMode('source')}
                        title="Source Mode (Ctrl+E)"
                      >
                        <Code size={15} />
                      </button>
                      <button
                        type="button"
                        className="glass-button"
                        style={{ padding: '5px 9px', minBlockSize: '30px', border: 'none', background: editorMode === 'split' ? 'var(--glass-hover)' : 'transparent' }}
                        onClick={() => setEditorMode('split')}
                        title="Split Mode (Ctrl+E)"
                      >
                        <Columns size={15} />
                      </button>
                      <button
                        type="button"
                        className="glass-button"
                        style={{
                          padding: '5px 9px',
                          minBlockSize: '30px',
                          border: 'none',
                          background: editorMode === 'mindmap' ? 'var(--glass-hover)' : 'transparent',
                          color: editorMode === 'mindmap' ? 'var(--accent-primary)' : 'inherit',
                        }}
                        onClick={() => setEditorMode('mindmap')}
                        title="Mind Map View"
                      >
                        <Network size={15} />
                      </button>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <button
                        type="button"
                        className="glass-button"
                        style={{ padding: '6px 8px', minBlockSize: '32px', color: 'var(--text-secondary)', background: 'transparent' }}
                        onClick={() => imageInputRef.current?.click()}
                        title="Embed Image into Vault Assets"
                        aria-label="Embed Image"
                      >
                        <ImagePlus size={14} />
                      </button>
                      <button
                        type="button"
                        className="glass-button"
                        style={{
                          padding: '6px 8px',
                          minBlockSize: '32px',
                          color: activeNote.isPinned ? 'var(--accent-primary)' : 'var(--text-secondary)',
                          background: activeNote.isPinned ? 'var(--glass-hover)' : 'transparent',
                        }}
                        onClick={() => updateNote(activeNoteId, { isPinned: !activeNote.isPinned })}
                        title={activeNote.isPinned ? 'Unpin Note' : 'Pin Note'}
                        aria-label={activeNote.isPinned ? 'Unpin Note' : 'Pin Note'}
                      >
                        <Pin size={14} />
                      </button>
                      <button
                        type="button"
                        className="glass-button"
                        style={{
                          padding: '6px 8px',
                          minBlockSize: '32px',
                          color: activeNote.isFavorite ? 'var(--warning)' : 'var(--text-secondary)',
                          background: activeNote.isFavorite ? 'var(--glass-hover)' : 'transparent',
                        }}
                        onClick={() => updateNote(activeNoteId, { isFavorite: !activeNote.isFavorite })}
                        title={activeNote.isFavorite ? 'Remove Favorite' : 'Mark as Favorite'}
                        aria-label={activeNote.isFavorite ? 'Remove Favorite' : 'Mark as Favorite'}
                      >
                        <Star size={14} style={activeNote.isFavorite ? { fill: 'var(--warning)' } : undefined} />
                      </button>
                      <button
                        type="button"
                        className={`glass-button ${isFullscreen ? 'primary' : ''}`}
                        style={{ padding: '6px 9px', minBlockSize: '32px', fontSize: '0.82rem' }}
                        onClick={() => setIsFullscreen(!isFullscreen)}
                        title={
                          isFullscreen
                            ? 'Exit Fullscreen (F11 or Ctrl+Shift+F)'
                            : 'Fullscreen Note (F11 or Ctrl+Shift+F)'
                        }
                        aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Note'}
                      >
                        {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                        {isFullscreen && <span>Exit Fullscreen</span>}
                      </button>
                    </div>

                    <div style={{ width: '148px' }}>
                      <Select
                        ariaLabel="Note folder"
                        value={activeNote.folderId || ''}
                        onChange={(val) => updateNote(activeNoteId, { folderId: val || null })}
                        options={folderOptions}
                      />
                    </div>
                  </div>
                </div>

                {/* Desktop Tags & Metadata Row */}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', minWidth: 0 }}>
                  <TagIcon size={14} style={{ color: 'var(--text-secondary)' }} />
                  {activeNote.tags.map((tag) => (
                    <span
                      key={tag}
                      style={{
                        background: 'var(--surface-2, var(--glass-hover))',
                        padding: '2px 8px',
                        borderRadius: '999px',
                        fontSize: '0.76rem',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                      }}
                    >
                      #{tag}
                      <button
                        type="button"
                        style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0 }}
                        onClick={() => handleRemoveTag(tag)}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  <input
                    type="text"
                    className="glass-input"
                    style={{ width: '110px', padding: '2px 8px', minBlockSize: '28px', borderRadius: '999px', fontSize: '0.76rem' }}
                    placeholder="Add tag..."
                    onKeyDown={handleAddTag}
                  />
                  <div style={{ flex: 1 }} />
                  <div className="tabular-nums" style={{ display: 'flex', gap: '12px', color: 'var(--text-secondary)', fontSize: '0.78rem' }}>
                    <span>{wordCount} words</span>
                    <span>{charCount} chars</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <Clock size={12} /> {readingTime}m read
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <LinkIcon size={12} /> {backlinks.length} backlink{backlinks.length !== 1 ? 's' : ''}
                    </span>
                  </div>
                </div>
              </>
            )}

            {/* Mobile Title & Options Sheet */}
            {isMobile && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', minWidth: 0 }}>
                <input
                  type="text"
                  className="glass-input"
                  style={{ width: '100%', fontSize: '1.35rem', fontWeight: 700, background: 'transparent', border: 'none', padding: '2px 0' }}
                  value={activeNoteTitle}
                  onChange={(e) => setLocalTitle(e.target.value)}
                  placeholder="Note Title"
                />

                {isMobileMoreOpen ? (
                  <div
                    style={{
                      background: 'var(--surface-2, var(--glass-bg))',
                      border: '1px solid var(--border-color, var(--glass-border))',
                      borderRadius: 'var(--shape-radius, 10px)',
                      padding: '12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {breadcrumbSegments.join(' / ')}
                    </div>

                    <Select
                      ariaLabel="Note folder"
                      value={activeNote.folderId || ''}
                      onChange={(val) => updateNote(activeNoteId, { folderId: val || null })}
                      options={folderOptions}
                    />

                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        className={`glass-button ${activeNote.isPinned ? 'primary' : ''}`}
                        style={{ flex: 1, minHeight: '44px', justifyContent: 'center', fontSize: '0.82rem' }}
                        onClick={() => updateNote(activeNoteId, { isPinned: !activeNote.isPinned })}
                      >
                        <Pin size={14} /> {activeNote.isPinned ? 'Pinned' : 'Pin'}
                      </button>
                      <button
                        type="button"
                        className={`glass-button ${activeNote.isFavorite ? 'primary' : ''}`}
                        style={{ flex: 1, minHeight: '44px', justifyContent: 'center', fontSize: '0.82rem' }}
                        onClick={() => updateNote(activeNoteId, { isFavorite: !activeNote.isFavorite })}
                      >
                        <Star size={14} /> {activeNote.isFavorite ? 'Starred' : 'Star'}
                      </button>
                      <button
                        type="button"
                        className={`glass-button ${isFullscreen ? 'primary' : ''}`}
                        style={{ flex: 1, minHeight: '44px', justifyContent: 'center', fontSize: '0.82rem' }}
                        onClick={() => setIsFullscreen(!isFullscreen)}
                      >
                        {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                        <span>{isFullscreen ? 'Exit' : 'Full'}</span>
                      </button>
                    </div>

                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                      <TagIcon size={13} style={{ color: 'var(--text-secondary)' }} />
                      {activeNote.tags.map((tag) => (
                        <span key={tag} style={{ background: 'var(--surface-3, var(--glass-hover))', padding: '3px 8px', borderRadius: '999px', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          #{tag}
                          <button type="button" style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0 }} onClick={() => handleRemoveTag(tag)}>
                            ×
                          </button>
                        </span>
                      ))}
                      <input type="text" className="glass-input" style={{ width: '100px', minBlockSize: '34px', padding: '3px 8px', borderRadius: '999px', fontSize: '0.76rem' }} placeholder="Add tag..." onKeyDown={handleAddTag} />
                    </div>
                  </div>
                ) : (
                  activeNote.tags.length > 0 && (
                    <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '2px' }}>
                      {activeNote.tags.map((tag) => (
                        <span key={tag} style={{ background: 'var(--surface-2, var(--glass-hover))', padding: '2px 8px', borderRadius: '999px', fontSize: '0.74rem', whiteSpace: 'nowrap' }}>
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )
                )}

                {editorMode === 'source' && (
                  <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '2px', flexShrink: 0 }}>
                    <button type="button" className="glass-button" style={{ padding: '4px 9px', minBlockSize: '36px', fontSize: '0.78rem' }} onClick={() => handleInsertMarkdown('# ')}>H1</button>
                    <button type="button" className="glass-button" style={{ padding: '4px 9px', minBlockSize: '36px', fontSize: '0.78rem' }} onClick={() => handleInsertMarkdown('## ')}>H2</button>
                    <button type="button" className="glass-button" style={{ padding: '4px 9px', minBlockSize: '36px', fontSize: '0.78rem' }} onClick={() => handleInsertMarkdown('**bold**')}>B</button>
                    <button type="button" className="glass-button" style={{ padding: '4px 9px', minBlockSize: '36px', fontSize: '0.78rem' }} onClick={() => handleInsertMarkdown('*italic*')}>I</button>
                    <button type="button" className="glass-button" style={{ padding: '4px 9px', minBlockSize: '36px', fontSize: '0.78rem' }} onClick={() => handleInsertMarkdown('- ')}>List</button>
                    <button type="button" className="glass-button" style={{ padding: '4px 9px', minBlockSize: '36px', fontSize: '0.78rem' }} onClick={() => handleInsertMarkdown('- [ ] ')}>
                      <CheckSquare size={13} /> Task
                    </button>
                    <button type="button" className="glass-button" style={{ padding: '4px 9px', minBlockSize: '36px', fontSize: '0.78rem' }} onClick={() => handleInsertMarkdown('`code`')}>Code</button>
                    <button type="button" className="glass-button" style={{ padding: '4px 9px', minBlockSize: '36px', fontSize: '0.78rem' }} onClick={() => handleInsertMarkdown('> ')}>Quote</button>
                    <button type="button" className="glass-button" style={{ padding: '4px 9px', minBlockSize: '36px', fontSize: '0.78rem' }} onClick={() => handleInsertMarkdown('[[', ']]')}>[[Link]]</button>
                  </div>
                )}
              </div>
            )}

            {/* Tri-Mode Editor Body + Optional Split Pane + Optional Inspector */}
            <div style={{ display: 'flex', gap: '12px', flex: 1, minHeight: 0, minWidth: 0 }}>
              <div className="editor-split-container" style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
                {editorMode === 'reading' && (
                  isHtmlActive ? (
                    <HtmlPreviewFrame
                      title={activeNoteTitle}
                      htmlContent={activeNoteContent}
                      notePath={activeNote?.path}
                      onNavigateRelativePath={(resolved, href) =>
                        void handleNavigateHtmlRelativePath(resolved, href, false)
                      }
                      className="editor-pane"
                    />
                  ) : (
                    <MarkdownRenderer
                      content={activeNoteContent}
                      vaultRoot={vaultRoot}
                      onNavigateWikiLink={handleNavigateWikiLink}
                      onContentChange={setLocalContent}
                      className="editor-pane"
                    />
                  )
                )}

                {editorMode === 'source' && (
                  <CodeMirrorEditor
                    key={activeNoteId}
                    value={activeNoteContent}
                    onChange={(val) => setLocalContent(val)}
                    placeholder={
                      isHtmlActive
                        ? 'Write or edit raw HTML here...'
                        : 'Write your note here in Markdown... Type / for blocks or paste images'
                    }
                    scrollToLine={scrollToLine}
                    onScrollComplete={() => setScrollToLine(null)}
                    onImagePaste={handleImageUploadFile}
                    onSlashTriggerChange={setSlashTrigger}
                    onRegisterInsertHelper={(fn) => {
                      insertHelperRef.current = fn;
                    }}
                    className="editor-pane"
                  />
                )}

                {editorMode === 'split' && !isMobile && (
                  <>
                    <CodeMirrorEditor
                      key={activeNoteId}
                      value={activeNoteContent}
                      onChange={(val) => setLocalContent(val)}
                      placeholder={
                        isHtmlActive
                          ? 'Write or edit raw HTML here...'
                          : 'Write your note here in Markdown... Type / for blocks or paste images'
                      }
                      scrollToLine={scrollToLine}
                      onScrollComplete={() => setScrollToLine(null)}
                      onImagePaste={handleImageUploadFile}
                      onSlashTriggerChange={setSlashTrigger}
                      onRegisterInsertHelper={(fn) => {
                        insertHelperRef.current = fn;
                      }}
                      className="editor-pane"
                    />
                    {isHtmlActive ? (
                      <HtmlPreviewFrame
                        title={activeNoteTitle}
                        htmlContent={activeNoteContent}
                        notePath={activeNote?.path}
                        onNavigateRelativePath={(resolved, href) =>
                          void handleNavigateHtmlRelativePath(resolved, href, false)
                        }
                        className="editor-pane"
                      />
                    ) : (
                      <MarkdownRenderer
                        content={activeNoteContent}
                        vaultRoot={vaultRoot}
                        onNavigateWikiLink={handleNavigateWikiLink}
                        onContentChange={setLocalContent}
                        className="editor-pane"
                      />
                    )}
                  </>
                )}

                {editorMode === 'split' && isMobile && (
                  isHtmlActive ? (
                    <HtmlPreviewFrame
                      title={activeNoteTitle}
                      htmlContent={activeNoteContent}
                      notePath={activeNote?.path}
                      onNavigateRelativePath={(resolved, href) =>
                        void handleNavigateHtmlRelativePath(resolved, href, false)
                      }
                      className="editor-pane"
                    />
                  ) : (
                    <CodeMirrorEditor
                      key={activeNoteId}
                      value={activeNoteContent}
                      onChange={(val) => setLocalContent(val)}
                      placeholder="Write your note here in Markdown..."
                      scrollToLine={scrollToLine}
                      onScrollComplete={() => setScrollToLine(null)}
                      onImagePaste={handleImageUploadFile}
                      onSlashTriggerChange={setSlashTrigger}
                      onRegisterInsertHelper={(fn) => {
                        insertHelperRef.current = fn;
                      }}
                      className="editor-pane"
                    />
                  )
                )}

                {editorMode === 'mindmap' && (
                  <MindMapCanvas
                    key={activeNoteId}
                    content={activeNoteContent}
                    noteTitle={activeNoteTitle}
                    frontmatter={activeNote.frontmatter}
                    onContentChange={setLocalContent}
                    onLayoutChange={(layout) => {
                      updateActiveNoteLayout(layout as unknown as Record<string, unknown>);
                    }}
                    onNavigateWikiLink={handleNavigateWikiLink}
                    className="editor-pane"
                  />
                )}

                {isSplitPaneOpen && secondaryNote && !isMobile && (
                  <div
                    className="editor-pane"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                      borderLeft: '1px solid var(--border-color, var(--glass-border))',
                      paddingLeft: '10px',
                      minWidth: 0,
                      minHeight: 0,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        paddingBottom: '6px',
                        borderBottom: '1px solid var(--border-color, var(--glass-border))',
                      }}
                    >
                      <span style={{ fontSize: '0.84rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {secondaryNote.title}
                      </span>
                      <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                        <button
                          type="button"
                          className="glass-button"
                          onClick={() => void setActiveNote(secondaryNote.id)}
                          style={{ padding: '2px 7px', minBlockSize: '24px', fontSize: '0.72rem' }}
                        >
                          Focus
                        </button>
                        <button
                          type="button"
                          className="glass-button"
                          onClick={closeSplitPane}
                          aria-label="Close Secondary Split Pane"
                          style={{ padding: '2px 6px', minBlockSize: '24px', border: 'none', background: 'transparent' }}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </div>
                    <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
                      {secondaryNote.fileType === 'html' || isHtmlNotePath(secondaryNote.path) ? (
                        <HtmlPreviewFrame
                          title={secondaryNote.title}
                          htmlContent={secondaryNote.content}
                          notePath={secondaryNote.path}
                          onNavigateRelativePath={(resolved, href) =>
                            void handleNavigateHtmlRelativePath(resolved, href, true)
                          }
                          className="editor-pane"
                        />
                      ) : (
                        <MarkdownRenderer
                          content={secondaryNote.content}
                          vaultRoot={vaultRoot}
                          onNavigateWikiLink={handleNavigateWikiLink}
                          className="editor-pane"
                        />
                      )}
                    </div>
                  </div>
                )}
              </div>

              {isInspectorOpen && !isMobile && (
                <NotesInspectorPanel
                  note={activeNote}
                  liveContent={activeNoteContent}
                  allNotes={notes}
                  onJumpToLine={(line) => {
                    if (editorMode === 'reading') {
                      setEditorMode('split');
                    }
                    setScrollToLine(line);
                  }}
                  onOpenNote={(id) => void openNoteTab(id)}
                  onUpdateFrontmatter={(patch) => void updateNoteFrontmatter(activeNote.id, patch)}
                  onClose={() => setIsInspectorOpen(false)}
                />
              )}
            </div>

            {isInspectorOpen && isMobile && (
              <div
                style={{
                  position: 'fixed',
                  inset: 0,
                  background: 'rgba(0, 0, 0, 0.55)',
                  zIndex: 1200,
                  display: 'flex',
                  justifyContent: 'flex-end',
                  padding: '12px',
                }}
                onClick={() => setIsInspectorOpen(false)}
              >
                <div onClick={(e) => e.stopPropagation()} style={{ height: '100%' }}>
                  <NotesInspectorPanel
                    note={activeNote}
                    liveContent={activeNoteContent}
                    allNotes={notes}
                    onJumpToLine={(line) => {
                      setIsInspectorOpen(false);
                      setEditorMode('source');
                      setScrollToLine(line);
                    }}
                    onOpenNote={(id) => {
                      setIsInspectorOpen(false);
                      void openNoteTab(id);
                    }}
                    onUpdateFrontmatter={(patch) => void updateNoteFrontmatter(activeNote.id, patch)}
                    onClose={() => setIsInspectorOpen(false)}
                  />
                </div>
              </div>
            )}

            {backlinks.length > 0 && (
              <div style={{ borderTop: '1px solid var(--border-color, var(--glass-border))', paddingTop: '8px', display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.8rem', flexWrap: 'wrap' }}>
                <span style={{ color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <LinkIcon size={13} /> Linked Mentions ({backlinks.length}):
                </span>
                {backlinks.map((linkPath) => {
                  const title = linkPath.split('/').pop()?.replace(/\.md$/, '') || linkPath;
                  return (
                    <button key={linkPath} type="button" className="glass-button" style={{ padding: '3px 8px', minBlockSize: '26px', fontSize: '0.76rem' }} onClick={() => handleNavigateWikiLink(title)}>
                      [[{title}]]
                    </button>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--text-secondary)', gap: '14px', textAlign: 'center' }}>
            {isExplorerCollapsed && !isMobile && (
              <button
                type="button"
                className="glass-button"
                onClick={() => setIsExplorerCollapsed(false)}
                style={{ alignSelf: 'flex-start', position: 'absolute', top: '16px', left: '16px' }}
                aria-label="Expand notes explorer"
              >
                <PanelLeftOpen size={15} /> Show Explorer
              </button>
            )}
            <div style={{ background: 'var(--surface-2, var(--glass-bg))', padding: '20px', borderRadius: '50%', border: '1px solid var(--border-color, var(--glass-border))' }}>
              <FileText size={36} style={{ color: 'var(--accent-primary)' }} />
            </div>
            <h3 style={{ fontSize: '1.15rem', color: 'var(--text-primary)', margin: 0 }}>Select or create a note</h3>
            <p style={{ maxWidth: '340px', margin: 0, fontSize: '0.86rem' }}>
              Plain Markdown files stored locally in your vault with wiki-links and interactive mind maps.
            </p>
            <div style={{ display: 'flex', gap: '10px', marginTop: '4px', flexWrap: 'wrap', justifyContent: 'center' }}>
              <button
                type="button"
                className="glass-button primary"
                onClick={async () => {
                  const id = await addNote('Untitled Note', activeFolder);
                  setActiveNote(id);
                }}
              >
                <Plus size={16} /> New Note
              </button>
              <button
                type="button"
                className="glass-button"
                onClick={async () => {
                  const id = await addNote(
                    'Untitled Mind Map',
                    activeFolder,
                    '# Central Idea\n\n## Subtopic 1\n- Idea 1\n- Idea 2\n\n## Subtopic 2\n- Idea 3\n- Idea 4\n'
                  );
                  toast('New mind map created', 'success');
                  await setActiveNote(id);
                  setEditorMode('mindmap');
                }}
              >
                <Network size={16} /> Blank Mind Map
              </button>
              {isFullscreen && (
                <button type="button" className="glass-button" onClick={() => setIsFullscreen(false)} aria-label="Exit Fullscreen">
                  <Minimize2 size={15} /> Exit Fullscreen
                </button>
              )}
            </div>
          </div>
        )}
      </GlassPanel>

      <QuickSwitcherModal
        isOpen={isQuickSwitcherOpen}
        notes={notes}
        onOpenNote={(id) => void openNoteTab(id)}
        onOpenSplit={(id) => void openInSecondaryPane(id)}
        onCreateNote={(title) => {
          void addNote(title, activeFolder);
          toast(`Created note: ${title}`, 'success');
        }}
        onClose={() => setIsQuickSwitcherOpen(false)}
      />

      <SlashCommandMenu
        isOpen={Boolean(slashTrigger)}
        query={slashTrigger?.query || ''}
        coords={slashTrigger?.coords || null}
        onSelect={handleSelectSlashItem}
        onClose={() => setSlashTrigger(null)}
      />
    </div>
  );
};

export default Notes;
