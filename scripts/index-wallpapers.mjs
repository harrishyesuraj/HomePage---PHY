#!/usr/bin/env node
/**
 * Scans /public/wallpapers/library for source images (.jpg, .jpeg, .png, .webp),
 * generates optimized WebP sizes (1280, 1920, 2560 — skipping upscales), a 480px
 * preview thumbnail, a 32px blur-up placeholder, extracts the dominant color,
 * and writes /public/wallpapers/library/manifest.json.
 *
 * Usage: npm run wallpapers:index
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const LIBRARY_DIR = path.resolve(process.cwd(), 'public/wallpapers/library');
const GENERATED_DIR = path.join(LIBRARY_DIR, '_generated');
const MANIFEST_PATH = path.join(LIBRARY_DIR, 'manifest.json');
const ALLOWED_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const TARGET_WIDTHS = [1280, 1920, 2560];
const MAX_IMAGES = 40;
const RECOMMENDED_MAX_BYTES = 1.5 * 1024 * 1024;

function toId(filename) {
  return filename
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'wallpaper';
}

function toTitle(filename) {
  return filename
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim()
    .slice(0, 60) || 'Untitled';
}

function rgbToHex(r, g, b) {
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
  );
}

async function run() {
  await fs.mkdir(LIBRARY_DIR, { recursive: true });
  const entries = await fs.readdir(LIBRARY_DIR, { withFileTypes: true });
  const sourceFiles = entries
    .filter((e) => e.isFile() && ALLOWED_EXT.has(path.extname(e.name).toLowerCase()))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));

  if (sourceFiles.length > MAX_IMAGES) {
    console.warn(
      `Warning: Found ${sourceFiles.length} images; indexing only the first ${MAX_IMAGES} (recommended max).`,
    );
  }

  const items = [];
  const usedIds = new Set();

  if (sourceFiles.length > 0) {
    await fs.mkdir(GENERATED_DIR, { recursive: true });
  }

  for (const filename of sourceFiles.slice(0, MAX_IMAGES)) {
    const absPath = path.join(LIBRARY_DIR, filename);
    const stat = await fs.stat(absPath);
    if (stat.size > RECOMMENDED_MAX_BYTES) {
      console.warn(
        `Note: "${filename}" is ${(stat.size / (1024 * 1024)).toFixed(2)} MB (recommended <= 1.5 MB).`,
      );
    }

    let id = toId(filename);
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${toId(filename).slice(0, 42)}-${suffix++}`;
    }
    usedIds.add(id);

    const meta = await sharp(absPath).metadata();
    if (!meta.width || !meta.height) {
      console.warn(`Skipping "${filename}": unreadable image dimensions.`);
      continue;
    }

    const itemOutDir = path.join(GENERATED_DIR, id);
    await fs.mkdir(itemOutDir, { recursive: true });

    const stats = await sharp(absPath).resize(32, 32, { fit: 'cover' }).stats();
    const dominantColor = rgbToHex(
      stats.channels[0]?.mean ?? 15,
      stats.channels[1]?.mean ?? 19,
      stats.channels[2]?.mean ?? 28,
    );

    const sources = {};
    for (const w of TARGET_WIDTHS) {
      const targetW = Math.min(w, meta.width);
      const outName = `${w}.webp`;
      await sharp(absPath)
        .rotate()
        .resize({ width: targetW, withoutEnlargement: true })
        .webp({ quality: 82, effort: 4 })
        .toFile(path.join(itemOutDir, outName));
      sources[String(w)] = `/wallpapers/library/_generated/${id}/${outName}`;
    }

    await sharp(absPath)
      .rotate()
      .resize({ width: 480, height: 270, fit: 'cover' })
      .webp({ quality: 78, effort: 4 })
      .toFile(path.join(itemOutDir, 'preview.webp'));

    await sharp(absPath)
      .rotate()
      .resize({ width: 32, height: 18, fit: 'cover' })
      .webp({ quality: 55 })
      .toFile(path.join(itemOutDir, 'thumb.webp'));

    items.push({
      id: `lib-${id}`,
      title: toTitle(filename),
      filename,
      width: meta.width,
      height: meta.height,
      dominantColor,
      thumb: `/wallpapers/library/_generated/${id}/thumb.webp`,
      preview: `/wallpapers/library/_generated/${id}/preview.webp`,
      sources,
    });
  }

  const manifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    items,
  };

  await fs.writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`Indexed ${items.length} library wallpaper(s) -> ${MANIFEST_PATH}`);
}

run().catch((err) => {
  console.error('Failed to index wallpapers:', err);
  process.exit(1);
});
