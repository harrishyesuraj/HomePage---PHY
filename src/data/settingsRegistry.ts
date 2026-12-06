import { DEFAULT_SEARCH_ENGINE_ID } from './searchEngines';
import { buildDefaultAppearance } from './themePresets';
import type { UserPreferencesPatch } from '../lib/firestoreWrites';
import type { SectionId } from '../types';

export type SettingsCategoryId =
  | 'general'
  | 'appearance'
  | 'wallpaper'
  | 'layout'
  | 'greeting'
  | 'search'
  | 'shortcuts'
  | 'apps'
  | 'ai-agents'
  | 'bookmarks'
  | 'weather'
  | 'sync'
  | 'privacy'
  | 'about';

export type SettingsGroupId = 'personalize' | 'home' | 'account';

export interface SettingsCategoryDef {
  id: SettingsCategoryId;
  group: SettingsGroupId;
  label: string;
  description: string;
  canReset: boolean;
}

export interface SettingsGroupDef {
  id: SettingsGroupId;
  label: string;
}

export type SettingsControlType =
  | 'toggle'
  | 'segmented'
  | 'slider'
  | 'select'
  | 'text'
  | 'picker'
  | 'action'
  | 'list';

export interface SettingsRegistryEntry {
  id: string;
  category: SettingsCategoryId;
  title: string;
  description: string;
  keywords: string[];
  controlType: SettingsControlType;
  defaultValue?: string | number | boolean;
}

export const SETTINGS_GROUPS: readonly SettingsGroupDef[] = [
  { id: 'personalize', label: 'Personalize' },
  { id: 'home', label: 'Home page' },
  { id: 'account', label: 'Account and data' },
];

export const SETTINGS_CATEGORIES: readonly SettingsCategoryDef[] = [
  // Personalize
  {
    id: 'general',
    group: 'personalize',
    label: 'General',
    description: 'Link opening behavior, motion, language, and quick defaults.',
    canReset: true,
  },
  {
    id: 'appearance',
    group: 'personalize',
    label: 'Appearance',
    description: 'Themes, accent colors, glass blur, typography, and surface style.',
    canReset: true,
  },
  {
    id: 'wallpaper',
    group: 'personalize',
    label: 'Wallpaper',
    description: 'Built-in presets, synced uploads, URL/theme imports, adjustments, and rotation.',
    canReset: true,
  },
  {
    id: 'layout',
    group: 'personalize',
    label: 'Layout and sections',
    description: 'Show, hide, and reorder home sections, page width, density, and text size.',
    canReset: true,
  },
  {
    id: 'greeting',
    group: 'personalize',
    label: 'Greeting and clock',
    description: 'Customize your hero greeting, name override, language, and clock format.',
    canReset: true,
  },
  // Home page
  {
    id: 'search',
    group: 'home',
    label: 'Search',
    description: 'Default web search engine, custom engines, placement, and tab behavior.',
    canReset: true,
  },
  {
    id: 'shortcuts',
    group: 'home',
    label: 'Shortcuts',
    description: 'Pinned quick-access tiles displayed directly under your hero search bar.',
    canReset: true,
  },
  {
    id: 'apps',
    group: 'home',
    label: 'Google apps & custom apps',
    description: 'Manage your 25 locked Google apps order and custom launcher apps.',
    canReset: true,
  },
  {
    id: 'ai-agents',
    group: 'home',
    label: 'AI agents',
    description: 'Show or hide built-in AI agents, manage custom agents, and recent prompts.',
    canReset: true,
  },
  {
    id: 'bookmarks',
    group: 'home',
    label: 'Bookmarks',
    description: 'Startup collapse state, folder defaults, display density, and import/export.',
    canReset: true,
  },
  {
    id: 'weather',
    group: 'home',
    label: 'Weather',
    description: 'Location mode, manual city search, temperature unit, and refresh.',
    canReset: true,
  },
  // Account and data
  {
    id: 'sync',
    group: 'account',
    label: 'Sync and extension',
    description: 'One-way read-only Chrome bookmark sync extension and cloud snapshots.',
    canReset: false,
  },
  {
    id: 'privacy',
    group: 'account',
    label: 'Data and privacy',
    description: 'Backups, exports, uploaded wallpaper storage, and privacy overview.',
    canReset: false,
  },
  {
    id: 'about',
    group: 'account',
    label: 'About',
    description: 'App version, set as browser home page guide, PWA install, and shortcuts.',
    canReset: false,
  },
];

