import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  getAssetMimeType,
  prepareHtmlPreviewDocument,
  resolveVaultRelativePath,
} from '../../utils/noteDocumentUtils';
import {
  buildHtmlBridgeScript,
  hasPotentialLocalAssets,
  readVaultBinaryAsset,
  resolveHtmlBundleForPreview,
} from '../../utils/htmlAssetResolver';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useNoteStore } from '../../store/useNoteStore';
import { getThemeSurfaceTokens } from '../../utils/multiverseTheme';

interface HtmlPreviewFrameProps {
  title?: string;
  htmlContent: string;
  notePath?: string;
  onNavigateRelativePath?: (resolvedPath: string | null, rawHref: string) => void;
  className?: string;
}

export const HtmlPreviewFrame: React.FC<HtmlPreviewFrameProps> = ({
  title,
  htmlContent,
  notePath,
  onNavigateRelativePath,
  className = '',
}) => {
  const theme = useSettingsStore((s) => s.theme);
  const mode = useSettingsStore((s) => s.mode);
  const accentColor = useSettingsStore((s) => s.accentColor);
  const driver = useNoteStore((s) => s.driver);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const themeColors = useMemo(() => {
    const tokens = getThemeSurfaceTokens(theme, mode);
    return {
      background: tokens.surface0 || '#0f172a',
      color: tokens.textPrimary || '#e2e8f0',
      accent: accentColor || tokens.accentPrimary || '#6366f1',
    };
  }, [theme, mode, accentColor]);

  const needsBundleResolution = useMemo(
    () => Boolean(driver && hasPotentialLocalAssets(htmlContent)),
    [driver, htmlContent]
  );

  const fallbackSrcDoc = useMemo(
    () => prepareHtmlPreviewDocument(htmlContent, themeColors, buildHtmlBridgeScript()),
    [htmlContent, themeColors]
  );

  const [resolvedBundleState, setResolvedBundleState] = useState<{
    key: string;
    srcDoc: string;
  } | null>(null);

  const bundleKey = `${notePath || ''}\u0000${htmlContent}\u0000${themeColors.background}\u0000${themeColors.color}\u0000${themeColors.accent}`;

  useEffect(() => {
    if (!needsBundleResolution || !driver) {
      return;
    }

    let cancelled = false;
    resolveHtmlBundleForPreview(htmlContent, {
      notePath,
      driver,
      themeColors,
    })
      .then((built) => {
        if (!cancelled) {
          setResolvedBundleState({ key: bundleKey, srcDoc: built });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResolvedBundleState({ key: bundleKey, srcDoc: fallbackSrcDoc });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [needsBundleResolution, driver, htmlContent, notePath, themeColors, bundleKey, fallbackSrcDoc]);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      const iframeWindow = iframeRef.current?.contentWindow;
      if (!iframeWindow || event.source !== iframeWindow) return;

      const data = event.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'aura-html-fetch' && typeof data.requestId === 'string') {
        const rawHref = typeof data.href === 'string' ? data.href : '';
        const resolved = resolveVaultRelativePath(notePath, rawHref);
        if (!resolved || !driver) {
          iframeWindow.postMessage(
            {
              type: 'aura-html-fetch-result',
              requestId: data.requestId,
              ok: false,
              status: 404,
              mimeType: 'text/plain',
              bytes: [],
            },
            '*'
          );
          return;
        }

        const bytes = await readVaultBinaryAsset(driver, resolved);
        if (!bytes) {
          iframeWindow.postMessage(
            {
              type: 'aura-html-fetch-result',
              requestId: data.requestId,
              ok: false,
              status: 404,
              mimeType: 'text/plain',
              bytes: [],
            },
            '*'
          );
          return;
        }

        iframeWindow.postMessage(
          {
            type: 'aura-html-fetch-result',
            requestId: data.requestId,
            ok: true,
            status: 200,
            mimeType: getAssetMimeType(resolved),
            bytes: Array.from(bytes),
          },
          '*'
        );
        return;
      }

      if (data.type === 'aura-html-navigate' && typeof data.href === 'string') {
        const resolved = resolveVaultRelativePath(notePath, data.href);
        onNavigateRelativePath?.(resolved, data.href);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [driver, notePath, onNavigateRelativePath]);

  const activeSrcDoc = needsBundleResolution
    ? resolvedBundleState?.key === bundleKey
      ? resolvedBundleState.srcDoc
      : undefined
    : fallbackSrcDoc;

  return (
    <div
      className={`html-preview-pane ${className}`}
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        minHeight: 0,
        minWidth: 0,
        flex: 1,
        overflow: 'hidden',
      }}
    >
      <iframe
        ref={iframeRef}
        data-testid="html-note-preview"
        title={title || 'HTML Note Preview'}
        sandbox="allow-scripts allow-forms allow-popups allow-modals"
        srcDoc={activeSrcDoc}
        style={{
          width: '100%',
          height: '100%',
          flex: 1,
          minHeight: '260px',
          border: '1px solid var(--border-color, var(--glass-border))',
          borderRadius: 'var(--shape-radius-sm, 8px)',
          background: 'var(--surface-0, #0f172a)',
        }}
      />
    </div>
  );
};
