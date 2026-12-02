import React, { useState } from 'react';
import { useAppStore, type Tab } from '../store/useAppStore';
import {
  Home,
  FileText,
  CheckSquare,
  Focus,
  Menu,
  X,
  BookOpen,
  Activity,
  BarChart2,
  Settings as SettingsIcon,
  Plus,
  PenTool,
  FolderKanban,
  Zap,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { SyncStatusBadge } from './SyncStatusBadge';

interface NavItem {
  id: Tab;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}

const primaryNavItems: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: Home },
  { id: 'notes', label: 'Notes', icon: FileText },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'focus', label: 'Focus', icon: Focus },
];

const secondaryNavItems: NavItem[] = [
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'journal', label: 'Journal', icon: BookOpen },
  { id: 'habits', label: 'Habits', icon: Activity },
  { id: 'statistics', label: 'Statistics', icon: BarChart2 },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];

export const MobileNavBar: React.FC = () => {
  const { activeTab, setActiveTab } = useAppStore();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);

  // Keyboard awareness via visualViewport
  React.useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;

    const handleResize = () => {
      const vv = window.visualViewport;
      if (!vv) return;
      // If viewport height dropped by more than 150px, keyboard is likely open
      const diff = window.innerHeight - vv.height;
      setIsKeyboardOpen(diff > 150);
    };

    window.visualViewport.addEventListener('resize', handleResize);
    return () => window.visualViewport?.removeEventListener('resize', handleResize);
  }, []);

  const handleSelectTab = (tab: Tab) => {
    setActiveTab(tab);
    setIsDrawerOpen(false);
  };

  const isSecondaryActive = secondaryNavItems.some((item) => item.id === activeTab);

  if (isKeyboardOpen) {
    return null; // Keep bottom nav out of the way when mobile keyboard is open
  }

  return (
    <>
      {/* Mobile Bottom Navigation Bar */}
      <nav
        className="mobile-nav-bar"
        aria-label="Mobile Navigation"
        style={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          height: 'calc(64px + env(safe-area-inset-bottom, 0px))',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          background: 'var(--surface-1, var(--glass-bg))',
          backdropFilter: 'blur(var(--surface-blur, 16px))',
          WebkitBackdropFilter: 'blur(var(--surface-blur, 16px))',
          borderTop: 'var(--border-width, 1px) var(--border-style, solid) var(--border-color, var(--glass-border))',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-around',
          paddingLeft: 'max(8px, env(safe-area-inset-left, 0px))',
          paddingRight: 'max(8px, env(safe-area-inset-right, 0px))',
          zIndex: 90,
          boxShadow: '0 -4px 16px rgba(0, 0, 0, 0.24)',
        }}
      >
        {primaryNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => handleSelectTab(item.id)}
              className={`mobile-nav-btn ${isActive ? 'active' : ''}`}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              style={{
                background: isActive ? 'var(--glass-hover)' : 'transparent',
                border: 'none',
                color: isActive ? 'var(--accent-primary, #6366f1)' : 'var(--text-secondary, #94a3b8)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: '48px',
                minHeight: '48px',
                padding: '6px 12px',
                cursor: 'pointer',
                borderRadius: '12px',
                gap: '3px',
                transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                position: 'relative',
              }}
            >
              <Icon size={20} />
              <span style={{ fontSize: '0.72rem', fontWeight: isActive ? 600 : 400 }}>{item.label}</span>
              {isActive && (
                <div
                  style={{
                    position: 'absolute',
                    top: '2px',
                    width: '16px',
                    height: '3px',
                    borderRadius: '2px',
                    background: 'var(--accent-primary, #6366f1)',
                  }}
                />
              )}
            </button>
          );
        })}

        {/* More / Secondary Menu Trigger */}
        <button
          onClick={() => setIsDrawerOpen(!isDrawerOpen)}
          className={`mobile-nav-btn ${isSecondaryActive ? 'active' : ''}`}
          aria-label="More navigation items"
          aria-expanded={isDrawerOpen}
          style={{
            background: isSecondaryActive ? 'rgba(99, 102, 241, 0.15)' : 'transparent',
            border: 'none',
            color: isSecondaryActive ? 'var(--accent-primary, #6366f1)' : 'var(--text-secondary, #94a3b8)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minWidth: '48px',
            minHeight: '48px',
            padding: '6px 12px',
            cursor: 'pointer',
            borderRadius: '12px',
            gap: '3px',
            transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
            position: 'relative',
          }}
        >
          {isDrawerOpen ? <X size={20} /> : <Menu size={20} />}
          <span style={{ fontSize: '0.72rem', fontWeight: isSecondaryActive ? 600 : 400 }}>More</span>
          {isSecondaryActive && (
            <div
              style={{
                position: 'absolute',
                top: '2px',
                width: '16px',
                height: '3px',
                borderRadius: '2px',
                background: 'var(--accent-primary, #6366f1)',
              }}
            />
          )}
        </button>
      </nav>

      {/* Quick Drawer / Bottom Sheet */}
      <AnimatePresence>
        {isDrawerOpen && (
          <>
            <motion.div
              key="backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsDrawerOpen(false)}
              style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(0, 0, 0, 0.65)',
                backdropFilter: 'blur(6px)',
                WebkitBackdropFilter: 'blur(6px)',
                zIndex: 91,
              }}
            />
            <motion.div
              key="drawer"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              style={{
                position: 'fixed',
                bottom: 'calc(64px + env(safe-area-inset-bottom, 0px))',
                left: 0,
                right: 0,
                maxHeight: '80vh',
                overflowY: 'auto',
                background: 'var(--glass-bg, rgba(25, 25, 38, 0.96))',
                backdropFilter: 'blur(var(--surface-blur, 24px))',
                WebkitBackdropFilter: 'blur(var(--surface-blur, 24px))',
                borderTop: 'var(--border-width, 1px) var(--border-style, solid) var(--glass-border, rgba(255, 255, 255, 0.15))',
                borderTopLeftRadius: '24px',
                borderTopRightRadius: '24px',
                padding: '16px 20px 24px 20px',
                zIndex: 92,
                boxShadow: '0 -10px 40px rgba(0, 0, 0, 0.45)',
              }}
            >
              <div
                style={{
                  width: '44px',
                  height: '4px',
                  background: 'var(--glass-border, rgba(255, 255, 255, 0.25))',
                  borderRadius: '2px',
                  margin: '0 auto 16px auto',
                }}
              />
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '16px',
                }}
              >
                <div>
                  <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0 }}>
                    Workspace Views
                  </h3>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    All features and navigation hub
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <SyncStatusBadge compact />
                  <button
                    onClick={() => setIsDrawerOpen(false)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--text-secondary)',
                      cursor: 'pointer',
                      minWidth: '48px',
                      minHeight: '48px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: '50%',
                    }}
                    aria-label="Close menu"
                  >
                    <X size={20} />
                  </button>
                </div>
              </div>

              {/* Android Categorized Hub */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {/* Create & Quick Actions */}
                <div>
                  <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' }}>
                    Quick Actions
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <button
                      onClick={() => handleSelectTab('tasks')}
                      className="glass-button"
                      style={{
                        minHeight: '48px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        padding: '10px 14px',
                        borderRadius: '12px',
                        fontSize: '0.88rem',
                        fontWeight: 500,
                      }}
                    >
                      <Plus size={18} color="var(--accent-primary)" />
                      <span>New Task</span>
                    </button>
                    <button
                      onClick={() => handleSelectTab('notes')}
                      className="glass-button"
                      style={{
                        minHeight: '48px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        padding: '10px 14px',
                        borderRadius: '12px',
                        fontSize: '0.88rem',
                        fontWeight: 500,
                      }}
                    >
                      <PenTool size={18} color="var(--accent-primary)" />
                      <span>New Note</span>
                    </button>
                    <button
                      onClick={() => {
                        setIsDrawerOpen(false);
                        window.dispatchEvent(new CustomEvent('aura:open-quick-capture'));
                      }}
                      className="glass-button primary"
                      style={{
                        gridColumn: '1 / -1',
                        minHeight: '48px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '10px',
                        padding: '10px 14px',
                        borderRadius: '12px',
                        fontSize: '0.88rem',
                        fontWeight: 600,
                      }}
                    >
                      <Zap size={18} />
                      <span>Quick Capture</span>
                    </button>
                  </div>
                </div>

                {/* Productivity & Views */}
                <div>
                  <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' }}>
                    Productivity & Settings
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    {secondaryNavItems.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          onClick={() => handleSelectTab(item.id)}
                          className={`glass-button ${isActive ? 'primary' : ''}`}
                          style={{
                            minHeight: '48px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'flex-start',
                            gap: '10px',
                            padding: '10px 14px',
                            borderRadius: '12px',
                            fontSize: '0.88rem',
                            fontWeight: 500,
                          }}
                        >
                          <Icon size={18} />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
};
