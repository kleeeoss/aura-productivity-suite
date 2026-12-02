import type { IVaultDriver } from '../storage/IVaultDriver';
import {
  buildDataUri,
  getAssetMimeType,
  isExternalAssetUrl,
  prepareHtmlPreviewDocument,
  resolveVaultRelativePath,
} from './noteDocumentUtils';

const MAX_ASSET_IMPORT_DEPTH = 4;

function decodeAttrValue(raw: string): string {
  return raw
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .trim();
}

function escapeAttrValue(val: string): string {
  return val.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

function parseAttributes(attrText: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(attrText)) !== null) {
    const key = match[1].toLowerCase();
    const rawVal = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[key] = decodeAttrValue(rawVal);
  }
  return attrs;
}

function replaceAttribute(attrText: string, targetName: string, newValue: string): string {
  const escapedName = targetName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    `(\\b${escapedName}\\s*=\\s*)(?:"[^"]*"|'[^']*'|[^\\s"'=<>\`]+)`,
    'i'
  );
  const safeVal = `"${escapeAttrValue(newValue)}"`;
  if (pattern.test(attrText)) {
    return attrText.replace(pattern, `$1${safeVal}`);
  }
  return `${attrText} ${targetName}=${safeVal}`;
}

export async function readVaultTextAsset(
  driver: IVaultDriver | undefined,
  vaultPath: string
): Promise<string | null> {
  if (!driver) return null;
  try {
    return await driver.readFile(vaultPath);
  } catch {
    if (driver.readBinaryAsset) {
      try {
        const bytes = await driver.readBinaryAsset(vaultPath);
        if (bytes) {
          return new TextDecoder('utf-8').decode(bytes);
        }
      } catch {
        // Not readable
      }
    }
    return null;
  }
}

export async function readVaultBinaryAsset(
  driver: IVaultDriver | undefined,
  vaultPath: string
): Promise<Uint8Array | null> {
  if (!driver) return null;
  if (driver.readBinaryAsset) {
    try {
      const bytes = await driver.readBinaryAsset(vaultPath);
      if (bytes) return bytes;
    } catch {
      // Fall back to text read
    }
  }
  try {
    const text = await driver.readFile(vaultPath);
    return new TextEncoder().encode(text);
  } catch {
    return null;
  }
}

async function replaceAsync(
  input: string,
  regex: RegExp,
  replacer: (match: RegExpExecArray) => Promise<string>
): Promise<string> {
  const globalFlags = regex.flags.includes('g') ? regex.flags : `${regex.flags}g`;
  const re = new RegExp(regex.source, globalFlags);
  let lastIndex = 0;
  const parts: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = re.exec(input)) !== null) {
    if (match.index > lastIndex) {
      parts.push(input.slice(lastIndex, match.index));
    }
    parts.push(await replacer(match));
    lastIndex = match.index + match[0].length;
    if (match[0].length === 0) {
      re.lastIndex++;
    }
  }

  if (lastIndex < input.length) {
    parts.push(input.slice(lastIndex));
  }
  return parts.join('');
}

