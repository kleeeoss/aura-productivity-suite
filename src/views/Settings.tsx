import {
  useSettingsStore,
  DEFAULT_FOCUS_SPACES,
  DEFAULT_DASHBOARD_WIDGETS,
  type FontStyle,
} from '../store/useSettingsStore';
import { useAppStore } from '../store/useAppStore';
import { useSyncStore } from '../store/useSyncStore';
import { useNoteStore } from '../store/useNoteStore';
import { useTaskStore } from '../store/useTaskStore';
import { useProjectStore } from '../store/useProjectStore';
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
  Lock,
  Keyboard,
  FolderOpen,
  ArrowLeft,
} from 'lucide-react';
import { Slider, Checkbox, Select, SegmentedControl } from '../components/ui';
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
    meteredAttachmentThresholdMB, setMeteredAttachmentThresholdMB,
    minimizeToTray, setMinimizeToTray,
    quickNoteShortcut, setQuickNoteShortcut,
    quickCaptureAppendInbox, setQuickCaptureAppendInbox,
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
  const [desktopCategory, setDesktopCategory] = useState<'profile' | 'appearance' | 'focus' | 'vault' | 'sync' | 'data'>('appearance');
  const vaultRootFromNotes = useNoteStore((s) => s.vaultRoot);
  const setVaultRoot = useNoteStore((s) => s.setVaultRoot);
  const [vaultPathInput, setVaultPathInput] = useState(vaultRootFromNotes || 'AURA Notes');
  const [shortcutInput, setShortcutInput] = useState(quickNoteShortcut || 'CommandOrControl+Shift+Space');
  const [shortcutStatus, setShortcutStatus] = useState<string | null>(null);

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
        { key: 'project-storage', store: useProjectStore },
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
    const projectState = useProjectStore.getState();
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
      'project-storage': JSON.stringify({
        state: { projects: projectState.projects },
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
        Promise.resolve(useProjectStore.setState({ projects: [] })),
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
        'project-storage',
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
        Promise.resolve(useProjectStore.setState({ projects: [] })),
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
            minimizeToTray: true,
            quickNoteShortcut: 'CommandOrControl+Shift+Space',
            quickCaptureAppendInbox: false,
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

  const desktopCategories: {
    id: 'profile' | 'appearance' | 'focus' | 'vault' | 'sync' | 'data';
    label: string;
    icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
  }[] = [
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'appearance', label: 'Appearance & Multiverse', icon: Layers },
    { id: 'focus', label: 'Focus & Audio', icon: Clock },
    { id: 'vault', label: 'Notes & Vault', icon: FolderOpen },
    { id: 'sync', label: 'Sync & Backups', icon: Cloud },
    { id: 'data', label: 'Data & Shortcuts', icon: Database },
  ];

  const renderProfileSection = () => (
    <GlassPanel style={{ padding: '20px' }}>
      <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '0 0 16px 0', fontSize: '1.05rem', fontWeight: 600 }}>
        <User size={18} /> Profile
      </h2>
      <div style={{ display: 'flex', gap: '20px', alignItems: 'center', flexWrap: 'wrap' }}>
        <div
          style={{
            width: '68px',
            height: '68px',
            borderRadius: '9999px',
            background: avatar ? `url(${avatar}) center/cover` : 'var(--surface-3)',
            border: '1px solid var(--border-color, var(--glass-border))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.6rem',
            fontWeight: 700,
            color: 'var(--text-primary)',
            flexShrink: 0,
          }}
        >
          {!avatar && userName.charAt(0).toUpperCase()}
        </div>

        <div style={{ flex: 1, minWidth: '200px' }}>
          <label style={{ display: 'block', marginBottom: '6px', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
            Display Name
          </label>
          <input
            type="text"
            className="glass-input"
            value={userName}
            onChange={(e) => setUserName(e.target.value)}
            maxLength={30}
          />
        </div>

        <div style={{ display: 'flex', gap: '8px', flexDirection: 'column' }}>
          <button type="button" className="glass-button" onClick={() => avatarInputRef.current?.click()}>
            <Upload size={15} /> Upload Avatar
          </button>
          {avatar && (
            <button type="button" className="glass-button" style={{ color: 'var(--danger)' }} onClick={() => setAvatar(null)}>
              <Trash2 size={15} /> Remove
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
  );

  const renderAppearanceSection = () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <GlassPanel style={{ padding: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', flexWrap: 'wrap', gap: '8px' }}>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0, fontSize: '1.05rem', fontWeight: 600 }}>
            <Layers size={18} /> Multiverse Visual Engine
          </h2>
          <span style={{ fontSize: '0.75rem', color: 'var(--accent-primary)', border: '1px solid var(--border-color)', padding: '2px 8px', borderRadius: '4px', fontFamily: 'var(--font-mono)' }}>
            10 Orthogonal Dimensions
          </span>
        </div>
        <p style={{ color: 'var(--text-secondary)', margin: '0 0 16px 0', fontSize: '0.84rem' }}>
          Cohesive design worlds structured across typography, silhouette geometry, shadows, surfaces, and telemetry.
        </p>

        <div className="settings-multiverse-grid">
          {(Object.keys(THEME_WORLDS) as ThemeWorldId[]).map((id) => {
            const world = THEME_WORLDS[id];
            const isSelected = activeWorld.id === id;
            return (
              <div
                key={id}
                role="button"
                tabIndex={0}
                data-theme-card={id}
                data-selected={isSelected ? 'true' : 'false'}
                aria-pressed={isSelected}
                onClick={() => setTheme(id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setTheme(id);
                  }
                }}
                style={{
                  padding: '12px',
                  borderRadius: world.shapes.radiusSm,
                  border: isSelected ? '2px solid var(--accent-primary)' : '1px solid var(--border-color)',
                  boxShadow: isSelected ? '0 0 0 1px var(--accent-primary)' : 'none',
                  background: isSelected
                    ? 'color-mix(in srgb, var(--accent-primary) 14%, var(--surface-2, var(--glass-bg)))'
                    : 'var(--surface-2, var(--glass-bg))',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                  minWidth: 0,
                  transition: 'border-color 140ms ease, background 140ms ease, box-shadow 140ms ease',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.88rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{world.name}</div>
                    <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{world.subtitle}</div>
                  </div>
                  {isSelected && (
                    <span style={{ fontSize: '0.66rem', background: 'var(--accent-primary)', color: 'var(--text-on-accent, #ffffff)', padding: '2px 6px', borderRadius: '4px', fontWeight: 700, flexShrink: 0, letterSpacing: '0.04em' }}>
                      ACTIVE
                    </span>
                  )}
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                  {world.concept}
                </div>
              </div>
            );
          })}
        </div>

        {/* 10-Dimension Specimen: Typography Roles, Shape/Border/Shadow, Tactile Control & Telemetry */}
        <div
          data-testid="visual-matrix-specimen"
          style={{
            background: 'var(--surface-2, var(--glass-bg))',
            borderRadius: 'var(--shape-radius-sm, 7px)',
            border: '1px solid var(--border-color)',
            padding: '14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            marginBottom: '18px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <span style={{ fontSize: '0.84rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Sparkles size={14} color="var(--accent-primary)" /> Visual Matrix Specimen
            </span>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.74rem', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>
                {activeWorld.name} · {activeWorld.telemetry.style}
              </span>
              {[25, 65, 90].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setPreviewProgress(pct)}
                  className={`glass-button ${previewProgress === pct ? 'primary' : ''}`}
                  style={{ padding: '2px 7px', minBlockSize: '24px', fontSize: '0.7rem' }}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>

          {/* 4 Typography Roles */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))',
              gap: '8px',
            }}
          >
            {[
              { role: 'Display', sample: 'AURA 2.0', family: activeWorld.typography.display, weight: 700 },
              { role: 'Body', sample: 'Readable prose', family: activeWorld.typography.body, weight: 400 },
              { role: 'Mono', sample: '04:25 / 100%', family: activeWorld.typography.mono, weight: 500 },
              { role: 'Accent', sample: 'SYS.ACTIVE', family: activeWorld.typography.accent, weight: 600 },
            ].map((item) => (
              <div
                key={item.role}
                style={{
                  padding: '8px 10px',
                  background: 'var(--surface-0, var(--surface-1))',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--shape-radius-sm, 6px)',
                  minWidth: 0,
                }}
              >
                <div style={{ fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted, var(--text-secondary))' }}>
                  {item.role}
                </div>
                <div
                  style={{
                    fontFamily: item.family,
                    fontWeight: item.weight,
                    fontSize: '0.84rem',
                    marginTop: '3px',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {item.sample}
                </div>
              </div>
            ))}
          </div>

          {/* Shape / Border / Shadow Token Summary + Specimen Control */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '10px',
              padding: '10px 12px',
              background: 'var(--surface-0, var(--surface-1))',
              border: `${activeWorld.linework.borderWidth} ${activeWorld.linework.borderStyle} var(--border-color)`,
              borderRadius: activeWorld.shapes.radiusSm,
              boxShadow: activeWorld.depth.shadow,
            }}
          >
            <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', fontSize: '0.74rem', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>
              <span>Radius: <strong style={{ color: 'var(--text-primary)' }}>{activeWorld.shapes.radius}</strong></span>
              <span>Stroke: <strong style={{ color: 'var(--text-primary)' }}>{activeWorld.linework.borderWidth} {activeWorld.linework.borderStyle}</strong></span>
              <span>Blur: <strong style={{ color: 'var(--text-primary)' }}>{activeWorld.surfaces.blur}</strong></span>
            </div>
            <button
              type="button"
              className="glass-button primary"
              style={{ minBlockSize: '30px', padding: '5px 12px', fontSize: '0.78rem' }}
            >
              Interactive Specimen
            </button>
          </div>

          <div style={{ padding: '10px 12px', background: 'var(--surface-0, var(--surface-1))', border: '1px solid var(--border-color)', borderRadius: 'var(--shape-radius-sm, 6px)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              {(() => {
                const sampleTelemetry = renderThemeTelemetry(previewProgress, theme);
                if (sampleTelemetry.type === 'ascii') {
                  return <div style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-primary)', fontSize: '0.96rem', textAlign: 'center' }}>{sampleTelemetry.rendered}</div>;
                }
                if (sampleTelemetry.type === 'segmented') {
                  return (
                    <div style={{ display: 'flex', gap: '4px', width: '100%' }}>
                      {Array.from({ length: 10 }).map((_, i) => (
                        <div key={i} style={{ flex: 1, height: '8px', background: i < (sampleTelemetry.segmentsActive || 0) ? 'var(--accent-primary)' : 'var(--surface-3)', border: '1px solid var(--border-color)' }} />
                      ))}
                    </div>
                  );
                }
                if (sampleTelemetry.type === '8bit') {
                  return <div style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-primary)', fontSize: '0.86rem', textAlign: 'center' }}>{sampleTelemetry.rendered}</div>;
                }
                if (sampleTelemetry.type === 'caliper') {
                  return (
                    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: 'var(--accent-primary)' }}>
                        <span>000</span><span>{sampleTelemetry.rendered}</span><span>100</span>
                      </div>
                      <div style={{ height: '4px', width: '100%', background: 'var(--surface-3)' }}>
                        <div style={{ height: '100%', width: `${sampleTelemetry.percent}%`, background: 'var(--accent-primary)' }} />
                      </div>
                    </div>
                  );
                }
                return (
                  <div style={{ width: '100%', height: '6px', background: 'var(--surface-3)', borderRadius: '999px', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${sampleTelemetry.percent}%`, background: 'var(--accent-primary)', borderRadius: '999px' }} />
                  </div>
                );
              })()}
            </div>
            <span className="tabular-nums" style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem', color: 'var(--text-secondary)', flexShrink: 0 }}>
              {previewProgress}%
            </span>
          </div>
        </div>

        {/* Flat Grouped Appearance Controls */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(0, 260px) minmax(0, 320px)', gap: '16px', alignItems: 'end' }}>
            <div data-testid="settings-mode-wrap" style={{ maxWidth: isMobile ? '100%' : '260px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                <Moon size={14} /> Color Mode
              </label>
              <SegmentedControl<'light' | 'dark'>
                ariaLabel="Color Mode"
                roleMode="radiogroup"
                value={mode === 'light' ? 'light' : 'dark'}
                onChange={(val) => setMode(val)}
                options={[
                  { value: 'light', label: 'Light' },
                  { value: 'dark', label: 'Dark' },
                ]}
              />
            </div>

            <div style={{ maxWidth: isMobile ? '100%' : '320px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                <Type size={14} /> Typography
              </label>
              <Select
                ariaLabel="Font Style"
                value={font}
                onChange={(v) => setFont(v as FontStyle)}
                options={fonts}
              />
            </div>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <label style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>Accent Color</label>
              {accentColor !== activeWorld.palette.accentPrimary && (
                <button
                  type="button"
                  onClick={() => setAccentColor(activeWorld.palette.accentPrimary)}
                  style={{ background: 'transparent', border: 'none', color: 'var(--accent-primary)', fontSize: '0.78rem', cursor: 'pointer', textDecoration: 'underline' }}
                >
                  Reset to {activeWorld.name}
                </button>
              )}
            </div>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              {['#6366f1', '#3b82f6', '#8b5cf6', '#ec4899', '#f43f5e', '#f97316', '#eab308', '#10b981', '#14b8a6'].map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setAccentColor(color)}
                  aria-label={`Set accent color ${color}`}
                  style={{
                    width: '26px',
                    height: '26px',
                    borderRadius: '999px',
                    background: color,
                    border: 'none',
                    cursor: 'pointer',
                    boxShadow: accentColor === color ? `0 0 0 2px var(--surface-1), 0 0 0 4px ${color}` : 'none',
                  }}
                />
              ))}
            </div>
          </div>

          <div data-testid="settings-scale-wrap" style={{ maxWidth: isMobile ? '100%' : '380px' }}>
            <Slider
              label="UI Scaling"
              value={uiScale}
              min={80}
              max={150}
              step={5}
              formatValue={(v) => `${v}%`}
              onChange={setUiScale}
            />
          </div>

          <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap', paddingTop: '4px' }}>
            <Checkbox label="Disable Animations" checked={disableAnimations} onChange={setDisableAnimations} />
            <Checkbox label="Reduce Motion" checked={reduceMotion} onChange={setReduceMotion} />
          </div>
        </div>
      </GlassPanel>
    </div>
  );

  const renderFocusSection = () => (
    <GlassPanel style={{ padding: '20px' }}>
      <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '0 0 16px 0', fontSize: '1.05rem', fontWeight: 600 }}>
        <Clock size={18} /> Focus & Audio Defaults
      </h2>
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr 1fr', gap: '16px' }}>
        <div>
          <label style={{ display: 'block', marginBottom: '6px', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>Pomodoro (min)</label>
          <input type="number" className="glass-input" value={defaultPomodoroLength} onChange={(e) => setDefaultPomodoroLength(parseInt(e.target.value, 10) || 25)} min="1" max="120" />
        </div>
        <div>
          <label style={{ display: 'block', marginBottom: '6px', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>Short Break (min)</label>
          <input type="number" className="glass-input" value={defaultShortBreakLength} onChange={(e) => setDefaultShortBreakLength(parseInt(e.target.value, 10) || 5)} min="1" max="30" />
        </div>
        <div>
          <label style={{ display: 'block', marginBottom: '6px', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>Long Break (min)</label>
          <input type="number" className="glass-input" value={defaultLongBreakLength} onChange={(e) => setDefaultLongBreakLength(parseInt(e.target.value, 10) || 15)} min="1" max="60" />
        </div>
      </div>
    </GlassPanel>
  );

  const renderRegionSection = () => (
    <GlassPanel style={{ padding: '20px' }}>
      <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '0 0 14px 0', fontSize: '1.05rem', fontWeight: 600 }}>
        <Thermometer size={18} /> Region & Units
      </h2>
      <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
        Temperature Unit
      </label>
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
        <div style={{ display: 'flex', gap: '8px', maxWidth: '340px' }}>
          <button type="button" onClick={() => setTempUnit('celsius')} className={`glass-button ${tempUnit === 'celsius' ? 'primary' : ''}`} style={{ flex: 1 }}>
            Celsius (°C)
          </button>
          <button type="button" onClick={() => setTempUnit('fahrenheit')} className={`glass-button ${tempUnit === 'fahrenheit' ? 'primary' : ''}`} style={{ flex: 1 }}>
            Fahrenheit (°F)
          </button>
        </div>
      )}
    </GlassPanel>
  );

  const renderVaultSection = () => (
    <GlassPanel style={{ padding: '20px' }}>
      <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '0 0 8px 0', fontSize: '1.05rem', fontWeight: 600 }}>
        <FolderOpen size={18} /> Notes & Local Vault
      </h2>
      <p style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', margin: '0 0 16px 0' }}>
        Notes are stored as plain <code>.md</code> files on disk alongside wiki-links and interactive mind map frontmatter.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!vaultPathInput.trim()) return;
          await setVaultRoot(vaultPathInput.trim());
          useSettingsStore.setState({ vaultRoot: vaultPathInput.trim() });
          toast('Vault path updated', 'success');
        }}
        style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}
      >
        <input
          type="text"
          className="glass-input"
          value={vaultPathInput}
          onChange={(e) => setVaultPathInput(e.target.value)}
          placeholder="AURA Notes"
          style={{ flex: 1, minWidth: '220px' }}
        />
        <button type="submit" className="glass-button primary">
          Save Vault Folder
        </button>
      </form>

      <div
        style={{
          marginTop: '18px',
          paddingTop: '16px',
          borderTop: '1px solid var(--border-color, var(--glass-border))',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        <h3 style={{ margin: 0, fontSize: '0.94rem', fontWeight: 600 }}>
          Quick Capture & Desktop Tray
        </h3>

        <Checkbox
          label="Minimize to System Tray instead of quitting when closing main window"
          checked={minimizeToTray}
          onChange={async (checked) => {
            setMinimizeToTray(checked);
            if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
              try {
                const { invoke } = await import('@tauri-apps/api/core');
                await invoke('set_minimize_to_tray', { enabled: checked });
              } catch {
                // Ignore on non-desktop runtimes
              }
            }
          }}
        />

        <Checkbox
          label="Quick Note appends entries to Quick Notes/Inbox.md by default"
          checked={quickCaptureAppendInbox}
          onChange={(checked) => setQuickCaptureAppendInbox(checked)}
        />

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const clean = shortcutInput.trim();
            if (!clean) return;
            setShortcutStatus(null);
            if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
              try {
                const { invoke } = await import('@tauri-apps/api/core');
                await invoke('update_quick_note_shortcut', { shortcut: clean });
                setQuickNoteShortcut(clean);
                toast('Global Quick Note shortcut updated', 'success');
              } catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                setShortcutStatus(`Could not bind hotkey: ${msg}`);
                toast('Hotkey registration conflict', 'error');
              }
            } else {
              setQuickNoteShortcut(clean);
              toast('Shortcut saved (applies on Desktop)', 'info');
            }
          }}
          style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}
        >
          <input
            type="text"
            className="glass-input"
            value={shortcutInput}
            onChange={(e) => setShortcutInput(e.target.value)}
            placeholder="CommandOrControl+Shift+Space"
            aria-label="Global Quick Note Shortcut"
            style={{ flex: 1, minWidth: '220px', fontFamily: 'var(--font-mono)' }}
          />
          <button type="submit" className="glass-button">
            Apply Hotkey
          </button>
        </form>
        {shortcutStatus && (
          <div style={{ fontSize: '0.78rem', color: 'var(--danger)' }}>{shortcutStatus}</div>
        )}
      </div>
    </GlassPanel>
  );

  const renderSyncSection = () => (
    <GlassPanel style={{ padding: '20px' }}>
      <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', justifyContent: 'space-between', alignItems: isMobile ? 'stretch' : 'center', marginBottom: '14px', gap: '10px' }}>
        <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0, fontSize: '1.05rem', fontWeight: 600 }}>
          <Cloud size={18} /> Synchronization & Cloud Sync
        </h2>
        <div
          className="sync-mode-selector"
          style={{
            display: 'flex',
            background: 'var(--surface-2, var(--glass-bg))',
            borderRadius: 'var(--shape-radius-sm, 7px)',
            border: '1px solid var(--border-color, var(--glass-border))',
            padding: '3px',
            gap: '4px',
            width: isMobile ? '100%' : 'auto',
          }}
        >
          <button
            type="button"
            className={`glass-button ${syncMode === 'local-only' ? 'primary' : ''}`}
            style={{ padding: '6px 12px', fontSize: '0.82rem', border: 'none', minBlockSize: '32px', flex: 1, justifyContent: 'center' }}
            onClick={() => setSyncMode('local-only')}
          >
            <HardDrive size={14} /> Local Only
          </button>
          <button
            type="button"
            className={`glass-button ${syncMode === 'google-drive' ? 'primary' : ''}`}
            style={{ padding: '6px 12px', fontSize: '0.82rem', border: 'none', minBlockSize: '32px', flex: 1, justifyContent: 'center' }}
            onClick={() => setSyncMode('google-drive')}
          >
            <Cloud size={14} /> Google Drive (PKCE)
          </button>
        </div>
      </div>

      <p style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', margin: '0 0 16px 0' }}>
        {syncMode === 'google-drive'
          ? 'Bi-directional delta synchronization targeting your private Google Drive app folder with non-destructive 3-way conflict resolution.'
          : 'Local-first architecture. All data remains exclusively on this device. Switch to Google Drive to synchronize across desktop and mobile.'}
      </p>

      {syncMode === 'google-drive' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '18px' }}>
          {userEmail ? (
            <div style={{ background: 'var(--surface-2, var(--glass-hover))', border: '1px solid var(--border-color, var(--glass-border))', borderRadius: 'var(--shape-radius, 10px)', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ width: '34px', height: '34px', borderRadius: '50%', background: 'var(--surface-3, rgba(99, 102, 241, 0.2))', color: 'var(--accent-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600 }}>
                    {userDisplayName ? userDisplayName[0].toUpperCase() : 'G'}
                  </div>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>{userDisplayName || 'Google Account'}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{userEmail}</div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '8px' }}>
                  <button type="button" className="glass-button primary" onClick={() => syncNow()} disabled={syncStatus === 'syncing'}>
                    <RefreshCw size={14} style={syncStatus === 'syncing' ? { animation: 'spin 1.5s linear infinite' } : undefined} />
                    {syncStatus === 'syncing' ? 'Syncing...' : 'Sync Now'}
                  </button>
                  <button type="button" className="glass-button" style={{ color: 'var(--danger)' }} onClick={() => disableDriveSync()}>
                    Disconnect
                  </button>
                </div>
              </div>

              {quotaTotalBytes > 0 && (
                <div>
                  <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    <span>Drive Storage Quota</span>
                    <span>{(quotaUsageBytes / (1024 * 1024 * 1024)).toFixed(2)} GB of {(quotaTotalBytes / (1024 * 1024 * 1024)).toFixed(2)} GB used</span>
                  </div>
                  <div style={{ width: '100%', height: '6px', background: 'rgba(148,163,184,0.18)', borderRadius: '3px', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${Math.min(100, Math.round((quotaUsageBytes / quotaTotalBytes) * 100))}%`, background: 'var(--accent-primary)' }} />
                  </div>
                </div>
              )}

              {lastSyncedAt && (
                <div className="tabular-nums" style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                  Last synchronized: {new Date(lastSyncedAt).toLocaleString()}
                </div>
              )}
              {isMeteredPaused && (
                <div style={{ fontSize: '0.78rem', color: 'var(--warning)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <WifiOff size={14} /> Large attachments paused on metered network.
                </div>
              )}
              {syncError && (
                <div style={{ fontSize: '0.8rem', color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <AlertTriangle size={14} /> {syncError}
                </div>
              )}
            </div>
          ) : isAuthorizing ? (
            <div style={{ background: 'var(--surface-2, var(--glass-hover))', border: '1px solid var(--accent-primary)', borderRadius: 'var(--shape-radius, 10px)', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <RefreshCw size={20} style={{ animation: 'spin 1.5s linear infinite', color: 'var(--accent-primary)' }} />
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.96rem' }}>Waiting for Google Authorization...</div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    Sign in with your Google Account and grant Drive permissions in the opened browser window.
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {authUrl && (
                  <>
                    <button type="button" className="glass-button" onClick={() => oAuthManager.openAuthUrl(authUrl)}>
                      <ExternalLink size={14} /> Re-open Sign-In Page
                    </button>
                    <button type="button" className="glass-button" onClick={() => handleCopyAuthUrl(authUrl)}>
                      {copiedLink ? <Check size={14} style={{ color: 'var(--success)' }} /> : <Copy size={14} />}
                      {copiedLink ? 'Copied Link!' : 'Copy Link'}
                    </button>
                  </>
                )}
                <button type="button" className="glass-button" onClick={() => cancelOAuthFlow()}>Cancel</button>
              </div>

              <div style={{ borderTop: '1px solid var(--border-color, var(--glass-border))', paddingTop: '12px' }}>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                  Browser stuck on <strong>127.0.0.1 refused to connect</strong>? Copy the full URL from your browser address bar below:
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input type="text" className="glass-input" placeholder="Paste http://127.0.0.1:42813/oauth2callback?code=... or code" value={manualCodeInput} onChange={(e) => setManualCodeInput(e.target.value)} />
                  <button type="button" className="glass-button primary" onClick={handleSubmitManualCode} disabled={isSubmittingCode}>
                    {isSubmittingCode ? 'Connecting...' : 'Complete Sign-In'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div style={{ background: 'var(--surface-2, var(--glass-hover))', border: '1px solid var(--border-color, var(--glass-border))', borderRadius: 'var(--shape-radius, 10px)', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Cloud size={16} color="var(--accent-primary)" /> Connect Google Drive
                  </div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    Authorize AURA to synchronize your markdown notes, tasks, habits, and settings with your private Google Drive app folder.
                  </div>
                </div>
                <button type="button" className="glass-button primary" onClick={() => initiateOAuthFlow()}>
                  <LogIn size={15} /> Sign in with Google
                </button>
              </div>

              {syncError && (
                <div style={{ fontSize: '0.82rem', color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(239, 68, 68, 0.1)', padding: '8px 12px', borderRadius: '7px' }}>
                  <AlertTriangle size={15} />
                  <div style={{ flex: 1 }}>{syncError}</div>
                  <button type="button" className="glass-button" onClick={() => initiateOAuthFlow()}>Retry</button>
                </div>
              )}

              <div>
                <button
                  type="button"
                  style={{ background: 'none', border: 'none', color: 'var(--accent-primary)', cursor: 'pointer', fontSize: '0.8rem', padding: 0, textDecoration: 'underline' }}
                  onClick={() => setShowManualCodeEntry(!showManualCodeEntry)}
                >
                  {showManualCodeEntry ? 'Hide manual code entry' : 'Trouble signing in? Enter authorization code or URL manually'}
                </button>

                {showManualCodeEntry && (
                  <div style={{ marginTop: '8px', display: 'flex', gap: '8px' }}>
                    <input type="text" className="glass-input" placeholder="Paste http://127.0.0.1:42813/oauth2callback?code=... or authorization code" value={manualCodeInput} onChange={(e) => setManualCodeInput(e.target.value)} />
                    <button type="button" className="glass-button primary" onClick={handleSubmitManualCode} disabled={isSubmittingCode}>
                      {isSubmittingCode ? 'Connecting...' : 'Submit'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Custom OAuth Credentials */}
          <div style={{ background: 'var(--surface-2, var(--glass-hover))', border: '1px solid var(--border-color, var(--glass-border))', borderRadius: 'var(--shape-radius, 10px)', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <div style={{ fontWeight: 600, fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Key size={15} /> Google Cloud OAuth 2.0 Credentials (PKCE)
              </div>
              <button type="button" className="glass-button" style={{ fontSize: '0.78rem', padding: '4px 10px', minBlockSize: '30px' }} onClick={() => setShowSetupGuide(!showSetupGuide)}>
                <HelpCircle size={13} /> {showSetupGuide ? 'Hide Setup Guide' : 'Google Cloud Setup Guide (3 mins)'}
              </button>
            </div>

            {!customClientId && (
              <div style={{ fontSize: '0.8rem', color: 'var(--warning)', background: 'rgba(234, 179, 8, 0.1)', padding: '9px 12px', borderRadius: '7px', lineHeight: 1.4, display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
                <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: '2px' }} />
                <span>
                  <strong>Google Cloud Client ID Required:</strong> AURA does not ship with centralized shared credentials. Enter your own Google Cloud Console OAuth 2.0 Client ID below.
                </span>
              </div>
            )}

            {showSetupGuide && (
              <div style={{ background: 'rgba(0, 0, 0, 0.25)', border: '1px solid var(--border-color)', borderRadius: '7px', padding: '12px', fontSize: '0.8rem', lineHeight: 1.55, color: 'var(--text-secondary)' }}>
                <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '6px' }}>How to create your free Google Cloud OAuth 2.0 Client ID:</div>
                <ol style={{ margin: 0, paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <li>Open <a href="https://console.cloud.google.com/" target="_blank" rel="noreferrer" style={{ color: 'var(--accent-primary)' }}>Google Cloud Console</a> and create a project.</li>
                  <li>Enable <strong>Google Drive API</strong> under APIs &amp; Services.</li>
                  <li>Configure OAuth Consent Screen (<code>.../auth/drive.file</code> scope) and add your email as a Test User.</li>
                  <li>Create OAuth client ID (Desktop App or Web application) with redirect URI <code>http://127.0.0.1:42813/oauth2callback</code>.</li>
                  <li>Copy your <code>.apps.googleusercontent.com</code> Client ID below.</li>
                </ol>
                <div style={{ marginTop: '8px', fontSize: '0.76rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Lock size={12} /> <strong>Security (RFC 8252 PKCE):</strong> SHA-256 S256 code verifiers generated locally; no client secret stored.
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: '8px' }}>
              <input type="text" className="glass-input" placeholder="e.g. 123456789012-abcde...apps.googleusercontent.com" value={customClientIdInput} onChange={(e) => setCustomClientIdInput(e.target.value)} />
              <button type="button" className="glass-button" style={{ whiteSpace: 'nowrap' }} onClick={handleSaveCustomClientId}>
                Save Client ID
              </button>
            </div>
            <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
              {customClientId && customClientId.endsWith('.apps.googleusercontent.com') ? (
                <span style={{ color: 'var(--success)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <Check size={13} /> Active OAuth Client ID configured.
                </span>
              ) : (
                'RFC 8252 PKCE compatible.'
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <Checkbox
              label="Pause large attachments on metered / mobile connections"
              checked={pauseLargeAttachmentsOnMetered}
              onChange={setPauseLargeAttachmentsOnMetered}
            />
            {pauseLargeAttachmentsOnMetered && (
              <Slider
                label="Attachment Size Limit (MB)"
                value={meteredAttachmentThresholdMB}
                min={5}
                max={100}
                step={5}
                formatValue={(v) => `${v} MB`}
                onChange={setMeteredAttachmentThresholdMB}
              />
            )}
          </div>

          {conflicts.length > 0 && (
            <div style={{ background: 'rgba(249, 115, 22, 0.12)', border: '1px solid rgba(249, 115, 22, 0.3)', borderRadius: '8px', padding: '12px' }}>
              <div style={{ fontWeight: 600, color: '#f97316', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <AlertTriangle size={15} /> Active File Conflicts ({conflicts.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {conflicts.map((conflict) => (
                  <div key={conflict.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem', background: 'rgba(0,0,0,0.2)', padding: '6px 10px', borderRadius: '6px' }}>
                    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <div>Original: {conflict.originalPath}</div>
                      <div style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>Preserved: {conflict.conflictPath}</div>
                    </div>
                    <button type="button" className="glass-button" onClick={() => resolveConflict(conflict.id)}>Dismiss</button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Portable Workspace Packages */}
      <div style={{ borderTop: '1px solid var(--border-color, var(--glass-border))', paddingTop: '16px', marginTop: '8px' }}>
        <h3 style={{ fontSize: '0.96rem', display: 'flex', alignItems: 'center', gap: '8px', margin: '0 0 6px 0' }}>
          <Package size={16} /> Portable Workspace Packages (.zip / .aura-sync)
        </h3>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', margin: '0 0 12px 0' }}>
          Export or import your complete workspace (Markdown notes, tasks, habits, journal, and settings) in a verified self-contained archive.
        </p>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ width: '240px' }}>
            <Select
              ariaLabel="Package Export Format"
              value={packageExportFormat}
              onChange={(val) => setPackageExportFormat(val as 'zip' | 'aura-sync')}
              options={[
                { value: 'zip', label: 'Standard ZIP (.zip)' },
                { value: 'aura-sync', label: 'AURA Sync (.aura-sync)' },
              ]}
            />
          </div>

          <button type="button" className="glass-button primary" onClick={handleExportAuraPackage} disabled={isExportingPackage}>
            <Download size={15} /> {isExportingPackage ? 'Exporting...' : `Export Workspace (${packageExportFormat === 'zip' ? '.zip' : '.aura-sync'})`}
          </button>
          <button type="button" className="glass-button" onClick={() => auraFileInputRef.current?.click()}>
            <Upload size={15} /> Import Package (.zip / .aura-sync)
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
  );

  const renderDataSection = () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <GlassPanel style={{ padding: '20px' }}>
        <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '0 0 8px 0', fontSize: '1.05rem', fontWeight: 600 }}>
          <Database size={18} /> Browser Storage & Reset
        </h2>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', margin: '0 0 14px 0' }}>
          Direct raw JSON database export or application factory reset.
        </p>

        <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', gap: '10px', flexWrap: 'wrap' }}>
          <button type="button" className="glass-button" onClick={handleExport}>
            <Download size={15} /> Export Raw JSON
          </button>
          <button type="button" className="glass-button" onClick={() => fileInputRef.current?.click()}>
            <Upload size={15} /> Import Raw JSON
          </button>
          <button type="button" className="glass-button" style={{ color: 'var(--warning)' }} onClick={handleClearData}>
            <RotateCcw size={15} /> Clear Data
          </button>
          <button type="button" className="glass-button" style={{ color: 'var(--danger)' }} onClick={handleResetApp}>
            <AlertTriangle size={15} /> Reset App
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

      <GlassPanel style={{ padding: '20px' }}>
        <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '0 0 14px 0', fontSize: '1.05rem', fontWeight: 600 }}>
          <Keyboard size={18} /> Keyboard Shortcuts
        </h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px', fontSize: '0.84rem' }}>
          {[
            ['Command Palette', 'Ctrl / Cmd + K'],
            ['Note Quick Switcher', 'Ctrl / Cmd + O'],
            ['Cycle Note Mode', 'Ctrl / Cmd + E'],
            ['Note Fullscreen', 'F11 / Ctrl+Shift+F'],
            ['Switch Focus Space', 'Ctrl / Cmd + 1..3'],
            ['Global Quick Note', quickNoteShortcut || 'Ctrl+Shift+Space'],
          ].map(([label, keys]) => (
            <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: 'var(--surface-2, var(--glass-bg))', borderRadius: '7px', border: '1px solid var(--border-color, var(--glass-border))' }}>
              <span style={{ color: 'var(--text-secondary)' }}>{label}</span>
              <kbd style={{ fontFamily: 'var(--font-mono)', fontSize: '0.76rem', background: 'var(--surface-3, rgba(255,255,255,0.06))', padding: '2px 6px', borderRadius: '4px' }}>
                {keys}
              </kbd>
            </div>
          ))}
        </div>
      </GlassPanel>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', height: '100%', minHeight: 0 }}>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          paddingBottom: '12px',
          borderBottom: '1px solid var(--border-color, var(--glass-border))',
          flexShrink: 0,
        }}
      >
        <SettingsIcon size={20} style={{ color: 'var(--accent-primary)' }} />
        <h1 style={{ fontSize: isMobile ? '1.35rem' : '1.5rem', margin: 0, fontWeight: 600 }}>Settings</h1>
      </header>

      {isMobile ? (
        <>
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
              flexShrink: 0,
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
                onClick={() => setMobileSubpage(tab.id as typeof mobileSubpage)}
                className={`glass-button ${mobileSubpage === tab.id ? 'primary' : ''}`}
                style={{
                  fontSize: '0.8rem',
                  padding: '6px 12px',
                  whiteSpace: 'nowrap',
                  borderRadius: '999px',
                  minHeight: '36px',
                  flexShrink: 0,
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px', paddingBottom: '28px' }}>
            {mobileSubpage !== 'all' && (
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <button
                  type="button"
                  className="glass-button"
                  style={{ minBlockSize: '36px', fontSize: '0.82rem' }}
                  onClick={() => setMobileSubpage('all')}
                >
                  <ArrowLeft size={14} /> All Settings
                </button>
              </div>
            )}
            {mobileSubpage === 'all' && renderProfileSection()}
            {(mobileSubpage === 'all' || mobileSubpage === 'appearance') && renderAppearanceSection()}
            {(mobileSubpage === 'all' || mobileSubpage === 'focus') && renderFocusSection()}
            {(mobileSubpage === 'all' || mobileSubpage === 'region') && renderRegionSection()}
            {mobileSubpage === 'all' && renderVaultSection()}
            {(mobileSubpage === 'all' || mobileSubpage === 'sync') && renderSyncSection()}
            {(mobileSubpage === 'all' || mobileSubpage === 'data') && renderDataSection()}
          </div>
        </>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '230px minmax(0, 1fr)',
            gap: '20px',
            flex: 1,
            minHeight: 0,
          }}
        >
          <nav
            aria-label="Settings Navigation"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
              paddingRight: '8px',
              borderRight: '1px solid var(--border-color, var(--glass-border))',
            }}
          >
            {desktopCategories.map((cat) => {
              const Icon = cat.icon;
              const isSelected = desktopCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  className={`aura-nav-item ${isSelected ? 'is-active' : ''}`}
                  aria-current={isSelected ? 'page' : undefined}
                  onClick={() => setDesktopCategory(cat.id)}
                >
                  <Icon size={16} strokeWidth={1.75} />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </nav>

          <div style={{ overflowY: 'auto', minHeight: 0, paddingBottom: '28px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {desktopCategory === 'profile' && renderProfileSection()}
            {desktopCategory === 'appearance' && renderAppearanceSection()}
            {desktopCategory === 'focus' && (
              <>
                {renderFocusSection()}
                {renderRegionSection()}
              </>
            )}
            {desktopCategory === 'vault' && renderVaultSection()}
            {desktopCategory === 'sync' && renderSyncSection()}
            {desktopCategory === 'data' && renderDataSection()}
          </div>
        </div>
      )}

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
