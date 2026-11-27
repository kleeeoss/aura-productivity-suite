import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  OAuthManager,
  DEFAULT_AURA_CLIENT_ID,
  type OAuthTokens,
} from '../sync/OAuthManager';
import { useSettingsStore } from '../store/useSettingsStore';

describe('OAuthManager - RFC 8252 PKCE & Token Lifecycle Driver', () => {
  let oauth: OAuthManager;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useSettingsStore.setState({ customClientId: '' });
    oauth = new OAuthManager();
    vi.restoreAllMocks();
  });

  describe('RFC 7636 PKCE Cryptographic Primitives', () => {
    it('generates high-entropy base64url-encoded code verifiers of valid length', () => {
      const verifier = oauth.generateCodeVerifier();
      expect(verifier).toBeDefined();
      expect(verifier.length).toBeGreaterThanOrEqual(43);
      expect(verifier.length).toBeLessThanOrEqual(128);
      // Valid RFC 7636 unreserved characters: [A-Z, a-z, 0-9, -, ., _, ~]
      expect(/^[A-Za-z0-9\-._~]+$/.test(verifier)).toBe(true);
    });

    it('generates deterministic SHA-256 S256 code challenge from verifier', async () => {
      const verifier = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
      const challenge = await oauth.generateCodeChallenge(verifier);
      expect(challenge).toBeDefined();
      expect(challenge.length).toBeGreaterThan(0);
      expect(/^[A-Za-z0-9\-_]+$/.test(challenge)).toBe(true);
    });

    it('builds full OAuth 2.0 authorization URL with required PKCE and offline scope parameters', async () => {
      const result = await oauth.generateAuthUrl({ port: 42813 });
      expect(result.authUrl).toContain('https://accounts.google.com/o/oauth2/v2/auth');
      expect(result.authUrl).toContain('code_challenge=');
      expect(result.authUrl).toContain('code_challenge_method=S256');
      expect(result.authUrl).toContain('access_type=offline');
      expect(result.authUrl).toContain('prompt=consent');
      expect(result.authUrl).toContain(encodeURIComponent(oauth.getClientId()));
      expect(result.codeVerifier).toBeDefined();
      expect(result.redirectUri).toContain('http://127.0.0.1:42813/oauth2callback');
    });
  });

  describe('Client Credentials & Platform Redirect URI Resolution', () => {
    it('uses DEFAULT_AURA_CLIENT_ID when customClientId is not set', () => {
      useSettingsStore.setState({ customClientId: '' });
      expect(oauth.getClientId()).toBe(DEFAULT_AURA_CLIENT_ID);
    });

    it('prioritizes customClientId from useSettingsStore when provided', () => {
      useSettingsStore.setState({ customClientId: 'my-custom-client-id.apps.googleusercontent.com' });
      expect(oauth.getClientId()).toBe('my-custom-client-id.apps.googleusercontent.com');
    });

    it('resolves desktop loopback redirect URI on default port', () => {
      const redirectUri = oauth.getRedirectUri(42813);
      expect(redirectUri).toBe('http://127.0.0.1:42813/oauth2callback');
    });

    it('resolves custom port on desktop loopback redirect URI', () => {
      const redirectUri = oauth.getRedirectUri(55000);
      expect(redirectUri).toBe('http://127.0.0.1:55000/oauth2callback');
    });
  });

  describe('Token Storage, Expiration & Automatic Refresh Protocol', () => {
    it('persists and retrieves tokens accurately', () => {
      const sampleTokens: OAuthTokens = {
        accessToken: 'mock-access-token-123',
        refreshToken: 'mock-refresh-token-456',
        expiresAt: Date.now() + 3600000,
        tokenType: 'Bearer',
      };
      oauth.saveTokens(sampleTokens);

      const retrieved = oauth.getTokens();
      expect(retrieved).toEqual(sampleTokens);
    });

    it('detects unexpired tokens correctly', () => {
      const futureTokens: OAuthTokens = {
        accessToken: 'valid-token',
        expiresAt: Date.now() + 10 * 60 * 1000, // 10 minutes from now
      };
      oauth.saveTokens(futureTokens);
      expect(oauth.isTokenExpired()).toBe(false);
    });

    it('detects expired tokens within safety margin window', () => {
      const almostExpiredTokens: OAuthTokens = {
        accessToken: 'almost-expired',
        expiresAt: Date.now() + 30 * 1000, // 30 seconds from now (less than default 60s buffer)
      };
      oauth.saveTokens(almostExpiredTokens);
      expect(oauth.isTokenExpired(60)).toBe(true);
    });

    it('clears stored tokens on signOut and calls revocation endpoint', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 200 }));
      const tokens: OAuthTokens = {
        accessToken: 'revokable-token',
        expiresAt: Date.now() + 3600000,
      };
      oauth.saveTokens(tokens);

      await oauth.signOut();

      expect(oauth.getTokens()).toBeNull();
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining('https://oauth2.googleapis.com/revoke?token=revokable-token'),
        expect.anything()
      );
    });

    it('exchanges authorization code for access and refresh tokens successfully', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(
          JSON.stringify({
            access_token: 'new-access-token',
            refresh_token: 'new-refresh-token',
            expires_in: 3600,
            token_type: 'Bearer',
            scope: 'https://www.googleapis.com/auth/drive.file',
          }),
          { status: 200 }
        )
      );

      const tokens = await oauth.exchangeCodeForTokens(
        'mock-auth-code',
        'mock-verifier',
        'http://127.0.0.1:42813/oauth2callback'
      );

      expect(tokens.accessToken).toBe('new-access-token');
      expect(tokens.refreshToken).toBe('new-refresh-token');
      expect(tokens.expiresAt).toBeGreaterThan(Date.now());
      expect(oauth.getTokens()?.accessToken).toBe('new-access-token');
    });

    it('refreshes expired access token using stored refresh token', async () => {
      const expiredTokens: OAuthTokens = {
        accessToken: 'expired-access-token',
        refreshToken: 'valid-refresh-token',
        expiresAt: Date.now() - 10000,
      };
      oauth.saveTokens(expiredTokens);

      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(
          JSON.stringify({
            access_token: 'fresh-renewed-access-token',
            expires_in: 3600,
            token_type: 'Bearer',
          }),
          { status: 200 }
        )
      );

      const validToken = await oauth.getValidAccessToken();
      expect(validToken).toBe('fresh-renewed-access-token');
      expect(oauth.getTokens()?.accessToken).toBe('fresh-renewed-access-token');
      // Must preserve existing refresh token if not rotated
      expect(oauth.getTokens()?.refreshToken).toBe('valid-refresh-token');
    });

    it('clears tokens if refresh token is rejected with HTTP 400/401', async () => {
      const expiredTokens: OAuthTokens = {
        accessToken: 'expired-token',
        refreshToken: 'invalidated-refresh-token',
        expiresAt: Date.now() - 10000,
      };
      oauth.saveTokens(expiredTokens);

      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('{"error": "invalid_grant"}', { status: 400 })
      );

      const validToken = await oauth.getValidAccessToken();
      expect(validToken).toBeNull();
      expect(oauth.getTokens()).toBeNull();
    });

    it('correctly derives Android reverse-DNS redirect URI with hyphenated client ID', () => {
      const originalUa = navigator.userAgent;
      try {
        Object.defineProperty(navigator, 'userAgent', {
          value: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)',
          configurable: true,
        });

        useSettingsStore.setState({ customClientId: '123456789-abcdef123456.apps.googleusercontent.com' });
        const redirectUri = oauth.getRedirectUri();
        expect(redirectUri).toBe('com.googleusercontent.apps.123456789-abcdef123456:/oauth2redirect');
      } finally {
        Object.defineProperty(navigator, 'userAgent', {
          value: originalUa,
          configurable: true,
        });
      }
    });

    it('processes handleRedirectCallback and exchanges code using stored PKCE verifier', async () => {
      sessionStorage.setItem('aura_oauth_verifier', 'stored-test-verifier');
      sessionStorage.setItem('aura_oauth_redirect_uri', 'http://127.0.0.1:42813/oauth2callback');

      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(
          JSON.stringify({
            access_token: 'redirect-access-token',
            refresh_token: 'redirect-refresh-token',
            expires_in: 3600,
            token_type: 'Bearer',
          }),
          { status: 200 }
        )
      );

      const tokens = await oauth.handleRedirectCallback('http://127.0.0.1:42813/oauth2callback?code=test-auth-code&state=xyz');
      expect(tokens.accessToken).toBe('redirect-access-token');
      expect(sessionStorage.getItem('aura_oauth_verifier')).toBeNull();
      expect(sessionStorage.getItem('aura_oauth_redirect_uri')).toBeNull();
    });

    it('detects declined OAuth authorization errors from query string', async () => {
      sessionStorage.setItem('aura_oauth_verifier', 'stored-test-verifier');
      await expect(
        oauth.handleRedirectCallback('http://127.0.0.1:42813/oauth2callback?error=access_denied')
      ).rejects.toThrow('Google authorization was declined: access_denied');
    });

    it('rejects callback if PKCE verifier is missing from session storage', async () => {
      sessionStorage.clear();
      await expect(
        oauth.handleRedirectCallback('http://127.0.0.1:42813/oauth2callback?code=test-auth-code')
      ).rejects.toThrow('No PKCE code verifier found in session');
    });

    it('detects placeholder client ID vs custom configured client ID', () => {
      useSettingsStore.setState({ customClientId: '' });
      expect(oauth.isConfigured()).toBe(false);

      useSettingsStore.setState({ customClientId: DEFAULT_AURA_CLIENT_ID });
      expect(oauth.isConfigured()).toBe(false);

      useSettingsStore.setState({ customClientId: 'my-custom.apps.googleusercontent.com' });
      expect(oauth.isConfigured()).toBe(true);
    });
  });
});
