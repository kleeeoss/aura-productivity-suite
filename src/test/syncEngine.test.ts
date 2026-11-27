import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SyncEngine } from '../sync/SyncEngine';
import { SyncManifestManager, type SyncManifestRecord } from '../sync/SyncManifestManager';
import { GoogleDriveClient, type DriveFileItem } from '../sync/GoogleDriveClient';
import { MemoryVaultDriver } from '../storage/MemoryVaultDriver';
import { computeSha256 } from '../sync/crypto';
import { useTaskStore } from '../store/useTaskStore';
import { useSettingsStore } from '../store/useSettingsStore';

describe('SyncEngine - 3-Way Delta Sync & Conflict Manager', () => {
  let vaultDriver: MemoryVaultDriver;
  let manifestManager: SyncManifestManager;
  let mockDriveClient: GoogleDriveClient;
  let engine: SyncEngine;
  let remoteDriveFiles: Map<string, { content: string; meta: DriveFileItem }>;

  beforeEach(async () => {
    localStorage.clear();
    vaultDriver = new MemoryVaultDriver();
    await vaultDriver.init('test-vault');

    manifestManager = new SyncManifestManager(vaultDriver);

    // Mock Google Drive remote storage
    remoteDriveFiles = new Map();
    const folderMap = new Map<string, { id: string; name: string; parentId: string }>();

    mockDriveClient = {
      findOrCreateSyncFolder: vi.fn().mockResolvedValue('root-sync-folder-id'),
      findOrCreateSubpath: vi.fn().mockImplementation(async (pathSegments: string[], parentId: string) => {
        let currentParent = parentId;
        for (const seg of pathSegments) {
          const folderId = `subfolder-${seg}`;
          folderMap.set(folderId, { id: folderId, name: seg, parentId: currentParent });
          currentParent = folderId;
        }
        return currentParent;
      }),
      getStartPageToken: vi.fn().mockResolvedValue('start-page-token-1'),
      listFilesInFolder: vi.fn().mockImplementation(async (folderId: string) => {
        const results: DriveFileItem[] = [];
        // Subfolders
        for (const f of folderMap.values()) {
          if (f.parentId === folderId) {
            results.push({
              id: f.id,
              name: f.name,
              mimeType: 'application/vnd.google-apps.folder',
            });
          }
        }
        // Files
        for (const entry of remoteDriveFiles.values()) {
          if (entry.meta.parents?.includes(folderId)) {
            results.push(entry.meta);
          }
        }
        return results;
      }),
      downloadFileContent: vi.fn().mockImplementation(async (fileId: string) => {
        for (const entry of remoteDriveFiles.values()) {
          if (entry.meta.id === fileId) {
            return entry.content;
          }
        }
        throw new Error(`File ${fileId} not found`);
      }),
      uploadFile: vi.fn().mockImplementation(async (options: any) => {
        const id = options.existingFileId || `drive-id-${options.name}`;
        const item: DriveFileItem = {
          id,
          name: options.name,
          mimeType: options.mimeType || 'text/plain',
          parents: options.parentFolderId ? [options.parentFolderId] : [],
          headRevisionId: `rev-${Date.now()}`,
          size: typeof options.content === 'string' ? options.content.length.toString() : '100',
        };
        remoteDriveFiles.set(options.name, {
          content: typeof options.content === 'string' ? options.content : new TextDecoder().decode(options.content),
          meta: item,
        });
        return item;
      }),
      deleteFile: vi.fn().mockImplementation(async (fileId: string) => {
        for (const [key, entry] of remoteDriveFiles.entries()) {
          if (entry.meta.id === fileId) {
            remoteDriveFiles.delete(key);
            break;
          }
        }
      }),
      getFileMetadata: vi.fn().mockImplementation(async (fileId: string) => {
        for (const entry of remoteDriveFiles.values()) {
          if (entry.meta.id === fileId) return entry.meta;
        }
        throw new Error('File not found');
      }),
    } as unknown as GoogleDriveClient;

    engine = new SyncEngine({
      vaultDriver,
      manifestManager,
      driveClient: mockDriveClient,
      deviceName: 'Desktop',
    });
  });

  describe('3-Way Delta Comparison Matrix for Markdown Notes', () => {
    it('uploads new local note to remote when untouched remotely', async () => {
      await vaultDriver.writeFile('Idea.md', '# Local Idea\nContent here.');
      const result = await engine.sync();

      expect(result.uploadedFiles).toBeGreaterThan(0);
      expect(result.conflicts).toHaveLength(0);

      const manifest = await manifestManager.loadManifest();
      expect(manifest.fileHashes['Idea.md']).toBeDefined();
      expect(remoteDriveFiles.has('Idea.md')).toBe(true);
    });

    it('downloads remote update when local copy is unmodified (Local === Base, Remote !== Base)', async () => {
      const initialContent = '# Same Content';
      const initialHash = await computeSha256(initialContent);

      await vaultDriver.writeFile('Meeting.md', initialContent);

      const manifest: SyncManifestRecord = {
        manifestVersion: '1.0',
        lastSyncTimestamp: new Date().toISOString(),
        fileHashes: { 'Meeting.md': initialHash },
        fileIdIndex: { 'Meeting.md': 'drive-meeting-id' },
        tombstones: {},
      };
      await manifestManager.saveManifest(manifest);

      // Remote updated by another device
      const updatedRemoteContent = '# Same Content\n\nAdded meeting action items remotely.';
      remoteDriveFiles.set('Meeting.md', {
        content: updatedRemoteContent,
        meta: {
          id: 'drive-meeting-id',
          name: 'Meeting.md',
          mimeType: 'text/markdown',
          parents: ['subfolder-vault'],
        },
      });

      const result = await engine.sync();

      expect(result.downloadedFiles).toBe(1);
      expect(result.conflicts).toHaveLength(0);

      const localUpdated = await vaultDriver.readFile('Meeting.md');
      expect(localUpdated).toBe(updatedRemoteContent);
    });

    it('uploads local update when remote copy is unmodified (Local !== Base, Remote === Base)', async () => {
      const baseContent = '# Original';
      const baseHash = await computeSha256(baseContent);

      const updatedLocalContent = '# Original\nEdited locally.';
      await vaultDriver.writeFile('Doc.md', updatedLocalContent);

      const manifest: SyncManifestRecord = {
        manifestVersion: '1.0',
        lastSyncTimestamp: new Date().toISOString(),
        fileHashes: { 'Doc.md': baseHash },
        fileIdIndex: { 'Doc.md': 'drive-doc-id' },
        tombstones: {},
      };
      await manifestManager.saveManifest(manifest);

      remoteDriveFiles.set('Doc.md', {
        content: baseContent,
        meta: {
          id: 'drive-doc-id',
          name: 'Doc.md',
          mimeType: 'text/markdown',
          parents: ['subfolder-vault'],
        },
      });

      const result = await engine.sync();

      expect(result.uploadedFiles).toBe(1);
      expect(result.conflicts).toHaveLength(0);
      expect(remoteDriveFiles.get('Doc.md')?.content).toBe(updatedLocalContent);
    });

    it('creates non-destructive conflict copy when both local and remote are modified differently', async () => {
      const baseContent = '# Base Notes';
      const baseHash = await computeSha256(baseContent);

      const localContent = '# Base Notes\n\nLocal edits from desktop.';
      const remoteContent = '# Base Notes\n\nRemote edits from phone.';

      await vaultDriver.writeFile('Project.md', localContent);

      const manifest: SyncManifestRecord = {
        manifestVersion: '1.0',
        lastSyncTimestamp: new Date().toISOString(),
        fileHashes: { 'Project.md': baseHash },
        fileIdIndex: { 'Project.md': 'drive-proj-id' },
        tombstones: {},
      };
      await manifestManager.saveManifest(manifest);

      remoteDriveFiles.set('Project.md', {
        content: remoteContent,
        meta: {
          id: 'drive-proj-id',
          name: 'Project.md',
          mimeType: 'text/markdown',
          parents: ['subfolder-vault'],
        },
      });

      const result = await engine.sync();

      // Must detect conflict and save non-destructively
      expect(result.conflicts).toHaveLength(1);
      expect(result.conflicts[0].originalPath).toBe('Project.md');
      expect(result.conflicts[0].conflictPath).toContain('(Conflict from Desktop');

      // Local original must remain intact
      const localCurrent = await vaultDriver.readFile('Project.md');
      expect(localCurrent).toBe(localContent);

      // Conflict file must be written locally with remote content
      const conflictFileContent = await vaultDriver.readFile(result.conflicts[0].conflictPath);
      expect(conflictFileContent).toBe(remoteContent);
    });

    it('deletes remote file and records tombstone when local file is deleted and remote is unmodified', async () => {
      const content = '# Delete Me';
      const hash = await computeSha256(content);

      const manifest: SyncManifestRecord = {
        manifestVersion: '1.0',
        lastSyncTimestamp: new Date().toISOString(),
        fileHashes: { 'Draft.md': hash },
        fileIdIndex: { 'Draft.md': 'drive-draft-id' },
        tombstones: {},
      };
      await manifestManager.saveManifest(manifest);

      remoteDriveFiles.set('Draft.md', {
        content,
        meta: {
          id: 'drive-draft-id',
          name: 'Draft.md',
          mimeType: 'text/markdown',
          parents: ['subfolder-vault'],
        },
      });

      // Local file does not exist (was deleted)
      await engine.sync();

      expect(mockDriveClient.deleteFile).toHaveBeenCalledWith('drive-draft-id');
      const updatedManifest = await manifestManager.loadManifest();
      expect(manifestManager.isTombstoned(updatedManifest, 'Draft.md')).toBe(true);
    });
  });

  describe('Structured Data LWW CRDT Reconciliation', () => {
    it('merges remote tasks and local tasks without losing subtasks or timeSpent', async () => {
      useTaskStore.setState({
        tasks: [
          {
            id: 'task-1',
            title: 'Task Local',
            description: '',
            status: 'todo',
            priority: 'high',
            projectId: null,
            category: 'general',
            dueDate: null,
            estimatedDuration: null,
            tags: [],
            notes: '',
            createdAt: '2026-09-01T10:00:00Z',
            updatedAt: '2026-09-01T12:00:00Z',
            subtasks: [{ id: 'st-1', title: 'Subtask 1', completed: false }],
            timeSpentMinutes: 30,
          },
        ],
        projects: [],
      });

      const remoteData = {
        tasks: [
          {
            id: 'task-1',
            title: 'Task Remote (Later)',
            status: 'in-progress',
            priority: 'urgent',
            createdAt: '2026-09-01T10:00:00Z',
            updatedAt: '2026-09-01T14:00:00Z', // Later timestamp
            subtasks: [{ id: 'st-2', title: 'Subtask 2', completed: true }],
            timeSpentMinutes: 45,
          },
        ],
        projects: [],
        habits: [],
        achievements: [],
        journal: {},
        focus: { sessionHistory: [] },
      };

      remoteDriveFiles.set('data.json', {
        content: JSON.stringify(remoteData),
        meta: { id: 'data-json-id', name: 'data.json', mimeType: 'application/json', headRevisionId: 'etag-1' },
      });

      const manifest = await manifestManager.loadManifest();
      manifest.fileIdIndex['data.json'] = 'data-json-id';
      await manifestManager.saveManifest(manifest);

      await engine.syncStructuredData('root-sync-folder-id', manifest);

      const tasksAfter = useTaskStore.getState().tasks;
      expect(tasksAfter).toHaveLength(1);
      expect(tasksAfter[0].title).toBe('Task Remote (Later)');
      // Subtasks must be union merged
      expect(tasksAfter[0].subtasks).toHaveLength(2);
      expect(tasksAfter[0].timeSpentMinutes).toBe(45);
    });
  });

  describe('Metered Network Handling (Decision 3)', () => {
    it('skips attachments exceeding threshold when network is metered (upload)', async () => {
      // Mock isMeteredNetwork to return true
      vi.spyOn(engine, 'isMeteredNetwork').mockReturnValue(true);
      useSettingsStore.setState({
        pauseLargeAttachmentsOnMetered: true,
        meteredAttachmentThresholdMB: 1, // 1MB threshold for test
      });

      // Create a 2MB file locally
      const largeContent = 'A'.repeat(2 * 1024 * 1024);
      await vaultDriver.writeFile('LargeMedia.mp4', largeContent);

      const result = await engine.sync();

      expect(result.isMeteredPaused).toBe(true);
      // Large file must not have been uploaded
      expect(remoteDriveFiles.has('LargeMedia.mp4')).toBe(false);
    });

    it('skips downloading remote attachments exceeding threshold when network is metered', async () => {
      vi.spyOn(engine, 'isMeteredNetwork').mockReturnValue(true);
      useSettingsStore.setState({
        pauseLargeAttachmentsOnMetered: true,
        meteredAttachmentThresholdMB: 1, // 1MB threshold
      });

      // Remote has a 5MB attachment
      const largeRemoteContent = 'B'.repeat(5 * 1024 * 1024);
      remoteDriveFiles.set('LargeAttachment.zip', {
        content: largeRemoteContent,
        meta: {
          id: 'large-zip-id',
          name: 'LargeAttachment.zip',
          mimeType: 'application/zip',
          size: (5 * 1024 * 1024).toString(),
          parents: ['subfolder-vault'],
        },
      });

      const result = await engine.sync();
      expect(result.isMeteredPaused).toBe(true);
      // File must not have been downloaded to local vault
      const localFiles = await vaultDriver.scanVault();
      expect(localFiles.some((f) => f.name === 'LargeAttachment.zip')).toBe(false);
    });
  });

  describe('Tombstone Lifecycle & Remote Resurrection (Section 5.2)', () => {
    it('resurrects note when edited on remote after being deleted locally (remote edit supersedes deletion)', async () => {
      // Local deleted the file 1 hour ago
      const deletedAt = new Date(Date.now() - 3600 * 1000).toISOString();
      const manifest: SyncManifestRecord = {
        manifestVersion: '1.0',
        lastSyncTimestamp: deletedAt,
        fileHashes: {},
        fileIdIndex: {},
        tombstones: {
          'Ideas.md': { deletedAt },
        },
      };
      await manifestManager.saveManifest(manifest);

      // Remote was modified 10 minutes ago (after tombstone)
      const remoteModifiedTime = new Date(Date.now() - 600 * 1000).toISOString();
      const freshRemoteContent = '# Ideas Resurrected\nNew thoughts from phone.';
      remoteDriveFiles.set('Ideas.md', {
        content: freshRemoteContent,
        meta: {
          id: 'ideas-drive-id',
          name: 'Ideas.md',
          mimeType: 'text/markdown',
          modifiedTime: remoteModifiedTime,
          parents: ['subfolder-vault'],
        },
      });

      const result = await engine.sync();

      // Must download and resurrect the file
      expect(result.downloadedFiles).toBe(1);
      const localContent = await vaultDriver.readFile('Ideas.md');
      expect(localContent).toBe(freshRemoteContent);

      // Tombstone must be cleared
      const updatedManifest = await manifestManager.loadManifest();
      expect(manifestManager.isTombstoned(updatedManifest, 'Ideas.md')).toBe(false);
    });

    it('does not create phantom tombstone when file was deleted on remote and deleted locally', async () => {
      const initialContent = '# Remote Delete Target';
      const initialHash = await computeSha256(initialContent);

      await vaultDriver.writeFile('OldDoc.md', initialContent);

      const manifest: SyncManifestRecord = {
        manifestVersion: '1.0',
        lastSyncTimestamp: new Date().toISOString(),
        fileHashes: { 'OldDoc.md': initialHash },
        fileIdIndex: { 'OldDoc.md': 'drive-old-doc-id' },
        tombstones: {},
      };
      await manifestManager.saveManifest(manifest);

      // File was already deleted on remote (not in remoteDriveFiles)
      await engine.sync();

      // Local file is deleted
      const localFiles = await vaultDriver.scanVault();
      expect(localFiles.some((f) => f.name === 'OldDoc.md')).toBe(false);

      // Manifest should NOT record a tombstone to delete remote since remote already deleted it
      const updatedManifest = await manifestManager.loadManifest();
      expect(manifestManager.isTombstoned(updatedManifest, 'OldDoc.md')).toBe(false);
    });
  });
});