export const SETTINGS_CATEGORY_MAP = new Map<SettingsCategoryId, SettingsCategoryDef>(
  SETTINGS_CATEGORIES.map((c) => [c.id, c]),
);

const DEFAULT_SECTION_ORDER: SectionId[] = ['apps', 'bookmarks', 'aiAgents'];

export const SETTINGS_REGISTRY: readonly SettingsRegistryEntry[] = [
  // General
  {
    id: 'general.openLinksInNewTab',
    category: 'general',
    title: 'Open links in a new tab',
    description: 'When off, clicking apps, shortcuts, and bookmarks navigates in the same tab.',
    keywords: ['tab', 'same tab', 'new tab', 'links', 'target', 'blank'],
    controlType: 'toggle',
    defaultValue: false,
  },
  {
    id: 'general.reducedMotion',
    category: 'general',
    title: 'Reduce motion',
    description: 'Disables wallpaper parallax and minimizes scroll/panel animations.',
    keywords: ['motion', 'parallax', 'animation', 'accessibility', 'smooth'],
    controlType: 'toggle',
    defaultValue: false,
  },
  {
    id: 'general.showNotes',
    category: 'general',
    title: 'Show quick notes widget',
    description: 'Adds a synced scratchpad notes section below AI agents.',
    keywords: ['notes', 'scratchpad', 'widget', 'memo'],
    controlType: 'toggle',
    defaultValue: false,
  },
  // Appearance
  {
    id: 'appearance.themePreset',
    category: 'appearance',
    title: 'Theme presets',
    description: 'Curated pairings of wallpaper, accent color, and glass finish.',
    keywords: ['theme', 'preset', 'dark', 'palette', 'style', 'custom theme'],
    controlType: 'picker',
    defaultValue: 'midnight-minimal',
  },
  {
    id: 'appearance.accentColor',
    category: 'appearance',
    title: 'Accent and palette colors',
    description: 'Automatically match wallpaper or choose a custom accent and surface tint.',
    keywords: ['accent', 'color', 'hex', 'match wallpaper', 'tint', 'contrast'],
    controlType: 'picker',
  },
  {
    id: 'appearance.surfaceStyle',
    category: 'appearance',
    title: 'Surface style',
    description: 'Choose between translucent glass, frosted blur, or solid dark panels.',
    keywords: ['surface', 'glass', 'frosted', 'solid', 'cards'],
    controlType: 'segmented',
    defaultValue: 'glass',
  },
  {
    id: 'appearance.glassOpacity',
    category: 'appearance',
    title: 'Glass opacity, blur, and corner radius',
    description: 'Fine-tune panel transparency, backdrop blur strength, and roundness.',
    keywords: ['opacity', 'blur', 'radius', 'corners', 'transparent'],
    controlType: 'slider',
    defaultValue: 72,
  },
  {
    id: 'appearance.themeFont',
    category: 'appearance',
    title: 'Interface font',
    description: 'Choose the primary typeface used across headings and controls.',
    keywords: ['font', 'typography', 'jakarta', 'dm sans', 'system'],
    controlType: 'segmented',
    defaultValue: 'jakarta',
  },
  // Wallpaper
  {
    id: 'wallpaper.presets',
    category: 'wallpaper',
    title: 'Built-in wallpapers',
    description: '12 bundled high-resolution CC0 WebP presets organized by category.',
    keywords: ['wallpaper', 'background', 'photo', 'preset', 'nature', 'space', 'dark'],
    controlType: 'picker',
  },
  {
    id: 'wallpaper.uploads',
    category: 'wallpaper',
    title: 'Uploaded wallpapers',
    description: 'Upload synced wallpapers (up to 8 across devices) or device-only photos.',
    keywords: ['upload', 'image', 'photo', 'sync', 'device', 'local'],
    controlType: 'action',
  },
  {
    id: 'wallpaper.import',
    category: 'wallpaper',
    title: 'Import from URL or theme archive',
    description: 'Fetch an HTTPS image or extract images from a Chrome .crx / .zip theme.',
    keywords: ['url', 'import', 'crx', 'zip', 'chrome theme'],
    controlType: 'action',
  },
  {
    id: 'wallpaper.adjustments',
    category: 'wallpaper',
    title: 'Wallpaper adjustments',
    description: 'Adjust dim scrim, blur, brightness, and crop position.',
    keywords: ['dim', 'blur', 'brightness', 'position', 'crop', 'scrim'],
    controlType: 'slider',
  },
  {
    id: 'wallpaper.rotation',
    category: 'wallpaper',
    title: 'Automatic rotation',
    description: 'Rotate wallpapers daily or on each new tab from presets, library, or favorites.',
    keywords: ['rotate', 'rotation', 'daily', 'random', 'favorites'],
    controlType: 'segmented',
    defaultValue: 'off',
  },
  {
    id: 'wallpaper.deviceOverride',
    category: 'wallpaper',
    title: 'Per-device wallpaper override',
    description: 'Use a different wallpaper on this browser without affecting other devices.',
    keywords: ['device', 'override', 'local', 'different'],
    controlType: 'toggle',
    defaultValue: false,
  },
  // Layout
  {
    id: 'layout.sections',
    category: 'layout',
    title: 'Visible sections & order',
    description: 'Toggle and reorder Google apps, Bookmarks, and AI agents below the hero.',
    keywords: ['sections', 'order', 'reorder', 'hide', 'show', 'visibility'],
    controlType: 'list',
  },
  {
    id: 'layout.contentWidth',
    category: 'layout',
    title: 'Content width',
    description: 'Control the maximum width of dashboard sections on desktop monitors.',
    keywords: ['width', 'wide', 'full', 'narrow', 'container', 'desktop'],
    controlType: 'segmented',
    defaultValue: 'wide',
  },
  {
    id: 'layout.uiDensity',
    category: 'layout',
    title: 'Interface density',
    description: 'Choose comfortable breathing room or a more compact layout.',
    keywords: ['density', 'compact', 'comfortable', 'spacing'],
    controlType: 'segmented',
    defaultValue: 'comfortable',
  },
  {
    id: 'layout.textScale',
    category: 'layout',
    title: 'Text size',
    description: 'Scale base interface text slightly smaller or larger.',
    keywords: ['text', 'font size', 'scale', 'zoom', 'small', 'large'],
    controlType: 'segmented',
    defaultValue: 'md',
  },
  // Greeting
  {
    id: 'greeting.showGreeting',
    category: 'greeting',
    title: 'Show greeting',
    description: 'Display the time-of-day greeting centered above the search bar.',
    keywords: ['greeting', 'hello', 'good morning', 'hero'],
    controlType: 'toggle',
    defaultValue: true,
  },
  {
    id: 'greeting.style',
    category: 'greeting',
    title: 'Greeting style',
    description: 'Large hero headline or compact subtle greeting.',
    keywords: ['greeting', 'style', 'hero', 'small', 'size'],
    controlType: 'segmented',
    defaultValue: 'hero',
  },
  {
    id: 'greeting.nameOverride',
    category: 'greeting',
    title: 'Custom display name',
    description: 'Override the first name taken from your Google account.',
    keywords: ['name', 'nickname', 'override', 'greeting'],
    controlType: 'text',
    defaultValue: '',
  },
  {
    id: 'greeting.language',
    category: 'greeting',
    title: 'Greeting language',
    description: 'Switch between English and Tamil greetings.',
    keywords: ['language', 'tamil', 'english', 'vanakkam'],
    controlType: 'segmented',
    defaultValue: 'en',
  },
  {
    id: 'greeting.clock',
    category: 'greeting',
    title: 'Top bar clock',
    description: 'Show clock, pick 12-hour or 24-hour format, and toggle seconds.',
    keywords: ['clock', 'time', '12h', '24h', 'seconds'],
    controlType: 'toggle',
    defaultValue: true,
  },
  // Search
  {
    id: 'search.engines',
    category: 'search',
    title: 'Search engines & bar placement',
    description: 'Choose default engine, add custom engines, and pick bar position.',
    keywords: ['search', 'google', 'duckduckgo', 'bing', 'brave', 'perplexity', 'engine'],
    controlType: 'list',
  },
  // Shortcuts
  {
    id: 'shortcuts.manage',
    category: 'shortcuts',
    title: 'Pinned home shortcuts',
    description: 'Show, add, edit, reorder, or remove quick links below the search bar.',
    keywords: ['shortcuts', 'pinned', 'quick links', 'tiles', 'hero'],
    controlType: 'list',
  },
  // Apps
  {
    id: 'apps.googleOrder',
    category: 'apps',
    title: 'Google apps (locked 25)',
    description: 'All 25 official Google apps stay permanently available. Reset order anytime.',
    keywords: ['google apps', 'launcher', 'gmail', 'drive', 'youtube', 'reset order'],
    controlType: 'action',
  },
  {
    id: 'apps.customApps',
    category: 'apps',
    title: 'Custom launcher apps',
    description: 'Review or delete custom web apps added to your launcher.',
    keywords: ['custom apps', 'launcher', 'shortcuts', 'icons'],
    controlType: 'list',
  },
  // AI agents
  {
    id: 'ai.manage',
    category: 'ai-agents',
    title: 'Built-in & custom AI agents',
    description: 'Hide or restore built-in agents, manage custom ones, and toggle prompt history.',
    keywords: ['ai', 'agents', 'gemini', 'chatgpt', 'claude', 'perplexity', 'prompts'],
    controlType: 'list',
  },
  // Bookmarks
  {
    id: 'bookmarks.loadBehavior',
    category: 'bookmarks',
    title: 'When page loads',
    description: 'Choose whether Bookmarks starts closed (recommended), remembers last state, or opens.',
    keywords: ['bookmarks', 'collapsed', 'closed', 'open', 'load', 'startup'],
    controlType: 'segmented',
    defaultValue: 'closed',
  },
  {
    id: 'bookmarks.foldersDefault',
    category: 'bookmarks',
    title: 'Folders default state',
    description: 'Start with all bookmark folders collapsed or expanded when opening Bookmarks.',
    keywords: ['folders', 'collapsed', 'expanded', 'tree'],
    controlType: 'segmented',
    defaultValue: 'collapsed',
  },
  {
    id: 'bookmarks.display',
    category: 'bookmarks',
    title: 'Sort, columns, favicons & domains',
    description: 'Customize default sort order, desktop column count, icons, and domain labels.',
    keywords: ['sort', 'columns', 'favicons', 'domains', 'alpha', 'recent'],
    controlType: 'segmented',
  },
  {
    id: 'bookmarks.importExport',
    category: 'bookmarks',
    title: 'Import, export & Chrome sync',
    description: 'Sync from Chrome extension, import HTML/JSON, or export a backup.',
    keywords: ['import', 'export', 'html', 'json', 'backup', 'chrome'],
    controlType: 'action',
  },
  // Weather
  {
    id: 'weather.location',
    category: 'weather',
    title: 'Weather location & unit',
    description: 'Automatic geolocation (falls back to Chennai, Tamil Nadu) or manual city search.',
    keywords: ['weather', 'city', 'location', 'chennai', 'celsius', 'fahrenheit', 'temperature'],
    controlType: 'text',
  },
  // Sync & extension
  {
    id: 'sync.extension',
    category: 'sync',
    title: 'Chrome read-only sync extension',
    description: 'Install the unpacked extension to send one-way bookmark snapshots to your dashboard.',
    keywords: ['extension', 'chrome', 'sync', 'snapshot', 'unpacked', 'vercel', 'domain'],
    controlType: 'action',
  },
  // Data & privacy
  {
    id: 'privacy.backups',
    category: 'privacy',
    title: 'Export backups & appearance',
    description: 'Download your bookmarks, folders, custom apps, or appearance settings.',
    keywords: ['export', 'backup', 'json', 'html', 'download', 'privacy'],
    controlType: 'action',
  },
  {
    id: 'privacy.dangerWallpapers',
    category: 'privacy',
    title: 'Delete all uploaded wallpapers',
    description: 'Permanently removes all synced and device-only uploaded wallpapers.',
    keywords: ['delete', 'clear', 'remove', 'wallpapers', 'storage', 'danger'],
    controlType: 'action',
  },
  // About
  {
    id: 'about.info',
    category: 'about',
    title: 'Browser Dashboard guide & PWA',
    description: 'Set as browser home page, install as an app, and view keyboard shortcuts.',
    keywords: ['about', 'version', 'pwa', 'install', 'home page', 'keyboard', 'shortcuts'],
    controlType: 'action',
  },
];

