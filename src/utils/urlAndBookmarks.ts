import type {
  BookmarkItem,
  CustomAppItem,
  FolderItem,
  ImportedBookmarkEntry,
  ImportPreview,
  UserProfile,
} from '../types';

const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'gbraid',
  'wbraid',
  'dclid',
  'yclid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'si',
  'spm',
  'ref',
  'ref_src',
  'ref_url',
  'feature',
]);

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function ensureHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      if (parsed.hostname !== 'localhost') return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractDomain(raw: string): string {
  try {
    const u = new URL(raw);
    return u.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

/**
 * Normalizes a URL for deduplication:
 * - Lowercases protocol & host
 * - Strips leading "www."
 * - Removes #fragment
 * - Drops common tracking query parameters (utm_*, fbclid, gclid, etc.)
 * - Sorts remaining query parameters
 * - Strips trailing slash (except root)
 */
export function normalizeUrl(raw: string): string {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const port =
      (u.protocol === 'http:' && u.port === '80') ||
      (u.protocol === 'https:' && u.port === '443')
        ? ''
        : u.port
          ? `:${u.port}`
          : '';

    let pathname = u.pathname.replace(/\/{2,}/g, '/');
    if (pathname.length > 1 && pathname.endsWith('/')) {
      pathname = pathname.slice(0, -1);
    }

    const keptParams: Array<[string, string]> = [];
    u.searchParams.forEach((value, key) => {
      const lower = key.toLowerCase();
      if (lower.startsWith('utm_') || TRACKING_PARAMS.has(lower)) return;
      keptParams.push([key, value]);
    });
    keptParams.sort(([a], [b]) => a.localeCompare(b));
    const search = keptParams.length
      ? `?${keptParams.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}`
      : '';

    return `${host}${port}${pathname === '/' ? '' : pathname}${search}`;
  } catch {
    return '';
  }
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

/**
 * Safely parses Chrome / Firefox / Edge / Safari Netscape Bookmark HTML using DOMParser.
 * Never executes scripts or inserts HTML into the live DOM.
 */
export function parseNetscapeHtml(html: string): { entries: ImportedBookmarkEntry[]; invalidCount: number } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const entries: ImportedBookmarkEntry[] = [];
  let invalidCount = 0;

  function walkDl(dl: Element, pathStack: string[]): void {
    const children = Array.from(dl.children);
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      const tag = child.tagName.toUpperCase();

      if (tag === 'DT') {
        const directH3 = Array.from(child.children).find((el) => el.tagName.toUpperCase() === 'H3');
        const directA = Array.from(child.children).find((el) => el.tagName.toUpperCase() === 'A');
        const nestedDl = Array.from(child.children).find((el) => el.tagName.toUpperCase() === 'DL');

        if (directH3) {
          const folderName = (directH3.textContent ?? '').trim().slice(0, 150);
          const nextStack =
            folderName && !(pathStack.length === 0 && SKIP_ROOT_FOLDERS.has(folderName.toLowerCase()))
              ? [...pathStack, folderName]
              : pathStack;

          if (nestedDl) {
            walkDl(nestedDl, nextStack);
          } else if (children[i + 1]?.tagName.toUpperCase() === 'DL') {
            walkDl(children[i + 1], nextStack);
            i++;
          }
        } else if (directA) {
          const href = (directA.getAttribute('href') ?? '').trim();
          const safeUrl = ensureHttpUrl(href);
          if (!safeUrl) {
            invalidCount++;
            continue;
          }
          const normalizedUrl = normalizeUrl(safeUrl);
          if (!normalizedUrl) {
            invalidCount++;
            continue;
          }
          const title = ((directA.textContent ?? '').trim() || extractDomain(safeUrl) || safeUrl).slice(0, 300);
          const addDate = directA.getAttribute('add_date');
          const createdAt = addDate && /^\d+$/.test(addDate) ? parseInt(addDate, 10) * 1000 : undefined;

          entries.push({
            title,
            url: safeUrl.slice(0, 2048),
            normalizedUrl: normalizedUrl.slice(0, 2048),
            folderPath: [...pathStack],
            createdAt,
          });
        }
      } else if (tag === 'DL') {
        walkDl(child, pathStack);
      }
    }
  }

  const topDl = doc.querySelector('dl');
  if (topDl) {
    walkDl(topDl, []);
  }
  return { entries, invalidCount };
}

