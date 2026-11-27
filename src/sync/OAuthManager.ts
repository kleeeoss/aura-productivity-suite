import { base64UrlEncode, computeSha256Digest } from './crypto';
import { useSettingsStore } from '../store/useSettingsStore';

export interface OAuthTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number; // Unix timestamp in milliseconds
  scope?: string;
  tokenType?: string;
}

export interface UserAccountInfo {
  email: string;
  name: string;
  picture?: string;
}

export const DEFAULT_AURA_CLIENT_ID = '1084283489123-aura-desktop-prod.apps.googleusercontent.com';
export const OAUTH_STORAGE_KEY = 'aura-oauth-tokens';
export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

export function isPlaceholderClientId(clientId?: string): boolean {
  if (!clientId || clientId.trim() === '') return true;
  return clientId.trim() === DEFAULT_AURA_CLIENT_ID;
}

export class OAuthManager {
  private static instance: OAuthManager;

  public static getInstance(): OAuthManager {
    if (!OAuthManager.instance) {
      OAuthManager.instance = new OAuthManager();
    }
    return OAuthManager.instance;
  }

  public isTauriAvailable(): boolean {
    if (typeof window === 'undefined') return false;
    return '__TAURI_INTERNALS__' in window || '__TAURI__' in window;
  }

  public isConfigured(): boolean {
    const custom = useSettingsStore.getState().customClientId?.trim();
    return Boolean(custom && custom.length > 0 && custom !== DEFAULT_AURA_CLIENT_ID);
  }

  /**
   * Opens the authorization URL using the native OS browser (via Tauri command)
   * or standard window.open in web environments.
   */
  public async openAuthUrl(url: string): Promise<boolean> {
    if (this.isTauriAvailable()) {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('open_url_in_browser', { url });
        return true;
      } catch (err) {
        console.warn('[OAuthManager] Failed to open URL via Tauri, falling back to window.open:', err);
      }
    }

