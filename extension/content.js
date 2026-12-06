/**
 * Browser Dashboard — Content Script Bridge (Read-Only)
 *
 * Protocol (same-window window.postMessage, origin-validated on both sides):
 *   Dashboard -> Extension:
 *     { type: "BD_PING", requestId? }
 *     { type: "BD_GET_BOOKMARKS", requestId? }
 *     { type: "BD_SEARCH_HISTORY", requestId?, query, limit?, includePages? }
 *
 *   Extension -> Dashboard:
 *     { type: "BD_PONG", version, hasHistory, requestId? }
 *     { type: "BD_BOOKMARKS", tree, readAt, bookmarkCount, folderCount, requestId? }
 *     { type: "BD_SEARCH_HISTORY_RESULT", requestId?, queries, pages, hasHistory }
 *
 * For large bookmark trees (> CHUNK_SIZE, e.g. 5000+ items), chunks of 1000
 * flattened items are streamed with event-loop yields so the tab never freezes:
 *     { type: "BD_BOOKMARKS_CHUNK", chunkIndex, totalChunks, items, readAt, requestId? }
 *     { type: "BD_BOOKMARKS", tree: [], chunked: true, totalChunks, readAt, bookmarkCount, folderCount, requestId? }
 */
(function initContentBridge() {
  const cfg = window.BD_EXTENSION_CONFIG || { ALLOWED_ORIGINS: [], CHUNK_SIZE: 1000 };
  const allowedOrigins = Array.isArray(cfg.ALLOWED_ORIGINS) ? cfg.ALLOWED_ORIGINS : [];
  const CHUNK_SIZE = typeof cfg.CHUNK_SIZE === 'number' && cfg.CHUNK_SIZE > 0 ? cfg.CHUNK_SIZE : 1000;

  if (!allowedOrigins.includes(window.location.origin)) {
    return;
  }

  const SKIP_ROOT_FOLDERS = new Set([
    'bookmarks bar',
    'bookmarks toolbar',
    'favorites bar',
    'other bookmarks',
    'mobile bookmarks',
    'bookmarks menu',
    'bookmarks',
  ]);

  function flattenTree(nodes) {
    const out = [];
    function walk(node, pathStack) {
      if (!node || typeof node !== 'object') return;
      if (typeof node.url === 'string' && node.url) {
        out.push({
          chromeId: String(node.chromeId || node.id || ''),
          title: typeof node.title === 'string' ? node.title : '',
          url: node.url,
          folderPath: pathStack.slice(),
          dateAdded: typeof node.dateAdded === 'number' ? node.dateAdded : undefined,
          index: typeof node.index === 'number' ? node.index : undefined,
        });
        return;
      }
      if (Array.isArray(node.children)) {
        const name = typeof node.title === 'string' ? node.title.trim() : '';
        const nextStack =
          name && !(pathStack.length === 0 && SKIP_ROOT_FOLDERS.has(name.toLowerCase()))
            ? pathStack.concat(name)
            : pathStack;
        for (let i = 0; i < node.children.length; i += 1) {
          walk(node.children[i], nextStack);
        }
      }
    }
    for (let i = 0; i < nodes.length; i += 1) walk(nodes[i], []);
    return out;
  }

  function postChunkedBookmarks(tree, readAt, bookmarkCount, folderCount, requestId) {
    const flat = flattenTree(tree);
    const totalChunks = Math.max(1, Math.ceil(flat.length / CHUNK_SIZE));
    let chunkIndex = 0;

    function sendNext() {
      if (chunkIndex < totalChunks) {
        const slice = flat.slice(chunkIndex * CHUNK_SIZE, (chunkIndex + 1) * CHUNK_SIZE);
        window.postMessage(
          {
            type: 'BD_BOOKMARKS_CHUNK',
            requestId,
            chunkIndex,
            totalChunks,
            items: slice,
            readAt,
          },
          window.location.origin,
        );
        chunkIndex += 1;
        setTimeout(sendNext, 0);
      } else {
        window.postMessage(
          {
            type: 'BD_BOOKMARKS',
            requestId,
            tree: [],
            chunked: true,
            totalChunks,
            readAt,
            bookmarkCount,
            folderCount,
          },
          window.location.origin,
        );
      }
    }

    sendNext();
  }

  window.addEventListener('message', (event) => {
    // Strictly validate both source and origin
    if (event.source !== window) return;
    if (event.origin !== window.location.origin) return;
    if (!allowedOrigins.includes(event.origin)) return;

    const data = event.data;
    if (!data || typeof data !== 'object' || typeof data.type !== 'string') return;

    const requestId = typeof data.requestId === 'string' ? data.requestId : undefined;

    if (data.type === 'BD_PING') {
      const manifest = chrome.runtime.getManifest();
      const version = manifest.version || '1.0';
      const perms = Array.isArray(manifest.permissions) ? manifest.permissions : [];
      const hasHistory = perms.includes('history');
      window.postMessage({ type: 'BD_PONG', version, hasHistory, requestId }, window.location.origin);
      try {
        chrome.runtime.sendMessage({ type: 'BD_RECORD_PING' }, () => {
          void chrome.runtime.lastError;
        });
      } catch {
        // Ignore if service worker is waking up
      }
      return;
    }

    if (data.type === 'BD_SEARCH_HISTORY') {
      const query = typeof data.query === 'string' ? data.query.slice(0, 100) : '';
      const limit =
        typeof data.limit === 'number' && Number.isFinite(data.limit)
          ? Math.max(1, Math.min(8, Math.floor(data.limit)))
          : 8;
      const includePages = data.includePages === true;

      try {
        chrome.runtime.sendMessage(
          { type: 'BD_SEARCH_HISTORY', query, limit, includePages },
          (response) => {
            const runtimeErr = chrome.runtime.lastError;
            if (runtimeErr || !response || !response.ok) {
              window.postMessage(
                {
                  type: 'BD_SEARCH_HISTORY_RESULT',
                  requestId,
                  queries: [],
                  pages: [],
                  hasHistory: Boolean(response && response.hasHistory),
                },
                window.location.origin,
              );
              return;
            }
            window.postMessage(
              {
                type: 'BD_SEARCH_HISTORY_RESULT',
                requestId,
                queries: Array.isArray(response.queries) ? response.queries : [],
                pages: includePages && Array.isArray(response.pages) ? response.pages : [],
                hasHistory: response.hasHistory !== false,
              },
              window.location.origin,
            );
          },
        );
      } catch {
        window.postMessage(
          {
            type: 'BD_SEARCH_HISTORY_RESULT',
            requestId,
            queries: [],
            pages: [],
            hasHistory: false,
          },
          window.location.origin,
        );
      }
      return;
    }

    if (data.type === 'BD_GET_BOOKMARKS') {
      chrome.runtime.sendMessage({ type: 'BD_GET_TREE' }, (response) => {
        const runtimeErr = chrome.runtime.lastError;
        if (runtimeErr || !response || !response.ok) {
          window.postMessage(
            {
              type: 'BD_BOOKMARKS_ERROR',
              requestId,
              error:
                (runtimeErr && runtimeErr.message) ||
                (response && response.error) ||
                'Unable to read browser bookmarks.',
            },
            window.location.origin,
          );
          return;
        }

        const count = typeof response.bookmarkCount === 'number' ? response.bookmarkCount : 0;
        if (count > CHUNK_SIZE) {
          postChunkedBookmarks(
            response.tree || [],
            response.readAt || Date.now(),
            count,
            response.folderCount || 0,
            requestId,
          );
        } else {
          window.postMessage(
            {
              type: 'BD_BOOKMARKS',
              requestId,
              tree: response.tree || [],
              readAt: response.readAt || Date.now(),
              bookmarkCount: count,
              folderCount: response.folderCount || 0,
            },
            window.location.origin,
          );
        }
      });
    }
  });
})();