/**
 * Parses JSON bookmark files (Browser Dashboard export, Chrome Bookmarks JSON, or flat array).
 */
export function parseJsonBookmarks(jsonText: string): { entries: ImportedBookmarkEntry[]; invalidCount: number } {
  const parsed = JSON.parse(jsonText) as unknown;
  const entries: ImportedBookmarkEntry[] = [];
  let invalidCount = 0;

  function pushUrl(title: unknown, url: unknown, folderPath: string[], createdAt?: number): void {
    const rawUrl = typeof url === 'string' ? url.trim() : '';
    const safeUrl = ensureHttpUrl(rawUrl);
    if (!safeUrl) {
      invalidCount++;
      return;
    }
    const normalizedUrl = normalizeUrl(safeUrl);
    if (!normalizedUrl) {
      invalidCount++;
      return;
    }
    const cleanTitle = (
      typeof title === 'string' && title.trim() ? title.trim() : extractDomain(safeUrl) || safeUrl
    ).slice(0, 300);
    entries.push({
      title: cleanTitle,
      url: safeUrl.slice(0, 2048),
      normalizedUrl: normalizedUrl.slice(0, 2048),
      folderPath: folderPath.map((s) => s.trim().slice(0, 150)).filter(Boolean),
      createdAt,
    });
  }

  // Case 1: Flat array of bookmarks
  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const pathParts: string[] = [];
      if (typeof rec.category === 'string' && rec.category.trim()) pathParts.push(rec.category.trim());
      if (typeof rec.folder === 'string' && rec.folder.trim()) {
        pathParts.push(...rec.folder.split('/').map((s) => s.trim()).filter(Boolean));
      }
      pushUrl(rec.title ?? rec.name, rec.url, pathParts, typeof rec.createdAt === 'number' ? rec.createdAt : undefined);
    }
    return { entries, invalidCount };
  }

  if (!parsed || typeof parsed !== 'object') return { entries, invalidCount };
  const root = parsed as Record<string, unknown>;

  // Case 2: Browser Dashboard full JSON export ({ bookmarks, folders })
  if (Array.isArray(root.bookmarks)) {
    const folderMap = new Map<string, { name: string; parentId: string }>();
    if (Array.isArray(root.folders)) {
      for (const f of root.folders) {
        if (!f || typeof f !== 'object') continue;
        const fr = f as Record<string, unknown>;
        if (typeof fr.id === 'string' && typeof fr.name === 'string' && !fr.deletedAt) {
          folderMap.set(fr.id, {
            name: fr.name.trim(),
            parentId: typeof fr.parentId === 'string' ? fr.parentId : '',
          });
        }
      }
    }

    const resolveFolderPath = (folderId: string): string[] => {
      const out: string[] = [];
      const visited = new Set<string>();
      let curr = folderId;
      while (curr && !visited.has(curr)) {
        visited.add(curr);
        const node = folderMap.get(curr);
        if (!node) break;
        out.unshift(node.name);
        curr = node.parentId;
      }
      return out;
    };

    for (const b of root.bookmarks) {
      if (!b || typeof b !== 'object') continue;
      const br = b as Record<string, unknown>;
      if (br.deletedAt) continue;
      const fp =
        typeof br.folderId === 'string' && br.folderId
          ? resolveFolderPath(br.folderId)
          : typeof br.folder === 'string' && br.folder.trim()
            ? br.folder.split('/').map((s) => s.trim()).filter(Boolean)
            : [];
      pushUrl(br.title ?? br.name, br.url, fp, typeof br.createdAt === 'number' ? br.createdAt : undefined);
    }
    return { entries, invalidCount };
  }

  // Case 3: Chrome / Edge native Bookmarks JSON ({ roots: { bookmark_bar, other, synced } })
  if (root.roots && typeof root.roots === 'object') {
    const walkChromeNode = (node: unknown, pathStack: string[]): void => {
      if (!node || typeof node !== 'object') return;
      const n = node as Record<string, unknown>;
      if (n.type === 'url') {
        pushUrl(n.name, n.url, pathStack);
      } else if (Array.isArray(n.children)) {
        const name = typeof n.name === 'string' ? n.name.trim() : '';
        const nextStack =
          name && !(pathStack.length === 0 && SKIP_ROOT_FOLDERS.has(name.toLowerCase()))
            ? [...pathStack, name]
            : pathStack;
        for (const child of n.children) walkChromeNode(child, nextStack);
      }
    };
    for (const branch of Object.values(root.roots as Record<string, unknown>)) {
      walkChromeNode(branch, []);
    }
  }

  return { entries, invalidCount };
}

