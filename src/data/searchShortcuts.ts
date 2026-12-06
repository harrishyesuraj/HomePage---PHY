import type { SearchShortcut } from '../types';

export const DEFAULT_SEARCH_SHORTCUTS: readonly SearchShortcut[] = [
  {
    id: 'yt',
    prefix: 'yt',
    name: 'YouTube',
    urlTemplate: 'https://www.youtube.com/results?search_query={query}',
  },
  {
    id: 'gh',
    prefix: 'gh',
    name: 'GitHub',
    urlTemplate: 'https://github.com/search?q={query}',
  },
  {
    id: 'w',
    prefix: 'w',
    name: 'Wikipedia',
    urlTemplate: 'https://en.wikipedia.org/w/index.php?search={query}',
  },
  {
    id: 'maps',
    prefix: 'maps',
    name: 'Google Maps',
    urlTemplate: 'https://www.google.com/maps/search/{query}',
  },
  {
    id: 'img',
    prefix: 'img',
    name: 'Google Images',
    urlTemplate: 'https://www.google.com/search?tbm=isch&q={query}',
  },
  {
    id: 'gpt',
    prefix: 'gpt',
    name: 'ChatGPT',
    urlTemplate: 'https://chatgpt.com/?q={query}',
    agentId: 'chatgpt',
  },
  {
    id: 'claude',
    prefix: 'claude',
    name: 'Claude',
    urlTemplate: 'https://claude.ai/new?q={query}',
    agentId: 'claude',
  },
];

export function cloneDefaultSearchShortcuts(): SearchShortcut[] {
  return DEFAULT_SEARCH_SHORTCUTS.map((item) => ({ ...item }));
}
