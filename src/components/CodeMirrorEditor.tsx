import React, { useEffect, useRef } from 'react';
import { EditorState } from '@codemirror/state';
import {
  EditorView,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  placeholder as cmPlaceholder,
} from '@codemirror/view';
import { defaultKeymap, indentWithTab, history, historyKeymap } from '@codemirror/commands';
import { markdown, markdownKeymap } from '@codemirror/lang-markdown';
import { bracketMatching, syntaxHighlighting, defaultHighlightStyle } from '@codemirror/language';

export interface SlashTriggerPayload {
  query: string;
  from: number;
  to: number;
  coords: { top: number; left: number };
}

interface CodeMirrorEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  scrollToLine?: number | null;
  onScrollComplete?: () => void;
  onImagePaste?: (file: File) => void | Promise<void>;
  onSlashTriggerChange?: (trigger: SlashTriggerPayload | null) => void;
  onRegisterInsertHelper?: (
    helper: ((from: number, to: number, snippet: string) => void) | null
  ) => void;
}

export const CodeMirrorEditor: React.FC<CodeMirrorEditorProps> = ({
  value,
  onChange,
  placeholder = 'Write note in Markdown...',
  className = '',
  scrollToLine = null,
  onScrollComplete,
  onImagePaste,
  onSlashTriggerChange,
  onRegisterInsertHelper,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const isUpdatingRef = useRef(false);
  const onChangeRef = useRef(onChange);
  const onImagePasteRef = useRef(onImagePaste);
  const onSlashTriggerChangeRef = useRef(onSlashTriggerChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    onImagePasteRef.current = onImagePaste;
  }, [onImagePaste]);

  useEffect(() => {
    onSlashTriggerChangeRef.current = onSlashTriggerChange;
  }, [onSlashTriggerChange]);

  useEffect(() => {
    if (!containerRef.current) return;

    const baseTheme = EditorView.theme({
      '&': {
        height: '100%',
        fontSize: '0.95rem',
      },
      '.cm-scroller': {
        overflow: 'auto',
        fontFamily: 'var(--font-mono, monospace)',
      },
      '.cm-content': {
        caretColor: 'var(--accent-primary, #6366f1)',
        padding: '16px',
        lineHeight: '1.6',
        color: 'var(--text-primary, #f8fafc)',
      },
      '.cm-gutters': {
        backgroundColor: 'var(--surface-2, rgba(0, 0, 0, 0.2))',
        color: 'var(--text-secondary, #94a3b8)',
        borderRight: '1px solid var(--border-color, var(--glass-border, rgba(255, 255, 255, 0.12)))',
      },
      '.cm-activeLine': {
        backgroundColor: 'var(--surface-2, rgba(255, 255, 255, 0.04))',
      },
      '.cm-activeLineGutter': {
        backgroundColor: 'var(--surface-3, rgba(255, 255, 255, 0.08))',
        color: 'var(--text-primary, #f8fafc)',
      },
      '&.cm-focused .cm-cursor': {
        borderLeftColor: 'var(--accent-primary, #6366f1)',
      },
      '&.cm-focused .cm-selectionBackground, ::selection': {
        backgroundColor: 'rgba(99, 102, 241, 0.3) !important',
      },
    });

    const updateListener = EditorView.updateListener.of((update) => {
      if (update.docChanged && !isUpdatingRef.current) {
        const docString = update.state.doc.toString();
        onChangeRef.current(docString);
      }

      if (onSlashTriggerChangeRef.current && (update.docChanged || update.selectionSet)) {
        const head = update.state.selection.main.head;
        const line = update.state.doc.lineAt(head);
        const beforeCursor = line.text.slice(0, head - line.from);
        const slashMatch = beforeCursor.match(/(?:^|\s)(\/([a-zA-Z0-9_-]*))$/);
        if (slashMatch) {
          const fullToken = slashMatch[1];
          const query = slashMatch[2] || '';
          const from = head - fullToken.length;
          const coords = update.view.coordsAtPos(head);
          if (coords) {
            onSlashTriggerChangeRef.current({
              query,
              from,
              to: head,
              coords: { top: coords.bottom, left: coords.left },
            });
          }
        } else {
          onSlashTriggerChangeRef.current(null);
        }
      }
    });

    const imageDomHandlers = EditorView.domEventHandlers({
      paste: (event) => {
        const handler = onImagePasteRef.current;
        if (!handler) return false;
        const files: File[] = [];
        const items = event.clipboardData?.items;
        if (items) {
          for (let i = 0; i < items.length; i++) {
            const item = items[i];
            if (item.type.startsWith('image/')) {
              const file = item.getAsFile();
              if (file) files.push(file);
            }
          }
        }
        if (files.length === 0 && event.clipboardData?.files) {
          for (let i = 0; i < event.clipboardData.files.length; i++) {
            const file = event.clipboardData.files[i];
            if (file.type.startsWith('image/')) files.push(file);
          }
        }
        if (files.length > 0) {
          event.preventDefault();
          void Promise.resolve(handler(files[0]));
          return true;
        }
        return false;
      },
      drop: (event) => {
        const handler = onImagePasteRef.current;
        if (!handler) return false;
        const files = event.dataTransfer?.files;
        if (files && files.length > 0 && files[0].type.startsWith('image/')) {
          event.preventDefault();
          void Promise.resolve(handler(files[0]));
          return true;
        }
        return false;
      },
    });

    const startState = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        bracketMatching(),
        syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
        markdown(),
        baseTheme,
        cmPlaceholder(placeholder),
        keymap.of([indentWithTab, ...markdownKeymap, ...defaultKeymap, ...historyKeymap]),
        updateListener,
        imageDomHandlers,
      ],
    });

    const view = new EditorView({
      state: startState,
      parent: containerRef.current,
    });

    viewRef.current = view;

    onRegisterInsertHelper?.((from: number, to: number, snippet: string) => {
      const currentView = viewRef.current;
      if (!currentView) return;
      const safeFrom = Math.max(0, Math.min(from, currentView.state.doc.length));
      const safeTo = Math.max(safeFrom, Math.min(to, currentView.state.doc.length));
      currentView.dispatch({
        changes: { from: safeFrom, to: safeTo, insert: snippet },
        selection: { anchor: safeFrom + snippet.length },
      });
      currentView.focus();
      onSlashTriggerChangeRef.current?.(null);
    });

    return () => {
      onRegisterInsertHelper?.(null);
      view.destroy();
      viewRef.current = null;
    };
    // Initialize once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !scrollToLine) return;
    const clampedLine = Math.max(1, Math.min(scrollToLine, view.state.doc.lines));
    const lineInfo = view.state.doc.line(clampedLine);
    view.dispatch({
      selection: { anchor: lineInfo.from },
      effects: EditorView.scrollIntoView(lineInfo.from, { y: 'start' }),
    });
    view.focus();
    onScrollComplete?.();
  }, [scrollToLine, onScrollComplete]);

  // Update doc if value prop changes externally
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;

    const currentDoc = view.state.doc.toString();
    if (currentDoc !== value) {
      isUpdatingRef.current = true;
      view.dispatch({
        changes: {
          from: 0,
          to: currentDoc.length,
          insert: value,
        },
      });
      isUpdatingRef.current = false;
    }
  }, [value]);

  return (
    <div
      ref={containerRef}
      className={`editor-pane ${className}`}
      style={{
        height: '100%',
        minWidth: 0,
        overflow: 'hidden',
        background: 'var(--glass-bg)',
        borderRadius: '8px',
        border: '1px solid var(--glass-border)',
      }}
    />
  );
};
