import { describe, expect, it } from 'vitest';
import { computeChromeSyncPreview } from '../chromeBranchSync';
import type { BookmarkItem, ChromeSnapshotItem, FolderItem } from '../../types';
import { normalizeUrl } from '../urlAndBookmarks';

function makeFolder(overrides: Partial<FolderItem> & { id: string; name: string }): FolderItem {
  return {
    ownerId: 'user-1',
    parentId: '',
    order: 1,
    source: 'chrome',
    chromeId: '',
    base: { name: overrides.name, folderPath: overrides.name },
    userModified: false,
    dismissed: false,
    removedInChrome: false,
    lastSyncedAt: 1000,
    createdAt: 1000,
    updatedAt: 1000,
    deletedAt: null,
    ...overrides,
  };
}

function makeBookmark(
  overrides: Partial<BookmarkItem> & { id: string; title: string; url: string },
): BookmarkItem {
  return {
    ownerId: 'user-1',
    normalizedUrl: normalizeUrl(overrides.url),
    folderId: '',
    faviconUrl: '',
    order: 1,
    source: 'chrome',
    chromeId: '',
    base: { title: overrides.title, url: overrides.url, folderPath: '' },
    userModified: false,
    dismissed: false,
    conflict: null,
    removedInChrome: false,
    lastSyncedAt: 1000,
    createdAt: 1000,
    updatedAt: 1000,
    deletedAt: null,
    ...overrides,
  };
}