export function searchSettingsRegistry(query: string): SettingsRegistryEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const terms = q.split(/\s+/).filter(Boolean);
  return SETTINGS_REGISTRY.filter((entry) => {
    const haystack = `${entry.title} ${entry.description} ${entry.keywords.join(' ')} ${entry.category}`.toLowerCase();
    return terms.every((t) => haystack.includes(t));
  });
}

export function isSettingsCategoryId(val: string): val is SettingsCategoryId {
  return SETTINGS_CATEGORY_MAP.has(val as SettingsCategoryId);
}

/**
 * Parse window.location.pathname into either dashboard ('/') or a Settings category.
 */
export function parseSettingsRoute(pathname: string): {
  isSettings: boolean;
  category: SettingsCategoryId;
  hasExplicitCategory: boolean;
} {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/settings') {
    return { isSettings: true, category: 'general', hasExplicitCategory: false };
  }
  if (clean.startsWith('/settings/')) {
    const slug = clean.slice('/settings/'.length).split('/')[0] ?? '';
    // Map legacy modal tab aliases gracefully
    const aliasMap: Record<string, SettingsCategoryId> = {
      widgets: 'layout',
      domain: 'sync',
      themes: 'appearance',
      colors: 'appearance',
      ai: 'ai-agents',
    };
    const resolved = aliasMap[slug] ?? slug;
    if (isSettingsCategoryId(resolved)) {
      return { isSettings: true, category: resolved, hasExplicitCategory: true };
    }
    return { isSettings: true, category: 'general', hasExplicitCategory: false };
  }
  return { isSettings: false, category: 'general', hasExplicitCategory: false };
}