export function buildImportPreview(
  entries: ImportedBookmarkEntry[],
  invalidCount: number,
  existingNormalizedUrls: Set<string>,
): ImportPreview {
  const seen = new Set<string>(existingNormalizedUrls);
  const uniqueToAdd: ImportedBookmarkEntry[] = [];
  const folderSet = new Set<string>();
  let duplicateCount = 0;

  for (const entry of entries) {
    if (seen.has(entry.normalizedUrl)) {
      duplicateCount++;
      continue;
    }
    seen.add(entry.normalizedUrl);
    uniqueToAdd.push(entry);
    if (entry.folderPath.length > 0) {
      folderSet.add(entry.folderPath.join(' / '));
    }
  }

  return {
    totalFound: entries.length,
    uniqueToAdd,
    duplicateCount,
    invalidCount,
    folderPaths: Array.from(folderSet).sort((a, b) => a.localeCompare(b)),
  };
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportNetscapeHtml(bookmarks: BookmarkItem[], folders: FolderItem[]): string {
  const activeBookmarks = bookmarks.filter((b) => b.deletedAt === null);
  const activeFolders = folders.filter((f) => f.deletedAt === null);

  const lines: string[] = [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<!-- Exported from Browser Dashboard -->',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Bookmarks</TITLE>',
    '<H1>Bookmarks</H1>',
    '<DL><p>',
  ];

  const writeFolder = (parentId: string, indent: string): void => {
    const childFolders = activeFolders
      .filter((f) => f.parentId === parentId)
      .sort((a, b) => a.order - b.order);
    const childBookmarks = activeBookmarks
      .filter((b) => b.folderId === parentId)
      .sort((a, b) => a.order - b.order);

    for (const folder of childFolders) {
      const addDate = Math.floor((folder.createdAt || Date.now()) / 1000);
      lines.push(`${indent}<DT><H3 ADD_DATE="${addDate}">${escapeHtml(folder.name)}</H3>`);
      lines.push(`${indent}<DL><p>`);
      writeFolder(folder.id, `${indent}  `);
      lines.push(`${indent}</DL><p>`);
    }

    for (const bm of childBookmarks) {
      if (!isSafeHttpUrl(bm.url)) continue;
      const addDate = Math.floor((bm.createdAt || Date.now()) / 1000);
      lines.push(
        `${indent}<DT><A HREF="${escapeHtml(bm.url)}" ADD_DATE="${addDate}">${escapeHtml(bm.title)}</A>`,
      );
    }
  };

  writeFolder('', '  ');
  lines.push('</DL><p>');
  return lines.join('\n');
}

export function exportFullJson(data: {
  profile: UserProfile | null;
  bookmarks: BookmarkItem[];
  folders: FolderItem[];
  customApps: CustomAppItem[];
}): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      version: 1,
      settings: data.profile,
      folders: data.folders.filter((f) => f.deletedAt === null),
      bookmarks: data.bookmarks.filter((b) => b.deletedAt === null),
      customApps: data.customApps.filter((a) => a.deletedAt === null),
    },
    null,
    2,
  );
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
