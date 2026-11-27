import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import Settings from '../views/Settings';
import { useSyncStore } from '../store/useSyncStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { ToastProvider } from '../contexts/ToastContext';

async function openSyncSettingsTab(container: HTMLElement) {
  const navBtn = Array.from(container.querySelectorAll('nav button')).find((b) =>
    b.textContent?.includes('Sync & Backups')
  ) as HTMLButtonElement | undefined;
  if (navBtn) {
    await act(async () => {
      navBtn.click();
    });
  }
}

describe('Settings Synchronization Cockpit & Google OAuth Flow', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.innerWidth = 1280;
    useSettingsStore.setState({
      customClientId: '',
      pauseLargeAttachmentsOnMetered: false,
      meteredAttachmentThresholdMB: 25,
    });
    useSyncStore.setState({
      status: 'idle',
      mode: 'google-drive',
      lastSyncedAt: null,
      userEmail: null,
      userDisplayName: null,
      quotaUsageBytes: 0,
      quotaTotalBytes: 0,
      errorMessage: null,
      conflicts: [],
      isAuthorizing: false,
      authUrl: null,
    });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it('renders "Connect Google Drive" and prominent "Sign in with Google" button when not connected', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <Settings />
        </ToastProvider>
      );
    });
    await openSyncSettingsTab(container);

    expect(container.textContent).toContain('Connect Google Drive');
    expect(container.textContent).toContain('Sign in with Google');
    expect(container.textContent).not.toContain('Connecting...');
  });

  it('renders "Waiting for Google Authorization..." when isAuthorizing is true', async () => {
    useSyncStore.setState({
      isAuthorizing: true,
      authUrl: 'https://accounts.google.com/o/oauth2/v2/auth?test=1',
    });

    await act(async () => {
      root.render(
        <ToastProvider>
          <Settings />
        </ToastProvider>
      );
    });
    await openSyncSettingsTab(container);

    expect(container.textContent).toContain('Waiting for Google Authorization...');
    expect(container.textContent).toContain('Re-open Sign-In Page');
    expect(container.textContent).toContain('Copy Link');
    expect(container.textContent).toContain('Cancel');
    expect(container.textContent).toContain('127.0.0.1 refused to connect');
  });

  it('renders connected account telemetry, user email, Sync Now and Disconnect buttons when authenticated', async () => {
    useSyncStore.setState({
      userEmail: 'user@example.com',
      userDisplayName: 'Jane Doe',
      quotaUsageBytes: 5 * 1024 * 1024 * 1024,
      quotaTotalBytes: 15 * 1024 * 1024 * 1024,
      status: 'synced',
    });

    await act(async () => {
      root.render(
        <ToastProvider>
          <Settings />
        </ToastProvider>
      );
    });
    await openSyncSettingsTab(container);

    expect(container.textContent).toContain('Jane Doe');
    expect(container.textContent).toContain('user@example.com');
    expect(container.textContent).toContain('Sync Now');
    expect(container.textContent).toContain('Disconnect');
    expect(container.textContent).toContain('Drive Storage Quota');
    expect(container.textContent).toContain('5.00 GB of 15.00 GB used');
  });

  it('renders error callout when errorMessage is present', async () => {
    useSyncStore.setState({
      errorMessage: 'OAuth error: invalid_client credentials',
    });

    await act(async () => {
      root.render(
        <ToastProvider>
          <Settings />
        </ToastProvider>
      );
    });
    await openSyncSettingsTab(container);

    expect(container.textContent).toContain('OAuth error: invalid_client credentials');
  });

  it('toggles Google Cloud Setup Guide and displays instructions', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <Settings />
        </ToastProvider>
      );
    });
    await openSyncSettingsTab(container);

    expect(container.textContent).not.toContain('How to create your free Google Cloud OAuth 2.0 Client ID:');

    const guideBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Google Cloud Setup Guide')
    );
    expect(guideBtn).toBeDefined();

    await act(async () => {
      guideBtn?.click();
    });

    expect(container.textContent).toContain('How to create your free Google Cloud OAuth 2.0 Client ID:');
    expect(container.textContent).toContain('http://127.0.0.1:42813/oauth2callback');
    expect(container.textContent).toContain('RFC 8252 PKCE');
  });

  it('allows manual code entry when toggled', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <Settings />
        </ToastProvider>
      );
    });
    await openSyncSettingsTab(container);

    const manualToggleBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Enter authorization code or URL manually')
    );
    expect(manualToggleBtn).toBeDefined();

    await act(async () => {
      manualToggleBtn?.click();
    });

    const submitBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Submit')
    );
    expect(submitBtn).toBeDefined();
  });

  it('switching sync mode to Google Drive (PKCE) does not automatically trigger OAuth authorization or show Connecting...', async () => {
    useSyncStore.setState({
      mode: 'local-only',
      isAuthorizing: false,
      userEmail: null,
    });

    await act(async () => {
      root.render(
        <ToastProvider>
          <Settings />
        </ToastProvider>
      );
    });
    await openSyncSettingsTab(container);

    const driveTabBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Google Drive (PKCE)')
    );
    expect(driveTabBtn).toBeDefined();

    await act(async () => {
      driveTabBtn?.click();
    });

    expect(useSyncStore.getState().mode).toBe('google-drive');
    expect(useSyncStore.getState().isAuthorizing).toBe(false);
    expect(container.textContent).toContain('Sign in with Google');
    expect(container.textContent).not.toContain('Waiting for Google Authorization...');
  });
});