describe('computeChromeSyncPreview (one-way copy/branch model)', () => {
  it('1. adds a new Chrome item into its matching folder path', () => {
    const snapshot: ChromeSnapshotItem[] = [
      { chromeId: 'c1', title: 'MDN Docs', url: 'https://developer.mozilla.org/', folderPath: ['Dev', 'Refs'] },
    ];
    const preview = computeChromeSyncPreview(snapshot, [], []);

    expect(preview.summary).toEqual({
      newCount: 1,
      updatedCount: 0,
      removedCount: 0,
      conflictCount: 0,
    });
    expect(preview.toAdd[0]).toMatchObject({
      chromeId: 'c1',
      title: 'MDN Docs',
      folderPath: ['Dev', 'Refs'],
      folderPathStr: 'Dev / Refs',
    });
  });

  it('2. auto-updates a Chrome edit when the user has NOT edited locally', () => {
    const existing = makeBookmark({
      id: 'b1',
      chromeId: 'c1',
      title: 'Old Title',
      url: 'https://example.com/docs',
      userModified: false,
      base: { title: 'Old Title', url: 'https://example.com/docs', folderPath: '' },
    });

    const snapshot: ChromeSnapshotItem[] = [
      { chromeId: 'c1', title: 'New Chrome Title', url: 'https://example.com/docs', folderPath: ['Work'] },
    ];

    const preview = computeChromeSyncPreview(snapshot, [existing], []);
    expect(preview.summary.updatedCount).toBe(1);
    expect(preview.summary.conflictCount).toBe(0);
    expect(preview.toAutoUpdate[0].incoming).toEqual({
      title: 'New Chrome Title',
      url: 'https://example.com/docs',
      folderPath: 'Work',
    });
  });

  it('3. flags a conflict when Chrome edited an item AND the user also edited it', () => {
    const existing = makeBookmark({
      id: 'b1',
      chromeId: 'c1',
      title: 'My Custom Title',
      url: 'https://example.com/docs',
      userModified: true,
      base: { title: 'Original Title', url: 'https://example.com/docs', folderPath: '' },
    });

    const snapshot: ChromeSnapshotItem[] = [
      { chromeId: 'c1', title: 'Chrome Renamed Title', url: 'https://example.com/docs', folderPath: [] },
    ];

    const preview = computeChromeSyncPreview(snapshot, [existing], []);
    expect(preview.summary.conflictCount).toBe(1);
    expect(preview.summary.updatedCount).toBe(0);
    expect(preview.conflicts[0].bookmark.title).toBe('My Custom Title');
    expect(preview.conflicts[0].incoming.title).toBe('Chrome Renamed Title');
  });

  it('4. keeps a bookmark deleted in Chrome and marks it removedInChrome', () => {
    const existing = makeBookmark({
      id: 'b1',
      chromeId: 'c1',
      title: 'Removed Link',
      url: 'https://old.example.com',
      removedInChrome: false,
    });

    const preview = computeChromeSyncPreview([], [existing], []);
    expect(preview.summary.removedCount).toBe(1);
    expect(preview.removedInChrome.map((b) => b.id)).toEqual(['b1']);
  });

  it('5. does NOT resurrect a Chrome bookmark dismissed (deleted) by the user', () => {
    const dismissed = makeBookmark({
      id: 'b1',
      chromeId: 'c1',
      title: 'Hidden Bookmark',
      url: 'https://noisy.example.com',
      dismissed: true,
    });

    const snapshot: ChromeSnapshotItem[] = [
      { chromeId: 'c1', title: 'Hidden Bookmark', url: 'https://noisy.example.com', folderPath: [] },
    ];

    const preview = computeChromeSyncPreview(snapshot, [dismissed], []);
    expect(preview.summary).toEqual({
      newCount: 0,
      updatedCount: 0,
      removedCount: 0,
      conflictCount: 0,
    });
    expect(preview.dismissedSkipped).toBe(1);
  });

  it('6. leaves local-only bookmarks completely untouched and never removes them', () => {
    const localBm = makeBookmark({
      id: 'local-1',
      source: 'local',
      chromeId: '',
      base: null,
      title: 'My Local Note Link',
      url: 'https://private.example.org/plan',
      order: 42,
    });

    const preview = computeChromeSyncPreview([], [localBm], []);
    expect(preview.summary).toEqual({
      newCount: 0,
      updatedCount: 0,
      removedCount: 0,
      conflictCount: 0,
    });
    expect(preview.localUntouched).toBe(1);
    expect(preview.removedInChrome).toHaveLength(0);
  });

  it('7. preserves user folder move when Chrome has not changed the bookmark', () => {
    const customFolder = makeFolder({ id: 'f-custom', name: 'My Favorite', source: 'local' });
    const movedByUser = makeBookmark({
      id: 'b1',
      chromeId: 'c1',
      title: 'React Docs',
      url: 'https://react.dev',
      folderId: 'f-custom',
      userModified: true,
      base: { title: 'React Docs', url: 'https://react.dev', folderPath: 'Frontend' },
    });

    // Chrome still has it in "Frontend" (unchanged vs base)
    const snapshot: ChromeSnapshotItem[] = [
      { chromeId: 'c1', title: 'React Docs', url: 'https://react.dev', folderPath: ['Frontend'] },
    ];

    const preview = computeChromeSyncPreview(snapshot, [movedByUser], [customFolder]);
    expect(preview.summary).toEqual({
      newCount: 0,
      updatedCount: 0,
      removedCount: 0,
      conflictCount: 0,
    });
    expect(preview.unchangedCount).toBe(1);
  });

  it('8. deduplicates by normalized URL (ignores www., trailing slash, #fragment, and tracking params)', () => {
    const existingChrome = makeBookmark({
      id: 'b1',
      chromeId: '', // force fallback match by normalized URL
      title: 'GitHub',
      url: 'https://github.com/org/repo',
      base: { title: 'GitHub', url: 'https://github.com/org/repo', folderPath: '' },
    });

    const snapshot: ChromeSnapshotItem[] = [
      {
        chromeId: 'c99',
        title: 'GitHub',
        url: 'https://www.github.com/org/repo/?utm_source=twitter&fbclid=abc123#readme',
        folderPath: [],
      },
      {
        chromeId: 'c100',
        title: 'GitHub Duplicate Inside Chrome',
        url: 'https://github.com/org/repo/',
        folderPath: [],
      },
    ];

    const preview = computeChromeSyncPreview(snapshot, [existingChrome], []);
    expect(preview.summary.newCount).toBe(0);
    expect(preview.duplicateInSnapshot).toBe(1);
    expect(preview.unchangedCount).toBe(1);
  });
});