    if (typeof window !== 'undefined') {
      const win = window.open(url, '_blank');
      return Boolean(win);
    }
    return false;
  }

  /**
   * Starts the RFC 8252 local loopback TCP listener on desktop via Tauri.
   */
  public async startLoopbackListener(port = 42813): Promise<string> {
    if (!this.isTauriAvailable()) {
      throw new Error('Loopback listener is only available in the desktop application');
    }
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<string>('start_oauth_loopback', { port });
  }

  /**
   * Resolves the active OAuth client ID.
   * Prioritizes user's customClientId from useSettingsStore, falling back to default AURA credentials.
   */
  public getClientId(): string {
    const custom = useSettingsStore.getState().customClientId?.trim();
    return custom && custom.length > 0 ? custom : DEFAULT_AURA_CLIENT_ID;
  }

  /**
   * Resolves the appropriate redirect URI following RFC 8252.
   * Desktop: Loopback TCP interface on 127.0.0.1:<port>/oauth2callback
   * Android: Reverse-DNS deep link scheme com.googleusercontent.apps.<client_id_prefix>:/oauth2redirect
   */
  public getRedirectUri(port = 42813): string {
    const isAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
    if (isAndroid) {
      const clientId = this.getClientId();
      // Extract prefix before .apps.googleusercontent.com
      const prefix = clientId.replace('.apps.googleusercontent.com', '');
      return `com.googleusercontent.apps.${prefix}:/oauth2redirect`;
    }
    return `http://127.0.0.1:${port}/oauth2callback`;
  }

  /**
   * Generates a cryptographically random PKCE code verifier (RFC 7636).
   */
  public generateCodeVerifier(): string {
    const bytes = new Uint8Array(64);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    return base64UrlEncode(bytes);
  }

  /**
   * Computes the S256 code challenge for a given code verifier.
   */
  public async generateCodeChallenge(codeVerifier: string): Promise<string> {
    const digest = await computeSha256Digest(codeVerifier);
    return base64UrlEncode(digest);
  }

  /**
   * Builds the full Google OAuth 2.0 authorization URL with PKCE parameters.
   */
  public async generateAuthUrl(options?: { port?: number; state?: string }): Promise<{
    authUrl: string;
    codeVerifier: string;
    state: string;
    redirectUri: string;
  }> {
    const codeVerifier = this.generateCodeVerifier();
    const codeChallenge = await this.generateCodeChallenge(codeVerifier);
    
    // Generate secure state parameter
    const stateBytes = new Uint8Array(16);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(stateBytes);
    } else {
      for (let i = 0; i < stateBytes.length; i++) {
        stateBytes[i] = Math.floor(Math.random() * 256);
      }
    }
    const state = options?.state || base64UrlEncode(stateBytes);
    const redirectUri = this.getRedirectUri(options?.port);
    const clientId = this.getClientId();

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: `${DRIVE_FILE_SCOPE} https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile`,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      state,
      access_type: 'offline',
      prompt: 'consent',
    });

    const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;

    return {
      authUrl,
      codeVerifier,
      state,
      redirectUri,
    };
  }

  /**
   * Exchanges authorization code for access and refresh tokens via Google's token endpoint.
   */
  public async exchangeCodeForTokens(
    code: string,
    codeVerifier: string,
    redirectUri: string
  ): Promise<OAuthTokens> {
    const clientId = this.getClientId();
    const params = new URLSearchParams({
      client_id: clientId,
      grant_type: 'authorization_code',
      code,
      code_verifier: codeVerifier,
      redirect_uri: redirectUri,
    });

    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Token exchange failed (${response.status}): ${errText}`);
    }

    const data = await response.json();
    const tokens: OAuthTokens = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
      scope: data.scope,
      tokenType: data.token_type,
    };

    this.saveTokens(tokens);
    return tokens;
  }

  /**
   * Processes an incoming OAuth 2.0 redirect URL or search query string,
   * exchanging the authorization code for tokens using the stored PKCE verifier.
   */
  public async handleRedirectCallback(urlOrQuery: string): Promise<OAuthTokens> {
    let code: string | null = null;
    let authError: string | null = null;
    try {
      if (urlOrQuery.includes('?')) {
        const queryPart = urlOrQuery.split('?')[1];
        const params = new URLSearchParams(queryPart.split('#')[0]);
        code = params.get('code');
        authError = params.get('error');
      } else if (urlOrQuery.includes('=')) {
        const params = new URLSearchParams(urlOrQuery);
        code = params.get('code');
        authError = params.get('error');
      } else {
        code = urlOrQuery.trim();
      }
    } catch {
      code = urlOrQuery.trim();
    }

    if (authError) {
      throw new Error(`Google authorization was declined: ${authError}`);
    }

    if (!code) {
      throw new Error('No authorization code found in redirect callback');
    }

    const verifier = typeof sessionStorage !== 'undefined'
      ? sessionStorage.getItem('aura_oauth_verifier')
      : null;
    const redirectUri = (typeof sessionStorage !== 'undefined'
      ? sessionStorage.getItem('aura_oauth_redirect_uri')
      : null) || this.getRedirectUri();

    if (!verifier) {
      throw new Error('No PKCE code verifier found in session. Please start authorization again by clicking "Sign in with Google".');
    }

    const tokens = await this.exchangeCodeForTokens(code, verifier, redirectUri);
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem('aura_oauth_verifier');
      sessionStorage.removeItem('aura_oauth_redirect_uri');
    }
    return tokens;
  }

  /**
   * Saves tokens securely in local storage.
   */
  public saveTokens(tokens: OAuthTokens): void {
    try {
      localStorage.setItem(OAUTH_STORAGE_KEY, JSON.stringify(tokens));
    } catch (err) {
      console.warn('[OAuthManager] Failed to persist OAuth tokens:', err);
    }
  }

  /**
   * Retrieves saved tokens if available.
   */
  public getTokens(): OAuthTokens | null {
    try {
      const raw = localStorage.getItem(OAUTH_STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  /**
   * Clears saved tokens (sign-out / disconnect).
   */
  public clearTokens(): void {
    try {
      localStorage.removeItem(OAUTH_STORAGE_KEY);
    } catch (err) {
      console.warn('[OAuthManager] Failed to clear OAuth tokens:', err);
    }
  }

  /**
   * Checks whether the current access token is expired or within the safety buffer window.
   */
  public isTokenExpired(bufferSeconds = 60): boolean {
    const tokens = this.getTokens();
    if (!tokens || !tokens.accessToken) return true;
    return Date.now() + bufferSeconds * 1000 >= tokens.expiresAt;
  }

  /**
   * Refreshes the access token using the stored refresh token.
   */
  public async refreshAccessToken(): Promise<string> {
    const tokens = this.getTokens();
    if (!tokens?.refreshToken) {
      throw new Error('No refresh token available to refresh Google Drive session');
    }

    const clientId = this.getClientId();
    const params = new URLSearchParams({
      client_id: clientId,
      grant_type: 'refresh_token',
      refresh_token: tokens.refreshToken,
    });

    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });

    if (!response.ok) {
      const errText = await response.text();
      if (response.status === 400 || response.status === 401) {
        this.clearTokens();
      }
      throw new Error(`Token refresh failed (${response.status}): ${errText}`);
    }

    const data = await response.json();
    const updated: OAuthTokens = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || tokens.refreshToken, // Preserve existing refresh token if not reissued
      expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
      scope: data.scope || tokens.scope,
      tokenType: data.token_type || tokens.tokenType,
    };

    this.saveTokens(updated);
    return updated.accessToken;
  }

  /**
   * Gets a valid, non-expired access token, refreshing automatically if necessary.
   */
  public async getValidAccessToken(): Promise<string | null> {
    const tokens = this.getTokens();
    if (!tokens || !tokens.accessToken) {
      return null;
    }

    if (this.isTokenExpired()) {
      if (!tokens.refreshToken) {
        return null;
      }
      try {
        return await this.refreshAccessToken();
      } catch (err) {
        console.error('[OAuthManager] Auto refresh failed:', err);
        return null;
      }
    }

    return tokens.accessToken;
  }

  /**
   * Fetches user profile / account info (email, name, picture) using the access token.
   */
  public async getUserInfo(accessToken?: string): Promise<UserAccountInfo | null> {
    const token = accessToken || (await this.getValidAccessToken());
    if (!token) return null;

    try {
      const response = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) return null;
      const data = await response.json();
      return {
        email: data.email || '',
        name: data.name || data.email || 'Google User',
        picture: data.picture,
      };
    } catch {
      return null;
    }
  }

  /**
   * Revokes the active token and purges local storage.
   */
  public async signOut(): Promise<void> {
    const tokens = this.getTokens();
    if (tokens?.accessToken) {
      try {
        await fetch(`https://oauth2.googleapis.com/revoke?token=${tokens.accessToken}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
          },
        });
      } catch (err) {
        console.warn('[OAuthManager] Error during token revocation:', err);
      }
    }
    this.clearTokens();
  }
}

export const oAuthManager = OAuthManager.getInstance();
