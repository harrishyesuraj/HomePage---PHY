/**
 * Browser Dashboard — Strictly Read-Only MV3 Background Service Worker
 *
 * Security & privacy guarantees:
 * - Uses ONLY chrome.bookmarks.getTree() and chrome.history.search() (read-only).
 * - ZERO calls to create / update / move / remove bookmarks or modify/clear history.
 * - ZERO network calls, ZERO Firebase auth, ZERO Firestore writes.
 * - Never persists history entries anywhere (in-memory response only).
 * - Filters out non-http(s) URLs (chrome://, javascript:, file:, data:, edge://, about:).
 */
importScripts('config.js');

const STORAGE_KEY = 'bd_reader_status';

function isAllowedHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Recursively sanitizes the native chrome.bookmarks.getTree() result:
 * - Keeps only http/https bookmark URLs.
 * - Preserves folder hierarchy, id (chromeId), title, url, dateAdded, and index.
 * - Counts total kept bookmarks and non-root folders.
 */
function sanitizeBookmarkTree(rawNodes) {
  let bookmarkCount = 0;
  let folderCount = 0;

  function visit(node, depth) {
    if (!node || typeof node !== 'object') return null;

    if (typeof node.url === 'string') {
      if (!isAllowedHttpUrl(node.url)) return null;
      bookmarkCount += 1;
      return {
        id: String(node.id ?? ''),
        chromeId: String(node.id ?? ''),
        title: typeof node.title === 'string' ? node.title.trim() : '',
        url: node.url.trim(),
        dateAdded: typeof node.dateAdded === 'number' ? node.dateAdded : undefined,
        index: typeof node.index === 'number' ? node.index : undefined,
      };
    }

    const rawChildren = Array.isArray(node.children) ? node.children : [];
    const children = [];
    for (let i = 0; i < rawChildren.length; i += 1) {
      const cleaned = visit(rawChildren[i], depth + 1);
      if (cleaned) children.push(cleaned);
    }

    const title = typeof node.title === 'string' ? node.title.trim() : '';
    if (depth >= 1 && title) {
      folderCount += 1;
    }

    return {
      id: String(node.id ?? ''),
      chromeId: String(node.id ?? ''),
      title,
      dateAdded: typeof node.dateAdded === 'number' ? node.dateAdded : undefined,
      index: typeof node.index === 'number' ? node.index : undefined,
      children,
    };
  }

  const tree = [];
  for (let i = 0; i < rawNodes.length; i += 1) {
    const cleaned = visit(rawNodes[i], 0);
    if (cleaned) tree.push(cleaned);
  }

  return { tree, bookmarkCount, folderCount };
}

function getStoredStatus() {
  return new Promise((resolve) => {
    chrome.storage.local.get([STORAGE_KEY], (res) => {
      resolve(res && res[STORAGE_KEY] ? res[STORAGE_KEY] : {});
    });
  });
}

function saveStoredStatus(patch) {
  return getStoredStatus().then((prev) => {
    const next = Object.assign({}, prev, patch);
    return new Promise((resolve) => {
      chrome.storage.local.set({ [STORAGE_KEY]: next }, () => resolve(next));
    });
  });
}

function readChromeBookmarks() {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.getTree((rawNodes) => {
      const err = chrome.runtime.lastError;
      if (err) {
        reject(new Error(err.message || 'Unable to read browser bookmarks.'));
        return;
      }
      const readAt = Date.now();
      const { tree, bookmarkCount, folderCount } = sanitizeBookmarkTree(rawNodes || []);
      saveStoredStatus({ lastReadAt: readAt, bookmarkCount, folderCount }).then(() => {
        resolve({ tree, readAt, bookmarkCount, folderCount });
      });
    });
  });
}

const HISTORY_LOOKBACK_MS = 90 * 24 * 60 * 60 * 1000;
const HISTORY_MAX_RESULTS = 500;
const MAX_HISTORY_QUERIES = 8;
const MAX_HISTORY_PAGES = 4;

