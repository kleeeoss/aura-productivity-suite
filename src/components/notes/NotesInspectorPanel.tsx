import React, { useMemo, useState } from 'react';
import { Link2, ListTree, SlidersHorizontal, Plus, Trash2, X } from 'lucide-react';
import type { Note } from '../../store/useNoteStore';
import { extractBacklinkContexts, extractHeadings } from '../../utils/noteDocumentUtils';

interface NotesInspectorPanelProps {
  note: Note;
  liveContent: string;
  allNotes: Note[];
  onJumpToLine: (line: number) => void;
  onOpenNote: (noteId: string) => void;
  onUpdateFrontmatter: (patch: Record<string, unknown>) => void;
  onClose?: () => void;
}

type InspectorTab = 'outline' | 'backlinks' | 'properties';

const SYSTEM_FRONTMATTER_KEYS = new Set(['id', 'title', 'tags', 'pinned', 'favorite', 'mindmapLayout']);

export const NotesInspectorPanel: React.FC<NotesInspectorPanelProps> = ({
  note,
  liveContent,
  allNotes,
  onJumpToLine,
  onOpenNote,
  onUpdateFrontmatter,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<InspectorTab>('outline');
  const [newPropKey, setNewPropKey] = useState('');
  const [newPropValue, setNewPropValue] = useState('');
  const [aliasInput, setAliasInput] = useState('');

  const headings = useMemo(() => extractHeadings(liveContent), [liveContent]);
  const backlinkMatches = useMemo(() => extractBacklinkContexts(allNotes, note), [allNotes, note]);

  const frontmatter = useMemo(() => note.frontmatter || {}, [note.frontmatter]);
  const aliases = useMemo(
    () => (Array.isArray(frontmatter.aliases) ? frontmatter.aliases.map(String) : []),
    [frontmatter.aliases]
  );

  const customProperties = useMemo(() => {
    return Object.entries(frontmatter).filter(
      ([key]) => !SYSTEM_FRONTMATTER_KEYS.has(key) && key !== 'aliases' && key !== 'created' && key !== 'updated'
    );
  }, [frontmatter]);

  const handleAddProperty = (e: React.FormEvent) => {
    e.preventDefault();
    const key = newPropKey.trim();
    if (!key) return;
    onUpdateFrontmatter({
      ...frontmatter,
      [key]: newPropValue.trim(),
    });
    setNewPropKey('');
    setNewPropValue('');
  };

  const handleUpdatePropertyValue = (key: string, value: string) => {
    onUpdateFrontmatter({
      ...frontmatter,
      [key]: value,
    });
  };

  const handleRemoveProperty = (key: string) => {
    onUpdateFrontmatter({
      ...frontmatter,
      [key]: undefined,
    });
  };

  const handleAddAlias = (e: React.FormEvent) => {
    e.preventDefault();
    const alias = aliasInput.trim();
    if (!alias || aliases.includes(alias)) return;
    onUpdateFrontmatter({
      ...frontmatter,
      aliases: [...aliases, alias],
    });
    setAliasInput('');
  };

  const handleRemoveAlias = (alias: string) => {
    onUpdateFrontmatter({
      ...frontmatter,
      aliases: aliases.filter((a) => a !== alias),
    });
  };

  return (
    <aside
      aria-label="Notes Inspector"
      style={{
        width: '290px',
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        padding: '12px',
        background: 'var(--surface-1, var(--glass-bg))',
        border: '1px solid var(--border-color, var(--glass-border))',
        borderRadius: 'var(--shape-radius, 10px)',
        height: '100%',
        overflow: 'hidden',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
        <div role="tablist" aria-label="Inspector sections" style={{ display: 'flex', gap: '4px', flex: 1 }}>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'outline'}
            className={`glass-button ${activeTab === 'outline' ? 'primary' : ''}`}
            onClick={() => setActiveTab('outline')}
            style={{ flex: 1, padding: '5px 6px', minBlockSize: '30px', fontSize: '0.75rem', gap: '4px' }}
          >
            <ListTree size={13} />
            <span>Outline</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'backlinks'}
            className={`glass-button ${activeTab === 'backlinks' ? 'primary' : ''}`}
            onClick={() => setActiveTab('backlinks')}
            style={{ flex: 1, padding: '5px 6px', minBlockSize: '30px', fontSize: '0.75rem', gap: '4px' }}
          >
            <Link2 size={13} />
            <span>Backlinks</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'properties'}
            className={`glass-button ${activeTab === 'properties' ? 'primary' : ''}`}
            onClick={() => setActiveTab('properties')}
            style={{ flex: 1, padding: '5px 6px', minBlockSize: '30px', fontSize: '0.75rem', gap: '4px' }}
          >
            <SlidersHorizontal size={13} />
            <span>Properties</span>
          </button>
        </div>

        {onClose && (
          <button
            type="button"
            className="glass-button"
            aria-label="Close Inspector"
            onClick={onClose}
            style={{ padding: '4px', minBlockSize: '28px', border: 'none', background: 'transparent' }}
          >
            <X size={14} />
          </button>
        )}
      </div>

      <div style={{ flex: 1, overflowY: 'auto', minHeight: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {activeTab === 'outline' && (
          <>
            {headings.length === 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', padding: '12px 4px' }}>
                Add Markdown headings (#, ##, ###) to populate document outline.
              </div>
            ) : (
              headings.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => onJumpToLine(h.line)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    padding: '6px 8px',
                    paddingLeft: `${8 + (h.level - 1) * 12}px`,
                    background: 'transparent',
                    border: 'none',
                    borderRadius: 'var(--shape-radius-sm, 6px)',
                    color: 'var(--text-primary)',
                    textAlign: 'left',
                    cursor: 'pointer',
                    fontSize: h.level === 1 ? '0.84rem' : '0.79rem',
                    fontWeight: h.level <= 2 ? 600 : 400,
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {h.text}
                  </span>
                  <span className="tabular-nums" style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                    L{h.line}
                  </span>
                </button>
              ))
            )}
          </>
        )}

        {activeTab === 'backlinks' && (
          <>
            {backlinkMatches.length === 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', padding: '12px 4px' }}>
                No incoming [[{note.title}]] links yet.
              </div>
            ) : (
              backlinkMatches.map((match) => (
                <div
                  key={match.noteId}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 'var(--shape-radius-sm, 8px)',
                    background: 'var(--surface-2, var(--glass-hover))',
                    border: '1px solid var(--border-color, var(--glass-border))',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onOpenNote(match.noteId)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      padding: 0,
                      textAlign: 'left',
                      fontWeight: 600,
                      fontSize: '0.84rem',
                      color: 'var(--accent-primary)',
                      cursor: 'pointer',
                    }}
                  >
                    {match.noteTitle}
                  </button>
                  {match.snippets.slice(0, 3).map((snippet, idx) => (
                    <div key={idx} style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                      <span className="tabular-nums" style={{ opacity: 0.7 }}>L{snippet.line}: </span>
                      {snippet.text}
                    </div>
                  ))}
                </div>
              ))
            )}
          </>
        )}

        {activeTab === 'properties' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                Aliases
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginBottom: '6px' }}>
                {aliases.map((alias) => (
                  <span
                    key={alias}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '2px 8px',
                      borderRadius: '999px',
                      background: 'var(--surface-2, var(--glass-hover))',
                      fontSize: '0.75rem',
                    }}
                  >
                    {alias}
                    <button
                      type="button"
                      aria-label={`Remove alias ${alias}`}
                      onClick={() => handleRemoveAlias(alias)}
                      style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0 }}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <form onSubmit={handleAddAlias} style={{ display: 'flex', gap: '6px' }}>
                <input
                  type="text"
                  className="glass-input"
                  value={aliasInput}
                  onChange={(e) => setAliasInput(e.target.value)}
                  placeholder="Add alias..."
                  style={{ flex: 1, minBlockSize: '30px', fontSize: '0.78rem', padding: '4px 8px' }}
                />
                <button type="submit" className="glass-button" style={{ minBlockSize: '30px', padding: '4px 8px', fontSize: '0.76rem' }}>
                  <Plus size={12} />
                </button>
              </form>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                YAML Properties
              </div>
              {customProperties.map(([key, val]) => (
                <div key={key} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span
                    style={{
                      fontSize: '0.75rem',
                      color: 'var(--text-secondary)',
                      width: '82px',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={key}
                  >
                    {key}
                  </span>
                  <input
                    type="text"
                    className="glass-input"
                    defaultValue={String(val ?? '')}
                    onBlur={(e) => {
                      if (e.target.value !== String(val ?? '')) {
                        handleUpdatePropertyValue(key, e.target.value);
                      }
                    }}
                    style={{ flex: 1, minBlockSize: '28px', fontSize: '0.76rem', padding: '3px 7px' }}
                  />
                  <button
                    type="button"
                    aria-label={`Remove property ${key}`}
                    onClick={() => handleRemoveProperty(key)}
                    style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '2px' }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}

              <form onSubmit={handleAddProperty} style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '4px' }}>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    type="text"
                    className="glass-input"
                    value={newPropKey}
                    onChange={(e) => setNewPropKey(e.target.value)}
                    placeholder="Property name"
                    style={{ flex: 1, minBlockSize: '30px', fontSize: '0.76rem', padding: '4px 8px' }}
                  />
                  <input
                    type="text"
                    className="glass-input"
                    value={newPropValue}
                    onChange={(e) => setNewPropValue(e.target.value)}
                    placeholder="Property value"
                    style={{ flex: 1, minBlockSize: '30px', fontSize: '0.76rem', padding: '4px 8px' }}
                  />
                </div>
                <button
                  type="submit"
                  className="glass-button primary"
                  aria-label="Add Property"
                  style={{ minBlockSize: '30px', fontSize: '0.76rem', justifyContent: 'center', gap: '5px' }}
                >
                  <Plus size={12} />
                  <span>Add Property</span>
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
