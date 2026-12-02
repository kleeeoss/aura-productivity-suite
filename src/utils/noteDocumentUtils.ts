import type { Note, NoteFolder } from '../store/useNoteStore';

export interface VaultFolderNode {
  id: string;
  name: string;
  path: string;
  children: VaultFolderNode[];
  notes: Note[];
  totalNoteCount: number;
}

export interface VaultTreeResult {
  folders: VaultFolderNode[];
  rootNotes: Note[];
  autoExpandedPaths: Set<string>;
}

const naturalCompare = (a: string, b: string) =>
  a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });

function noteMatchesSearch(note: Note, lowerQuery: string): boolean {
  if (!lowerQuery) return true;
  return (
    note.title.toLowerCase().includes(lowerQuery) ||
    note.content.toLowerCase().includes(lowerQuery) ||
    note.path.toLowerCase().includes(lowerQuery) ||
    note.tags.some((t) => t.toLowerCase().includes(lowerQuery))
  );
}

export function buildVaultTree(
  folders: NoteFolder[],
  notes: Note[],
  searchQuery = ''
): VaultTreeResult {
  const lowerQuery = searchQuery.trim().toLowerCase();
  const isSearching = lowerQuery.length > 0;

  const nodeMap = new Map<string, VaultFolderNode>();
  const topFolders: VaultFolderNode[] = [];
  const rootNotes: Note[] = [];

  const ensureFolder = (folderPath: string, explicitId?: string): VaultFolderNode => {
    const cleanPath = folderPath.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
    const existing = nodeMap.get(cleanPath);
    if (existing) {
      if (explicitId) existing.id = explicitId;
      return existing;
    }

    const parts = cleanPath.split('/').filter(Boolean);
    const name = parts[parts.length - 1] || cleanPath;
    const node: VaultFolderNode = {
      id: explicitId || cleanPath,
      name,
      path: cleanPath,
      children: [],
      notes: [],
      totalNoteCount: 0,
    };
    nodeMap.set(cleanPath, node);

    if (parts.length > 1) {
      const parentPath = parts.slice(0, -1).join('/');
      const parent = ensureFolder(parentPath);
      if (!parent.children.some((c) => c.path === node.path)) {
        parent.children.push(node);
      }
    } else if (!topFolders.some((f) => f.path === node.path)) {
      topFolders.push(node);
    }

    return node;
  };

  for (const folder of folders) {
    if (folder.path) {
      ensureFolder(folder.path, folder.id);
    }
  }

  for (const note of notes) {
    if (!noteMatchesSearch(note, lowerQuery)) continue;

    const cleanPath = (note.path || '').replace(/\\/g, '/').replace(/^\/+/, '');
    const parts = cleanPath.split('/').filter(Boolean);
    const derivedFolder = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
    const effectiveFolder =
      derivedFolder || (note.folderId ? note.folderId.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') : '');

    if (effectiveFolder) {
      const parentNode = ensureFolder(effectiveFolder);
      parentNode.notes.push(note);
    } else {
      rootNotes.push(note);
    }
  }

  const autoExpandedPaths = new Set<string>();

  const finalizeNode = (node: VaultFolderNode): boolean => {
    node.children = node.children.filter((child) => finalizeNode(child));
    node.children.sort((a, b) => naturalCompare(a.name, b.name));
    node.notes.sort((a, b) => {
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      return naturalCompare(a.title || a.path, b.title || b.path);
    });
    node.totalNoteCount =
      node.notes.length + node.children.reduce((sum, c) => sum + c.totalNoteCount, 0);

    if (isSearching) {
      const hasMatch = node.totalNoteCount > 0;
      if (hasMatch) {
        autoExpandedPaths.add(node.path);
      }
      return hasMatch;
    }
    return true;
  };

  const keptFolders = topFolders
    .filter((folder) => finalizeNode(folder))
    .sort((a, b) => naturalCompare(a.name, b.name));

  rootNotes.sort((a, b) => {
    if (a.isPinned && !b.isPinned) return -1;
    if (!a.isPinned && b.isPinned) return 1;
    return naturalCompare(a.title || a.path, b.title || b.path);
  });

  return {
    folders: keptFolders,
    rootNotes,
    autoExpandedPaths,
  };
}

export interface HeadingNode {
  id: string;
  text: string;
  level: 1 | 2 | 3 | 4 | 5 | 6;
  line: number;
}

export interface BacklinkSnippet {
  line: number;
  text: string;
}

export interface BacklinkMatch {
  noteId: string;
  noteTitle: string;
  notePath: string;
  snippets: BacklinkSnippet[];
}

export interface FuzzyScoreResult {
  score: number;
  matchedField: 'title' | 'alias' | 'heading' | 'tag' | 'path' | null;
}

export interface SlashCommandItem {
  id: string;
  label: string;
  description: string;
  keywords: string[];
  snippet: string;
  cursorOffset?: number;
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export function extractHeadings(markdown: string): HeadingNode[] {
  if (!markdown) return [];
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const headings: HeadingNode[] = [];
  let inFence = false;
  let fenceChar = '';

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();

    const fenceMatch = trimmed.match(/^(```+|~~~+)/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!inFence) {
        inFence = true;
        fenceChar = marker;
      } else if (marker === fenceChar) {
        inFence = false;
        fenceChar = '';
      }
      continue;
    }

    if (inFence) continue;

    const headingMatch = raw.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*$/);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6;
      const text = headingMatch[2].trim();
      if (text) {
        headings.push({
          id: `${slugifyHeading(text) || 'heading'}-${i + 1}`,
          text,
          level,
          line: i + 1,
        });
      }
    }
  }

  return headings;
}

export function extractBacklinkContexts(notes: Note[], targetNote: Note): BacklinkMatch[] {
  const targetTitleLower = targetNote.title.trim().toLowerCase();
  const targetStemLower = targetNote.path.replace(/\.md$/i, '').split('/').pop()?.toLowerCase() || '';
  const targetAliases = Array.isArray(targetNote.frontmatter?.aliases)
    ? (targetNote.frontmatter.aliases as unknown[])
        .map((a) => String(a).trim().toLowerCase())
        .filter(Boolean)
    : [];

  const matches: BacklinkMatch[] = [];

  for (const candidate of notes) {
    if (candidate.id === targetNote.id) continue;
    const lines = candidate.content.replace(/\r\n/g, '\n').split('\n');
    const snippets: BacklinkSnippet[] = [];

    for (let i = 0; i < lines.length; i++) {
      const lineText = lines[i];
      const wikiMatches = [...lineText.matchAll(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g)];
      const hitsTarget = wikiMatches.some((m) => {
        const ref = m[1].trim().replace(/\.md$/i, '').toLowerCase();
        return (
          ref === targetTitleLower ||
          ref === targetStemLower ||
          ref === targetNote.path.replace(/\.md$/i, '').toLowerCase() ||
          targetAliases.includes(ref)
        );
      });

      if (hitsTarget) {
        snippets.push({
          line: i + 1,
          text: lineText.trim(),
        });
      }
    }

    if (snippets.length > 0) {
      matches.push({
        noteId: candidate.id,
        noteTitle: candidate.title,
        notePath: candidate.path,
        snippets,
      });
    }
  }

  return matches;
}

function scoreStringMatch(haystack: string, needle: string): number {
  const h = haystack.toLowerCase();
  const n = needle.toLowerCase();
  if (!n) return 10;
  if (h === n) return 100;
  if (h.startsWith(n)) return 85;
  const idx = h.indexOf(n);
  if (idx !== -1) return Math.max(40, 75 - idx);

  // Ordered subsequence fuzzy match
  let hi = 0;
  let consecutive = 0;
  let maxConsecutive = 0;
  for (let ni = 0; ni < n.length; ni++) {
    const ch = n[ni];
    let found = false;
    while (hi < h.length) {
      if (h[hi] === ch) {
        consecutive++;
        if (consecutive > maxConsecutive) maxConsecutive = consecutive;
        hi++;
        found = true;
        break;
      }
      consecutive = 0;
      hi++;
    }
    if (!found) return 0;
  }
  return Math.min(35, 15 + maxConsecutive * 3);
}

export function fuzzyScoreNote(note: Note, rawQuery: string): FuzzyScoreResult {
  const query = rawQuery.trim();
  if (!query) {
    return { score: 1, matchedField: 'title' };
  }

  let bestScore = 0;
  let matchedField: FuzzyScoreResult['matchedField'] = null;

  const titleScore = scoreStringMatch(note.title || '', query);
  if (titleScore > bestScore) {
    bestScore = titleScore;
    matchedField = 'title';
  }

  const aliases = Array.isArray(note.frontmatter?.aliases)
    ? (note.frontmatter.aliases as unknown[]).map(String)
    : [];
  for (const alias of aliases) {
    const aliasScore = Math.round(scoreStringMatch(alias, query) * 0.92);
    if (aliasScore > bestScore) {
      bestScore = aliasScore;
      matchedField = 'alias';
    }
  }

  const headings = extractHeadings(note.content);
  for (const heading of headings) {
    const headingScore = Math.round(scoreStringMatch(heading.text, query) * 0.8);
    if (headingScore > bestScore) {
      bestScore = headingScore;
      matchedField = 'heading';
    }
  }

  for (const tag of note.tags || []) {
    const tagScore = Math.round(scoreStringMatch(tag, query) * 0.72);
    if (tagScore > bestScore) {
      bestScore = tagScore;
      matchedField = 'tag';
    }
  }

  const pathScore = Math.round(scoreStringMatch(note.path || '', query) * 0.7);
  if (pathScore > bestScore) {
    bestScore = pathScore;
    matchedField = 'path';
  }

  return bestScore > 0
    ? { score: bestScore, matchedField }
    : { score: 0, matchedField: null };
}

export const SLASH_COMMAND_ITEMS: SlashCommandItem[] = [
  {
    id: 'h1',
    label: 'Heading 1',
    description: 'Large section title',
    keywords: ['h1', 'heading', 'title'],
    snippet: '# ',
  },
  {
    id: 'h2',
    label: 'Heading 2',
    description: 'Medium subsection heading',
    keywords: ['h2', 'heading', 'section'],
    snippet: '## ',
  },
  {
    id: 'h3',
    label: 'Heading 3',
    description: 'Compact subsection heading',
    keywords: ['h3', 'heading', 'sub'],
    snippet: '### ',
  },
  {
    id: 'callout',
    label: 'Callout Block',
    description: 'Obsidian NOTE / TIP / WARNING box',
    keywords: ['callout', 'note', 'tip', 'admonition'],
    snippet: '> [!NOTE] Key Takeaway\n> ',
  },
  {
    id: 'checklist',
    label: 'Task Checklist',
    description: 'Interactive Markdown checkbox',
    keywords: ['task', 'checkbox', 'todo', 'checklist'],
    snippet: '- [ ] ',
  },
  {
    id: 'code',
    label: 'Code Block',
    description: 'Syntax-highlighted fenced block',
    keywords: ['code', 'fence', 'snippet'],
    snippet: '```ts\n\n```',
    cursorOffset: 6,
  },
  {
    id: 'table',
    label: 'Markdown Table',
    description: '2-column GFM data table',
    keywords: ['table', 'grid', 'columns'],
    snippet: '| Column 1 | Column 2 |\n| --- | --- |\n| Value 1 | Value 2 |\n',
  },
  {
    id: 'divider',
    label: 'Divider',
    description: 'Horizontal thematic break',
    keywords: ['divider', 'hr', 'line', 'separator'],
    snippet: '\n---\n',
  },
  {
    id: 'date',
    label: 'Today Date',
    description: 'Insert ISO date stamp',
    keywords: ['date', 'today', 'stamp'],
    snippet: new Date().toISOString().slice(0, 10),
  },
];

export function filterSlashCommands(query: string): SlashCommandItem[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return SLASH_COMMAND_ITEMS;
  return SLASH_COMMAND_ITEMS.filter((item) => {
    return (
      item.label.toLowerCase().includes(clean) ||
      item.description.toLowerCase().includes(clean) ||
      item.keywords.some((kw) => kw.includes(clean))
    );
  });
}

export function getAssetMimeType(assetPath: string): string {
  const clean = assetPath.split('?')[0].split('#')[0];
  const ext = clean.split('.').pop()?.toLowerCase() || '';
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    case 'gif':
      return 'image/gif';
    case 'svg':
      return 'image/svg+xml';
    case 'ico':
      return 'image/x-icon';
    case 'avif':
      return 'image/avif';
    case 'bmp':
      return 'image/bmp';
    case 'css':
      return 'text/css';
    case 'js':
    case 'mjs':
    case 'cjs':
      return 'text/javascript';
    case 'json':
      return 'application/json';
    case 'html':
    case 'htm':
      return 'text/html';
    case 'txt':
    case 'md':
    case 'markdown':
      return 'text/plain';
    case 'woff2':
      return 'font/woff2';
    case 'woff':
      return 'font/woff';
    case 'ttf':
      return 'font/ttf';
    case 'otf':
      return 'font/otf';
    case 'eot':
      return 'application/vnd.ms-fontobject';
    case 'pdf':
      return 'application/pdf';
    case 'mp3':
      return 'audio/mpeg';
    case 'wav':
      return 'audio/wav';
    case 'ogg':
      return 'audio/ogg';
    case 'mp4':
      return 'video/mp4';
    case 'webm':
      return 'video/webm';
    case 'png':
    default:
      return 'image/png';
  }
}

export function getImageMimeType(assetPath: string): string {
  return getAssetMimeType(assetPath);
}

export function isHtmlNotePath(pathOrName: string): boolean {
  return /\.(html|htm)$/i.test(pathOrName.trim());
}

export function isMarkdownOrTextNotePath(pathOrName: string): boolean {
  return /\.(md|markdown|txt)$/i.test(pathOrName.trim());
}

export function isSupportedImageAssetPath(pathOrName: string): boolean {
  return /\.(png|jpe?g|webp|gif|svg|ico|avif|bmp)$/i.test(pathOrName.trim());
}

export function isTextWebAssetPath(pathOrName: string): boolean {
  return /\.(css|js|mjs|cjs|json)$/i.test(pathOrName.trim());
}

export function isBinaryWebAssetPath(pathOrName: string): boolean {
  return (
    isSupportedImageAssetPath(pathOrName) ||
    /\.(woff2?|ttf|otf|eot|pdf|mp3|mp4|webm|ogg|wav)$/i.test(pathOrName.trim())
  );
}

export function isExternalAssetUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('#') || trimmed.startsWith('//')) return true;
  return /^(https?:|data:|blob:|mailto:|tel:|javascript:|about:|tauri:|asset:)/i.test(trimmed);
}

export function resolveVaultRelativePath(notePath: string | undefined, refUrl: string): string | null {
  const trimmed = refUrl.trim();
  if (!trimmed || isExternalAssetUrl(trimmed)) return null;

  const cleanRef = trimmed.split('#')[0].split('?')[0].trim();
  if (!cleanRef) return null;

  let decoded = cleanRef;
  try {
    decoded = decodeURIComponent(cleanRef);
  } catch {
    decoded = cleanRef;
  }

  const normalizedRef = decoded.replace(/\\/g, '/');
  const isRootRelative = normalizedRef.startsWith('/');
  const noteClean = (notePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const baseSegments = isRootRelative
    ? []
    : noteClean.includes('/')
      ? noteClean.split('/').slice(0, -1).filter(Boolean)
      : [];

  const combined = [...baseSegments];
  for (const part of normalizedRef.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (combined.length === 0) {
        return null;
      }
      combined.pop();
      continue;
    }
    combined.push(part);
  }

  return combined.length > 0 ? combined.join('/') : null;
}

export function encodeBytesBase64(bytes: Uint8Array): string {
  const chunkSize = 8192;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function encodeUtf8Base64(text: string): string {
  return encodeBytesBase64(new TextEncoder().encode(text));
}

export function buildDataUri(content: string | Uint8Array, mimeType: string): string {
  if (typeof content === 'string') {
    const isText = /^text\/|application\/json|image\/svg\+xml/i.test(mimeType);
    const charset = isText ? ';charset=utf-8' : '';
    return `data:${mimeType}${charset};base64,${encodeUtf8Base64(content)}`;
  }
  return `data:${mimeType};base64,${encodeBytesBase64(content)}`;
}

export function shouldSkipImportPath(relPath: string): boolean {
  const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!normalized) return true;
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0) return true;
  return segments.some(
    (seg) =>
      seg.startsWith('.') ||
      seg === 'node_modules' ||
      seg === '__MACOSX' ||
      seg === 'Thumbs.db' ||
      seg.endsWith('.aura-tmp')
  );
}

export function extractHtmlTitle(html: string, fallbackFilename = ''): string {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch && titleMatch[1]) {
    const cleaned = titleMatch[1]
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned) return cleaned;
  }
  const stem = fallbackFilename
    .split('/')
    .pop()
    ?.replace(/\.(html|htm)$/i, '')
    .trim();
  return stem || 'Imported HTML Page';
}

export function prepareHtmlPreviewDocument(
  rawHtml: string,
  themeColors: { background?: string; color?: string; accent?: string } = {},
  extraHeadHtml = ''
): string {
  const bg = themeColors.background || '#0f172a';
  const fg = themeColors.color || '#e2e8f0';
  const accent = themeColors.accent || '#6366f1';
  const baseStyle = `<style data-aura-html-base>:where(:root){color-scheme:dark light;}:where(body){margin:0;padding:20px;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.6;color:${fg};background:${bg};word-wrap:break-word;}:where(img,svg,video,canvas){max-width:100%;height:auto;}:where(pre,code){overflow-x:auto;}:where(a){color:${accent};}:where(table){border-collapse:collapse;max-width:100%;}:where(th,td){padding:6px 10px;border:1px solid rgba(148,163,184,0.28);}</style>`;
  const injectedHead = `${baseStyle}${extraHeadHtml}`;

  if (/<head[^>]*>/i.test(rawHtml)) {
    return rawHtml.replace(/<head([^>]*)>/i, `<head$1>${injectedHead}`);
  }
  if (/<html[^>]*>/i.test(rawHtml)) {
    return rawHtml.replace(/<html([^>]*)>/i, `<html$1><head>${injectedHead}</head>`);
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8" />${injectedHead}</head><body>${rawHtml}</body></html>`;
}
