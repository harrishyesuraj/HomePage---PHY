import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { flattenChromeBookmarkTree, isAllowedHttpUrl } from '../chromeBranchSync';
import {
  chunkItems,
  chunkSnapshotItemsForFirestore,
  isValidExtensionMessage,
} from '../extensionBridge';
import type { ChromeSnapshotItem } from '../../types';

describe('Companion Extension — tree flattening, URL filtering, validation & chunking', () => {
  it('flattens a Chrome bookmark tree preserving folder hierarchy, chromeId, dateAdded, and index', () => {
    const rawTree = [
      {
        id: '0',
        title: '',
        children: [
          {
            id: '1',
            title: 'Bookmarks Bar',
            children: [
              {
                id: '10',
                title: 'Root Site',
                url: 'https://example.com',
                dateAdded: 1700000001000,
                index: 0,
              },
              {
                id: '20',
                title: 'Work',
                children: [
                  {
                    id: '21',
                    title: 'Engineering',
                    children: [
                      {
                        id: '22',
                        title: 'Docs',
                        url: 'https://docs.example.com/guide',
                        dateAdded: 1700000002000,
                        index: 3,
                      },
                    ],
                  },
                ],
              },
            ],
          },
          {
            id: '2',
            title: 'Other Bookmarks',
            children: [
              {
                id: '30',
                title: 'Legacy HTTP',
                url: 'http://intranet.example.org/home',
                dateAdded: 1700000003000,
                index: 1,
              },
            ],
          },
        ],
      },
    ];

    const flat = flattenChromeBookmarkTree(rawTree);
    expect(flat).toEqual([
      {
        chromeId: '10',
        title: 'Root Site',
        url: 'https://example.com',
        folderPath: [],
        dateAdded: 1700000001000,
        index: 0,
      },
      {
        chromeId: '22',
        title: 'Docs',
        url: 'https://docs.example.com/guide',
        folderPath: ['Work', 'Engineering'],
        dateAdded: 1700000002000,
        index: 3,
      },
      {
        chromeId: '30',
        title: 'Legacy HTTP',
        url: 'http://intranet.example.org/home',
        folderPath: [],
        dateAdded: 1700000003000,
        index: 1,
      },
    ]);
  });

  it('filters out chrome://, edge://, javascript:, file:, data:, and about: URLs and keeps only http/https', () => {
    expect(isAllowedHttpUrl('https://github.com')).toBe(true);
    expect(isAllowedHttpUrl('http://localhost:3000')).toBe(true);
    expect(isAllowedHttpUrl('chrome://extensions')).toBe(false);
    expect(isAllowedHttpUrl('edge://settings')).toBe(false);
    expect(isAllowedHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedHttpUrl('file:///Users/me/secret.txt')).toBe(false);
    expect(isAllowedHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isAllowedHttpUrl('about:blank')).toBe(false);
    expect(isAllowedHttpUrl('not a url')).toBe(false);

    const tree = [
      {
        id: '1',
        title: 'Bookmarks Bar',
        children: [
          { id: '1', title: 'Extensions', url: 'chrome://extensions' },
          { id: '2', title: 'Bookmarklet', url: 'javascript:void(0)' },
          { id: '3', title: 'Local File', url: 'file:///C:/notes.html' },
          { id: '4', title: 'Valid HTTPS', url: 'https://developer.mozilla.org' },
          { id: '5', title: 'Valid HTTP', url: 'http://example.org' },
        ],
      },
    ];
    const flat = flattenChromeBookmarkTree(tree);
    expect(flat.map((x) => x.chromeId)).toEqual(['4', '5']);
  });

  it('validates postMessage events strictly by origin, source, and message type', () => {
    const fakeWindow = { id: 'win' };
    const otherWindow = { id: 'iframe' };
    const origin = 'https://dashboard.example.com';

    // Valid BD_PONG
    expect(
      isValidExtensionMessage(
        { origin, source: fakeWindow, data: { type: 'BD_PONG', version: '1.0' } },
        origin,
        fakeWindow,
      ),
    ).toEqual({ type: 'BD_PONG', version: '1.0' });

    // Rejects wrong origin
    expect(
      isValidExtensionMessage(
        {
          origin: 'https://evil.example.com',
          source: fakeWindow,
          data: { type: 'BD_PONG', version: '1.0' },
        },
        origin,
        fakeWindow,
      ),
    ).toBeNull();

    // Rejects wrong source
    expect(
      isValidExtensionMessage(
        { origin, source: otherWindow, data: { type: 'BD_BOOKMARKS', tree: [] } },
        origin,
        fakeWindow,
      ),
    ).toBeNull();

    // Rejects unknown message type or malformed data
    expect(
      isValidExtensionMessage(
        { origin, source: fakeWindow, data: { type: 'UNKNOWN_EVENT' } },
        origin,
        fakeWindow,
      ),
    ).toBeNull();
    expect(
      isValidExtensionMessage({ origin, source: fakeWindow, data: null }, origin, fakeWindow),
    ).toBeNull();
  });

  it('chunks large bookmark collections (5,250 items) losslessly into 1,000-item chunks and respects Firestore byte caps', () => {
    const large: ChromeSnapshotItem[] = Array.from({ length: 5250 }, (_, i) => ({
      chromeId: String(i + 1),
      title: `Bookmark ${i + 1}`,
      url: `https://example.com/items/${i + 1}`,
      folderPath: ['Archive', `Bucket ${Math.floor(i / 500)}`],
      dateAdded: 1700000000000 + i,
      index: i,
    }));

    const fixedChunks = chunkItems(large, 1000);
    expect(fixedChunks).toHaveLength(6);
    expect(fixedChunks[0]).toHaveLength(1000);
    expect(fixedChunks[5]).toHaveLength(250);
    expect(fixedChunks.flat()).toHaveLength(5250);

    const firestoreChunks = chunkSnapshotItemsForFirestore(large, 1000, 120_000);
    expect(firestoreChunks.length).toBeGreaterThan(6);
    expect(firestoreChunks.flat()).toHaveLength(5250);
    for (const c of firestoreChunks) {
      expect(c.length).toBeLessThanOrEqual(1000);
      expect(Buffer.byteLength(JSON.stringify(c), 'utf8')).toBeLessThan(120_000);
    }
  });

  it('keeps the /extension folder strictly read-only with minimal manifest permissions', () => {
    const extDir = path.resolve(process.cwd(), 'extension');
    const manifest = JSON.parse(fs.readFileSync(path.join(extDir, 'manifest.json'), 'utf8'));

    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions).toEqual(['bookmarks', 'storage', 'history']);
    expect(manifest.host_permissions).toBeUndefined();
    expect(typeof manifest.key).toBe('string');
    expect(manifest.key.length).toBeGreaterThan(100);

    for (const file of ['background.js', 'content.js', 'popup.js', 'config.js']) {
      const src = fs.readFileSync(path.join(extDir, file), 'utf8');
      expect(src).not.toMatch(/chrome\.bookmarks\.(create|update|move|remove|removeTree)\b/);
      expect(src).not.toMatch(/chrome\.history\.(deleteUrl|deleteAll|deleteRange|addUrl)\b/);
      expect(src).not.toMatch(/launchWebAuthFlow|signInWithPopup/);
    }
  });
});
