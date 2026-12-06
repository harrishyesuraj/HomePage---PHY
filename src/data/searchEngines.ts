import type { BuiltInSearchEngineDef } from '../types';

export const DEFAULT_SEARCH_ENGINE_ID = 'google';

/**
 * Seven built-in web search engines with real official local icons bundled
 * under /public/icons/google/ and /public/icons/engines/.
 */
export const BUILT_IN_SEARCH_ENGINES: readonly BuiltInSearchEngineDef[] = [
  {
    id: 'google',
    name: 'Google',
    urlTemplate: 'https://www.google.com/search?q={query}',
    formAction: 'https://www.google.com/search',
    queryParam: 'q',
    iconSrc: '/icons/google/search.png',
  },
  {
    id: 'brave',
    name: 'Brave',
    urlTemplate: 'https://search.brave.com/search?q={query}',
    formAction: 'https://search.brave.com/search',
    queryParam: 'q',
    iconSrc: '/icons/engines/brave.png',
  },
  {
    id: 'duckduckgo',
    name: 'DuckDuckGo',
    urlTemplate: 'https://duckduckgo.com/?q={query}',
    formAction: 'https://duckduckgo.com/',
    queryParam: 'q',
    iconSrc: '/icons/engines/duckduckgo.png',
  },
  {
    id: 'bing',
    name: 'Bing',
    urlTemplate: 'https://www.bing.com/search?q={query}',
    formAction: 'https://www.bing.com/search',
    queryParam: 'q',
    iconSrc: '/icons/engines/bing.png',
  },
  {
    id: 'yahoo',
    name: 'Yahoo',
    urlTemplate: 'https://search.yahoo.com/search?p={query}',
    formAction: 'https://search.yahoo.com/search',
    queryParam: 'p',
    iconSrc: '/icons/engines/yahoo.jpg',
  },
  {
    id: 'ecosia',
    name: 'Ecosia',
    urlTemplate: 'https://www.ecosia.org/search?q={query}',
    formAction: 'https://www.ecosia.org/search',
    queryParam: 'q',
    iconSrc: '/icons/engines/ecosia.png',
  },
  {
    id: 'startpage',
    name: 'Startpage',
    urlTemplate: 'https://www.startpage.com/do/search?q={query}',
    formAction: 'https://www.startpage.com/do/search',
    queryParam: 'q',
    iconSrc: '/icons/engines/startpage.png',
  },
];
