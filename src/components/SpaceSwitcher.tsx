import React, { useEffect, useState } from 'react';
import { useSettingsStore, type FocusSpace } from '../store/useSettingsStore';
import { Code2, GraduationCap, PenTool, Sparkles } from 'lucide-react';

const getSpaceIcon = (icon: FocusSpace['icon'], size = 14) => {
  switch (icon) {
    case 'code': return <Code2 size={size} />;
    case 'study': return <GraduationCap size={size} />;
    case 'write': return <PenTool size={size} />;
    default: return <Sparkles size={size} />;
  }
};

export const SpaceSwitcher: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { focusSpaces, activeSpaceId, setActiveSpace } = useSettingsStore();
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 768 : false
  );

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: '4px',
        background: 'var(--surface-2, var(--glass-bg))',
        borderRadius: 'var(--shape-radius, 10px)',
        border: '1px solid var(--border-color, var(--glass-border))',
        overflowX: 'auto',
        maxWidth: '100%',
      }}
    >
      {focusSpaces.map((space, index) => {
        const isActive = space.id === activeSpaceId;
        const shortcutNumber = index < 3 ? index + 1 : null;

        return (
          <button
            key={space.id}
            type="button"
            onClick={() => setActiveSpace(space.id)}
            title={`${space.name}: ${space.description}${shortcutNumber ? ` (Ctrl+${shortcutNumber})` : ''}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: compact ? '5px 10px' : '6px 12px',
              borderRadius: 'var(--shape-radius-sm, 7px)',
              border: 'none',
              cursor: 'pointer',
              background: isActive ? 'var(--accent-primary)' : 'transparent',
              color: isActive ? 'var(--text-on-accent, #ffffff)' : 'var(--text-secondary)',
              fontWeight: isActive ? 600 : 500,
              fontSize: compact ? '0.78rem' : '0.82rem',
              transition: 'background 140ms ease, color 140ms ease',
              whiteSpace: 'nowrap',
            }}
          >
            {getSpaceIcon(space.icon, compact ? 13 : 14)}
            <span>{space.name}</span>
            {shortcutNumber && !compact && !isMobile && (
              <kbd
                className="tabular-nums"
                style={{
                  fontSize: '0.68rem',
                  opacity: isActive ? 0.9 : 0.55,
                  padding: '1px 4px',
                  borderRadius: '4px',
                  background: 'rgba(0,0,0,0.22)',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                ^{shortcutNumber}
              </kbd>
            )}
          </button>
        );
      })}
    </div>
  );
};
