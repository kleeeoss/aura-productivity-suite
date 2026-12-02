import { useEffect, useState, type CSSProperties } from 'react';
import { Sidebar } from './components/Sidebar';
import { Titlebar } from './components/Titlebar';
import { CommandPalette } from './components/CommandPalette';
import { MiniPlayer } from './components/MiniPlayer';
import { QuickCaptureView } from './components/QuickCaptureView';
import { useAppStore } from './store/useAppStore';
import { useSettingsStore } from './store/useSettingsStore';
import { useTaskStore } from './store/useTaskStore';
import { useProjectStore } from './store/useProjectStore';
import { useTimer } from './hooks/useTimer';
import { AnimatePresence, motion } from 'framer-motion';
import { getThemeWorld, getThemeSurfaceTokens, computeAccessibleTextOnColor, THEME_MODE_TOKENS } from './utils/multiverseTheme';

import Dashboard from './views/Dashboard';
import Focus from './views/Focus';
import Tasks from './views/Tasks';
import Projects from './views/Projects';
import Notes from './views/Notes';
import Habits from './views/Habits';
import Journal from './views/Journal';
import Statistics from './views/Statistics';
import Settings from './views/Settings';

import { MobileNavBar } from './components/MobileNavBar';
import { useSyncStore } from './store/useSyncStore';
import { useNoteStore } from './store/useNoteStore';
import { bootstrapAppPersistence, usePersistenceBootState } from './storage/bootstrap';

