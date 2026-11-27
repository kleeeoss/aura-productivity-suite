import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  GoogleDriveClient,
  PreconditionFailedError,
  RESUMABLE_UPLOAD_THRESHOLD_BYTES,
} from '../sync/GoogleDriveClient';
import { OAuthManager } from '../sync/OAuthManager';

describe('GoogleDriveClient - Direct REST v3 & Changes API Driver', () => {
  let mockOAuth: OAuthManager;
  let client: GoogleDriveClient;

  beforeEach(() => {
    mockOAuth = new OAuthManager();
    vi.spyOn(mockOAuth, 'getValidAccessToken').mockResolvedValue('mock-test-access-token');
    client = new GoogleDriveClient(mockOAuth);
    vi.restoreAllMocks();
    vi.spyOn(mockOAuth, 'getValidAccessToken').mockResolvedValue('mock-test-access-token');
  });

  describe('AURA Sync Folder Discovery & Hierarchy Protocol', () => {
    it('discovers existing AURA Sync root folder', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(
          JSON.stringify({
            files: [{ id: 'existing-sync-folder-id', name: 'AURA Sync' }],
          }),
          { status: 200 }
        )
      );

      const folderId = await client.findOrCreateSyncFolder();
      expect(folderId).toBe('existing-sync-folder-id');
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining('q=mimeType'),
        expect.anything()
      );
    });

    it('creates AURA Sync folder when not present', async () => {
      // First call (search): returns empty files array
      // Second call (create): returns created folder
      let callCount = 0;
      vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
        callCount++;
        if (callCount === 1) {
          return new Response(JSON.stringify({ files: [] }), { status: 200 });
        }
        return new Response(
          JSON.stringify({ id: 'newly-created-folder-id', name: 'AURA Sync' }),
          { status: 200 }
        );
      });

      const folderId = await client.findOrCreateSyncFolder();
      expect(folderId).toBe('newly-created-folder-id');
    });

    it('creates nested subfolder paths and caches intermediate directory IDs', async () => {
      const createdFolders = new Map<string, string>();
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
        if (init?.method === 'POST') {
          const body = JSON.parse(init.body as string);
          const id = `folder-${body.name}`;
          createdFolders.set(body.name, id);
          return new Response(JSON.stringify({ id, name: body.name }), { status: 200 });
        }
        return new Response(JSON.stringify({ files: [] }), { status: 200 });
      });

      const finalFolderId = await client.findOrCreateSubpath(
        ['vault', 'CS', 'Algorithms'],
        'root-sync-folder'
      );
      expect(finalFolderId).toBe('folder-Algorithms');
      expect(createdFolders.has('vault')).toBe(true);
      expect(createdFolders.has('CS')).toBe(true);
      expect(createdFolders.has('Algorithms')).toBe(true);
    });
  });

  describe('Upload Engine: Multipart (<5MB) vs Chunked Resumable (>=5MB)', () => {
    it('executes multipart upload for payloads smaller than 5MB', async () => {
      let capturedHeaders: Headers | undefined;
      let capturedBody: Uint8Array | undefined;

      vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
        capturedHeaders = new Headers(init?.headers);
        capturedBody = init?.body as Uint8Array;
        return new Response(
          JSON.stringify({
            id: 'uploaded-file-id',
            name: 'note.md',
            headRevisionId: 'rev-1',
          }),
          { status: 200 }
        );
      });

      const smallContent = '# Hello World\nSmall payload.';
      const result = await client.uploadFile({
        name: 'note.md',
        content: smallContent,
        mimeType: 'text/markdown',
        parentFolderId: 'test-parent-id',
      });

      expect(result.id).toBe('uploaded-file-id');
      expect(capturedHeaders?.get('Content-Type')).toContain('multipart/related; boundary=');

      const bodyText = new TextDecoder().decode(capturedBody);
      expect(bodyText).toContain('note.md');
      expect(bodyText).toContain('# Hello World');
    });

    it('executes chunked resumable upload for payloads >= 5MB', async () => {
      const fiveMegabytes = new Uint8Array(RESUMABLE_UPLOAD_THRESHOLD_BYTES + 1024);
      let initiatedResumable = false;
      let chunkCount = 0;

      vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
        const urlStr = url.toString();
        if (urlStr.includes('uploadType=resumable') && init?.method === 'POST') {
          initiatedResumable = true;
          return new Response('', {
            status: 200,
            headers: { Location: 'https://www.googleapis.com/upload/session-xyz' },
          });
        }
        if (urlStr.includes('session-xyz') && init?.method === 'PUT') {
          chunkCount++;
          const headers = init?.headers;
          let contentRange: string | null | undefined;
          if (headers instanceof Headers) {
            contentRange = headers.get('Content-Range');
          } else if (headers && typeof headers === 'object') {
            contentRange = (headers as Record<string, string>)['Content-Range'] || (headers as Record<string, string>)['content-range'];
          }
          const match = contentRange?.match(/bytes \d+-(\d+)\/(\d+)/);
          if (match && parseInt(match[1], 10) === parseInt(match[2], 10) - 1) {
            return new Response(
              JSON.stringify({ id: 'resumable-file-id', name: 'large.zip' }),
              { status: 200 }
            );
          }
          return new Response('', { status: 308 });
        }
        return new Response('Not found', { status: 404 });
      });

      const result = await client.uploadFile({
        name: 'large.zip',
        content: fiveMegabytes,
        mimeType: 'application/zip',
        parentFolderId: 'test-parent-id',
      });

      expect(initiatedResumable).toBe(true);
      expect(chunkCount).toBeGreaterThan(1);
      expect(result.id).toBe('resumable-file-id');
    });
  });

  describe('ETag Conditional Updates & Precondition Failure Handling', () => {
    it('passes If-Match header when updating files with ETag', async () => {
      let ifMatchHeader: string | null = null;
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
        const headers = new Headers(init?.headers);
        ifMatchHeader = headers.get('If-Match');
        return new Response(
          JSON.stringify({ id: 'updated-file-id', headRevisionId: 'rev-2' }),
          { status: 200 }
        );
      });

      await client.uploadFile({
        name: 'data.json',
        content: '{"tasks":[]}',
        mimeType: 'application/json',
        existingFileId: 'existing-data-id',
        ifMatchETag: 'rev-1',
      });

      expect(ifMatchHeader).toBe('"rev-1"');
    });

    it('throws PreconditionFailedError when Google Drive returns HTTP 412', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('Precondition Failed', { status: 412 })
      );

      await expect(
        client.uploadFile({
          name: 'data.json',
          content: '{"tasks":[]}',
          existingFileId: 'existing-data-id',
          ifMatchETag: 'stale-etag',
        })
      ).rejects.toThrow(PreconditionFailedError);
    });
  });

  describe('Exponential Backoff & Full Jitter Retry Strategy', () => {
    it('retries on HTTP 429 and eventually succeeds', async () => {
      let attempts = 0;
      vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
        attempts++;
        if (attempts < 3) {
          return new Response('Rate limited', { status: 429 });
        }
        return new Response(
          JSON.stringify({ user: { emailAddress: 'user@example.com' }, storageQuota: { usage: '100' } }),
          { status: 200 }
        );
      });

      const about = await client.getAbout();
      expect(attempts).toBe(3);
      expect(about.user.emailAddress).toBe('user@example.com');
    });

    it('retries on HTTP 503 Service Unavailable and succeeds', async () => {
      let attempts = 0;
      vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
        attempts++;
        if (attempts === 1) {
          return new Response('Backend unavailable', { status: 503 });
        }
        return new Response(
          JSON.stringify({ startPageToken: 'page-token-123' }),
          { status: 200 }
        );
      });

      const token = await client.getStartPageToken();
      expect(attempts).toBe(2);
      expect(token).toBe('page-token-123');
    });
  });

  describe('Changes API & Delta Tracking', () => {
    it('retrieves changes list with page token', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(
          JSON.stringify({
            changes: [
              { fileId: 'file-1', file: { id: 'file-1', name: 'Doc.md', trashed: false } },
              { fileId: 'file-2', removed: true },
            ],
            newStartPageToken: 'page-token-next',
          }),
          { status: 200 }
        )
      );

      const result = await client.getChanges('page-token-initial');
      expect(result.changes).toHaveLength(2);
      expect(result.changes[0].file?.name).toBe('Doc.md');
      expect(result.changes[1].removed).toBe(true);
      expect(result.newStartPageToken).toBe('page-token-next');
    });
  });
});