function normalizeSearchText(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractSearchQueryFromUrl(rawUrl) {
  if (!isAllowedHttpUrl(rawUrl)) return null;
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const path = parsed.pathname.toLowerCase();
  const params = parsed.searchParams;

  let engine = null;
  let rawQuery = null;

  if (
    (host === 'google.com' ||
      /^google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host) ||
      /^encrypted\.google\.com$/.test(host)) &&
    (path === '/search' || path === '/webhp' || path === '/m')
  ) {
    engine = 'google';
    rawQuery = params.get('q');
  } else if (host === 'bing.com' || host.endsWith('.bing.com')) {
    if (path === '/search' || path === '/images/search' || path === '/videos/search' || path === '/news/search') {
      engine = 'bing';
      rawQuery = params.get('q');
    }
  } else if (host === 'duckduckgo.com' || host === 'html.duckduckgo.com' || host === 'lite.duckduckgo.com') {
    engine = 'duckduckgo';
    rawQuery = params.get('q');
  } else if (host === 'search.brave.com') {
    if (path === '/search' || path === '/images' || path === '/news' || path === '/videos') {
      engine = 'brave';
      rawQuery = params.get('q');
    }
  } else if (host === 'search.yahoo.com' || /\.search\.yahoo\.com$/.test(host)) {
    engine = 'yahoo';
    rawQuery = params.get('p');
  } else if (host === 'ecosia.org') {
    if (path === '/search' || path === '/images' || path === '/news' || path === '/videos') {
      engine = 'ecosia';
      rawQuery = params.get('q');
    }
  } else if (host === 'startpage.com' || host === 'eu.startpage.com') {
    engine = 'startpage';
    rawQuery = params.get('query') || params.get('q');
  }

  if (!engine || !rawQuery) return null;
  const text = normalizeSearchText(rawQuery);
  if (!text || text.length > 200) return null;
  return { text, engine };
}

function hasHistoryApi() {
  return Boolean(chrome.history && typeof chrome.history.search === 'function');
}

function readChromeSearchHistory(rawQuery, rawLimit, includePages) {
  if (!hasHistoryApi()) {
    return Promise.resolve({ queries: [], pages: [], hasHistory: false });
  }

  const filterText = typeof rawQuery === 'string' ? rawQuery.replace(/\s+/g, ' ').trim().slice(0, 100) : '';
  const filterLower = filterText.toLowerCase();
  const limit = Math.max(
    1,
    Math.min(MAX_HISTORY_QUERIES, typeof rawLimit === 'number' && Number.isFinite(rawLimit) ? Math.floor(rawLimit) : MAX_HISTORY_QUERIES),
  );
  const startTime = Date.now() - HISTORY_LOOKBACK_MS;

  return new Promise((resolve) => {
    chrome.history.search(
      {
        text: filterText,
        startTime,
        maxResults: HISTORY_MAX_RESULTS,
      },
      (items) => {
        const err = chrome.runtime.lastError;
        if (err || !Array.isArray(items)) {
          resolve({ queries: [], pages: [], hasHistory: true });
          return;
        }

        const queryMap = new Map();
        const pageMap = new Map();

        for (let i = 0; i < items.length; i += 1) {
          const item = items[i];
          if (!item || typeof item.url !== 'string' || !isAllowedHttpUrl(item.url)) continue;

          const lastVisitTime =
            typeof item.lastVisitTime === 'number' && Number.isFinite(item.lastVisitTime)
              ? item.lastVisitTime
              : 0;
          const visitCount =
            typeof item.visitCount === 'number' && Number.isFinite(item.visitCount) && item.visitCount >= 1
              ? Math.floor(item.visitCount)
              : 1;

          const extracted = extractSearchQueryFromUrl(item.url);
          if (extracted) {
            const key = extracted.text.toLowerCase();
            if (!filterLower || key.includes(filterLower)) {
              const existing = queryMap.get(key);
              if (!existing) {
                queryMap.set(key, {
                  text: extracted.text,
                  engine: extracted.engine,
                  lastVisitTime,
                  count: visitCount,
                });
              } else {
                existing.count += visitCount;
                if (lastVisitTime > existing.lastVisitTime) {
                  existing.lastVisitTime = lastVisitTime;
                  existing.text = extracted.text;
                  existing.engine = extracted.engine;
                }
              }
            }
            continue;
          }

          if (includePages === true && filterLower) {
            const title = typeof item.title === 'string' ? item.title.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
            const url = item.url.trim();
            const matchesTitle = title.toLowerCase().includes(filterLower);
            const matchesUrl = url.toLowerCase().includes(filterLower);
            if (!matchesTitle && !matchesUrl) continue;

            const existingPage = pageMap.get(url);
            if (!existingPage || lastVisitTime > existingPage.lastVisitTime) {
              pageMap.set(url, {
                title: title || url,
                url,
                lastVisitTime,
              });
            }
          }
        }

        const queries = Array.from(queryMap.values())
          .sort((a, b) => {
            if (filterLower) {
              const aPrefix = a.text.toLowerCase().startsWith(filterLower) ? 1 : 0;
              const bPrefix = b.text.toLowerCase().startsWith(filterLower) ? 1 : 0;
              if (aPrefix !== bPrefix) return bPrefix - aPrefix;
            }
            if (b.lastVisitTime !== a.lastVisitTime) return b.lastVisitTime - a.lastVisitTime;
            return b.count - a.count;
          })
          .slice(0, limit);

        const pages =
          includePages === true && filterLower
            ? Array.from(pageMap.values())
                .sort((a, b) => b.lastVisitTime - a.lastVisitTime)
                .slice(0, MAX_HISTORY_PAGES)
            : [];

        resolve({ queries, pages, hasHistory: true });
      },
    );
  });
}

