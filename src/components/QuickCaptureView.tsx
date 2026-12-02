import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  FileText,
  Pin,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { format } from 'date-fns';
import { useTaskStore } from '../store/useTaskStore';
import { useProjectStore } from '../store/useProjectStore';
import { useNoteStore } from '../store/useNoteStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { parseFrontmatter, serializeFrontmatter } from '../storage/frontmatter';
import { resolveUniquePath } from '../utils/notesMigration';
import { formatRecurrenceLabel, resolveNaturalTaskFields } from '../utils/taskParser';
import { useToast } from '../contexts/ToastContext';

interface QuickCaptureViewProps {
  isStandaloneWindow?: boolean;
  initialMode?: 'note' | 'task';
  onClose?: () => void;
}

const isTauriRuntime = (): boolean =>
  typeof window !== 'undefined' &&
  ('__TAURI_INTERNALS__' in window || '__TAURI__' in window);

async function notifyCaptureUpdated(kind: 'note' | 'task') {
  window.dispatchEvent(new CustomEvent('aura:quick-capture-updated', { detail: { kind } }));
  if (!isTauriRuntime()) return;
  try {
    const { emit } = await import('@tauri-apps/api/event');
    await emit('aura:quick-capture-updated', { kind });
  } catch {
    // Web / test environment
  }
}

async function hideStandaloneWindow() {
  if (!isTauriRuntime()) return;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().hide();
  } catch {
    // Fallback outside Tauri
  }
}

