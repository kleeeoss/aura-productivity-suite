import { oAuthManager, OAuthManager } from './OAuthManager';

export class PreconditionFailedError extends Error {
  public status = 412;
  constructor(message = 'Google Drive file precondition failed (ETag mismatch)') {
    super(message);
    this.name = 'PreconditionFailedError';
  }
}

export class DriveApiError extends Error {
  public status: number;
  public details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(`Google Drive API error [${status}]: ${message}`);
    this.name = 'DriveApiError';
    this.status = status;
    this.details = details;
  }
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  trashed?: boolean;
  parents?: string[];
  md5Checksum?: string;
  modifiedTime?: string;
  size?: string;
  headRevisionId?: string;
}

export interface DriveChange {
  fileId: string;
  removed?: boolean;
  file?: DriveFileItem;
}

export interface DriveChangesResult {
  changes: DriveChange[];
  newStartPageToken?: string;
  nextPageToken?: string;
}

export interface DriveAboutInfo {
  user: {
    displayName: string;
    emailAddress: string;
    photoLink?: string;
  };
  storageQuota: {
    limit?: string;
    usage: string;
    usageInDrive?: string;
  };
}

export const RESUMABLE_UPLOAD_THRESHOLD_BYTES = 5 * 1024 * 1024; // 5MB
const CHUNK_SIZE = 512 * 1024; // 512KB (multiple of 256KB)

export class GoogleDriveClient {
  private oauth: OAuthManager;
  private syncFolderIdCache: string | null = null;
  private folderPathCache = new Map<string, string>();

  constructor(oauth: OAuthManager = oAuthManager) {
    this.oauth = oauth;
  }