function App() {
  const { isHydrated, error: bootError } = usePersistenceBootState();
  const { isFocusModeActive, activeTab } = useAppStore();
  const { theme, mode, font, accentColor, disableAnimations, reduceMotion, uiScale, focusSpaces, setActiveSpace, minimizeToTray, quickNoteShortcut } = useSettingsStore();
  const [isQuickCaptureModalOpen, setIsQuickCaptureModalOpen] = useState(false);

  const isQuickNoteWindow =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('window') === 'quick-note';
  
  // Mount global timer
  useTimer();

  // Initialize vault on startup so driver is ready for package import, then check sync/OAuth
  useEffect(() => {
    if (!isHydrated) return;
    let cancelled = false;
    useNoteStore
      .getState()
      .initVault()
      .finally(() => {
        if (cancelled) return;
        if (typeof window !== 'undefined' && window.location.search.includes('code=')) {
          useSyncStore
            .getState()
            .handleOAuthCallback(window.location.search)
            .then((success) => {
              if (success && window.history?.replaceState) {
                window.history.replaceState({}, document.title, window.location.pathname);
              }
            });
        } else {
          useSyncStore.getState().checkAuthAndStatus();
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isHydrated]);

  // Android back button navigation via popstate
  useEffect(() => {
    if (!isHydrated) return;
    const handlePopState = () => {
      const noteStore = useNoteStore.getState();
      if (noteStore.activeNoteId) {
        noteStore.setActiveNote(null);
        return;
      }
      const appStore = useAppStore.getState();
      if (appStore.activeTab !== 'dashboard') {
        appStore.setActiveTab('dashboard');
        return;
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [isHydrated]);

  // Global shortcuts for Focus Spaces (Ctrl+1, Ctrl+2, Ctrl+3)
  useEffect(() => {
    if (!isHydrated) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        if (e.key === '1' && focusSpaces[0]) {
          e.preventDefault();
          setActiveSpace(focusSpaces[0].id);
        } else if (e.key === '2' && focusSpaces[1]) {
          e.preventDefault();
          setActiveSpace(focusSpaces[1].id);
        } else if (e.key === '3' && focusSpaces[2]) {
          e.preventDefault();
          setActiveSpace(focusSpaces[2].id);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isHydrated, focusSpaces, setActiveSpace]);

  useEffect(() => {
    if (!isHydrated) return;
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('data-mode', mode);
    if (font === 'theme') {
      document.documentElement.removeAttribute('data-font');
    } else {
      document.documentElement.setAttribute('data-font', font);
    }

    const activeWorld = getThemeWorld(theme);
    const resolvedMode: 'light' | 'dark' = mode === 'light' ? 'light' : 'dark';
    const modeTokens = getThemeSurfaceTokens(theme, resolvedMode);
    const lightDefaultAccent = THEME_MODE_TOKENS[activeWorld.id].light.accentPrimary.toLowerCase();
    const darkDefaultAccent = THEME_MODE_TOKENS[activeWorld.id].dark.accentPrimary.toLowerCase();
    const legacyDefaultAccent = activeWorld.palette.accentPrimary.toLowerCase();
    const normalizedAccent = accentColor?.toLowerCase();
    const isUsingThemeDefault =
      !normalizedAccent ||
      normalizedAccent === lightDefaultAccent ||
      normalizedAccent === darkDefaultAccent ||
      normalizedAccent === legacyDefaultAccent;

    const activeAccent = isUsingThemeDefault ? modeTokens.accentPrimary : accentColor;
    const textOnAccent = isUsingThemeDefault
      ? modeTokens.textOnAccent
      : computeAccessibleTextOnColor(activeAccent);

    document.documentElement.style.setProperty('--accent-primary', activeAccent);
    document.documentElement.style.setProperty('--accent-gradient', activeAccent);
    document.documentElement.style.setProperty('--text-on-accent', textOnAccent);

    // Clear any legacy root element scaling
    const rootElement = document.getElementById('root');
    if (rootElement) {
      rootElement.style.transform = '';
      rootElement.style.transformOrigin = '';
      rootElement.style.width = '';
      rootElement.style.height = '';
      rootElement.style.position = '';
      rootElement.style.overflow = '';
    }
    // Accessibility: Animations & Motion
    if (disableAnimations) {
      document.documentElement.classList.add('disable-animations');
    } else {
      document.documentElement.classList.remove('disable-animations');
    }
    
    if (reduceMotion) {
      document.documentElement.classList.add('reduce-motion');
    } else {
      document.documentElement.classList.remove('reduce-motion');
    }

    // Sync theme/mode/accent changes from main window to pre-warmed quick-note window
    if (
      isHydrated &&
      !isQuickNoteWindow &&
      typeof window !== 'undefined' &&
      '__TAURI_INTERNALS__' in window
    ) {
      void import('@tauri-apps/api/event')
        .then(({ emit }) => emit('aura:settings-changed', { theme, mode, accentColor }))
        .catch(() => {});
    }
  }, [isHydrated, isQuickNoteWindow, theme, mode, font, accentColor, disableAnimations, reduceMotion, uiScale]);

  // Listen for Quick Capture updates & open modal requests
  useEffect(() => {
    if (!isHydrated || isQuickNoteWindow) return;
    const handleOpenCapture = () => setIsQuickCaptureModalOpen(true);
    const handleCaptureUpdated = () => {
      void Promise.all([
        useTaskStore.persist.rehydrate(),
        useProjectStore.persist.rehydrate(),
      ]);
      void useNoteStore.getState().scanVaultFiles();
    };

    window.addEventListener('aura:open-quick-capture', handleOpenCapture);
    window.addEventListener('aura:quick-capture-updated', handleCaptureUpdated);

    let unlistenTauri: (() => void) | undefined;
    if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
      void import('@tauri-apps/api/event')
        .then(({ listen }) => listen('aura:quick-capture-updated', handleCaptureUpdated))
        .then((fn) => {
          unlistenTauri = fn;
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('aura:open-quick-capture', handleOpenCapture);
      window.removeEventListener('aura:quick-capture-updated', handleCaptureUpdated);
      unlistenTauri?.();
    };
  }, [isHydrated, isQuickNoteWindow]);

  // Sync desktop tray & global shortcut config to Rust backend on startup / change
  useEffect(() => {
    if (!isHydrated || isQuickNoteWindow) return;
    if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return;
    const isAndroid = /Android/i.test(navigator.userAgent);
    if (isAndroid) return;

    void import('@tauri-apps/api/core')
      .then(async ({ invoke }) => {
        await invoke('set_minimize_to_tray', { enabled: minimizeToTray }).catch(() => {});
        if (quickNoteShortcut) {
          await invoke('update_quick_note_shortcut', { shortcut: quickNoteShortcut }).catch(() => {});
        }
      })
      .catch(() => {});
  }, [isHydrated, isQuickNoteWindow, minimizeToTray, quickNoteShortcut]);

  if (bootError) {
    return (
      <div
        data-testid="boot-error"
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '12px',
          padding: '24px',
          textAlign: 'center',
        }}
      >
        <h2>Failed to load AURA storage</h2>
        <p style={{ maxWidth: '480px', opacity: 0.8 }}>{bootError}</p>
        <button
          type="button"
          className="glass-button primary"
          onClick={() => {
            void bootstrapAppPersistence({ force: true }).catch((err) => {
              console.error('[AURA] Persistence retry failed:', err);
            });
          }}
        >
          Retry
        </button>
      </div>
    );
  }

  if (!isHydrated) {
    return (
      <div
        data-testid="boot-splash"
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <span>Loading AURA...</span>
      </div>
    );
  }

  if (isQuickNoteWindow) {
    return <QuickCaptureView isStandaloneWindow />;
  }

  const renderTab = () => {
    switch (activeTab) {
      case 'dashboard': return <Dashboard />;
      case 'focus': return <Focus />;
      case 'tasks': return <Tasks />;
      case 'projects': return <Projects />;
      case 'notes': return <Notes />;
      case 'habits': return <Habits />;
      case 'journal': return <Journal />;
      case 'statistics': return <Statistics />;
      case 'settings': return <Settings />;
      default: return <Dashboard />;
    }
  };

  const activeWorld = getThemeWorld(theme);
  const safeScalePct = Math.min(150, Math.max(80, Number(uiScale) || 100));
  const scale = safeScalePct / 100;

  return (
    <div
      className="aura-app-frame"
      style={{ '--aura-ui-scale': String(scale) } as CSSProperties}
    >
      <Titlebar />
      <div className="aura-workspace-viewport">
        <div
          className={`aura-scaled-workspace ${isFocusModeActive ? 'focus-mode-active' : ''} ${activeWorld.surfaces.textureClass}`}
          style={{
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            width: `${100 / scale}%`,
            height: `${100 / scale}%`,
          }}
        >
          <Sidebar />
          <div className="main-content">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
                style={{ height: '100%' }}
              >
                {renderTab()}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
        <CommandPalette />
        <MiniPlayer />
        <MobileNavBar />
        {isQuickCaptureModalOpen && (
          <div
            className="command-palette-backdrop"
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0, 0, 0, 0.65)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
              zIndex: 1350,
            }}
            onClick={() => setIsQuickCaptureModalOpen(false)}
          >
            <div
              className="glass-panel"
              style={{
                width: 'min(520px, 100%)',
                maxHeight: '85vh',
                overflowY: 'auto',
                borderRadius: '14px',
                border: '1px solid var(--border-color, var(--glass-border))',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <QuickCaptureView onClose={() => setIsQuickCaptureModalOpen(false)} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
