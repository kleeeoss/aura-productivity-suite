import { useState } from 'react';
import { useAppStore, type Tab } from '../store/useAppStore';
import {
  Home,
  Focus,
  CheckSquare,
  FileText,
  Activity,
  BookOpen,
  BarChart2,
  Settings as SettingsIcon,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  FolderKanban,
} from 'lucide-react';
import { SyncStatusBadge } from './SyncStatusBadge';

const navItems: { id: Tab; label: string; icon: typeof Home }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: Home },
  { id: 'focus', label: 'Focus', icon: Focus },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'notes', label: 'Notes', icon: FileText },
  { id: 'habits', label: 'Habits', icon: Activity },
  { id: 'journal', label: 'Journal', icon: BookOpen },
  { id: 'statistics', label: 'Statistics', icon: BarChart2 },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];

export const Sidebar = () => {
  const { activeTab, setActiveTab, avatar, userName } = useAppStore();
  const [collapsed, setCollapsed] = useState(false);

  const openCommandPalette = () => {
    window.dispatchEvent(new CustomEvent('aura:open-command-palette'));
  };

  return (
    <aside
      className="sidebar"
      data-collapsed={collapsed ? 'true' : 'false'}
      aria-label="Primary Workspace Navigation"
    >
      <div
        className="sidebar-header"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: collapsed ? 'center' : 'space-between',
          gap: '8px',
          padding: collapsed ? '2px 0' : '4px 4px',
        }}
      >
        {!collapsed && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            <span
              style={{
                width: '24px',
                height: '24px',
                borderRadius: '6px',
                background: 'var(--accent-primary)',
                color: 'var(--text-on-accent, #ffffff)',
                fontSize: '0.75rem',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
              aria-hidden="true"
            >
              A
            </span>
            <span
              style={{
                fontWeight: 600,
                fontSize: '0.92rem',
                letterSpacing: '0.06em',
                fontFamily: 'var(--font-display, var(--font-family))',
                color: 'var(--text-primary)',
              }}
            >
              AURA
            </span>
          </div>
        )}
        <button
          type="button"
          className="aura-nav-item"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          onClick={() => setCollapsed((prev) => !prev)}
          style={{
            width: '32px',
            minHeight: '32px',
            padding: '0',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {collapsed ? <PanelLeftOpen size={16} strokeWidth={1.75} /> : <PanelLeftClose size={16} strokeWidth={1.75} />}
        </button>
      </div>

      <button
        type="button"
        className="aura-nav-item"
        aria-label="Search commands and notes"
        title="Search commands and notes (Ctrl+K)"
        onClick={openCommandPalette}
        style={{
          border: '1px solid var(--border-color, var(--glass-border))',
          background: 'var(--surface-0, rgba(0, 0, 0, 0.14))',
          justifyContent: collapsed ? 'center' : 'space-between',
          padding: collapsed ? '8px' : '7px 10px',
          marginBottom: '4px',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
          <Search size={15} strokeWidth={1.75} aria-hidden="true" />
          {!collapsed && <span style={{ fontSize: '0.82rem' }}>Search...</span>}
        </span>
        {!collapsed && (
          <kbd
            style={{
              fontSize: '0.68rem',
              padding: '1px 5px',
              borderRadius: '4px',
              background: 'var(--surface-2, rgba(255,255,255,0.06))',
              border: '1px solid var(--border-color, var(--glass-border))',
              color: 'var(--text-secondary)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            Ctrl+K
          </kbd>
        )}
      </button>

      <nav style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px', overflowY: 'auto' }}>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`aura-nav-item ${isActive ? 'is-active' : ''}`}
              aria-current={isActive ? 'page' : undefined}
              title={collapsed ? item.label : undefined}
              onClick={() => setActiveTab(item.id)}
            >
              <Icon size={17} strokeWidth={1.75} style={{ flexShrink: 0 }} aria-hidden="true" />
              {!collapsed && <span>{item.label}</span>}
            </button>
          );
        })}
      </nav>

      <div
        className="sidebar-footer"
        style={{
          marginTop: 'auto',
          paddingTop: '10px',
          borderTop: '1px solid var(--border-color, var(--glass-border))',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          width: '100%',
          alignItems: collapsed ? 'center' : 'stretch',
        }}
      >
        <SyncStatusBadge
          compact
          iconOnly={collapsed}
          style={collapsed ? undefined : { width: '100%' }}
        />

        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          title={collapsed ? `${userName} — Profile & Settings` : 'Open Settings'}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: collapsed ? 'center' : 'flex-start',
            gap: '10px',
            padding: collapsed ? '4px' : '6px 8px',
            borderRadius: 'var(--shape-radius-sm, 7px)',
            border: 'none',
            background: 'transparent',
            color: 'var(--text-primary)',
            cursor: 'pointer',
            width: '100%',
            textAlign: 'left',
          }}
        >
          <div
            style={{
              width: '28px',
              height: '28px',
              borderRadius: '9999px',
              background: avatar ? `url(${avatar}) center/cover` : 'var(--surface-3)',
              border: '1px solid var(--border-color, var(--glass-border))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 600,
              color: 'var(--text-primary)',
              fontSize: '0.78rem',
              flexShrink: 0,
            }}
          >
            {!avatar && userName.charAt(0).toUpperCase()}
          </div>
          {!collapsed && (
            <div style={{ overflow: 'hidden', minWidth: 0 }}>
              <div
                style={{
                  fontWeight: 500,
                  fontSize: '0.84rem',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {userName}
              </div>
            </div>
          )}
        </button>
      </div>
    </aside>
  );
};
