/**
 * Browser Dashboard — Strictly Read-Only MV3 Background Service Worker
 *
 * Security & privacy guarantees:
 * - Uses ONLY chrome.bookmarks.getTree() (read-only).
 * - ZERO calls to create / update / move / remove bookmarks.
 * - ZERO network calls, ZERO Firebase auth, ZERO Firestore writes.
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
      sendResponse({ ok: true, version: chrome.runtime.getManifest().version });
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
