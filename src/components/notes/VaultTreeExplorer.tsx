import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  FileText,
  Pin,
  Star,
  Trash2,
} from 'lucide-react';
import type { Note, NoteFolder } from '../../store/useNoteStore';
import {
  buildVaultTree,
  isHtmlNotePath,
  type VaultFolderNode,
} from '../../utils/noteDocumentUtils';

interface VaultTreeExplorerProps {
  folders: NoteFolder[];
  notes: Note[];
  activeNoteId: string | null;
  activeFolder: string | null;
  searchQuery: string;
  isMobile: boolean;
  onSelectFolder: (folderPath: string | null) => void;
  onSelectNote: (noteId: string) => void;
  onDeleteFolder: (folderPath: string) => void;
  onDeleteNote: (noteId: string) => void;
}

export const VaultTreeExplorer: React.FC<VaultTreeExplorerProps> = ({
  folders,
  notes,
  activeNoteId,
  activeFolder,
  searchQuery,
  isMobile,
  onSelectFolder,
  onSelectNote,
  onDeleteFolder,
  onDeleteNote,
}) => {
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(() => new Set());

  const tree = useMemo(
    () => buildVaultTree(folders, notes, searchQuery),
    [folders, notes, searchQuery]
  );

  // Auto-expand ancestor folders of the active note when switched via Quick Switcher or Wiki-links
  useEffect(() => {
    if (!activeNoteId) return;
    const active = notes.find((n) => n.id === activeNoteId);
    if (!active) return;
    const cleanPath = (active.path || '').replace(/\\/g, '/').replace(/^\/+/, '');
    const parts = cleanPath.split('/').filter(Boolean);
    if (parts.length <= 1) return;

    setExpandedPaths((prev) => {
      const next = new Set(prev);
      let acc = '';
      let changed = false;
      for (let i = 0; i < parts.length - 1; i++) {
        acc = acc ? `${acc}/${parts[i]}` : parts[i];
        if (!next.has(acc)) {
          next.add(acc);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [activeNoteId, notes]);

  const isSearching = searchQuery.trim().length > 0;

  const toggleFolderExpanded = (path: string) => {
    onSelectFolder(path);
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const allFolderPaths = useMemo(() => {
    const paths: string[] = [];
    const walk = (list: VaultFolderNode[]) => {
      for (const f of list) {
        paths.push(f.path);
        walk(f.children);
      }
    };
    walk(tree.folders);
    return paths;
  }, [tree.folders]);

  const areAllExpanded =
    allFolderPaths.length > 0 && allFolderPaths.every((p) => expandedPaths.has(p));

  const toggleExpandAll = () => {
    if (areAllExpanded) {
      setExpandedPaths(new Set());
    } else {
      setExpandedPaths(new Set(allFolderPaths));
    }
  };

  const rowHeight = isMobile ? '40px' : '28px';

  const renderNoteRow = (note: Note) => {
    const isSelected = activeNoteId === note.id;
    const isHtml = note.fileType === 'html' || isHtmlNotePath(note.path);

    return (
      <div
        key={note.id}
        data-testid="vault-note-row"
        className={`notes-tree-row ${isSelected ? 'is-selected' : ''}`}
        onClick={() => onSelectNote(note.id)}
        title={note.path}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '6px',
          minHeight: rowHeight,
          padding: isMobile ? '4px 10px' : '2px 8px',
          borderRadius: 'var(--shape-radius-sm, 6px)',
          cursor: 'pointer',
          background: isSelected ? 'var(--surface-2, var(--glass-hover))' : 'transparent',
          color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)',
          fontWeight: isSelected ? 600 : 400,
          fontSize: isMobile ? '0.88rem' : '0.82rem',
          minWidth: 0,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            minWidth: 0,
            flex: 1,
          }}
        >
          {note.isPinned ? (
            <Pin size={12} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} />
          ) : (
            <FileText size={12} style={{ opacity: 0.65, flexShrink: 0 }} />
          )}
          <span
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              color: isSelected ? 'var(--text-primary)' : 'inherit',
            }}
          >
            {note.title || 'Untitled'}
          </span>
          {isHtml && (
            <span
              style={{
                fontSize: '0.62rem',
                fontWeight: 600,
                padding: '0 4px',
                borderRadius: '3px',
                background: 'var(--surface-3, var(--glass-hover))',
                color: 'var(--accent-primary)',
                flexShrink: 0,
              }}
            >
              HTML
            </span>
          )}
          {note.isFavorite && (
            <Star size={11} style={{ color: 'var(--warning)', fill: 'var(--warning)', flexShrink: 0 }} />
          )}
        </div>

        <button
          type="button"
          className="notes-tree-action"
          onClick={(e) => {
            e.stopPropagation();
            onDeleteNote(note.id);
          }}
          title="Move to trash"
          aria-label={`Delete note ${note.title}`}
          style={{
            background: 'transparent',
            border: 'none',
            color: 'var(--text-secondary)',
            cursor: 'pointer',
            padding: '2px',
            flexShrink: 0,
            display: 'inline-flex',
            alignItems: 'center',
          }}
        >
          <Trash2 size={12} />
        </button>
      </div>
    );
  };

  const renderFolderNode = (node: VaultFolderNode, depth: number) => {
    const isExpanded = isSearching
      ? tree.autoExpandedPaths.has(node.path)
      : expandedPaths.has(node.path);
    const isSelectedFolder = activeFolder === node.path;

    return (
      <div key={node.path} style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
        <div
          className="notes-tree-row"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '4px',
            minHeight: rowHeight,
            padding: isMobile ? '4px 6px' : '2px 4px',
            borderRadius: 'var(--shape-radius-sm, 6px)',
            background: isSelectedFolder ? 'var(--surface-2, var(--glass-hover))' : 'transparent',
            minWidth: 0,
          }}
        >
          <button
            type="button"
            onClick={() => toggleFolderExpanded(node.path)}
            aria-expanded={isExpanded}
            title={node.path}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              flex: 1,
              minWidth: 0,
              background: 'transparent',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
              textAlign: 'left',
              color: isSelectedFolder ? 'var(--accent-primary)' : 'var(--text-primary)',
              fontSize: isMobile ? '0.88rem' : '0.82rem',
              fontWeight: 500,
            }}
          >
            {isExpanded ? (
              <ChevronDown size={13} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
            ) : (
              <ChevronRight size={13} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
            )}
            <span
              style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {node.name}
            </span>
          </button>

          <button
            type="button"
            className="notes-tree-action"
            onClick={(e) => {
              e.stopPropagation();
              onDeleteFolder(node.id);
            }}
            title={`Delete ${node.name}`}
            aria-label={`Delete folder ${node.name}`}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-secondary)',
              cursor: 'pointer',
              padding: '2px',
              flexShrink: 0,
              display: 'inline-flex',
              alignItems: 'center',
            }}
          >
            <Trash2 size={11} />
          </button>
        </div>

        {isExpanded && (node.children.length > 0 || node.notes.length > 0) && (
          <div
            data-tree-depth={depth + 1}
            style={{
              marginLeft: '10px',
              paddingLeft: '8px',
              borderLeft: '1px solid var(--border-color, rgba(148, 163, 184, 0.2))',
              display: 'flex',
              flexDirection: 'column',
              gap: '1px',
            }}
          >
            {node.children.map((child) => renderFolderNode(child, depth + 1))}
            {node.notes.map((n) => renderNoteRow(n))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', overflowY: 'auto', flex: 1, minWidth: 0 }}>
      {(allFolderPaths.length > 0 || activeFolder !== null) && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '6px',
            paddingBottom: '4px',
            borderBottom: '1px solid var(--border-color, var(--glass-border))',
          }}
        >
          <button
            type="button"
            onClick={() => onSelectFolder(null)}
            style={{
              background: 'transparent',
              border: 'none',
              padding: '2px 4px',
              cursor: 'pointer',
              fontSize: '0.73rem',
              fontWeight: activeFolder === null ? 600 : 400,
              color: activeFolder === null ? 'var(--accent-primary)' : 'var(--text-secondary)',
            }}
          >
            All Notes
          </button>

          {allFolderPaths.length > 0 && !isSearching && (
            <button
              type="button"
              onClick={toggleExpandAll}
              title={areAllExpanded ? 'Collapse all folders' : 'Expand all folders'}
              aria-label={areAllExpanded ? 'Collapse all folders' : 'Expand all folders'}
              style={{
                background: 'transparent',
                border: 'none',
                padding: '2px 4px',
                cursor: 'pointer',
                color: 'var(--text-secondary)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                fontSize: '0.72rem',
              }}
            >
              {areAllExpanded ? <ChevronsDownUp size={13} /> : <ChevronsUpDown size={13} />}
              <span>{areAllExpanded ? 'Collapse' : 'Expand'}</span>
            </button>
          )}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
        {tree.folders.map((folder) => renderFolderNode(folder, 0))}
        {tree.rootNotes.map((note) => renderNoteRow(note))}
      </div>

      {tree.folders.length === 0 && tree.rootNotes.length === 0 && (
        <div style={{ padding: '16px 8px', textAlign: 'center', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
          {isSearching ? 'No matching notes in vault.' : 'No notes yet.'}
        </div>
      )}
    </div>
  );
};
