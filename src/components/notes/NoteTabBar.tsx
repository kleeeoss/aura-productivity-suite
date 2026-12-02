import React, { useState } from 'react';
import { Columns, FileText, Layers, PanelRight, Search, X } from 'lucide-react';
import type { Note } from '../../store/useNoteStore';

interface NoteTabBarProps {
  notes: Note[];
  openTabIds: string[];
  activeNoteId: string | null;
  dirtyNoteIds?: Set<string>;
  isMobile: boolean;
  isSplitPaneOpen: boolean;
  isInspectorOpen: boolean;
  onSelectTab: (noteId: string) => void;
  onCloseTab: (noteId: string) => void;
  onToggleSplit: () => void;
  onToggleInspector: () => void;
  onOpenQuickSwitcher?: () => void;
}

export const NoteTabBar: React.FC<NoteTabBarProps> = ({
  notes,
  openTabIds,
  activeNoteId,
  dirtyNoteIds,
  isMobile,
  isSplitPaneOpen,
  isInspectorOpen,
  onSelectTab,
  onCloseTab,
  onToggleSplit,
  onToggleInspector,
  onOpenQuickSwitcher,
}) => {
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);

  const openNotes = openTabIds
    .map((id) => notes.find((n) => n.id === id))
    .filter((n): n is Note => Boolean(n));

  if (isMobile) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
          <button
            type="button"
            className="glass-button"
            onClick={() => setIsMobileDrawerOpen((v) => !v)}
            style={{ minBlockSize: '36px', padding: '5px 10px', fontSize: '0.78rem', gap: '6px' }}
          >
            <Layers size={14} />
            <span>Open Tabs ({openNotes.length})</span>
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            {onOpenQuickSwitcher && (
              <button
                type="button"
                className="glass-button"
                onClick={onOpenQuickSwitcher}
                title="Quick Switcher"
                aria-label="Quick Switcher"
                style={{ minBlockSize: '36px', padding: '5px 9px' }}
              >
                <Search size={14} />
              </button>
            )}
            <button
              type="button"
              className={`glass-button ${isInspectorOpen ? 'primary' : ''}`}
              onClick={onToggleInspector}
              title="Notes Inspector"
              aria-label="Toggle Inspector"
              style={{ minBlockSize: '36px', padding: '5px 9px' }}
            >
              <PanelRight size={14} />
            </button>
          </div>
        </div>

        {isMobileDrawerOpen && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
              padding: '8px',
              background: 'var(--surface-2, var(--glass-bg))',
              border: '1px solid var(--border-color, var(--glass-border))',
              borderRadius: 'var(--shape-radius-sm, 8px)',
            }}
          >
            {openNotes.map((note) => {
              const isActive = note.id === activeNoteId;
              const isDirty = dirtyNoteIds?.has(note.id) ?? false;
              return (
                <div
                  key={note.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    padding: '6px 8px',
                    borderRadius: 'var(--shape-radius-sm, 6px)',
                    background: isActive ? 'var(--surface-3, var(--glass-hover))' : 'transparent',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTab(note.id);
                      setIsMobileDrawerOpen(false);
                    }}
                    style={{
                      flex: 1,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--text-primary)',
                      textAlign: 'left',
                      cursor: 'pointer',
                      fontSize: '0.84rem',
                      fontWeight: isActive ? 600 : 400,
                    }}
                  >
                    <FileText size={13} />
                    <span>{note.title || 'Untitled'}</span>
                    {isDirty && (
                      <span
                        data-testid={`dirty-dot-${note.id}`}
                        style={{
                          width: '6px',
                          height: '6px',
                          borderRadius: '50%',
                          background: 'var(--accent-primary)',
                        }}
                      />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label={`Close tab ${note.title}`}
                    onClick={() => onCloseTab(note.id)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--text-secondary)',
                      cursor: 'pointer',
                      padding: '4px',
                    }}
                  >
                    <X size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        borderBottom: '1px solid var(--border-color, var(--glass-border))',
        paddingBottom: '6px',
        minWidth: 0,
      }}
    >
      <div
        role="tablist"
        aria-label="Open notes tabs"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '4px',
          overflowX: 'auto',
          flex: 1,
          minWidth: 0,
        }}
      >
        {openNotes.map((note) => {
          const isActive = note.id === activeNoteId;
          const isDirty = dirtyNoteIds?.has(note.id) ?? false;
          return (
            <div
              key={note.id}
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectTab(note.id)}
              onMouseDown={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  onCloseTab(note.id);
                }
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '5px 9px',
                borderRadius: 'var(--shape-radius-sm, 7px)',
                background: isActive ? 'var(--surface-2, var(--glass-hover))' : 'transparent',
                border: isActive
                  ? '1px solid var(--border-color, var(--glass-border))'
                  : '1px solid transparent',
                borderBottom: isActive ? '2px solid var(--accent-primary)' : '1px solid transparent',
                cursor: 'pointer',
                maxWidth: '190px',
                flexShrink: 0,
                fontSize: '0.8rem',
                color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              <FileText size={12} style={{ flexShrink: 0 }} />
              <span
                style={{
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  fontWeight: isActive ? 600 : 500,
                }}
              >
                {note.title || 'Untitled'}
              </span>
              {isDirty && (
                <span
                  data-testid={`dirty-dot-${note.id}`}
                  title="Unsaved changes"
                  style={{
                    width: '6px',
                    height: '6px',
                    borderRadius: '50%',
                    background: 'var(--accent-primary)',
                    flexShrink: 0,
                  }}
                />
              )}
              <button
                type="button"
                aria-label={`Close tab ${note.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseTab(note.id);
                }}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  padding: '2px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  borderRadius: '4px',
                }}
              >
                <X size={12} />
              </button>
            </div>
          );
        })}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
        {onOpenQuickSwitcher && (
          <button
            type="button"
            className="glass-button"
            onClick={onOpenQuickSwitcher}
            title="Quick Switcher (Ctrl+O)"
            aria-label="Quick Switcher"
            style={{ padding: '4px 8px', minBlockSize: '28px', fontSize: '0.75rem', gap: '5px' }}
          >
            <Search size={13} />
            <span>Ctrl+O</span>
          </button>
        )}
        <button
          type="button"
          className={`glass-button ${isSplitPaneOpen ? 'primary' : ''}`}
          onClick={onToggleSplit}
          title={isSplitPaneOpen ? 'Close Secondary Split Pane' : 'Open Secondary Split Pane'}
          aria-label="Toggle Note Split Pane"
          style={{ padding: '4px 8px', minBlockSize: '28px', fontSize: '0.75rem', gap: '4px' }}
        >
          <Columns size={13} />
          <span>Split Pane</span>
        </button>
        <button
          type="button"
          className={`glass-button ${isInspectorOpen ? 'primary' : ''}`}
          onClick={onToggleInspector}
          title="Toggle Outline / Backlinks / Properties Inspector"
          aria-label="Toggle Inspector"
          style={{ padding: '4px 8px', minBlockSize: '28px', fontSize: '0.75rem', gap: '4px' }}
        >
          <PanelRight size={13} />
          <span>Inspector</span>
        </button>
      </div>
    </div>
  );
};