function isAllowedSenderOrigin(sender) {
  const allowed = (self.BD_EXTENSION_CONFIG && self.BD_EXTENSION_CONFIG.ALLOWED_ORIGINS) || [];
  const rawUrl = (sender && (sender.origin || (sender.tab && sender.tab.url))) || '';
  if (!rawUrl) return false;
  try {
    const origin = new URL(rawUrl).origin;
    return allowed.includes(origin);
  } catch {
    return false;
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;

  // Popup requests come from our own extension origin (no sender.tab)
  const isFromExtensionPopup = Boolean(sender && sender.id === chrome.runtime.id && !sender.tab);

  if (message.type === 'BD_RECORD_PING') {
    if (!isAllowedSenderOrigin(sender)) {
      sendResponse({ ok: false, error: 'Unauthorized origin' });
      return false;
    }
    const origin = sender.origin || (sender.tab && sender.tab.url ? new URL(sender.tab.url).origin : '');
    saveStoredStatus({ lastConnectedAt: Date.now(), lastConnectedOrigin: origin }).then(() => {
      sendResponse({
        ok: true,
        version: chrome.runtime.getManifest().version,
        hasHistory: hasHistoryApi(),
      });
    });
    return true;
  }

  if (message.type === 'BD_SEARCH_HISTORY') {
    if (!isAllowedSenderOrigin(sender)) {
      sendResponse({ ok: false, error: 'Unauthorized origin', queries: [], pages: [], hasHistory: false });
      return false;
    }
    readChromeSearchHistory(message.query, message.limit, message.includePages === true)
      .then((result) => {
        sendResponse({
          ok: true,
          queries: result.queries,
          pages: result.pages,
          hasHistory: result.hasHistory,
        });
      })
      .catch(() => {
        sendResponse({ ok: false, queries: [], pages: [], hasHistory: hasHistoryApi() });
      });
    return true;
  }

  if (message.type === 'BD_GET_TREE') {
    if (!isAllowedSenderOrigin(sender)) {
      sendResponse({ ok: false, error: 'Unauthorized origin' });
      return false;
    }
    readChromeBookmarks()
      .then((result) => {
        const origin = sender.origin || (sender.tab && sender.tab.url ? new URL(sender.tab.url).origin : '');
        return saveStoredStatus({ lastConnectedAt: Date.now(), lastConnectedOrigin: origin }).then(() => {
          sendResponse({
            ok: true,
            tree: result.tree,
            readAt: result.readAt,
            bookmarkCount: result.bookmarkCount,
            folderCount: result.folderCount,
          });
        });
      })
      .catch((err) => {
        sendResponse({ ok: false, error: err && err.message ? err.message : 'Failed to read bookmarks' });
      });
    return true;
  }

  if (message.type === 'BD_POPUP_STATUS' && isFromExtensionPopup) {
    getStoredStatus().then((status) => {
      if (typeof status.bookmarkCount === 'number' && typeof status.folderCount === 'number') {
        sendResponse({ ok: true, status, version: chrome.runtime.getManifest().version });
      } else {
        // First open: populate initial read-only counts
        readChromeBookmarks()
          .then((result) =>
            getStoredStatus().then((fresh) => {
              sendResponse({
                ok: true,
                status: Object.assign({}, fresh, {
                  bookmarkCount: result.bookmarkCount,
                  folderCount: result.folderCount,
                  lastReadAt: result.readAt,
                }),
                version: chrome.runtime.getManifest().version,
              });
            }),
          )
          .catch((err) => {
            sendResponse({ ok: false, error: err && err.message ? err.message : 'Read error' });
          });
      }
    });
    return true;
  }

  if (message.type === 'BD_POPUP_REFRESH' && isFromExtensionPopup) {
    readChromeBookmarks()
      .then(() => getStoredStatus())
      .then((status) => {
        sendResponse({ ok: true, status, version: chrome.runtime.getManifest().version });
      })
      .catch((err) => {
        sendResponse({ ok: false, error: err && err.message ? err.message : 'Read error' });
      });
    return true;
  }

  return false;
});