export async function resolveCssAssets(
  cssText: string,
  cssVaultPath: string | undefined,
  driver: IVaultDriver | undefined,
  depth = 0,
  visited = new Set<string>()
): Promise<string> {
  if (!driver || !cssText) return cssText;

  let working = cssText;

  if (depth < MAX_ASSET_IMPORT_DEPTH) {
    const importRegex = /@import\s+(?:url\(\s*(['"]?)([^)'"]+)\1\s*\)|(['"])([^'"]+)\3)([^;]*);/gi;
    working = await replaceAsync(working, importRegex, async (match) => {
      const rawUrl = (match[2] || match[4] || '').trim();
      const media = (match[5] || '').trim();
      const resolved = resolveVaultRelativePath(cssVaultPath, rawUrl);
      if (!resolved || visited.has(resolved)) {
        return match[0];
      }
      const importedCss = await readVaultTextAsset(driver, resolved);
      if (importedCss === null) {
        return match[0];
      }
      const nextVisited = new Set(visited);
      nextVisited.add(resolved);
      const inlined = await resolveCssAssets(importedCss, resolved, driver, depth + 1, nextVisited);
      return media ? `@media ${media} {\n${inlined}\n}` : inlined;
    });
  }

  const urlRegex = /url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi;
  working = await replaceAsync(working, urlRegex, async (match) => {
    const rawUrl = (match[2] || '').trim();
    if (!rawUrl || isExternalAssetUrl(rawUrl)) {
      return match[0];
    }
    const resolved = resolveVaultRelativePath(cssVaultPath, rawUrl);
    if (!resolved) return match[0];

    const bytes = await readVaultBinaryAsset(driver, resolved);
    if (!bytes) return match[0];

    const mimeType = getAssetMimeType(resolved);
    return `url("${buildDataUri(bytes, mimeType)}")`;
  });

  return working.replace(/<\/style/gi, '\\3c /style');
}

async function resolveModuleJsImports(
  jsText: string,
  jsVaultPath: string,
  driver: IVaultDriver,
  depth = 0,
  visited = new Set<string>()
): Promise<string> {
  if (depth >= MAX_ASSET_IMPORT_DEPTH) return jsText;

  const moduleImportRegex = /(\b(?:import|export)\s+(?:[^'"`\n;]+\s+from\s+)?|import\s*\(\s*)(['"])(\.[^'"]+)\2(\s*\)?)/g;
  return replaceAsync(jsText, moduleImportRegex, async (match) => {
    const prefix = match[1];
    const quote = match[2];
    const specifier = match[3];
    const suffix = match[4];

    const resolved = resolveVaultRelativePath(jsVaultPath, specifier);
    if (!resolved || visited.has(resolved)) {
      return match[0];
    }

    const childSource = await readVaultTextAsset(driver, resolved);
    if (childSource === null) {
      return match[0];
    }

    const nextVisited = new Set(visited);
    nextVisited.add(resolved);
    const resolvedChild = await resolveModuleJsImports(childSource, resolved, driver, depth + 1, nextVisited);
    const dataUri = buildDataUri(resolvedChild, 'text/javascript');
    return `${prefix}${quote}${dataUri}${quote}${suffix}`;
  });
}

export function buildHtmlBridgeScript(): string {
  const code = `(function(){
  if (window.__AURA_HTML_BRIDGE__) return;
  window.__AURA_HTML_BRIDGE__ = true;
  function makeStorage() {
    var store = Object.create(null);
    return {
      get length() { return Object.keys(store).length; },
      clear: function() { store = Object.create(null); },
      getItem: function(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      key: function(i) { return Object.keys(store)[i] || null; },
      removeItem: function(k) { delete store[String(k)]; },
      setItem: function(k, v) { store[String(k)] = String(v); }
    };
  }
  try { void window.localStorage; } catch (_) {
    try { Object.defineProperty(window, 'localStorage', { configurable: true, value: makeStorage() }); } catch (__) {}
  }
  try { void window.sessionStorage; } catch (_) {
    try { Object.defineProperty(window, 'sessionStorage', { configurable: true, value: makeStorage() }); } catch (__) {}
  }
  try {
    if (window.history) {
      var origPush = window.history.pushState;
      var origReplace = window.history.replaceState;
      window.history.pushState = function() { try { return origPush.apply(this, arguments); } catch (_) {} };
      window.history.replaceState = function() { try { return origReplace.apply(this, arguments); } catch (_) {} };
    }
  } catch (_) {}

  function isExternal(url) {
    if (!url) return true;
    var u = String(url).trim();
    return u.indexOf('#') === 0 || u.indexOf('//') === 0 || /^(https?:|data:|blob:|mailto:|tel:|javascript:|about:|tauri:|asset:)/i.test(u);
  }

  var pending = Object.create(null);
  var seq = 0;
  window.addEventListener('message', function(ev) {
    var d = ev.data;
    if (!d || d.type !== 'aura-html-fetch-result') return;
    var entry = pending[d.requestId];
    if (!entry) return;
    delete pending[d.requestId];
    clearTimeout(entry.timer);
    entry.resolve(d);
  });

  function requestVaultAsset(href) {
    return new Promise(function(resolve) {
      var id = 'aura-req-' + (++seq) + '-' + Date.now();
      var timer = setTimeout(function() {
        delete pending[id];
        resolve({ ok: false, status: 408, mimeType: 'text/plain', bytes: [] });
      }, 8000);
      pending[id] = { resolve: resolve, timer: timer };
      window.parent.postMessage({ type: 'aura-html-fetch', requestId: id, href: href }, '*');
    });
  }

  if (typeof window.fetch === 'function') {
    var nativeFetch = window.fetch.bind(window);
    window.fetch = function(input, init) {
      var url = typeof input === 'string' ? input : (input && input.url ? input.url : '');
      if (url && !isExternal(url)) {
        return requestVaultAsset(url).then(function(res) {
          var buf = res.bytes ? new Uint8Array(res.bytes) : new Uint8Array(0);
          return new Response(buf, {
            status: res.ok ? (res.status || 200) : (res.status || 404),
            statusText: res.ok ? 'OK' : 'Not Found',
            headers: { 'Content-Type': res.mimeType || 'application/octet-stream' }
          });
        });
      }
      return nativeFetch(input, init);
    };
  }

  if (typeof window.XMLHttpRequest === 'function') {
    var origOpen = window.XMLHttpRequest.prototype.open;
    var origSend = window.XMLHttpRequest.prototype.send;
    window.XMLHttpRequest.prototype.open = function(method, url, async) {
      this.__auraUrl = url;
      this.__auraAsync = async !== false;
      if (!url || isExternal(url) || !this.__auraAsync) {
        return origOpen.apply(this, arguments);
      }
      this.__auraIntercept = true;
    };
    window.XMLHttpRequest.prototype.send = function() {
      if (!this.__auraIntercept) {
        return origSend.apply(this, arguments);
      }
      var xhr = this;
      requestVaultAsset(xhr.__auraUrl).then(function(res) {
        var bytes = res.bytes ? new Uint8Array(res.bytes) : new Uint8Array(0);
        var text = '';
        try { text = new TextDecoder('utf-8').decode(bytes); } catch (_) {}
        try {
          Object.defineProperty(xhr, 'readyState', { configurable: true, value: 4 });
          Object.defineProperty(xhr, 'status', { configurable: true, value: res.ok ? 200 : 404 });
          Object.defineProperty(xhr, 'responseText', { configurable: true, value: text });
          Object.defineProperty(xhr, 'response', { configurable: true, value: text });
        } catch (_) {}
        if (typeof xhr.onreadystatechange === 'function') xhr.onreadystatechange();
        if (typeof xhr.onload === 'function') xhr.onload();
      });
    };
  }

  document.addEventListener('click', function(e) {
    var target = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!target) return;
    var href = target.getAttribute('href');
    if (!href) return;
    if (href.charAt(0) === '#') {
      e.preventDefault();
      var rawId = href.slice(1);
      var id = rawId;
      try { id = decodeURIComponent(rawId); } catch (_) {}
      var dest = id ? (document.getElementById(id) || document.querySelector('[name="' + id.replace(/"/g, '') + '"]')) : document.body;
      if (dest && dest.scrollIntoView) dest.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (/^(https?:|mailto:|tel:)/i.test(href)) {
      if (!target.getAttribute('target')) {
        e.preventDefault();
        window.open(target.href || href, '_blank', 'noopener,noreferrer');
      }
      return;
    }
    if (!isExternal(href)) {
      e.preventDefault();
      window.parent.postMessage({ type: 'aura-html-navigate', href: href }, '*');
    }
  });
})();`;
  return `<script data-aura-html-bridge>${code}</script>`;
}

export function hasPotentialLocalAssets(rawHtml: string): boolean {
  const tagRegex = /<(?:link|script|img|source|video|audio)\b([^>]*)>/gi;
  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(rawHtml)) !== null) {
    const attrs = parseAttributes(match[1]);
    const ref = attrs.href || attrs.src || attrs.poster;
    if (ref && !isExternalAssetUrl(ref)) {
      return true;
    }
  }
  const styleRegex = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  while ((match = styleRegex.exec(rawHtml)) !== null) {
    if (/@import|url\(/i.test(match[1])) {
      return true;
    }
  }
  return false;
}

export async function resolveHtmlBundleForPreview(
  rawHtml: string,
  options: {
    notePath?: string;
    driver?: IVaultDriver;
    themeColors?: { background?: string; color?: string; accent?: string };
  } = {}
): Promise<string> {
  const { notePath, driver, themeColors } = options;
  let working = rawHtml;

  if (driver) {
    // 1. Resolve <link rel="stylesheet" href="..."> & icon/asset links
    working = await replaceAsync(working, /<link\b([^>]*)>/gi, async (match) => {
      const attrText = match[1];
      const attrs = parseAttributes(attrText);
      const href = attrs.href;
      if (!href || isExternalAssetUrl(href)) {
        return match[0];
      }

      const resolved = resolveVaultRelativePath(notePath, href);
      if (!resolved) return match[0];

      const relTokens = (attrs.rel || '').toLowerCase().split(/\s+/).filter(Boolean);
      if (relTokens.includes('stylesheet') || /\.css$/i.test(resolved)) {
        const cssText = await readVaultTextAsset(driver, resolved);
        if (cssText === null) return match[0];
        const visited = new Set<string>([resolved]);
        const resolvedCss = await resolveCssAssets(cssText, resolved, driver, 0, visited);
        return `<style data-aura-inlined-src="${escapeAttrValue(href)}">\n${resolvedCss}\n</style>`;
      }

      const bytes = await readVaultBinaryAsset(driver, resolved);
      if (!bytes) return match[0];
      const dataUri = buildDataUri(bytes, getAssetMimeType(resolved));
      return `<link${replaceAttribute(attrText, 'href', dataUri)}>`;
    });

    // 2. Resolve @import and url(...) inside inline <style> tags
    working = await replaceAsync(working, /<style\b([^>]*)>([\s\S]*?)<\/style>/gi, async (match) => {
      const attrs = match[1];
      const body = match[2];
      const resolvedCss = await resolveCssAssets(body, notePath, driver, 0, new Set<string>());
      return `<style${attrs}>${resolvedCss}</style>`;
    });

    // 3. Resolve local <script src="..."></script> tags while keeping defer/async/type attributes
    working = await replaceAsync(
      working,
      /<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
      async (match) => {
        const attrText = match[1];
        const attrs = parseAttributes(attrText);
        const src = attrs.src;
        if (!src || isExternalAssetUrl(src)) {
          return match[0];
        }

        const resolved = resolveVaultRelativePath(notePath, src);
        if (!resolved) return match[0];

        const jsText = await readVaultTextAsset(driver, resolved);
        if (jsText === null) return match[0];

        const isModule = (attrs.type || '').toLowerCase() === 'module';
        const visited = new Set<string>([resolved]);
        const finalJs = isModule
          ? await resolveModuleJsImports(jsText, resolved, driver, 0, visited)
          : jsText;

        const dataUri = buildDataUri(finalJs, 'text/javascript');
        const nextAttrs = replaceAttribute(attrText, 'src', dataUri);
        return `<script${nextAttrs}></script>`;
      }
    );

    // 4. Resolve local <img>, <source>, <video>, <audio> tags
    working = await replaceAsync(
      working,
      /<(img|source|video|audio)\b([^>]*?)(\/?)>/gi,
      async (match) => {
        const tag = match[1];
        let nextAttrs = match[2];
        const closing = match[3];
        const attrs = parseAttributes(nextAttrs);

        if (attrs.src && !isExternalAssetUrl(attrs.src)) {
          const resolved = resolveVaultRelativePath(notePath, attrs.src);
          if (resolved) {
            const bytes = await readVaultBinaryAsset(driver, resolved);
            if (bytes) {
              const dataUri = buildDataUri(bytes, getAssetMimeType(resolved));
              nextAttrs = replaceAttribute(nextAttrs, 'src', dataUri);
            }
          }
        }

        if (attrs.poster && !isExternalAssetUrl(attrs.poster)) {
          const resolvedPoster = resolveVaultRelativePath(notePath, attrs.poster);
          if (resolvedPoster) {
            const bytes = await readVaultBinaryAsset(driver, resolvedPoster);
            if (bytes) {
              const dataUri = buildDataUri(bytes, getAssetMimeType(resolvedPoster));
              nextAttrs = replaceAttribute(nextAttrs, 'poster', dataUri);
            }
          }
        }

        return `<${tag}${nextAttrs}${closing}>`;
      }
    );
  }

  return prepareHtmlPreviewDocument(working, themeColors, buildHtmlBridgeScript());
}
