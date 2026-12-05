import { Bookmark } from '../types';

export const DEFAULT_BOOKMARK_CATEGORIES = ['Dev', 'Work', 'Entertainment', 'Social', 'News'];

export function getBookmarkDomainName(url: string): string {
  try {
    const parsed = new URL(url.startsWith('http') ? url : `https://${url}`);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function normalizeBookmarkUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function isValidBookmarkUrl(rawUrl: string): boolean {
  try {
    const normalized = normalizeBookmarkUrl(rawUrl);
    const parsed = new URL(normalized);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportBookmarksAsJSON(bookmarks: Bookmark[]): boolean {
  if (bookmarks.length === 0) return false;

  const exportData = {
    version: 2,
    exportedAt: new Date().toISOString(),
    count: bookmarks.length,
    bookmarks,
  };
  const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = `bookmarks-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(downloadUrl);
  return true;
}

export function exportBookmarksAsHTML(bookmarks: Bookmark[]): boolean {
  if (bookmarks.length === 0) return false;

  const categoriesMap = new Map<string, Map<string, Bookmark[]>>();
  bookmarks.forEach((b) => {
    const cat = b.category || 'Bookmarks';
    const fld = b.folder || '';
    if (!categoriesMap.has(cat)) {
      categoriesMap.set(cat, new Map());
    }
    const fldMap = categoriesMap.get(cat)!;
    if (!fldMap.has(fld)) {
      fldMap.set(fld, []);
    }
    fldMap.get(fld)!.push(b);
  });

  let html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<!-- This is an automatically generated file. -->\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n<DL><p>\n`;

  categoriesMap.forEach((foldersMap, catName) => {
    html += `    <DT><H3>${escapeHtml(catName)}</H3>\n    <DL><p>\n`;
    foldersMap.forEach((bms, fldName) => {
      if (fldName) {
        html += `        <DT><H3>${escapeHtml(fldName)}</H3>\n        <DL><p>\n`;
        bms.forEach((b) => {
          html += `            <DT><A HREF="${escapeHtml(b.url)}" ADD_DATE="${Math.floor(b.createdAt / 1000)}">${escapeHtml(b.title)}</A>\n`;
        });
        html += `        </DL><p>\n`;
      } else {
        bms.forEach((b) => {
          html += `        <DT><A HREF="${escapeHtml(b.url)}" ADD_DATE="${Math.floor(b.createdAt / 1000)}">${escapeHtml(b.title)}</A>\n`;
        });
      }
    });
    html += `    </DL><p>\n`;
  });

  html += `</DL><p>\n`;

  const blob = new Blob([html], { type: 'text/html' });
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = `bookmarks-chrome-${new Date().toISOString().slice(0, 10)}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(downloadUrl);
  return true;
}

export interface ParsedBookmarksResult {
  parsed: Bookmark[];
  categories: string[];
  folders: string[];
}

export function parseBookmarksFile(content: string, fileName: string): ParsedBookmarksResult {
  const parsed: Bookmark[] = [];
  const discoveredCategories = new Set<string>();
  const discoveredFolders = new Set<string>();
  const lowerName = fileName.toLowerCase();

  // 1. Try parsing JSON format
  if (lowerName.endsWith('.json') || content.trim().startsWith('{') || content.trim().startsWith('[')) {
    try {
      const json = JSON.parse(content);
      const rawList = Array.isArray(json) ? json : json.bookmarks || [];
      rawList.forEach((item: any, idx: number) => {
        if (item?.url && typeof item.url === 'string') {
          const cat = item.category || 'Imported';
          const fld = item.folder || undefined;
          const url = normalizeBookmarkUrl(item.url);
          if (!isValidBookmarkUrl(url)) return;
          discoveredCategories.add(cat);
          if (fld) discoveredFolders.add(fld);
          parsed.push({
            id: item.id || `import-${Date.now()}-${idx}`,
            title: item.title || item.name || getBookmarkDomainName(url),
            url,
            category: cat,
            folder: fld,
            createdAt: item.createdAt || Date.now(),
          });
        }
      });
    } catch {
      // Fall through to HTML parsing
    }
  }

  // 2. Netscape HTML format (Chrome / Firefox / Safari Bookmark Export)
  if (
    parsed.length === 0 &&
    (lowerName.endsWith('.html') || lowerName.endsWith('.htm') || /<a\s+href=/i.test(content))
  ) {
    try {
      const domParser = new DOMParser();
      const doc = domParser.parseFromString(content, 'text/html');

      const traverseNode = (container: Element, currentCategory: string, folderStack: string[]) => {
        const dts = container.querySelectorAll(':scope > DT');
        dts.forEach((dt, idx) => {
          const h3 = dt.querySelector(':scope > H3');
          const a = dt.querySelector(':scope > A');
          const dl = dt.querySelector(':scope > DL');

          if (h3 && dl) {
            const folderTitle = (h3.textContent || '').trim();
            const isGenericRoot = [
              'bookmarks bar',
              'other bookmarks',
              'mobile bookmarks',
              'bookmarks',
            ].includes(folderTitle.toLowerCase());

            if (!currentCategory) {
              if (isGenericRoot) {
                traverseNode(dl, '', []);
              } else {
                discoveredCategories.add(folderTitle);
                traverseNode(dl, folderTitle, []);
              }
            } else {
              const newFolderStack = [...folderStack, folderTitle];
              const folderPath = newFolderStack.join('/');
              discoveredFolders.add(folderPath);
              traverseNode(dl, currentCategory, newFolderStack);
            }
          } else if (a) {
            const rawUrl = (a.getAttribute('HREF') || '').trim();
            const rawTitle = (a.textContent || '').trim() || getBookmarkDomainName(rawUrl);
            if (
              rawUrl &&
              !rawUrl.startsWith('javascript:') &&
              !rawUrl.startsWith('place:') &&
              isValidBookmarkUrl(rawUrl)
            ) {
              const cat = currentCategory || 'Imported';
              const fld = folderStack.length > 0 ? folderStack.join('/') : undefined;
              discoveredCategories.add(cat);
              if (fld) discoveredFolders.add(fld);
              parsed.push({
                id: `import-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 7)}`,
                title: rawTitle,
                url: rawUrl,
                category: cat,
                folder: fld,
                createdAt: Date.now(),
              });
            }
          }
        });
      };

      const rootDl = doc.querySelector('DL');
      if (rootDl) {
        traverseNode(rootDl, '', []);
      }
    } catch (err) {
      console.warn('DOM parser error, falling back to regex:', err);
    }

    // Fallback regex if DOMParser didn't pick up items
    if (parsed.length === 0) {
      const regex = /<A\s+HREF="([^"]+)"[^>]*>([^<]*)<\/A>/gi;
      let match;
      let idx = 0;
      while ((match = regex.exec(content)) !== null) {
        const rawUrl = match[1].trim();
        const rawTitle = (match[2] || '').trim() || getBookmarkDomainName(rawUrl);
        if (
          rawUrl &&
          !rawUrl.startsWith('javascript:') &&
          !rawUrl.startsWith('place:') &&
          isValidBookmarkUrl(rawUrl)
        ) {
          discoveredCategories.add('Imported');
          parsed.push({
            id: `import-${Date.now()}-${idx++}`,
            title: rawTitle,
            url: rawUrl,
            category: 'Imported',
            createdAt: Date.now(),
          });
        }
      }
    }
  }

  return {
    parsed,
    categories: Array.from(discoveredCategories),
    folders: Array.from(discoveredFolders),
  };
}
