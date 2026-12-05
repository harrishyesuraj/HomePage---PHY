#!/usr/bin/env node
/**
 * Syncs DASHBOARD_URL (from .env or extension/config.js) into
 * extension/manifest.json -> content_scripts[0].matches.
 *
 * Usage:
 *   npm run extension:config
 *   DASHBOARD_URL=https://my-dashboard.app npm run extension:config
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import dotenv from 'dotenv';

dotenv.config();

const root = process.cwd();
const configPath = path.join(root, 'extension', 'config.js');
const manifestPath = path.join(root, 'extension', 'manifest.json');

let configSource = fs.readFileSync(configPath, 'utf8');

function normalizeOrigin(raw) {
  if (!raw || typeof raw !== 'string') return null;
  try {
    return new URL(raw.trim()).origin;
  } catch {
    return null;
  }
}

const envUrl = normalizeOrigin(process.env.DASHBOARD_URL || process.env.VITE_DASHBOARD_URL || '');
if (envUrl) {
  configSource = configSource.replace(
    /const DASHBOARD_URL =\s*['"][^'"]+['"];/,
    `const DASHBOARD_URL = '${envUrl}';`,
  );
  fs.writeFileSync(configPath, configSource, 'utf8');
  console.log(`Updated extension/config.js DASHBOARD_URL -> ${envUrl}`);
}

const sandbox = { window: {}, URL };
vm.runInNewContext(configSource, sandbox);
const cfg = sandbox.window.BD_EXTENSION_CONFIG;
if (!cfg || !Array.isArray(cfg.ALLOWED_ORIGINS) || cfg.ALLOWED_ORIGINS.length === 0) {
  console.error('Could not read ALLOWED_ORIGINS from extension/config.js');
  process.exit(1);
}

const matches = Array.from(
  new Set([...cfg.ALLOWED_ORIGINS, 'http://localhost:3000'].map((o) => `${o}/*`)),
);

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
if (!Array.isArray(manifest.content_scripts) || manifest.content_scripts.length === 0) {
  console.error('extension/manifest.json is missing content_scripts[0]');
  process.exit(1);
}

manifest.content_scripts[0].matches = matches;
fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log('Synced extension/manifest.json content_scripts[0].matches:');
for (const m of matches) console.log(`  - ${m}`);
