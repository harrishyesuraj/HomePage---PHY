export interface LauncherGridMetrics {
  cols: number;
  rows: number;
  perPage: number;
}

/**
 * Computes responsive grid dimensions from container width.
 * Mobile (<640px): 4 cols x 2 rows (8/page)
 * Tablet (640–959px): 6 cols x 2 rows (12/page)
 * Desktop (960–1179px): 8 cols x 2 rows (16/page)
 * Wide desktop (1180–1379px): 9 cols x 2 rows (18/page)
 * Ultra-wide (>=1380px): 10 cols x 2 rows (20/page)
 */
export function computeLauncherGrid(containerWidth: number): LauncherGridMetrics {
  const rows = 2;
  let cols = 8;
  if (containerWidth < 640) {
    cols = 4;
  } else if (containerWidth < 960) {
    cols = 6;
  } else if (containerWidth < 1180) {
    cols = 8;
  } else if (containerWidth < 1380) {
    cols = 9;
  } else {
    cols = 10;
  }
  return { cols, rows, perPage: cols * rows };
}

export function chunkItems<T>(items: readonly T[], perPage: number): T[][] {
  if (perPage <= 0) return [Array.from(items)];
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += perPage) {
    pages.push(items.slice(i, i + perPage));
  }
  return pages;
}

export interface LauncherPage<G, C> {
  layer: 'google' | 'custom';
  pageIndex: number;
  googleItems: G[];
  customItems: C[];
  showAddTile: boolean;
}

/**
 * Groups Layer 1 (25 locked Google apps) onto dedicated leading pages,
 * followed by Layer 2+ (custom user apps + trailing "+" add tile).
 */
export function buildLauncherPages<G, C>(
  googleApps: readonly G[],
  customApps: readonly C[],
  perPage: number,
): LauncherPage<G, C>[] {
  const pages: LauncherPage<G, C>[] = [];
  const googleChunks = chunkItems(googleApps, perPage);

  for (const chunk of googleChunks) {
    pages.push({
      layer: 'google',
      pageIndex: pages.length,
      googleItems: chunk,
      customItems: [],
      showAddTile: false,
    });
  }

  // Build custom pages including the trailing "+" tile
  const customWithSlot = [...customApps, null]; // null represents the "+" tile
  const customChunks = chunkItems(customWithSlot, perPage);

  for (const chunk of customChunks) {
    const hasAdd = chunk.some((item) => item === null);
    const items = chunk.filter((item): item is C => item !== null);
    pages.push({
      layer: 'custom',
      pageIndex: pages.length,
      googleItems: [],
      customItems: items,
      showAddTile: hasAdd,
    });
  }

  return pages;
}
