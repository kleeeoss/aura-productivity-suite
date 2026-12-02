import React, { useMemo } from 'react';
import { filterSlashCommands, type SlashCommandItem } from '../../utils/noteDocumentUtils';

interface SlashCommandMenuProps {
  isOpen: boolean;
  query: string;
  coords: { top: number; left: number } | null;
  selectedIndex?: number;
  onSelect: (item: SlashCommandItem) => void;
  onClose: () => void;
}

export const SlashCommandMenu: React.FC<SlashCommandMenuProps> = ({
  isOpen,
  query,
  coords,
  selectedIndex = 0,
  onSelect,
  onClose,
}) => {
  const items = useMemo(() => filterSlashCommands(query), [query]);

  if (!isOpen || !coords || items.length === 0) return null;

  return (
    <div
      role="listbox"
      aria-label="Slash Commands"
      className="glass-panel"
      style={{
        position: 'fixed',
        top: Math.min(coords.top + 22, typeof window !== 'undefined' ? window.innerHeight - 260 : coords.top + 22),
        left: Math.min(coords.left, typeof window !== 'undefined' ? window.innerWidth - 260 : coords.left),
        width: '248px',
        maxHeight: '240px',
        overflowY: 'auto',
        padding: '6px',
        zIndex: 1250,
        background: 'var(--surface-1, var(--glass-bg))',
        border: '1px solid var(--border-color, var(--glass-border))',
        boxShadow: '0 14px 36px rgba(0, 0, 0, 0.35)',
        display: 'flex',
        flexDirection: 'column',
        gap: '3px',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '2px 6px 4px',
          fontSize: '0.68rem',
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          color: 'var(--text-secondary)',
        }}
      >
        <span>Insert Block</span>
        <button
          type="button"
          onClick={onClose}
          style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: '0.72rem' }}
        >
          Esc
        </button>
      </div>

      {items.map((item, idx) => {
        const isSelected = idx === selectedIndex % items.length;
        return (
          <button
            key={item.id}
            type="button"
            role="option"
            aria-selected={isSelected}
            onMouseDown={(e) => {
              e.preventDefault();
              onSelect(item);
            }}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: '2px',
              padding: '6px 8px',
              border: 'none',
              borderRadius: 'var(--shape-radius-sm, 6px)',
              background: isSelected ? 'var(--surface-2, var(--glass-hover))' : 'transparent',
              color: 'var(--text-primary)',
              textAlign: 'left',
              cursor: 'pointer',
              width: '100%',
            }}
          >
            <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>{item.label}</span>
            <span style={{ fontSize: '0.71rem', color: 'var(--text-secondary)' }}>{item.description}</span>
          </button>
        );
      })}
    </div>
  );
};
