export interface ExternalLinkAttrs {
  target?: '_blank';
  rel?: 'noopener noreferrer';
}

/**
 * Returns anchor attributes respecting the user's "Open links in" setting.
 * - Same tab (default, openLinksInNewTab = false): returns {} so normal clicks
 *   navigate in the same tab while Ctrl/Cmd+click and middle-click keep native
 *   new-tab browser behavior.
 * - New tab (openLinksInNewTab = true): returns target="_blank" with rel="noopener noreferrer".
 */
export function getExternalLinkAttrs(openLinksInNewTab: boolean): ExternalLinkAttrs {
  if (openLinksInNewTab) {
    return { target: '_blank', rel: 'noopener noreferrer' };
  }
  return {};
}
