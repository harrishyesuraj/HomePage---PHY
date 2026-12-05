import type { GoogleAppDef } from '../types';

/**
 * Locked Layer 1: 25 official Google apps.
 * Icons are real official Google product icons bundled locally in /public/icons/google/.
 * These apps cannot be deleted, renamed, or hidden; they CAN be reordered via drag.
 */
export const GOOGLE_APPS: readonly GoogleAppDef[] = [
  { id: 'account', title: 'Account', url: 'https://myaccount.google.com', iconSrc: '/icons/google/account.png' },
  { id: 'gmail', title: 'Gmail', url: 'https://mail.google.com', iconSrc: '/icons/google/gmail.png' },
  { id: 'drive', title: 'Drive', url: 'https://drive.google.com', iconSrc: '/icons/google/drive.png' },
  { id: 'youtube', title: 'YouTube', url: 'https://www.youtube.com', iconSrc: '/icons/google/youtube.png' },
  { id: 'gemini', title: 'Gemini', url: 'https://gemini.google.com', iconSrc: '/icons/google/gemini.svg' },
  { id: 'maps', title: 'Maps', url: 'https://maps.google.com', iconSrc: '/icons/google/maps.png' },
  { id: 'search', title: 'Search', url: 'https://www.google.com', iconSrc: '/icons/google/search.png' },
  { id: 'calendar', title: 'Calendar', url: 'https://calendar.google.com', iconSrc: '/icons/google/calendar.png' },
  { id: 'news', title: 'News', url: 'https://news.google.com', iconSrc: '/icons/google/news.png' },
  { id: 'photos', title: 'Photos', url: 'https://photos.google.com', iconSrc: '/icons/google/photos.png' },
  { id: 'meet', title: 'Meet', url: 'https://meet.google.com', iconSrc: '/icons/google/meet.png' },
  { id: 'translate', title: 'Translate', url: 'https://translate.google.com', iconSrc: '/icons/google/translate.png' },
  { id: 'docs', title: 'Docs', url: 'https://docs.google.com/document', iconSrc: '/icons/google/docs.png' },
  { id: 'sheets', title: 'Sheets', url: 'https://docs.google.com/spreadsheets', iconSrc: '/icons/google/sheets.png' },
  { id: 'slides', title: 'Slides', url: 'https://docs.google.com/presentation', iconSrc: '/icons/google/slides.png' },
  { id: 'keep', title: 'Keep', url: 'https://keep.google.com', iconSrc: '/icons/google/keep.png' },
  { id: 'classroom', title: 'Classroom', url: 'https://classroom.google.com', iconSrc: '/icons/google/classroom.png' },
  { id: 'earth', title: 'Earth', url: 'https://earth.google.com', iconSrc: '/icons/google/earth.ico' },
  { id: 'play', title: 'Play Store', url: 'https://play.google.com', iconSrc: '/icons/google/play.png' },
  { id: 'contacts', title: 'Contacts', url: 'https://contacts.google.com', iconSrc: '/icons/google/contacts.png' },
  { id: 'chrome', title: 'Chrome', url: 'https://www.google.com/chrome', iconSrc: '/icons/google/chrome.svg' },
  { id: 'forms', title: 'Forms', url: 'https://docs.google.com/forms', iconSrc: '/icons/google/forms.png' },
  { id: 'tasks', title: 'Tasks', url: 'https://tasks.google.com', iconSrc: '/icons/google/tasks.png' },
  { id: 'notebooklm', title: 'NotebookLM', url: 'https://notebooklm.google.com', iconSrc: '/icons/google/notebooklm.png' },
  { id: 'aistudio', title: 'AI Studio', url: 'https://aistudio.google.com', iconSrc: '/icons/google/aistudio.png' },
] as const;

export const DEFAULT_GOOGLE_APP_ORDER: string[] = GOOGLE_APPS.map((app) => app.id);

const GOOGLE_APP_MAP = new Map<string, GoogleAppDef>(GOOGLE_APPS.map((app) => [app.id, app]));

/**
 * Guarantees all 25 official Google apps are present in a valid order.
 * Auto-restores any missing Google app and drops unknown/duplicate IDs.
 */
export function reconcileGoogleAppOrder(savedOrder?: string[] | null): GoogleAppDef[] {
  const seen = new Set<string>();
  const ordered: GoogleAppDef[] = [];

  if (Array.isArray(savedOrder)) {
    for (const id of savedOrder) {
      const app = GOOGLE_APP_MAP.get(id);
      if (app && !seen.has(id)) {
        seen.add(id);
        ordered.push(app);
      }
    }
  }

  for (const app of GOOGLE_APPS) {
    if (!seen.has(app.id)) {
      seen.add(app.id);
      ordered.push(app);
    }
  }

  return ordered;
}