  /**
   * Helper to execute requests with exponential backoff and full jitter on HTTP 429/503.
   */
  public async executeWithRetry<T>(
    operation: () => Promise<T>,
    maxRetries = 4,
    baseDelayMs = 500,
    maxDelayMs = 8000
  ): Promise<T> {
    let attempt = 0;
    while (true) {
      try {
        return await operation();
      } catch (err: any) {
        attempt++;
        const status = err?.status;
        const isRetryable = status === 429 || status === 503 || status === 500 || err?.name === 'TypeError';
        if (attempt > maxRetries || !isRetryable) {
          throw err;
        }

        // Full jitter formula: uniform random between 0 and min(maxDelay, baseDelay * 2^attempt)
        const currentCap = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attempt));
        const sleepMs = Math.floor(Math.random() * currentCap);
        await new Promise((resolve) => setTimeout(resolve, sleepMs));
      }
    }
  }

  /**
   * Internal helper for authorized fetch with header injection and error mapping.
   */
  private async authFetch(url: string, init?: RequestInit): Promise<Response> {
    const accessToken = await this.oauth.getValidAccessToken();
    if (!accessToken) {
      throw new DriveApiError(401, 'No valid Google OAuth token available');
    }

    const headers = new Headers(init?.headers || {});
    headers.set('Authorization', `Bearer ${accessToken}`);

    const res = await fetch(url, {
      ...init,
      headers,
    });

    if (res.status === 412) {
      throw new PreconditionFailedError();
    }

    if (!res.ok) {
      let errorBody = '';
      try {
        errorBody = await res.text();
      } catch {
        errorBody = res.statusText;
      }
      throw new DriveApiError(res.status, errorBody);
    }

    return res;
  }

  /**
   * Locates or creates the root "AURA Sync" folder in Google Drive.
   */
  public async findOrCreateSyncFolder(): Promise<string> {
    if (this.syncFolderIdCache) {
      return this.syncFolderIdCache;
    }

    return this.executeWithRetry(async () => {
      // Search for existing non-trashed folder
      const query = "mimeType = 'application/vnd.google-apps.folder' and name = 'AURA Sync' and trashed = false";
      const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&fields=files(id,name)`;
      const res = await this.authFetch(searchUrl);
      const json = await res.json();

      if (json.files && json.files.length > 0) {
        this.syncFolderIdCache = json.files[0].id;
        return json.files[0].id;
      }

      // Create folder if not found
      const createRes = await this.authFetch('https://www.googleapis.com/drive/v3/files', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'AURA Sync',
          mimeType: 'application/vnd.google-apps.folder',
        }),
      });
      const createJson = await createRes.json();
      this.syncFolderIdCache = createJson.id;
      return createJson.id;
    });
  }

  /**
   * Recursively finds or creates subfolder directories within a parent folder.
   */
  public async findOrCreateSubpath(pathSegments: string[], parentFolderId: string): Promise<string> {
    if (pathSegments.length === 0) return parentFolderId;

    let currentParentId = parentFolderId;
    let accumulatedPath = '';

    for (const segment of pathSegments) {
      if (!segment) continue;
      accumulatedPath = accumulatedPath ? `${accumulatedPath}/${segment}` : segment;
      const cacheKey = `${currentParentId}:${segment}`;

      if (this.folderPathCache.has(cacheKey)) {
        currentParentId = this.folderPathCache.get(cacheKey)!;
        continue;
      }

      const segmentFolderId = await this.executeWithRetry(async () => {
        const query = `mimeType = 'application/vnd.google-apps.folder' and name = '${segment.replace(/'/g, "\\'")}' and '${currentParentId}' in parents and trashed = false`;
        const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&fields=files(id,name)`;
        const res = await this.authFetch(url);
        const json = await res.json();

        if (json.files && json.files.length > 0) {
          return json.files[0].id as string;
        }

        const createRes = await this.authFetch('https://www.googleapis.com/drive/v3/files', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: segment,
            mimeType: 'application/vnd.google-apps.folder',
            parents: [currentParentId],
          }),
        });
        const created = await createRes.json();
        return created.id as string;
      });

      this.folderPathCache.set(cacheKey, segmentFolderId);
      currentParentId = segmentFolderId;
    }

    return currentParentId;
  }

  /**
   * Fetches start page token for delta tracking with the Changes API.
   */
  public async getStartPageToken(): Promise<string> {
    return this.executeWithRetry(async () => {
      const res = await this.authFetch('https://www.googleapis.com/drive/v3/changes/startPageToken');
      const json = await res.json();
      return json.startPageToken as string;
    });
  }

  /**
   * Lists changes since the given pageToken via the Changes API.
   */
  public async getChanges(pageToken: string): Promise<DriveChangesResult> {
    return this.executeWithRetry(async () => {
      const fields = 'nextPageToken,newStartPageToken,changes(fileId,removed,file(id,name,mimeType,trashed,parents,md5Checksum,modifiedTime,size,headRevisionId))';
      const url = `https://www.googleapis.com/drive/v3/changes?pageToken=${encodeURIComponent(pageToken)}&fields=${encodeURIComponent(fields)}&pageSize=1000`;
      const res = await this.authFetch(url);
      const json = await res.json();
      return {
        changes: json.changes || [],
        newStartPageToken: json.newStartPageToken,
        nextPageToken: json.nextPageToken,
      };
    });
  }

  /**
   * Uploads or updates a file. Automatically selects multipart (<5MB) or resumable chunked (>=5MB).
   */
  public async uploadFile(options: {
    name: string;
    content: string | Uint8Array;
    mimeType?: string;
    parentFolderId?: string;
    existingFileId?: string;
    ifMatchETag?: string;
  }): Promise<DriveFileItem> {
    const bytes = typeof options.content === 'string'
      ? new TextEncoder().encode(options.content)
      : options.content;
    const mimeType = options.mimeType || 'text/plain; charset=utf-8';

    if (bytes.byteLength >= RESUMABLE_UPLOAD_THRESHOLD_BYTES) {
      return this.uploadResumableChunked({
        ...options,
        bytes,
        mimeType,
      });
    }

    return this.uploadMultipart({
      ...options,
      bytes,
      mimeType,
    });
  }

  /**
   * Multipart upload for files < 5MB.
   */
  private async uploadMultipart(options: {
    name: string;
    bytes: Uint8Array;
    mimeType: string;
    parentFolderId?: string;
    existingFileId?: string;
    ifMatchETag?: string;
  }): Promise<DriveFileItem> {
    return this.executeWithRetry(async () => {
      const boundary = `----AuraMultipart${Date.now()}`;
      const isUpdate = Boolean(options.existingFileId);

      const metadata: Record<string, unknown> = {
        name: options.name,
      };
      if (!isUpdate && options.parentFolderId) {
        metadata.parents = [options.parentFolderId];
      }

      const metadataStr = JSON.stringify(metadata);
      const part1 = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadataStr}\r\n`;
      const part2Header = `--${boundary}\r\nContent-Type: ${options.mimeType}\r\n\r\n`;
      const part3 = `\r\n--${boundary}--`;

      const encoder = new TextEncoder();
      const p1Bytes = encoder.encode(part1);
      const p2HBytes = encoder.encode(part2Header);
      const p3Bytes = encoder.encode(part3);

      const body = new Uint8Array(p1Bytes.length + p2HBytes.length + options.bytes.length + p3Bytes.length);
      body.set(p1Bytes, 0);
      body.set(p2HBytes, p1Bytes.length);
      body.set(options.bytes, p1Bytes.length + p2HBytes.length);
      body.set(p3Bytes, p1Bytes.length + p2HBytes.length + options.bytes.length);

      const url = isUpdate
        ? `https://www.googleapis.com/upload/drive/v3/files/${options.existingFileId}?uploadType=multipart&fields=id,name,mimeType,modifiedTime,md5Checksum,headRevisionId,size`
        : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,md5Checksum,headRevisionId,size`;

      const headers: Record<string, string> = {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      };

      if (isUpdate && options.ifMatchETag) {
        headers['If-Match'] = options.ifMatchETag.startsWith('"') ? options.ifMatchETag : `"${options.ifMatchETag}"`;
      }

      const res = await this.authFetch(url, {
        method: isUpdate ? 'PATCH' : 'POST',
        headers,
        body,
      });

      return (await res.json()) as DriveFileItem;
    });
  }

  /**
   * Resumable chunked upload for files >= 5MB.
   */
  private async uploadResumableChunked(options: {
    name: string;
    bytes: Uint8Array;
    mimeType: string;
    parentFolderId?: string;
    existingFileId?: string;
    ifMatchETag?: string;
  }): Promise<DriveFileItem> {
    const isUpdate = Boolean(options.existingFileId);
    const totalBytes = options.bytes.byteLength;

    // 1. Initiate resumable upload session
    const sessionUrl = await this.executeWithRetry(async () => {
      const metadata: Record<string, unknown> = {
        name: options.name,
      };
      if (!isUpdate && options.parentFolderId) {
        metadata.parents = [options.parentFolderId];
      }

      const url = isUpdate
        ? `https://www.googleapis.com/upload/drive/v3/files/${options.existingFileId}?uploadType=resumable&fields=id,name,mimeType,modifiedTime,md5Checksum,headRevisionId,size`
        : `https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,modifiedTime,md5Checksum,headRevisionId,size`;

      const headers: Record<string, string> = {
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': options.mimeType,
        'X-Upload-Content-Length': totalBytes.toString(),
      };

      if (isUpdate && options.ifMatchETag) {
        headers['If-Match'] = options.ifMatchETag.startsWith('"') ? options.ifMatchETag : `"${options.ifMatchETag}"`;
      }

      const initRes = await this.authFetch(url, {
        method: isUpdate ? 'PATCH' : 'POST',
        headers,
        body: JSON.stringify(metadata),
      });

      const location = initRes.headers.get('Location');
      if (!location) {
        throw new DriveApiError(initRes.status, 'Missing Location header in resumable upload initiation');
      }
      return location;
    });

    // 2. Upload chunks in sequential blocks
    let offset = 0;
    while (offset < totalBytes) {
      const end = Math.min(offset + CHUNK_SIZE, totalBytes);
      const chunk = options.bytes.slice(offset, end);
      const contentRange = `bytes ${offset}-${end - 1}/${totalBytes}`;

      const res = await this.executeWithRetry(async () => {
        const uploadRes = await fetch(sessionUrl, {
          method: 'PUT',
          headers: {
            'Content-Length': chunk.byteLength.toString(),
            'Content-Range': contentRange,
          },
          body: chunk,
        });

        // 308 Resume Incomplete indicates chunk accepted and more expected
        if (uploadRes.status === 308 || uploadRes.status === 200 || uploadRes.status === 201) {
          return uploadRes;
        }

        const errText = await uploadRes.text();
        throw new DriveApiError(uploadRes.status, `Chunk upload failed: ${errText}`);
      });

      if (res.status === 200 || res.status === 201) {
        return (await res.json()) as DriveFileItem;
      }

      // On 308, parse Range header (e.g. Range: bytes=0-1048575) if present
      const rangeHeader = res.headers.get('Range');
      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=0-(\d+)/);
        if (match) {
          offset = parseInt(match[1], 10) + 1;
          continue;
        }
      }

      offset = end;
    }

    throw new DriveApiError(500, 'Chunked upload concluded without 200/201 response');
  }

  /**
   * Downloads file content as UTF-8 string.
   */
  public async downloadFileContent(fileId: string): Promise<string> {
    return this.executeWithRetry(async () => {
      const url = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`;
      const res = await this.authFetch(url);
      return await res.text();
    });
  }

  /**
   * Downloads binary file content as Uint8Array.
   */
  public async downloadBinaryContent(fileId: string): Promise<Uint8Array> {
    return this.executeWithRetry(async () => {
      const url = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`;
      const res = await this.authFetch(url);
      const buffer = await res.arrayBuffer();
      return new Uint8Array(buffer);
    });
  }

  /**
   * Retrieves file metadata including headRevisionId (ETag) and checksums.
   */
  public async getFileMetadata(fileId: string): Promise<DriveFileItem> {
    return this.executeWithRetry(async () => {
      const fields = 'id,name,mimeType,trashed,parents,md5Checksum,modifiedTime,size,headRevisionId';
      const url = `https://www.googleapis.com/drive/v3/files/${fileId}?fields=${encodeURIComponent(fields)}`;
      const res = await this.authFetch(url);
      return (await res.json()) as DriveFileItem;
    });
  }

  /**
   * Deletes a file permanently or moves to trash.
   */
  public async deleteFile(fileId: string): Promise<void> {
    return this.executeWithRetry(async () => {
      await this.authFetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
        method: 'DELETE',
      });
    });
  }

  /**
   * Lists files in a given parent folder.
   */
  public async listFilesInFolder(folderId: string): Promise<DriveFileItem[]> {
    return this.executeWithRetry(async () => {
      const query = `'${folderId}' in parents and trashed = false`;
      const fields = 'files(id,name,mimeType,trashed,parents,md5Checksum,modifiedTime,size,headRevisionId)';
      const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&fields=${encodeURIComponent(fields)}&pageSize=1000`;
      const res = await this.authFetch(url);
      const json = await res.json();
      return (json.files || []) as DriveFileItem[];
    });
  }

  /**
   * Retrieves Google Drive account and storage telemetry.
   */
  public async getAbout(): Promise<DriveAboutInfo> {
    return this.executeWithRetry(async () => {
      const url = 'https://www.googleapis.com/drive/v3/about?fields=user,storageQuota';
      const res = await this.authFetch(url);
      const json = await res.json();
      return {
        user: {
          displayName: json.user?.displayName || 'Google User',
          emailAddress: json.user?.emailAddress || '',
          photoLink: json.user?.photoLink,
        },
        storageQuota: {
          limit: json.storageQuota?.limit,
          usage: json.storageQuota?.usage || '0',
          usageInDrive: json.storageQuota?.usageInDrive || '0',
        },
      };
    });
  }
}

export const googleDriveClient = new GoogleDriveClient();
