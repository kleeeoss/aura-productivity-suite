import React, { useEffect, useState, useCallback } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Minus, Square, Copy, X } from 'lucide-react';
import { useAppStore, type Tab } from '../store/useAppStore';

const TAB_TITLES: Record<Tab, string> = {
  dashboard: 'Dashboard',
  tasks: 'Tasks',
  projects: 'Projects',
  focus: 'Focus',
  habits: 'Habits',
  notes: 'Notes',
  journal: 'Journal',
  statistics: 'Statistics',
  settings: 'Settings',
};

const isTauriDesktop = (): boolean => {
  if (typeof window === 'undefined') return false;
  const hasTauri = '__TAURI_INTERNALS__' in window;
  if (!hasTauri) return false;
  const isAndroid = /Android/i.test(navigator.userAgent);
  return !isAndroid;
};

export const Titlebar: React.FC = () => {
  const activeTab = useAppStore((s) => s.activeTab);
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    if (!isTauriDesktop()) return;
    let active = true;
    let unlisten: (() => void) | undefined;

    const appWindow = getCurrentWindow();

    const syncMaximized = async () => {
      try {
        const maximized = await appWindow.isMaximized();
        if (active) setIsMaximized(maximized);
      } catch {
        // Ignore in restricted runtimes
      }
    };

    void syncMaximized();

    appWindow
      .onResized(() => {
        void syncMaximized();
      })
      .then((fn) => {
        if (active) {
          unlisten = fn;
        } else {
          fn();
        }
      })
      .catch(() => {
        // Ignore if window listener unavailable
      });

    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, []);

  const handleDragStart = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (e.buttons !== 1 || e.detail > 1) return;
    if (!isTauriDesktop()) return;
    void getCurrentWindow().startDragging().catch(() => {});
  }, []);

  const handleToggleMaximize = useCallback(async () => {
    if (!isTauriDesktop()) return;
    try {
      const appWindow = getCurrentWindow();
      await appWindow.toggleMaximize();
      const maximized = await appWindow.isMaximized();
      setIsMaximized(maximized);
    } catch {
      // Ignore if window toggle unsupported
    }
  }, []);

  const handleMinimize = useCallback(() => {
    if (!isTauriDesktop()) return;
    void getCurrentWindow().minimize().catch(() => {});
  }, []);

  const handleClose = useCallback(() => {
    if (!isTauriDesktop()) return;
    void getCurrentWindow().close().catch(() => {});
  }, []);

  const pageLabel = TAB_TITLES[activeTab] || 'Workspace';

  return (
    <header
      className="aura-titlebar"
      data-testid="desktop-titlebar"
      style={{ userSelect: 'none' }}
    >
      <div
        className="aura-titlebar-drag"
        data-tauri-drag-region
        onMouseDown={handleDragStart}
        onDoubleClick={handleToggleMaximize}
      >
        <div className="aura-titlebar-brand">
          <span className="aura-titlebar-dot" aria-hidden="true" />
          <span className="aura-titlebar-app">AURA</span>
          <span className="aura-titlebar-sep" aria-hidden="true">/</span>
          <span className="aura-titlebar-view">{pageLabel}</span>
        </div>
      </div>

      <div className="aura-titlebar-controls" role="group" aria-label="Window controls">
        <button
          type="button"
          className="aura-titlebar-btn"
          aria-label="Minimize window"
          onClick={handleMinimize}
        >
          <Minus size={14} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="aura-titlebar-btn"
          aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
          onClick={handleToggleMaximize}
        >
          {isMaximized ? (
            <Copy size={12} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Square size={12} strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          className="aura-titlebar-btn is-close"
          aria-label="Close window"
          onClick={handleClose}
        >
          <X size={14} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
};