export const QuickCaptureView: React.FC<QuickCaptureViewProps> = ({
  isStandaloneWindow = false,
  initialMode = 'note',
  onClose,
}) => {
  const [captureMode, setCaptureMode] = useState<'note' | 'task'>(initialMode);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [taskInput, setTaskInput] = useState('');
  const [literalMode, setLiteralMode] = useState(false);
  const [isAlwaysOnTop, setIsAlwaysOnTop] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const projects = useProjectStore((s) => s.projects);
  const appendInbox = useSettingsStore((s) => s.quickCaptureAppendInbox);
  const setAppendInbox = useSettingsStore((s) => s.setQuickCaptureAppendInbox);
  const { toast } = useToast();

  // Guard #1: Rehydrate SQLite state whenever pre-warmed window focuses or opens
  useEffect(() => {
    const rehydrateStores = () => {
      void Promise.all([
        useTaskStore.persist.rehydrate(),
        useProjectStore.persist.rehydrate(),
        useSettingsStore.persist.rehydrate(),
      ]);
    };

    rehydrateStores();
    window.addEventListener('focus', rehydrateStores);

    let unlistenFocus: (() => void) | undefined;
    let unlistenSettings: (() => void) | undefined;

    if (isTauriRuntime()) {
      void (async () => {
        try {
          const { getCurrentWindow } = await import('@tauri-apps/api/window');
          const { listen } = await import('@tauri-apps/api/event');
          const win = getCurrentWindow();
          unlistenFocus = await win.onFocusChanged(({ payload: focused }) => {
            if (focused) rehydrateStores();
          });
          unlistenSettings = await listen('aura:settings-changed', () => {
            void useSettingsStore.persist.rehydrate();
          });
        } catch {
          // Ignore outside desktop runtime
        }
      })();
    }

    return () => {
      window.removeEventListener('focus', rehydrateStores);
      unlistenFocus?.();
      unlistenSettings?.();
    };
  }, []);

  const parsedPreview = useMemo(() => {
    if (literalMode || !taskInput.trim()) return null;
    return resolveNaturalTaskFields(taskInput, projects);
  }, [taskInput, literalMode, projects]);

  const handleClose = async () => {
    if (isStandaloneWindow) {
      await hideStandaloneWindow();
    } else {
      onClose?.();
    }
  };

  const toggleAlwaysOnTop = async () => {
    const next = !isAlwaysOnTop;
    setIsAlwaysOnTop(next);
    if (!isTauriRuntime()) return;
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().setAlwaysOnTop(next);
    } catch {
      // Ignore if unsupported
    }
  };

  const handleSaveNote = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!noteBody.trim() && !noteTitle.trim()) return;
    setIsSaving(true);
    try {
      const noteState = useNoteStore.getState();
      const driver = noteState.driver;
      await driver.init(noteState.vaultRoot || 'AURA Notes');
      await driver.createFolder('Quick Notes').catch(() => {});

      const now = new Date();
      const body = noteBody.trim();

      if (appendInbox) {
        const inboxPath = 'Quick Notes/Inbox.md';
        let existingFrontmatter: Record<string, unknown> = {
          id: 'quick-notes-inbox',
          title: 'Inbox',
          tags: ['quick-note', 'inbox'],
          updated: now.toISOString(),
        };
        let existingBody = '# Quick Notes Inbox\n';

        try {
          const raw = await driver.readFile(inboxPath);
          const parsed = parseFrontmatter(raw);
          if (Object.keys(parsed.frontmatter).length > 0) {
            existingFrontmatter = {
              ...parsed.frontmatter,
              updated: now.toISOString(),
            };
          }
          existingBody = parsed.content;
        } catch {
          // Initialize new Inbox.md cleanly
        }

        const stamp = format(now, 'yyyy-MM-dd HH:mm');
        const heading = noteTitle.trim() ? `${stamp} — ${noteTitle.trim()}` : stamp;
        const appended = `${existingBody.trimEnd()}\n\n### ${heading}\n${body}\n`;
        await driver.writeFile(inboxPath, serializeFrontmatter(existingFrontmatter, appended));
      } else {
        const title = noteTitle.trim() || `Quick Note ${format(now, 'yyyy-MM-dd HH-mm')}`;
        const frontmatter = {
          id: crypto.randomUUID(),
          title,
          tags: ['quick-note'],
          created: now.toISOString(),
          updated: now.toISOString(),
          pinned: false,
          favorite: false,
        };
        const full = serializeFrontmatter(frontmatter, body);
        const { path } = await resolveUniquePath(driver, 'Quick Notes', title, full);
        await driver.writeFile(path, full);
      }

      await useNoteStore.getState().scanVaultFiles();
      await notifyCaptureUpdated('note');
      setNoteTitle('');
      setNoteBody('');
      toast(appendInbox ? 'Appended to Quick Notes/Inbox.md' : 'Quick note saved', 'success');
      if (isStandaloneWindow) {
        await hideStandaloneWindow();
      } else {
        onClose?.();
      }
    } catch (err) {
      console.error('Quick Note error:', err);
      toast('Failed to save quick note', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveTask = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!taskInput.trim()) return;
    setIsSaving(true);
    try {
      // Critical Guard #1: Rehydrate SQLite snapshots immediately prior to mutating so pre-warmed
      // secondary WebView never overwrites tasks created in the main window.
      await Promise.all([
        useTaskStore.persist.rehydrate(),
        useProjectStore.persist.rehydrate(),
        useSettingsStore.persist.rehydrate(),
      ]);

      const freshProjects = useProjectStore.getState().projects;
      const parsed = literalMode
        ? {
            title: taskInput.trim(),
            dueDate: null,
            priority: 'medium' as const,
            projectId: null,
            projectName: null,
            tags: [],
            recurrence: null,
          }
        : resolveNaturalTaskFields(taskInput, freshProjects);

      useTaskStore.getState().addTask({
        title: parsed.title || taskInput.trim(),
        description: '',
        status: 'todo',
        priority: parsed.priority,
        projectId: parsed.projectId,
        category: parsed.projectName || 'General',
        dueDate: parsed.dueDate,
        estimatedDuration: null,
        tags: parsed.tags,
        notes: '',
        subtasks: [],
        recurrence: parsed.recurrence,
      });

      await notifyCaptureUpdated('task');
      setTaskInput('');
      toast('Quick task added', 'success');
      if (isStandaloneWindow) {
        await hideStandaloneWindow();
      } else {
        onClose?.();
      }
    } catch (err) {
      console.error('Quick Task error:', err);
      toast('Failed to create quick task', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      void handleClose();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      if (captureMode === 'note') {
        void handleSaveNote();
      } else {
        void handleSaveTask();
      }
    }
  };

  return (
    <div
      onKeyDown={handleKeyDown}
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: isStandaloneWindow ? '100vh' : 'auto',
        width: '100%',
        background: 'var(--bg-primary, #0f172a)',
        color: 'var(--text-primary)',
        padding: '14px',
        gap: '12px',
        boxSizing: 'border-box',
      }}
    >
      <div
        data-tauri-drag-region={isStandaloneWindow ? true : undefined}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          paddingBottom: '8px',
          borderBottom: '1px solid var(--border-color, var(--glass-border))',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Sparkles size={15} style={{ color: 'var(--accent-primary)' }} />
          <span style={{ fontWeight: 700, fontSize: '0.92rem' }}>AURA Quick Capture</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {isStandaloneWindow && (
            <button
              type="button"
              className={`glass-button ${isAlwaysOnTop ? 'primary' : ''}`}
              onClick={() => void toggleAlwaysOnTop()}
              title="Toggle Always on Top"
              aria-label="Toggle Always on Top"
              style={{ padding: '4px 8px', minBlockSize: '28px', fontSize: '0.74rem' }}
            >
              <Pin size={12} />
            </button>
          )}
          <button
            type="button"
            className="glass-button"
            onClick={() => void handleClose()}
            aria-label="Close Quick Capture"
            style={{ padding: '4px 8px', minBlockSize: '28px', border: 'none', background: 'transparent' }}
          >
            <X size={15} />
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '6px' }}>
        <button
          type="button"
          className={`glass-button ${captureMode === 'note' ? 'primary' : ''}`}
          onClick={() => setCaptureMode('note')}
          style={{ flex: 1, justifyContent: 'center', minBlockSize: '36px', fontSize: '0.84rem' }}
        >
          <FileText size={14} /> Quick Note
        </button>
        <button
          type="button"
          className={`glass-button ${captureMode === 'task' ? 'primary' : ''}`}
          onClick={() => setCaptureMode('task')}
          style={{ flex: 1, justifyContent: 'center', minBlockSize: '36px', fontSize: '0.84rem' }}
        >
          <CheckSquare size={14} /> Quick Task
        </button>
      </div>

      {captureMode === 'note' ? (
        <form onSubmit={handleSaveNote} style={{ display: 'flex', flexDirection: 'column', gap: '10px', flex: 1 }}>
          <input
            type="text"
            className="glass-input"
            value={noteTitle}
            onChange={(e) => setNoteTitle(e.target.value)}
            placeholder="Optional note title..."
            aria-label="Quick note title"
          />
          <textarea
            className="glass-input"
            autoFocus
            value={noteBody}
            onChange={(e) => setNoteBody(e.target.value)}
            placeholder="Capture Markdown thought, [[wiki-link]], or checklist..."
            style={{ flex: 1, minHeight: '150px', resize: 'vertical', lineHeight: 1.5 }}
          />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '0.78rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={appendInbox}
                onChange={(e) => setAppendInbox(e.target.checked)}
              />
              <span>Append to Quick Notes/Inbox.md</span>
            </label>
            <button type="submit" className="glass-button primary" disabled={isSaving}>
              <Send size={14} /> Save Note
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={handleSaveTask} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <input
            type="text"
            className="glass-input"
            autoFocus
            value={taskInput}
            onChange={(e) => setTaskInput(e.target.value)}
            placeholder="e.g. Buy milk tomorrow !high @Errands #home every week"
          />

          {parsedPreview && parsedPreview.matchedTokens.length > 0 && (
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
              {parsedPreview.dueDate && (
                <span style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '999px', background: 'var(--surface-2)', border: '1px solid var(--border-color)' }}>
                  Due: {parsedPreview.dueDate}
                </span>
              )}
              {parsedPreview.priority !== 'medium' && (
                <span style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '999px', background: 'var(--surface-2)', border: '1px solid var(--border-color)' }}>
                  {parsedPreview.priority.toUpperCase()}
                </span>
              )}
              {parsedPreview.projectName && (
                <span style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '999px', background: 'var(--surface-2)', border: '1px solid var(--border-color)' }}>
                  @{parsedPreview.projectName}
                </span>
              )}
              {parsedPreview.tags.map((tag) => (
                <span key={tag} style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '999px', background: 'var(--surface-2)' }}>
                  #{tag}
                </span>
              ))}
              {parsedPreview.recurrence && (
                <span style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '999px', background: 'var(--surface-2)', border: '1px solid var(--accent-primary)' }}>
                  {formatRecurrenceLabel(parsedPreview.recurrence)}
                </span>
              )}
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
            <button
              type="button"
              className={`glass-button ${literalMode ? 'primary' : ''}`}
              onClick={() => setLiteralMode((v) => !v)}
              style={{ padding: '4px 10px', minBlockSize: '30px', fontSize: '0.76rem' }}
            >
              Literal {literalMode ? 'ON' : 'OFF'}
            </button>
            <button type="submit" className="glass-button primary" disabled={isSaving}>
              <Send size={14} /> Add Task
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

export default QuickCaptureView;