export function buildSettingsPath(category?: SettingsCategoryId): string {
  if (!category) return '/settings';
  return `/settings/${category}`;
}

/**
 * Compute clean default preference patch when user clicks "Reset this section".
 */
export function getCategoryDefaultPatch(category: SettingsCategoryId): UserPreferencesPatch {
  const defApp = buildDefaultAppearance();
  switch (category) {
    case 'general':
      return {
        openLinksInNewTab: false,
        reducedMotion: false,
        showNotes: false,
      };
    case 'appearance':
      return {
        surfaceStyle: 'glass',
        themeFont: 'jakarta',
        glassOpacity: defApp.glass.opacity,
        appearance: defApp,
      };
    case 'wallpaper':
      return {
        appearance: defApp,
      };
    case 'layout':
      return {
        contentWidth: 'wide',
        uiDensity: 'comfortable',
        textScale: 'md',
        sectionOrder: [...DEFAULT_SECTION_ORDER],
        launcherRows: 2,
      };
    case 'greeting':
      return {
        showGreeting: true,
        greetingStyle: 'hero',
        greetingNameOverride: '',
        greetingLanguage: 'en',
        showGreetingSubline: false,
        showClock: true,
        clockFormat: '12h',
        showClockSeconds: false,
      };
    case 'search':
      return {
        showSearch: true,
        searchEngineId: DEFAULT_SEARCH_ENGINE_ID,
        hiddenSearchEngineIds: [],
        searchOpenIn: 'default',
        searchBarPosition: 'top',
      };
    case 'shortcuts':
      return {
        pinnedShortcuts: [],
      };
    case 'ai-agents':
      return {
        hiddenAiAgentIds: [],
        saveRecentPrompts: false,
      };
    case 'bookmarks':
      return {
        bookmarksLoadBehavior: 'closed',
        bookmarksFoldersDefault: 'collapsed',
        bookmarksShowFavicons: true,
        bookmarksShowDomains: true,
        bookmarksDefaultSort: 'custom',
        bookmarksColumns: 'auto',
      };
    case 'weather':
      return {
        useCelsius: true,
      };
    default:
      return {};
  }
}
