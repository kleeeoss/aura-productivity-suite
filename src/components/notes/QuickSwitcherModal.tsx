import React, { useEffect, useMemo, useState } from 'react';
import { FileText, Plus, Columns, Search, X } from 'lucide-react';
import type { Note } from '../../store/useNoteStore';
import { fuzzyScoreNote } from '../../utils/noteDocumentUtils';

interface QuickSwitcherModalProps {
  isOpen: boolean;
  notes: Note[];
  onOpenNote: (noteId: string) => void;
  onOpenSplit?: (noteId: string) => void;
  onCreateNote: (title: string) => void;
  onClose: () => void;
}

export const QuickSwitcherModal: React.FC<QuickSwitcherModalProps> = ({
  isOpen,
  notes,
  onOpenNote,
  onOpenSplit,
  onCreateNote,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
    }
  }, [isOpen]);

  const rankedNotes = useMemo(() => {
    const clean = query.trim();
    if (!clean) {
      return [...notes]
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
        .slice(0, 14)
        .map((note) => ({ note, matchedField: 'title' as const, score: 1 }));
    }

    return notes
      .map((note) => {
        const res = fuzzyScoreNote(note, clean);
        return { note, ...res };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 14);
  }, [notes, query]);

  const exactMatchExists = useMemo(() => {
    const clean = query.trim().toLowerCase();
    if (!clean) return true;
    return notes.some((n) => n.title.trim().toLowerCase() === clean);
  }, [notes, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!isOpen) return null;

  const trimmed = query.trim();

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        rankedNotes.length > 0 ? Math.min(rankedNotes.length - 1, prev + 1) : 0
      );
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.max(0, prev - 1));
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const picked = rankedNotes[selectedIndex]?.note;
      if (picked) {
        if (e.shiftKey && onOpenSplit) {
          onOpenSplit(picked.id);
        } else {
          onOpenNote(picked.id);
        }
        onClose();
      } else if (trimmed) {
        onCreateNote(trimmed);
        onClose();
      }
    }
  };

  return (
    <div
      className="command-palette-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Switcher"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0, 0, 0, 0.55)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        paddingTop: '11vh',
        zIndex: 1300,
      }}
      onClick={onClose}
    >
      <div
        className="glass-panel"
        style={{
          width: 'min(560px, 92vw)',
          maxHeight: '72vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          background: 'var(--surface-1, var(--glass-bg))',
          border: '1px solid var(--border-color, var(--glass-border))',
          boxShadow: '0 22px 54px rgba(0, 0, 0, 0.45)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: '12px 14px',
            borderBottom: '1px solid var(--border-color, var(--glass-border))',
          }}
        >
          <Search size={16} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
          <input
            type="text"
            autoFocus
            className="glass-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Jump to note by title, alias, heading, or path..."
            style={{
              flex: 1,
              border: 'none',
              background: 'transparent',
              padding: '4px 0',
              fontSize: '0.94rem',
            }}
          />
          <button
            type="button"
            className="glass-button"
            onClick={onClose}
            aria-label="Close Quick Switcher"
            style={{ padding: '4px', minBlockSize: '28px', border: 'none', background: 'transparent' }}
          >
            <X size={15} />
          </button>
        </div>

        <div style={{ overflowY: 'auto', padding: '8px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {rankedNotes.map(({ note, matchedField }, idx) => {
            const isSelected = idx === selectedIndex;
            return (
              <div
                key={note.id}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => {
                  onOpenNote(note.id);
                  onClose();
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  padding: '9px 12px',
                  borderRadius: 'var(--shape-radius-sm, 8px)',
                  background: isSelected ? 'var(--surface-2, var(--glass-hover))' : 'transparent',
                  borderLeft: isSelected ? '2px solid var(--accent-primary)' : '2px solid transparent',
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0, flex: 1 }}>
                  <FileText size={15} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: '0.88rem',
                        color: 'var(--text-primary)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {note.title || 'Untitled'}
                    </div>
                    <div
                      style={{
                        fontSize: '0.73rem',
                        color: 'var(--text-secondary)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {note.path}
                      {matchedField && matchedField !== 'title' ? ` • matched ${matchedField}` : ''}
                    </div>
                  </div>
                </div>

                {onOpenSplit && (
                  <button
                    type="button"
                    className="glass-button"
                    title="Open in Split Pane (Shift+Enter)"
                    aria-label={`Open ${note.title} in split pane`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenSplit(note.id);
                      onClose();
                    }}
                    style={{
                      padding: '4px 8px',
                      minBlockSize: '28px',
                      fontSize: '0.72rem',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    <Columns size={12} />
                    <span>Split</span>
                  </button>
                )}
              </div>
            );
          })}

          {trimmed && !exactMatchExists && (
            <button
              type="button"
              className="glass-button primary"
              aria-label={`Create note "${trimmed}"`}
              onClick={() => {
                onCreateNote(trimmed);
                onClose();
              }}
              style={{
                marginTop: '4px',
                width: '100%',
                justifyContent: 'flex-start',
                gap: '8px',
                padding: '9px 12px',
              }}
            >
              <Plus size={15} />
              <span>Create note &ldquo;{trimmed}&rdquo;</span>
            </button>
          )}

          {rankedNotes.length === 0 && !trimmed && (
            <div style={{ padding: '20px', textAlign: 'center', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              No notes in vault yet. Type a name to create one.
            </div>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '7px 14px',
            borderTop: '1px solid var(--border-color, var(--glass-border))',
            background: 'var(--surface-2, transparent)',
            fontSize: '0.72rem',
            color: 'var(--text-secondary)',
          }}
        >
          <span>Enter: Open • Shift+Enter: Open Split • Esc: Close</span>
          <span className="tabular-nums">{rankedNotes.length} shown</span>
        </div>
      </div>
    </div>
  );
};
