import {
  useSettingsStore,
  DEFAULT_FOCUS_SPACES,
  DEFAULT_DASHBOARD_WIDGETS,
  type AppTheme,
  type FontStyle,
} from '../store/useSettingsStore';
import { useAppStore } from '../store/useAppStore';
import { useSyncStore } from '../store/useSyncStore';
import { useNoteStore } from '../store/useNoteStore';
import { useTaskStore } from '../store/useTaskStore';
import { useHabitStore } from '../store/useHabitStore';
import { useJournalStore } from '../store/useJournalStore';
import { useFocusStore } from '../store/useFocusStore';
import { useActivityStore } from '../store/useActivityStore';
import { getActiveStorageDriver, getRehydrationError } from '../storage/storageRegistry';
import { serializeFrontmatter } from '../storage/frontmatter';
import {
  resolveUniquePath,
  sanitizeFilename,
  type LegacyFolder,
  type LegacyNote,
} from '../utils/notesMigration';
import { AuraPackageExporter } from '../sync/AuraPackageExporter';
import { AuraPackageImporter } from '../sync/AuraPackageImporter';
import type { DiffPreview } from '../sync/types';
import { GlassPanel } from '../components/GlassPanel';
import {
  Settings as SettingsIcon,
  Type,
  Moon,
  Thermometer,
  Database,
  Download,
  Upload,
  User,
  Trash2,
  Clock,
  RotateCcw,
  AlertTriangle,
  Layers,
  Sparkles,
  Cloud,
  RefreshCw,
  HardDrive,
  Package,
  X,
  FileCheck,
  WifiOff,
  LogIn,
  ExternalLink,
  Copy,
  Check,
  HelpCircle,
  Key,
} from 'lucide-react';
import React, { useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext';
import { validateBackupData } from '../utils/productivityMath';
import { THEME_WORLDS, getThemeWorld, renderThemeTelemetry, type ThemeWorldId } from '../utils/multiverseTheme';
import { toLocalDateString } from '../utils/date';
import { oAuthManager } from '../sync/OAuthManager';

const Settings = () => {
  const { 
    theme, mode, font, tempUnit, accentColor, disableAnimations, reduceMotion,
    defaultPomodoroLength, defaultShortBreakLength, defaultLongBreakLength,
    setTheme, setMode, setFont, setTempUnit, setAccentColor, 
    setDisableAnimations, setReduceMotion, setDefaultPomodoroLength, 
    setDefaultShortBreakLength, setDefaultLongBreakLength, uiScale, setUiScale,
    customClientId, setCustomClientId,
    pauseLargeAttachmentsOnMetered, setPauseLargeAttachmentsOnMetered,
    meteredAttachmentThresholdMB, setMeteredAttachmentThresholdMB
  } = useSettingsStore();

  const {
    status: syncStatus,
    mode: syncMode,
    lastSyncedAt,
    userEmail,
    userDisplayName,
    quotaUsageBytes,
    quotaTotalBytes,
    conflicts,
    isMeteredPaused,
    errorMessage: syncError,
    isAuthorizing,
    authUrl,
    setMode: setSyncMode,
    disableDriveSync,
    initiateOAuthFlow,
    cancelOAuthFlow,
    submitOAuthCode,
    syncNow,
    resolveConflict,
  } = useSyncStore();
  const { userName, avatar, setUserName, setAvatar } = useAppStore();
  const { toast } = useToast();
  
  const [previewProgress, setPreviewProgress] = useState(65);
  const activeWorld = getThemeWorld(theme);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const auraFileInputRef = useRef<HTMLInputElement>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importDiff, setImportDiff] = useState<DiffPreview | null>(null);
  const [pendingImportBytes, setPendingImportBytes] = useState<Uint8Array | null>(null);
  const [isExportingPackage, setIsExportingPackage] = useState(false);
  const [isImportingPackage, setIsImportingPackage] = useState(false);
  const [packageExportFormat, setPackageExportFormat] = useState<'zip' | 'aura-sync'>('zip');
  const [customClientIdInput, setCustomClientIdInput] = useState(customClientId || '');
  const [manualCodeInput, setManualCodeInput] = useState('');
  const [isSubmittingCode, setIsSubmittingCode] = useState(false);
  const [showSetupGuide, setShowSetupGuide] = useState(false);
  const [showManualCodeEntry, setShowManualCodeEntry] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 768 : false
  );
  const [mobileSubpage, setMobileSubpage] = useState<'all' | 'sync' | 'appearance' | 'focus' | 'region' | 'data'>('all');

  React.useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleExportAuraPackage = async () => {
    setIsExportingPackage(true);
    try {
      const noteStore = useNoteStore.getState();
      const driver = noteStore.driver;
      const currentVaultRoot = noteStore.vaultRoot || useSettingsStore.getState().vaultRoot || 'AURA Notes';
      await driver.init(currentVaultRoot);
      const exporter = new AuraPackageExporter({ vaultDriver: driver });
      const bytes = await exporter.exportPackage();
      const safeBytes = new Uint8Array(bytes);
      const blob = new Blob([safeBytes], { type: 'application/zip' });
      const ext = packageExportFormat === 'aura-sync' ? 'aura-sync' : 'zip';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `aura-workspace-${toLocalDateString()}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast(`Workspace exported successfully as .${ext}`, 'success');
    } catch (err: any) {
      toast(`Export failed: ${err.message}`, 'error');
    } finally {
      setIsExportingPackage(false);
    }
  };

  const readFileAsArrayBuffer = (file: File | Blob): Promise<ArrayBuffer> => {
    if (typeof file.arrayBuffer === 'function') {
      return file.arrayBuffer();
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error || new Error('Failed to read file stream'));
      reader.readAsArrayBuffer(file);
    });
  };

  const processAuraPackageFile = async (file: File) => {
    try {
      const arrayBuffer = await readFileAsArrayBuffer(file);
      const bytes = new Uint8Array(arrayBuffer);
      const noteStore = useNoteStore.getState();
      const driver = noteStore.driver;
      const currentVaultRoot = noteStore.vaultRoot || useSettingsStore.getState().vaultRoot || 'AURA Notes';
      await driver.init(currentVaultRoot);
      const importer = new AuraPackageImporter({ vaultDriver: driver });
      const diff = await importer.generateDiffPreview(bytes);

      setPendingImportBytes(bytes);
      setImportDiff(diff);
      setIsImportModalOpen(true);
    } catch (err: any) {
      toast(`Invalid or corrupted AURA package: ${err.message}`, 'error');
    }
  };

  const readFileAsText = (file: File | Blob): Promise<string> => {
    if (typeof file.text === 'function') {
      return file.text();
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(reader.error || new Error('Failed to read file text'));
      reader.readAsText(file);
    });
  };

  const stripTransientStateFields = (
    obj: Record<string, unknown>,
    fields: readonly string[]
  ): Record<string, unknown> => {
    const cleaned: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (fields.includes(k) || typeof v === 'function') continue;
      cleaned[k] = v;
    }
    return cleaned;
  };

  const importLegacyNotesToVault = async (noteStorageRaw: string): Promise<void> => {
    const parsed = JSON.parse(noteStorageRaw);
    const notes: LegacyNote[] = parsed?.state?.notes || parsed?.notes || [];
    const folders: LegacyFolder[] = parsed?.state?.folders || parsed?.folders || [];
    if (!Array.isArray(notes) || notes.length === 0) return;

    const noteStore = useNoteStore.getState();
    const vaultDriver = noteStore.driver;
    const currentVaultRoot = noteStore.vaultRoot || useSettingsStore.getState().vaultRoot || 'AURA Notes';
    await vaultDriver.init(currentVaultRoot);

    const folderMap = new Map<string, string>();
    for (const f of folders) {
      if (f?.id && f?.name) {
        folderMap.set(f.id, sanitizeFilename(f.name));
      }
    }

    for (const note of notes) {
      const folderName = note.folderId ? folderMap.get(note.folderId) : undefined;
      if (folderName) {
        await vaultDriver.createFolder(folderName);
      }
      const now = new Date().toISOString();
      const frontmatter: Record<string, unknown> = {
        id: note.id || crypto.randomUUID(),
        title: note.title || 'Untitled Note',
        tags: Array.isArray(note.tags) ? note.tags : [],
        created: note.createdAt || note.updatedAt || now,
        updated: note.updatedAt || now,
        pinned: !!note.isPinned,
        favorite: !!note.isFavorite,
      };
      const fullMarkdown = serializeFrontmatter(frontmatter, note.content || '');
      const { path, isExactDuplicate } = await resolveUniquePath(
        vaultDriver,
        folderName || '',
        note.title || 'Untitled Note',
        fullMarkdown
      );
      if (!isExactDuplicate) {
        await vaultDriver.writeFile(path, fullMarkdown);
      }
    }

    await noteStore.scanVaultFiles();
  };

  const processJsonBackupFile = async (file: File) => {
    try {
      const text = await readFileAsText(file);
      const rawJson = JSON.parse(text);
      const validation = validateBackupData(rawJson);

      if (!validation.valid || !validation.sanitizedData) {
        alert(`Backup validation failed: ${validation.error || 'Invalid format'}`);
        return;
      }

      const driver = getActiveStorageDriver();
      await driver.init();

      const structuredEntries: Record<string, string> = {};
      let noteStoragePayload: string | null = null;

      for (const [key, value] of Object.entries(validation.sanitizedData)) {
        if (key === 'note-storage' && driver.name !== 'LocalStorageDriver') {
          noteStoragePayload = value;
        } else {
          structuredEntries[key] = value;
        }
      }

      if (Object.keys(structuredEntries).length > 0) {
        await driver.batchSet(structuredEntries);
      }

      const storeRehydrateOrder = [
        { key: 'settings-storage', store: useSettingsStore },
        { key: 'app-storage-v2', store: useAppStore },
        { key: 'task-storage', store: useTaskStore },
        { key: 'habit-storage', store: useHabitStore },
        { key: 'journal-storage-v2', store: useJournalStore },
        { key: 'focus-storage-v2', store: useFocusStore },
        { key: 'activity-storage', store: useActivityStore },
      ] as const;

      for (const { key, store } of storeRehydrateOrder) {
        if (key in structuredEntries) {
          await store.persist.rehydrate();
          const err = getRehydrationError(key);
          if (err !== undefined) {
            throw err instanceof Error ? err : new Error(String(err));
          }
        }
      }

      if ('settings-storage' in structuredEntries) {
        useNoteStore.setState({
          vaultRoot: useSettingsStore.getState().vaultRoot || 'AURA Notes',
        });
      }

      if (noteStoragePayload) {
        await importLegacyNotesToVault(noteStoragePayload);
      }

      alert('Data imported successfully! The application will now reload to apply changes.');
      window.location.reload();
    } catch (err) {
      if (err instanceof SyntaxError) {
        alert('Failed to parse backup file. Please ensure it is a valid JSON backup.');
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        alert(`Failed to import backup file: ${msg}`);
      }
    }
  };

  const handleAuraPackageSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.json')) {
        await processJsonBackupFile(file);
        return;
      }
      await processAuraPackageFile(file);
    } finally {
      if (auraFileInputRef.current) {
        auraFileInputRef.current.value = '';
      }
    }
  };

  const handleConfirmAuraImport = async () => {
    if (!pendingImportBytes) return;
    setIsImportingPackage(true);
    try {
      const noteStore = useNoteStore.getState();
      const driver = noteStore.driver;
      const currentVaultRoot = noteStore.vaultRoot || useSettingsStore.getState().vaultRoot || 'AURA Notes';
      await driver.init(currentVaultRoot);
      const importer = new AuraPackageImporter({ vaultDriver: driver });
      await importer.importPackage(pendingImportBytes, { skipSnapshot: false });
      setIsImportModalOpen(false);
      setPendingImportBytes(null);
      setImportDiff(null);
      toast('AURA Package imported and merged successfully!', 'success');
      await useNoteStore.getState().scanVaultFiles();
    } catch (err: any) {
      toast(`Import failed: ${err.message}`, 'error');
    } finally {
      setIsImportingPackage(false);
    }
  };

  const handleSaveCustomClientId = () => {
    const trimmed = customClientIdInput.trim();
    setCustomClientId(trimmed);
    if (!trimmed) {
      toast('Custom Client ID cleared. Default placeholder will be used.', 'info');
    } else if (!trimmed.endsWith('.apps.googleusercontent.com')) {
      toast('Saved, but please verify: Google Client IDs typically end with .apps.googleusercontent.com', 'warning');
    } else {
      toast('Custom Google OAuth Client ID saved successfully!', 'success');
    }
  };

  const handleCopyAuthUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      toast('Authorization link copied to clipboard', 'info');
      setTimeout(() => setCopiedLink(false), 3000);
    } catch {
      toast('Failed to copy link to clipboard', 'error');
    }
  };

  const handleSubmitManualCode = async () => {
    if (!manualCodeInput.trim()) {
      toast('Please paste the redirect URL or authorization code', 'error');
      return;
    }
    setIsSubmittingCode(true);
    try {
      const success = await submitOAuthCode(manualCodeInput.trim());
      if (success) {
        toast('Google Drive authorization successful!', 'success');
        setManualCodeInput('');
        setShowManualCodeEntry(false);
      } else {
        toast('Authorization failed. Please verify the code or try again.', 'error');
      }
    } finally {
      setIsSubmittingCode(false);
    }
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 1024 * 1024) {
      toast('Image must be less than 1MB', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      setAvatar(event.target?.result as string);
      toast('Avatar updated', 'success');
    };
    reader.readAsDataURL(file);
    if (avatarInputRef.current) {
      avatarInputRef.current.value = '';
    }
  };

  const themes: { value: AppTheme; label: string }[] = [
    { value: 'glass', label: 'Glass (Default)' },
    { value: 'ocean', label: 'Ocean' },
    { value: 'midnight', label: 'Midnight' },
    { value: 'sunset', label: 'Sunset' },
    { value: 'forest', label: 'Forest' },
    { value: 'minimalist', label: 'Minimalist' },
  ];

  const fonts: { value: FontStyle; label: string }[] = [
    { value: 'theme', label: 'Theme Default (Multiverse)' },
    { value: 'inter', label: 'Inter (Sans-serif)' },
    { value: 'roboto', label: 'Roboto' },
    { value: 'monospace', label: 'Fira Code (Monospace)' },
    { value: 'serif', label: 'Merriweather (Serif)' },
  ];

  const isExcludedExportKey = (key: string): boolean => {
    if (
      key === 'aura-oauth-tokens' ||
      key === 'aura-sync-store' ||
      key === 'aura-sync-manifest-backup' ||
      key === 'aura_latest_safety_snapshot'
    ) {
      return true;
    }
    return (
      key.startsWith('aura_sqlite_migration') ||
      key.startsWith('aura_notes_migrated') ||
      key.startsWith('aura_safety_snapshot_')
    );
  };

  const handleExport = async () => {
    const driver = getActiveStorageDriver();
    await driver.init();
    const dump = await driver.dumpAll();
    const data: Record<string, string | null> = {};

    for (const [key, value] of Object.entries(dump)) {
      if (
        value !== null &&
        !isExcludedExportKey(key) &&
        (key.includes('-storage') || key === 'app-settings')
      ) {
        data[key] = value;
      }
    }

    const appState = useAppStore.getState();
    const taskState = useTaskStore.getState();
    const habitState = useHabitStore.getState();
    const journalState = useJournalStore.getState();
    const focusState = useFocusStore.getState();
    const activityState = useActivityStore.getState();
    const settingsState = useSettingsStore.getState();

    const liveFallbacks: Record<string, string> = {
      'app-storage-v2': JSON.stringify({
        state: {
          activeTab: appState.activeTab,
          userName: appState.userName,
          avatar: appState.avatar,
        },
        version: 0,
      }),
      'task-storage': JSON.stringify({
        state: { tasks: taskState.tasks, projects: taskState.projects },
        version: 0,
      }),
      'habit-storage': JSON.stringify({
        state: { habits: habitState.habits, achievements: habitState.achievements },
        version: 0,
      }),
      'journal-storage-v2': JSON.stringify({
        state: { entries: journalState.entries },
        version: 0,
      }),
      'focus-storage-v2': JSON.stringify({
        state: stripTransientStateFields(
          focusState as unknown as Record<string, unknown>,
          ['_hasHydrated', 'isActive', 'completionPrompt']
        ),
        version: 0,
      }),
      'activity-storage': JSON.stringify({
        state: { activities: activityState.activities },
        version: 0,
      }),
      'settings-storage': JSON.stringify({
        state: stripTransientStateFields(
          settingsState as unknown as Record<string, unknown>,
          ['_hasHydrated']
        ),
        version: 0,
      }),
    };

    for (const [key, serialized] of Object.entries(liveFallbacks)) {
      if (!(key in data)) {
        data[key] = serialized;
      }
    }

    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `productivity-backup-${toLocalDateString()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.aura-sync') || lower.endsWith('.zip')) {
        await processAuraPackageFile(file);
        return;
      }
      await processJsonBackupFile(file);
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleClearData = async () => {
    if (confirm('Are you sure you want to clear all data? This will permanently delete your tasks, habits, notes, and journal entries. Settings will remain intact.')) {
      // 1. Reset in-memory user-data stores and await their queued persistence writes
      await Promise.all([
        Promise.resolve(useTaskStore.setState({ tasks: [], projects: [] })),
        Promise.resolve(useHabitStore.setState({ habits: [], achievements: [] })),
        Promise.resolve(useJournalStore.setState({ entries: {} })),
        Promise.resolve(
          useFocusStore.setState({
            workDuration: 25,
            breakDuration: 5,
            longBreakDuration: 15,
            autoStartBreaks: false,
            autoStartPomodoros: false,
            timeLeft: 25 * 60,
            isActive: false,
            mode: 'work',
            activeTaskId: null,
            completionPrompt: null,
            volumes: {
              lofi: 0,
              rain: 0,
              coffee: 0,
              fireplace: 0,
              ocean: 0,
              wind: 0,
              keyboard: 0,
            },
            pomodorosCompletedToday: 0,
            longestSession: 0,
            currentStreak: 0,
            totalFocusTime: 0,
            dailyFocusHours: {},
            currentCategory: 'Deep Work',
            sessionHistory: [],
          })
        ),
        Promise.resolve(useActivityStore.setState({ activities: [] })),
      ]);

      // 2. Remove user-data keys from the active storage driver while preserving settings, profile, sync, migration sentinel, and legacy localStorage fallback
      const driver = getActiveStorageDriver();
      await driver.init();
      const userDataKeys = [
        'task-storage',
        'habit-storage',
        'note-storage',
        'journal-storage-v2',
        'journal-storage',
        'focus-storage-v2',
        'focus-storage',
        'activity-storage',
      ];
      for (const key of userDataKeys) {
        await driver.removeItem(key);
      }

      toast('All user data cleared', 'success');
      setTimeout(() => window.location.reload(), 1500);
    }
  };

  const handleResetApp = async () => {
    if (confirm('Are you sure you want to factory reset the app? This deletes everything, including settings.')) {
      // 1. Reset all 8 structured Zustand stores to factory defaults and await their writes before wiping
      await Promise.all([
        Promise.resolve(useTaskStore.setState({ tasks: [], projects: [] })),
        Promise.resolve(useHabitStore.setState({ habits: [], achievements: [] })),
        Promise.resolve(useJournalStore.setState({ entries: {} })),
        Promise.resolve(
          useFocusStore.setState({
            workDuration: 25,
            breakDuration: 5,
            longBreakDuration: 15,
            autoStartBreaks: false,
            autoStartPomodoros: false,
            timeLeft: 25 * 60,
            isActive: false,
            mode: 'work',
            activeTaskId: null,
            completionPrompt: null,
            volumes: {
              lofi: 0,
              rain: 0,
              coffee: 0,
              fireplace: 0,
              ocean: 0,
              wind: 0,
              keyboard: 0,
            },
            pomodorosCompletedToday: 0,
            longestSession: 0,
            currentStreak: 0,
            totalFocusTime: 0,
            dailyFocusHours: {},
            currentCategory: 'Deep Work',
            sessionHistory: [],
          })
        ),
        Promise.resolve(useActivityStore.setState({ activities: [] })),
        Promise.resolve(
          useAppStore.setState({
            activeTab: 'dashboard',
            isFocusModeActive: false,
            userName: 'User',
            avatar: null,
          })
        ),
        Promise.resolve(
          useSettingsStore.setState({
            theme: 'glass',
            mode: 'dark',
            font: 'theme',
            tempUnit: 'fahrenheit',
            accentColor: '#6366f1',
            disableAnimations: false,
            reduceMotion: false,
            defaultPomodoroLength: 25,
            defaultShortBreakLength: 5,
            defaultLongBreakLength: 15,
            uiScale: 100,
            vaultRoot: 'AURA Notes',
            customClientId: '',
            pauseLargeAttachmentsOnMetered: true,
            meteredAttachmentThresholdMB: 25,
            focusSpaces: DEFAULT_FOCUS_SPACES,
            activeSpaceId: 'deep-code',
            dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS,
          })
        ),
        Promise.resolve(
          useSyncStore.setState({
            status: 'local-only',
            mode: 'local-only',
            lastSyncedAt: null,
            userEmail: null,
            userDisplayName: null,
            quotaUsageBytes: 0,
            quotaTotalBytes: 0,
            errorMessage: null,
            conflicts: [],
            isMeteredPaused: false,
            isAuthorizing: false,
            authUrl: null,
          })
        ),
      ]);

      // 2. Wipe active storage driver (including SQLite migration sentinel) and legacy localStorage
      const driver = getActiveStorageDriver();
      await driver.init();
      await driver.restoreAll({});

      if (typeof localStorage !== 'undefined') {
        localStorage.clear();
      }

      toast('Application reset', 'success');
      setTimeout(() => window.location.reload(), 1500);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', height: '100%', maxWidth: '800px', margin: '0 auto', paddingBottom: '32px' }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <SettingsIcon size={isMobile ? 24 : 32} />
        <h1 style={{ fontSize: isMobile ? '1.85rem' : '2.5rem', margin: 0 }}>Settings</h1>
      </header>

      {isMobile && (
        <div
          role="tablist"
          aria-label="Settings Categories"
          style={{
            display: 'flex',
            gap: '8px',
            overflowX: 'auto',
            paddingBottom: '4px',
            scrollbarWidth: 'none',
            WebkitOverflowScrolling: 'touch',
          }}
        >
          {[
            { id: 'all', label: 'All' },
            { id: 'sync', label: 'Sync & Cloud' },
            { id: 'appearance', label: 'Appearance' },
            { id: 'focus', label: 'Focus & Timer' },
            { id: 'region', label: 'Region & Units' },
            { id: 'data', label: 'Data & Backup' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={mobileSubpage === tab.id}
              onClick={() => setMobileSubpage(tab.id as any)}
              className={`glass-button ${mobileSubpage === tab.id ? 'primary' : ''}`}
              style={{
                fontSize: '0.82rem',
                padding: '6px 14px',
                whiteSpace: 'nowrap',
                borderRadius: '20px',
                minHeight: '36px',
                flexShrink: 0,
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
        
        {/* Profile Settings */}
        <GlassPanel>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
            <User size={24} /> Profile
          </h2>
          
          <div style={{ display: 'flex', gap: '24px', alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ 
              width: '80px', height: '80px', borderRadius: '40px', 
              background: avatar ? `url(${avatar}) center/cover` : 'var(--accent-gradient)', 
              display: 'flex', alignItems: 'center', justifyContent: 'center', 
              fontSize: '2rem', fontWeight: 'bold', color: '#fff', 
              boxShadow: '0 4px 12px rgba(0,0,0,0.1)' 
            }}>
              {!avatar && userName.charAt(0).toUpperCase()}
            </div>
            
            <div style={{ flex: 1, minWidth: '200px' }}>
              <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-secondary)' }}>Display Name</label>
              <input 
                type="text" 
                className="glass-input" 
                value={userName} 
                onChange={(e) => setUserName(e.target.value)}
                maxLength={30}
              />
            </div>
            
            <div style={{ display: 'flex', gap: '12px', flexDirection: 'column' }}>
              <button className="glass-button" onClick={() => avatarInputRef.current?.click()}>
                <Upload size={16} /> Upload Avatar
              </button>
              {avatar && (
                <button className="glass-button" style={{ color: 'var(--danger)' }} onClick={() => setAvatar(null)}>
                  <Trash2 size={16} /> Remove
                </button>
              )}
              <input 
                type="file" 
                accept="image/*" 
                style={{ display: 'none' }} 
                ref={avatarInputRef}
                onChange={handleAvatarUpload}
              />
            </div>
          </div>
        </GlassPanel>

        {/* AURA Multiverse Visual Engine */}
        <GlassPanel>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
            <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}>
              <Layers size={24} /> Multiverse Visual Engine
            </h2>
            <span style={{ fontSize: '0.8rem', color: 'var(--accent-primary)', border: '1px solid var(--border-color)', padding: '2px 8px', borderRadius: '4px', fontFamily: 'var(--font-mono)' }}>
              10 Orthogonal Dimensions Active
            </span>
          </div>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '20px', fontSize: '0.9rem' }}>
            Every theme is a cohesive architectural world structured across 10 design dimensions — typography hierarchy, silhouette geometry, tactile shadows, surfaces, and telemetry.
          </p>

          <label style={{ display: 'block', marginBottom: '10px', fontWeight: '600' }}>
            Canonical Theme Worlds
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', marginBottom: '20px' }}>
            {(Object.keys(THEME_WORLDS) as ThemeWorldId[]).map((id) => {
              const world = THEME_WORLDS[id];
              const isSelected = theme === id;
              return (
                <div
                  key={id}
                  onClick={() => setTheme(id)}
                  style={{
                    padding: '14px',
                    borderRadius: world.shapes.radiusSm,
                    border: isSelected ? '2px solid var(--accent-primary)' : '1px solid var(--border-color)',
                    background: isSelected ? 'var(--glass-hover)' : 'var(--glass-bg)',
                    boxShadow: isSelected ? 'var(--glass-shadow)' : 'none',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '8px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <div style={{ fontWeight: 'bold', fontSize: '0.95rem' }}>{world.name}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{world.subtitle}</div>
                    </div>
                    {isSelected && (
                      <span style={{ fontSize: '0.7rem', background: 'var(--accent-primary)', color: '#fff', padding: '2px 6px', borderRadius: '4px', fontWeight: 'bold' }}>
                        ACTIVE
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: '1.3' }}>
                    {world.concept}
                  </div>
                </div>
              );
            })}
          </div>

          {/* 10-Dimension Live Inspector Specimen */}
          <div style={{ background: 'var(--glass-bg)', borderRadius: 'var(--shape-radius-sm)', border: '1px solid var(--border-color)', padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Sparkles size={16} color="var(--accent-primary)" /> 10-Dimension Visual Matrix Specimen
              </h3>
              <span style={{ fontSize: '0.8rem', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>
                World: <strong>{activeWorld.name}</strong>
              </span>
            </div>

            {/* Typography Specimen */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '12px', background: 'rgba(0,0,0,0.1)', padding: '12px', borderRadius: '6px' }}>
              <div>
                <span style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>1. Display Font</span>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.05rem', fontWeight: 'bold' }}>AURA Cockpit</div>
              </div>
              <div>
                <span style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>2. Body Font</span>
                <div style={{ fontFamily: 'var(--font-body)', fontSize: '0.85rem' }}>Flow-state focus suite</div>
              </div>
              <div>
                <span style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>3. Data / Mono</span>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.85rem', color: 'var(--accent-primary)' }}>25:00 ┼ 100%</div>
              </div>
              <div>
                <span style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>4. Accent Kicker</span>
                <div style={{ fontFamily: 'var(--font-accent)', fontSize: '0.8rem', textTransform: 'uppercase' }}>TURBO FOCUS</div>
              </div>
            </div>

            {/* Silhouette & Tactile Specimen */}
            <div style={{ display: 'flex', gap: '12px', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Radius: <code>{activeWorld.shapes.radius}</code> | Linework: <code>{activeWorld.linework.borderWidth} {activeWorld.linework.borderStyle}</code> | Blur: <code>{activeWorld.surfaces.blur}</code>
              </div>
              <button className="glass-button primary" style={{ padding: '6px 14px', fontSize: '0.85rem' }}>
                Tactile Specimen Button
              </button>
            </div>

            {/* Live Telemetry Progress Specimen */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: '6px' }}>
                <span>Dimension 10: Telemetry Progress ({activeWorld.telemetry.style})</span>
                <span style={{ fontFamily: 'var(--font-mono)' }}>{previewProgress}%</span>
              </div>
              
              <div style={{ padding: '10px 14px', background: 'rgba(0,0,0,0.15)', borderRadius: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {(() => {
                  const sampleTelemetry = renderThemeTelemetry(previewProgress, theme);
                  if (sampleTelemetry.type === 'ascii') {
                    return <div style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-primary)', fontSize: '1.1rem' }}>{sampleTelemetry.rendered}</div>;
                  }
                  if (sampleTelemetry.type === 'segmented') {
                    return (
                      <div style={{ display: 'flex', gap: '4px', width: '100%' }}>
                        {Array.from({ length: 10 }).map((_, i) => (
                          <div
                            key={i}
                            style={{
                              flex: 1,
                              height: '10px',
                              background: i < (sampleTelemetry.segmentsActive || 0) ? 'var(--accent-primary)' : 'rgba(0,0,0,0.2)',
                              border: '2px solid var(--border-color)',
                            }}
                          />
                        ))}
                      </div>
                    );
                  }
                  if (sampleTelemetry.type === '8bit') {
                    return <div style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-primary)', fontSize: '0.9rem' }}>{sampleTelemetry.rendered}</div>;
                  }
                  if (sampleTelemetry.type === 'caliper') {
                    return (
                      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', fontSize: '0.75rem', color: 'var(--accent-primary)' }}>
                          <span>├ CAL-000</span>
                          <span>{sampleTelemetry.rendered}</span>
                          <span>CAL-100 ┤</span>
                        </div>
                        <div style={{ height: '4px', width: '100%', background: 'rgba(2,132,199,0.2)' }}>
                          <div style={{ height: '100%', width: `${sampleTelemetry.percent}%`, background: 'var(--accent-primary)' }} />
                        </div>
                      </div>
                    );
                  }
                  return (
                    <div style={{ width: '100%', height: '6px', background: 'rgba(255,255,255,0.1)', borderRadius: '999px', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${sampleTelemetry.percent}%`, background: 'var(--accent-gradient, var(--accent-primary))', borderRadius: '999px' }} />
                    </div>
                  );
                })()}
              </div>

              <input
                type="range"
                min="0"
                max="100"
                value={previewProgress}
                onChange={(e) => setPreviewProgress(Number(e.target.value))}
                style={{ width: '100%', marginTop: '8px' }}
              />
            </div>
          </div>

          <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-secondary)' }}>Legacy Color Palettes</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '24px' }}>
            {themes.map((t) => (
              <button
                key={t.value}
                onClick={() => setTheme(t.value)}
                className={`glass-button ${theme === t.value ? 'primary' : ''}`}
                style={{ flex: '1 1 calc(33% - 8px)', justifyContent: 'center' }}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px' }}>
            <div>
              <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-secondary)' }}><Moon size={16} style={{ display: 'inline', verticalAlign: 'middle' }}/> App Mode</label>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={() => setMode('light')} className={`glass-button ${mode === 'light' ? 'primary' : ''}`} style={{ flex: 1 }}>Light</button>
                <button onClick={() => setMode('dark')} className={`glass-button ${mode === 'dark' ? 'primary' : ''}`} style={{ flex: 1 }}>Dark</button>
              </div>
            </div>

            <div style={{ gridColumn: '1 / -1' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <label style={{ margin: 0, color: 'var(--text-secondary)' }}>Accent Color</label>
                {accentColor !== activeWorld.palette.accentPrimary && (
                  <button
                    onClick={() => setAccentColor(activeWorld.palette.accentPrimary)}
                    style={{ background: 'transparent', border: 'none', color: 'var(--accent-primary)', fontSize: '0.8rem', cursor: 'pointer', textDecoration: 'underline' }}
                  >
                    Reset to {activeWorld.name} Accent
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                {['#3b82f6', '#8b5cf6', '#ec4899', '#f43f5e', '#f97316', '#eab308', '#10b981', '#14b8a6'].map(color => (
                  <button 
                    key={color} 
                    onClick={() => setAccentColor(color)}
                    style={{ 
                      width: '32px', height: '32px', borderRadius: '16px', background: color, border: 'none', cursor: 'pointer',
                      boxShadow: accentColor === color ? `0 0 0 2px var(--bg-primary), 0 0 0 4px ${color}` : 'none'
                    }} 
                  />
                ))}
              </div>
            </div>

            <div style={{ gridColumn: '1 / -1', display: 'flex', gap: '24px', alignItems: 'center' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                <input type="checkbox" checked={disableAnimations} onChange={(e) => setDisableAnimations(e.target.checked)} />
                Disable Animations
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                <input type="checkbox" checked={reduceMotion} onChange={(e) => setReduceMotion(e.target.checked)} />
                Reduce Motion
              </label>
            </div>
            
            <div style={{ gridColumn: '1 / -1', marginTop: '8px' }}>
              <label style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', color: 'var(--text-secondary)' }}>
                <span>UI Scaling</span>
                <span>{uiScale}%</span>
              </label>
              <input 
                type="range" 
                min="80" 
                max="150" 
                step="5" 
                value={uiScale} 
                onChange={(e) => setUiScale(parseInt(e.target.value))}
                style={{ width: '100%', accentColor: 'var(--accent-primary)' }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                <span>Smaller</span>
                <span>Default</span>
                <span>Larger</span>
              </div>
            </div>
          </div>
        </GlassPanel>

        {/* Focus Settings */}
        <GlassPanel>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
            <Clock size={24} /> Focus Defaults
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '24px' }}>
            <div>
              <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-secondary)' }}>Pomodoro (min)</label>
              <input type="number" className="glass-input" value={defaultPomodoroLength} onChange={(e) => setDefaultPomodoroLength(parseInt(e.target.value) || 25)} min="1" max="120" />
            </div>
            <div>
              <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-secondary)' }}>Short Break (min)</label>
              <input type="number" className="glass-input" value={defaultShortBreakLength} onChange={(e) => setDefaultShortBreakLength(parseInt(e.target.value) || 5)} min="1" max="30" />
            </div>
            <div>
              <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-secondary)' }}>Long Break (min)</label>
              <input type="number" className="glass-input" value={defaultLongBreakLength} onChange={(e) => setDefaultLongBreakLength(parseInt(e.target.value) || 15)} min="1" max="60" />
            </div>
          </div>
        </GlassPanel>

        {/* Typography Settings */}
        <GlassPanel>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
            <Type size={24} /> Typography
          </h2>
          
          <div>
            <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-secondary)' }}>Font Style</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {fonts.map((f) => (
                <button
                  key={f.value}
                  onClick={() => setFont(f.value)}
                  className={`glass-button ${font === f.value ? 'primary' : ''}`}
                  style={{ flex: '1 1 calc(50% - 8px)' }}
                >
                  <span style={{ fontFamily: `var(--font-family)`, fontSize: '1.1rem' }}>{f.label}</span>
                </button>
              ))}
            </div>
          </div>
        </GlassPanel>

        {/* Region Settings */}
        {(!isMobile || mobileSubpage === 'all' || mobileSubpage === 'region') && (
          <GlassPanel>
            <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
              <Thermometer size={24} /> Region & Units
            </h2>
            
            <div>
              <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-secondary)' }}>Temperature Unit</label>
              {isMobile ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setTempUnit('celsius')}
                    className={`glass-button ${tempUnit === 'celsius' ? 'primary' : ''}`}
                    style={{ width: '100%', minHeight: '44px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 16px' }}
                  >
                    <span>Celsius (°C)</span>
                    {tempUnit === 'celsius' && <Check size={18} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTempUnit('fahrenheit')}
                    className={`glass-button ${tempUnit === 'fahrenheit' ? 'primary' : ''}`}
                    style={{ width: '100%', minHeight: '44px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 16px' }}
                  >
                    <span>Fahrenheit (°F)</span>
                    {tempUnit === 'fahrenheit' && <Check size={18} />}
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button onClick={() => setTempUnit('celsius')} className={`glass-button ${tempUnit === 'celsius' ? 'primary' : ''}`} style={{ flex: 1 }}>Celsius (°C)</button>
                  <button onClick={() => setTempUnit('fahrenheit')} className={`glass-button ${tempUnit === 'fahrenheit' ? 'primary' : ''}`} style={{ flex: 1 }}>Fahrenheit (°F)</button>
                </div>
              )}
            </div>
          </GlassPanel>
        )}

        {/* Synchronization Cockpit */}
        {(!isMobile || mobileSubpage === 'all' || mobileSubpage === 'sync') && (
          <GlassPanel>
            <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', justifyContent: 'space-between', alignItems: isMobile ? 'stretch' : 'center', marginBottom: '16px', gap: '12px' }}>
              <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0, fontSize: isMobile ? '1.15rem' : '1.25rem' }}>
                <Cloud size={24} /> Synchronization & Cloud Sync
              </h2>
              <div
                className="sync-mode-selector"
                style={{
                  display: 'flex',
                  background: 'var(--glass-bg)',
                  borderRadius: '8px',
                  border: '1px solid var(--glass-border)',
                  padding: '3px',
                  gap: '4px',
                  width: isMobile ? '100%' : 'auto',
                  maxWidth: '100%',
                }}
              >
                <button
                  className={`glass-button ${syncMode === 'local-only' ? 'primary' : ''}`}
                  style={{ padding: '8px 14px', fontSize: '0.85rem', border: 'none', flex: 1, minHeight: '40px', justifyContent: 'center' }}
                  onClick={() => setSyncMode('local-only')}
                >
                  <HardDrive size={15} /> Local Only
                </button>
                <button
                  className={`glass-button ${syncMode === 'google-drive' ? 'primary' : ''}`}
                  style={{ padding: '8px 14px', fontSize: '0.85rem', border: 'none', flex: 1, minHeight: '40px', justifyContent: 'center' }}
                  onClick={() => {
                    setSyncMode('google-drive');
                  }}
                >
                  <Cloud size={15} /> Google Drive (PKCE)
                </button>
              </div>
            </div>

          <p style={{ color: 'var(--text-secondary)', marginBottom: '18px' }}>
            {syncMode === 'google-drive'
              ? 'Bi-directional delta synchronization targeting your private Google Drive app folder with non-destructive 3-way conflict resolution.'
              : 'Local-first architecture. All data remains exclusively on this device. Switch to Google Drive to synchronize across desktop and mobile.'}
          </p>

          {syncMode === 'google-drive' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', marginBottom: '20px' }}>
              {/* Account Telemetry, Quota & Authentication State */}
              {userEmail ? (
                /* Authenticated State */
                <div
                  style={{
                    background: 'var(--glass-hover)',
                    border: '1px solid var(--glass-border)',
                    borderRadius: '12px',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div
                        style={{
                          width: '36px',
                          height: '36px',
                          borderRadius: '50%',
                          background: 'rgba(56, 189, 248, 0.15)',
                          color: '#38bdf8',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 600,
                        }}
                      >
                        {userDisplayName ? userDisplayName[0].toUpperCase() : 'G'}
                      </div>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '1rem', color: 'var(--text-primary)' }}>
                          {userDisplayName || 'Google Account'}
                        </div>
                        <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                          {userEmail}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <button
                        className="glass-button primary"
                        style={{ padding: '8px 16px', fontSize: '0.85rem' }}
                        onClick={() => syncNow()}
                        disabled={syncStatus === 'syncing'}
                      >
                        <RefreshCw size={15} style={syncStatus === 'syncing' ? { animation: 'spin 1.5s linear infinite' } : undefined} />
                        {syncStatus === 'syncing' ? 'Syncing...' : 'Sync Now'}
                      </button>
                      <button
                        className="glass-button"
                        style={{ padding: '8px 14px', fontSize: '0.85rem', color: 'var(--danger)' }}
                        onClick={() => disableDriveSync()}
                      >
                        Disconnect
                      </button>
                    </div>
                  </div>

                  {/* Storage Quota Progress */}
                  {quotaTotalBytes > 0 && (
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                        <span>Drive Storage Quota</span>
                        <span>
                          {(quotaUsageBytes / (1024 * 1024 * 1024)).toFixed(2)} GB of {(quotaTotalBytes / (1024 * 1024 * 1024)).toFixed(2)} GB used
                        </span>
                      </div>
                      <div
                        style={{
                          width: '100%',
                          height: '8px',
                          background: 'rgba(255, 255, 255, 0.1)',
                          borderRadius: '4px',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            height: '100%',
                            width: `${Math.min(100, Math.round((quotaUsageBytes / quotaTotalBytes) * 100))}%`,
                            background: 'var(--accent-gradient, #6366f1)',
                            borderRadius: '4px',
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {lastSyncedAt && (
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      Last synchronized: {new Date(lastSyncedAt).toLocaleString()}
                    </div>
                  )}
                  {isMeteredPaused && (
                    <div style={{ fontSize: '0.8rem', color: 'var(--warning)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <WifiOff size={14} /> Large attachments paused on metered network.
                    </div>
                  )}
                  {syncError && (
                    <div style={{ fontSize: '0.82rem', color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <AlertTriangle size={14} /> {syncError}
                    </div>
                  )}
                </div>
              ) : isAuthorizing ? (
                /* Authorization in Progress State */
                <div
                  style={{
                    background: 'var(--glass-hover)',
                    border: '1px solid rgba(56, 189, 248, 0.4)',
                    borderRadius: '12px',
                    padding: '20px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <RefreshCw size={22} style={{ animation: 'spin 1.5s linear infinite', color: 'var(--primary)' }} />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '1.05rem', color: 'var(--text-primary)' }}>
                        Waiting for Google Authorization...
                      </div>
                      <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                        A browser window should have opened. Sign in with your Google Account and grant Drive permissions.
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {authUrl && (
                      <>
                        <button
                          className="glass-button"
                          style={{ padding: '8px 14px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '6px' }}
                          onClick={() => oAuthManager.openAuthUrl(authUrl)}
                        >
                          <ExternalLink size={14} /> Re-open Sign-In Page
                        </button>
                        <button
                          className="glass-button"
                          style={{ padding: '8px 14px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '6px' }}
                          onClick={() => handleCopyAuthUrl(authUrl)}
                        >
                          {copiedLink ? <Check size={14} style={{ color: 'var(--success)' }} /> : <Copy size={14} />}
                          {copiedLink ? 'Copied Link!' : 'Copy Link'}
                        </button>
                      </>
                    )}
                    <button
                      className="glass-button"
                      style={{ padding: '8px 14px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}
                      onClick={() => cancelOAuthFlow()}
                    >
                      Cancel
                    </button>
                  </div>

                  {/* Fallback Manual Code / Redirect URL Entry */}
                  <div style={{ borderTop: '1px solid var(--glass-border)', paddingTop: '14px', marginTop: '2px' }}>
                    <div style={{ fontSize: '0.83rem', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                      <strong>Browser stuck on "127.0.0.1 refused to connect"?</strong>
                      <br />
                      This happens when the automatic loopback redirect is blocked. Copy the <strong>full address</strong> from your browser's address bar and paste it below:
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <input
                        type="text"
                        className="glass-input"
                        placeholder="Paste http://127.0.0.1:42813/oauth2callback?code=... or code"
                        value={manualCodeInput}
                        onChange={(e) => setManualCodeInput(e.target.value)}
                      />
                      <button
                        className="glass-button primary"
                        style={{ whiteSpace: 'nowrap', padding: '0 16px' }}
                        onClick={handleSubmitManualCode}
                        disabled={isSubmittingCode}
                      >
                        {isSubmittingCode ? 'Connecting...' : 'Complete Sign-In'}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                /* Disconnected / Not Authenticated State */
                <div
                  style={{
                    background: 'var(--glass-hover)',
                    border: '1px solid var(--glass-border)',
                    borderRadius: '12px',
                    padding: '20px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '1.05rem', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Cloud size={18} style={{ color: 'var(--primary)' }} /> Connect Google Drive
                      </div>
                      <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '3px' }}>
                        Authorize AURA to synchronize your markdown notes, tasks, habits, and settings with your private Google Drive app folder.
                      </div>
                    </div>

                    <button
                      className="glass-button primary"
                      style={{ padding: '9px 18px', fontSize: '0.9rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}
                      onClick={() => initiateOAuthFlow()}
                    >
                      <LogIn size={16} /> Sign in with Google
                    </button>
                  </div>

                  {syncError && (
                    <div style={{ fontSize: '0.83rem', color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(239, 68, 68, 0.1)', padding: '10px 14px', borderRadius: '8px' }}>
                      <AlertTriangle size={16} />
                      <div style={{ flex: 1 }}>{syncError}</div>
                      <button
                        className="glass-button"
                        style={{ fontSize: '0.8rem', padding: '4px 10px' }}
                        onClick={() => initiateOAuthFlow()}
                      >
                        Retry
                      </button>
                    </div>
                  )}

                  {/* Manual code entry toggle */}
                  <div>
                    <button
                      type="button"
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--primary)',
                        cursor: 'pointer',
                        fontSize: '0.82rem',
                        padding: 0,
                        textDecoration: 'underline',
                      }}
                      onClick={() => setShowManualCodeEntry(!showManualCodeEntry)}
                    >
                      {showManualCodeEntry ? 'Hide manual code entry' : 'Trouble signing in? Enter authorization code or URL manually'}
                    </button>

                    {showManualCodeEntry && (
                      <div style={{ marginTop: '10px', display: 'flex', gap: '8px' }}>
                        <input
                          type="text"
                          className="glass-input"
                          placeholder="Paste http://127.0.0.1:42813/oauth2callback?code=... or authorization code"
                          value={manualCodeInput}
                          onChange={(e) => setManualCodeInput(e.target.value)}
                        />
                        <button
                          className="glass-button primary"
                          style={{ whiteSpace: 'nowrap', padding: '0 16px' }}
                          onClick={handleSubmitManualCode}
                          disabled={isSubmittingCode}
                        >
                          {isSubmittingCode ? 'Connecting...' : 'Submit'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Custom Google OAuth Client ID & Setup Guide */}
              <div
                style={{
                  background: 'var(--glass-hover)',
                  border: '1px solid var(--glass-border)',
                  borderRadius: '12px',
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <div style={{ fontWeight: 600, fontSize: '0.95rem', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Key size={16} /> Google Cloud OAuth 2.0 Credentials (PKCE)
                  </div>
                  <button
                    type="button"
                    className="glass-button"
                    style={{ fontSize: '0.8rem', padding: '4px 10px', display: 'flex', alignItems: 'center', gap: '5px' }}
                    onClick={() => setShowSetupGuide(!showSetupGuide)}
                  >
                    <HelpCircle size={13} /> {showSetupGuide ? 'Hide Setup Guide' : 'Google Cloud Setup Guide (3 mins)'}
                  </button>
                </div>

                {!customClientId && (
                  <div style={{ fontSize: '0.82rem', color: 'var(--warning)', background: 'rgba(234, 179, 8, 0.1)', padding: '10px 14px', borderRadius: '8px', lineHeight: 1.4 }}>
                    ⚠️ <strong>Google Cloud Client ID Required:</strong> AURA is a privacy-first, local-first application and does not ship with centralized shared credentials. To connect to Google Drive, specify your own free Google Cloud Console OAuth 2.0 Client ID below.
                  </div>
                )}

                {showSetupGuide && (
                  <div style={{ background: 'rgba(0, 0, 0, 0.25)', border: '1px solid var(--glass-border)', borderRadius: '8px', padding: '14px', fontSize: '0.83rem', lineHeight: 1.6, color: 'var(--text-secondary)' }}>
                    <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '8px' }}>
                      How to create your free Google Cloud OAuth 2.0 Client ID:
                    </div>
                    <ol style={{ margin: 0, paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <li>Go to the <a href="https://console.cloud.google.com/" target="_blank" rel="noreferrer" style={{ color: 'var(--primary)' }}>Google Cloud Console</a> and create a new project (e.g. <em>AURA Suite</em>).</li>
                      <li>Navigate to <strong>APIs &amp; Services &gt; Library</strong>, search for <strong>Google Drive API</strong>, and click <strong>Enable</strong>.</li>
                      <li>Go to <strong>APIs &amp; Services &gt; OAuth consent screen</strong>:
                        <ul style={{ paddingLeft: '16px', marginTop: '2px' }}>
                          <li>Select <strong>External</strong> &rarr; Fill in App Name (<em>AURA</em>) and your email.</li>
                          <li>Scopes: Add <code style={{ background: 'rgba(255,255,255,0.1)', padding: '1px 4px', borderRadius: '3px' }}>.../auth/drive.file</code>.</li>
                          <li>Test Users: Add your personal Google account email address.</li>
                        </ul>
                      </li>
                      <li>Go to <strong>APIs &amp; Services &gt; Credentials &gt; Create Credentials &gt; OAuth client ID</strong>:
                        <ul style={{ paddingLeft: '16px', marginTop: '2px' }}>
                          <li>Application type: Choose <strong>Desktop App</strong> (or <strong>Web application</strong>).</li>
                          <li>Authorized redirect URI: <code style={{ background: 'rgba(255,255,255,0.1)', padding: '1px 4px', borderRadius: '3px' }}>http://127.0.0.1:42813/oauth2callback</code></li>
                        </ul>
                      </li>
                      <li>Copy your generated <strong>Client ID</strong> (ends with <code style={{ background: 'rgba(255,255,255,0.1)', padding: '1px 4px', borderRadius: '3px' }}>.apps.googleusercontent.com</code>) and paste it below.</li>
                    </ol>
                    <div style={{ marginTop: '10px', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      🔒 <strong>Security (RFC 8252 PKCE):</strong> No Client Secret is needed or stored. All token requests use cryptographically random SHA-256 S256 code verifiers generated locally on your device.
                    </div>
                  </div>
                )}

                <div>
                  <label style={{ display: 'block', marginBottom: '6px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    Google OAuth 2.0 Client ID
                  </label>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <input
                      type="text"
                      className="glass-input"
                      placeholder="e.g. 123456789012-abcde...apps.googleusercontent.com"
                      value={customClientIdInput}
                      onChange={(e) => setCustomClientIdInput(e.target.value)}
                    />
                    <button
                      className="glass-button"
                      style={{ whiteSpace: 'nowrap', padding: '0 16px' }}
                      onClick={handleSaveCustomClientId}
                    >
                      Save Client ID
                    </button>
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                    {customClientId && customClientId.endsWith('.apps.googleusercontent.com') ? (
                      <span style={{ color: 'var(--success)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <Check size={13} /> Active OAuth Client ID configured.
                      </span>
                    ) : (
                      'RFC 8252 PKCE compatible. Specify your custom Google Cloud Console OAuth 2.0 Client ID.'
                    )}
                  </div>
                </div>
              </div>

              {/* Metered Network Preferences */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={pauseLargeAttachmentsOnMetered}
                    onChange={(e) => setPauseLargeAttachmentsOnMetered(e.target.checked)}
                  />
                  Pause large attachments on metered / mobile connections
                </label>

                {pauseLargeAttachmentsOnMetered && (
                  <div>
                    <label style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                      <span>Attachment Size Limit (MB)</span>
                      <span>{meteredAttachmentThresholdMB} MB</span>
                    </label>
                    <input
                      type="range"
                      min="5"
                      max="100"
                      step="5"
                      value={meteredAttachmentThresholdMB}
                      onChange={(e) => setMeteredAttachmentThresholdMB(parseInt(e.target.value, 10))}
                      style={{ width: '100%', accentColor: 'var(--accent-primary)' }}
                    />
                  </div>
                )}
              </div>

              {/* Sync Conflicts Section */}
              {conflicts.length > 0 && (
                <div
                  style={{
                    background: 'rgba(249, 115, 22, 0.12)',
                    border: '1px solid rgba(249, 115, 22, 0.3)',
                    borderRadius: '12px',
                    padding: '14px',
                  }}
                >
                  <div style={{ fontWeight: 600, color: '#f97316', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <AlertTriangle size={16} /> Active File Conflicts ({conflicts.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {conflicts.map((conflict) => (
                      <div
                        key={conflict.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontSize: '0.85rem',
                          background: 'rgba(0, 0, 0, 0.2)',
                          padding: '8px 12px',
                          borderRadius: '8px',
                        }}
                      >
                        <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          <div>Original: {conflict.originalPath}</div>
                          <div style={{ color: 'var(--text-secondary)', fontSize: '0.78rem' }}>Preserved: {conflict.conflictPath}</div>
                        </div>
                        <button
                          className="glass-button"
                          style={{ padding: '4px 10px', fontSize: '0.8rem' }}
                          onClick={() => resolveConflict(conflict.id)}
                        >
                          Dismiss
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Portable AURA Package Management */}
          <div style={{ borderTop: '1px solid var(--glass-border)', paddingTop: '18px', marginTop: '12px' }}>
            <h3 style={{ fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
              <Package size={20} /> Portable Workspace Packages (.zip / .aura-sync)
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', marginBottom: '16px' }}>
              Export or import your complete workspace (Markdown knowledge vault, tasks, habits, journal, and settings) in a self-contained verified archive. Standard .zip archives can be extracted directly with Windows Explorer, 7-Zip, or WinRAR.
            </p>

            <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Format:</span>
                <select
                  className="glass-input"
                  style={{ width: 'auto', padding: '8px 12px', fontSize: '0.85rem' }}
                  value={packageExportFormat}
                  onChange={(e) => setPackageExportFormat(e.target.value as 'zip' | 'aura-sync')}
                >
                  <option value="zip">Standard ZIP (.zip) — Recommended</option>
                  <option value="aura-sync">AURA Sync (.aura-sync)</option>
                </select>
              </div>

              <button
                className="glass-button primary"
                onClick={handleExportAuraPackage}
                disabled={isExportingPackage}
                style={{ width: isMobile ? '100%' : 'auto', minHeight: '44px', justifyContent: 'center' }}
              >
                <Download size={17} /> {isExportingPackage ? 'Exporting...' : `Export Workspace (${packageExportFormat === 'zip' ? '.zip' : '.aura-sync'})`}
              </button>
              <button
                className="glass-button"
                onClick={() => auraFileInputRef.current?.click()}
                style={{ width: isMobile ? '100%' : 'auto', minHeight: '44px', justifyContent: 'center' }}
              >
                <Upload size={17} /> Import Package (.zip / .aura-sync)
              </button>
              <input
                type="file"
                accept=".zip,.aura-sync,application/zip,application/x-zip-compressed,application/octet-stream,*/*"
                style={{ display: 'none' }}
                ref={auraFileInputRef}
                onChange={handleAuraPackageSelected}
              />
            </div>
          </div>
        </GlassPanel>
        )}

        {/* Legacy Data & Backup */}
        {(!isMobile || mobileSubpage === 'all' || mobileSubpage === 'data') && (
          <GlassPanel>
            <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
              <Database size={24} /> Browser Storage & Reset
            </h2>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '16px' }}>
              Direct raw JSON database export or application factory reset.
            </p>
            
            <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', gap: isMobile ? '10px' : '16px', flexWrap: 'wrap' }}>
              <button className="glass-button" onClick={handleExport} style={{ width: isMobile ? '100%' : 'auto', minHeight: '44px', justifyContent: 'center' }}>
                <Download size={18} /> Export Raw JSON
              </button>
              <button className="glass-button" onClick={() => fileInputRef.current?.click()} style={{ width: isMobile ? '100%' : 'auto', minHeight: '44px', justifyContent: 'center' }}>
                <Upload size={18} /> Import Raw JSON
              </button>
              <button className="glass-button" style={{ color: 'var(--warning)', width: isMobile ? '100%' : 'auto', minHeight: '44px', justifyContent: 'center' }} onClick={handleClearData}>
                <RotateCcw size={18} /> Clear Data
              </button>
              <button className="glass-button" style={{ color: 'var(--danger)', width: isMobile ? '100%' : 'auto', minHeight: '44px', justifyContent: 'center' }} onClick={handleResetApp}>
                <AlertTriangle size={18} /> Reset App
              </button>
              <input 
                type="file" 
                accept=".json,.zip,.aura-sync,application/json,application/zip,application/x-zip-compressed,application/octet-stream" 
                style={{ display: 'none' }} 
                ref={fileInputRef}
                onChange={handleImport}
              />
            </div>
          </GlassPanel>
        )}

      </div>

      {/* Dry-Run Diff Preview Modal */}
      {isImportModalOpen && importDiff && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.7)',
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            zIndex: 100,
          }}
          onClick={() => setIsImportModalOpen(false)}
        >
          <div
            className="glass-panel"
            style={{
              width: '100%',
              maxWidth: '600px',
              maxHeight: '90vh',
              overflowY: 'auto',
              background: 'var(--glass-bg, rgba(25, 25, 38, 0.95))',
              border: '1px solid var(--glass-border)',
              borderRadius: '16px',
              padding: '24px',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.5)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 style={{ fontSize: '1.3rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FileCheck size={22} color="var(--accent-primary)" /> AURA Package Diff Preview
              </h2>
              <button
                style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
                onClick={() => setIsImportModalOpen(false)}
              >
                <X size={20} />
              </button>
            </div>

            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '20px' }}>
              Preview of changes that will be merged into your workspace. A safety snapshot will automatically be preserved before applying.
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '12px', marginBottom: '20px' }}>
              <div style={{ background: 'var(--glass-hover)', padding: '14px', borderRadius: '10px' }}>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>Markdown Vault Notes</div>
                <div style={{ fontSize: '1.1rem', fontWeight: 600 }}>
                  <span style={{ color: '#10b981' }}>+{importDiff.newNotes} new</span>
                  {importDiff.conflictNotes > 0 && (
                    <span style={{ color: '#f97316', marginLeft: '8px' }}>!{importDiff.conflictNotes} conflicts</span>
                  )}
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  {importDiff.identicalNotes} identical
                </div>
              </div>

              <div style={{ background: 'var(--glass-hover)', padding: '14px', borderRadius: '10px' }}>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>Tasks & Projects</div>
                <div style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  +{importDiff.newTasks} new, ~{importDiff.updatedTasks} updated
                </div>
              </div>

              <div style={{ background: 'var(--glass-hover)', padding: '14px', borderRadius: '10px' }}>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>Habits & Streaks</div>
                <div style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  +{importDiff.newHabits} new, ~{importDiff.updatedHabits} updated
                </div>
              </div>

              <div style={{ background: 'var(--glass-hover)', padding: '14px', borderRadius: '10px' }}>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>Journal Entries</div>
                <div style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  +{importDiff.newJournalEntries} new, ~{importDiff.updatedJournalEntries} updated
                </div>
              </div>
            </div>

            {importDiff.conflictDetails.length > 0 && (
              <div
                style={{
                  background: 'rgba(249, 115, 22, 0.1)',
                  border: '1px solid rgba(249, 115, 22, 0.3)',
                  borderRadius: '10px',
                  padding: '12px',
                  marginBottom: '20px',
                  fontSize: '0.85rem',
                }}
              >
                <div style={{ fontWeight: 600, color: '#f97316', marginBottom: '6px' }}>
                  Non-destructive Conflict Preservation
                </div>
                <div style={{ color: 'var(--text-secondary)', marginBottom: '8px' }}>
                  The following notes have different content locally and remotely. Both versions will be preserved:
                </div>
                <ul style={{ paddingLeft: '20px', margin: 0 }}>
                  {importDiff.conflictDetails.map((c, i) => (
                    <li key={i} style={{ wordBreak: 'break-all' }}>
                      {c.relativePath} &rarr; <em>{c.conflictPath}</em>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: isMobile ? 'column-reverse' : 'row', justifyContent: 'flex-end', gap: '12px', marginTop: '20px' }}>
              <button
                className="glass-button"
                onClick={() => setIsImportModalOpen(false)}
                disabled={isImportingPackage}
                style={{ width: isMobile ? '100%' : 'auto', minHeight: '44px', justifyContent: 'center' }}
              >
                Cancel
              </button>
              <button
                className="glass-button primary"
                onClick={handleConfirmAuraImport}
                disabled={isImportingPackage}
                style={{ width: isMobile ? '100%' : 'auto', minHeight: '44px', justifyContent: 'center' }}
              >
                {isImportingPackage ? 'Importing & Merging...' : 'Confirm Import & Merge'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Settings;
