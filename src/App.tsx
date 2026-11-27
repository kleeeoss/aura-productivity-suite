import { useEffect } from 'react';
import { Sidebar } from './components/Sidebar';
import { Titlebar } from './components/Titlebar';
import { CommandPalette } from './components/CommandPalette';
import { MiniPlayer } from './components/MiniPlayer';
import { useAppStore } from './store/useAppStore';
import { useSettingsStore } from './store/useSettingsStore';
import { useTimer } from './hooks/useTimer';
import { AnimatePresence, motion } from 'framer-motion';
import { getThemeWorld, getThemeSurfaceTokens, computeAccessibleTextOnColor, THEME_MODE_TOKENS } from './utils/multiverseTheme';

import Dashboard from './views/Dashboard';
import Focus from './views/Focus';
import Tasks from './views/Tasks';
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
  const { theme, mode, font, accentColor, disableAnimations, reduceMotion, uiScale, focusSpaces, setActiveSpace } = useSettingsStore();
  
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
  }, [isHydrated, theme, mode, font, accentColor, disableAnimations, reduceMotion, uiScale]);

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

  const renderTab = () => {
    switch (activeTab) {
      case 'dashboard': return <Dashboard />;
      case 'focus': return <Focus />;
      case 'tasks': return <Tasks />;
      case 'notes': return <Notes />;
      case 'habits': return <Habits />;
      case 'journal': return <Journal />;
      case 'statistics': return <Statistics />;
      case 'settings': return <Settings />;
      default: return <Dashboard />;
    }
  };

  const activeWorld = getThemeWorld(theme);
  const scale = uiScale / 100;

  return (
    <div className="aura-app-frame">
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
          <CommandPalette />
          <MiniPlayer />
          <MobileNavBar />
        </div>
      </div>
    </div>
  );
}

export default App;
