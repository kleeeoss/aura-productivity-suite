import React, { useState, useEffect, useMemo, useRef } from 'react';
import { GlassPanel } from '../components/GlassPanel';
import { useNoteStore } from '../store/useNoteStore';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { CodeMirrorEditor } from '../components/CodeMirrorEditor';
import { MindMapCanvas } from '../extensions/mindmap';
import { Select, SegmentedControl } from '../components/ui';
import {
  Plus,
  Search,
  Trash2,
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
} from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import { usePersistenceBootState } from '../storage/bootstrap';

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
    initVault,
    setVaultRoot,
    setEditorMode,
    cycleEditorMode,
    setActiveNote,
    setLocalContent,
    setLocalTitle,
    saveActiveNote,
    updateActiveNoteLayout,
    addNote,
    updateNote,
    deleteNote,
    addFolder,
    deleteFolder,
    importFile,
    resolveConflict,
  } = useNoteStore();

  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isAddingFolder, setIsAddingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [isSwitchingWorkspace, setIsSwitchingWorkspace] = useState(false);
  const [workspaceInput, setWorkspaceInput] = useState('');
  const [isExplorerCollapsed, setIsExplorerCollapsed] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const [isFullscreen, setIsFullscreen] = useState(false);
  const activeNote = notes.find((n) => n.id === activeNoteId);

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
      setEditorMode('source');
    }
  }, [isMobile, editorMode, setEditorMode]);

  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth <= 768;
      setIsMobile(mobile);
      if (mobile && editorMode === 'split') {
        setEditorMode('source');
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [editorMode, setEditorMode]);

  useEffect(() => {
    if (!isHydrated) return;
    initVault();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHydrated]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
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
  }, [cycleEditorMode, activeNoteId, isFullscreen]);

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

  const filteredNotes = useMemo(() => {
    let result = notes;
    if (activeFolder) {
      result = result.filter(
        (n) => n.folderId === activeFolder || n.path.startsWith(`${activeFolder}/`)
      );
    }
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          n.content.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q))
      );
    }
    return result;
  }, [notes, activeFolder, searchQuery]);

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

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const text = await file.text();
      await importFile(file.name, text, activeFolder || '');
    }
    toast(`Imported ${files.length} file(s)`, 'success');
    if (fileInputRef.current) fileInputRef.current.value = '';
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
    const clean = targetName.toLowerCase().replace(/\.md$/, '');
    const matched = notes.find(
      (n) =>
        n.title.toLowerCase() === clean ||
        n.path.toLowerCase().endsWith(`${clean}.md`) ||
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

  const folderOptions = [
    { value: '', label: 'Vault Root' },
    ...folders.map((f) => ({ value: f.id, label: f.name })),
  ];

  const showExplorer = (!isFullscreen && (!isMobile || !activeNoteId)) && !isExplorerCollapsed;

  return (
    <div className="notes-container" style={{ display: 'flex', gap: '16px', height: '100%', minWidth: 0 }}>
      <input
        type="file"
        ref={fileInputRef}
        accept=".md,.markdown,.txt"
        multiple
        style={{ display: 'none' }}
        onChange={handleFileImport}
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
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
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
                className="glass-button"
                style={{ padding: '6px', minBlockSize: '32px', border: 'none', background: 'transparent' }}
                onClick={() => fileInputRef.current?.click()}
                title="Import Markdown"
                aria-label="Import Markdown"
              >
                <Upload size={15} />
              </button>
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

          {/* Unified Folders & Notes Tree */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', overflowY: 'auto', flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', paddingBottom: '8px', borderBottom: '1px solid var(--border-color, var(--glass-border))' }}>
              <button
                type="button"
                className={`aura-nav-item ${activeFolder === null ? 'is-active' : ''}`}
                style={{ width: 'auto', padding: '4px 10px', minHeight: '30px', fontSize: '0.78rem' }}
                onClick={() => setActiveFolder(null)}
              >
                All Notes
              </button>
              {folders.map((folder) => (
                <div key={folder.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                  <button
                    type="button"
                    className={`aura-nav-item ${activeFolder === folder.id ? 'is-active' : ''}`}
                    style={{ width: 'auto', padding: '4px 9px', minHeight: '30px', fontSize: '0.78rem', gap: '5px' }}
                    onClick={() => setActiveFolder(folder.id)}
                    title={folder.path}
                  >
                    <FolderIcon size={12} style={{ color: 'var(--accent-primary)' }} />
                    <span>{folder.name}</span>
                  </button>
                  <button
                    type="button"
                    style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '2px', opacity: 0.6 }}
                    onClick={() => {
                      deleteFolder(folder.id);
                      toast('Folder deleted', 'info');
                    }}
                    title={`Delete ${folder.name}`}
                    aria-label={`Delete folder ${folder.name}`}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '4px' }}>
              {filteredNotes.map((note) => {
                const isSelected = activeNoteId === note.id;
                return (
                  <div
                    key={note.id}
                    onClick={() => setActiveNote(note.id)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '3px',
                      padding: '9px 10px',
                      borderRadius: 'var(--shape-radius-sm, 7px)',
                      cursor: 'pointer',
                      background: isSelected ? 'var(--surface-2, var(--glass-hover))' : 'transparent',
                      borderLeft: isSelected ? '2px solid var(--accent-primary)' : '2px solid transparent',
                      minWidth: 0,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                      <span
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          fontWeight: isSelected ? 600 : 500,
                          fontSize: '0.86rem',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          minWidth: 0,
                          flex: 1,
                        }}
                      >
                        {note.isPinned && <Pin size={12} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} />}
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{note.title || 'Untitled'}</span>
                      </span>
                      <button
                        type="button"
                        style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '2px', flexShrink: 0 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteNote(note.id);
                          toast('Note moved to .trash', 'info');
                        }}
                        title="Move to trash"
                        aria-label={`Delete note ${note.title}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                      <span className="tabular-nums">{new Date(note.updatedAt).toLocaleDateString()}</span>
                      {note.isFavorite && <Star size={12} style={{ color: 'var(--warning)', fill: 'var(--warning)' }} />}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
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

            {/* Tri-Mode Editor Body */}
            <div className="editor-split-container" style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
              {editorMode === 'reading' && (
                <MarkdownRenderer
                  content={activeNoteContent}
                  vaultRoot={vaultRoot}
                  onNavigateWikiLink={handleNavigateWikiLink}
                  onContentChange={setLocalContent}
                  className="editor-pane"
                />
              )}

              {editorMode === 'source' && (
                <CodeMirrorEditor
                  key={activeNoteId}
                  value={activeNoteContent}
                  onChange={(val) => setLocalContent(val)}
                  placeholder="Write your note here in Markdown..."
                  className="editor-pane"
                />
              )}

              {editorMode === 'split' && !isMobile && (
                <>
                  <CodeMirrorEditor
                    key={activeNoteId}
                    value={activeNoteContent}
                    onChange={(val) => setLocalContent(val)}
                    placeholder="Write your note here in Markdown..."
                    className="editor-pane"
                  />
                  <MarkdownRenderer
                    content={activeNoteContent}
                    vaultRoot={vaultRoot}
                    onNavigateWikiLink={handleNavigateWikiLink}
                    onContentChange={setLocalContent}
                    className="editor-pane"
                  />
                </>
              )}

              {editorMode === 'split' && isMobile && (
                <CodeMirrorEditor
                  key={activeNoteId}
                  value={activeNoteContent}
                  onChange={(val) => setLocalContent(val)}
                  placeholder="Write your note here in Markdown..."
                  className="editor-pane"
                />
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
            </div>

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
    </div>
  );
};

export default Notes;
