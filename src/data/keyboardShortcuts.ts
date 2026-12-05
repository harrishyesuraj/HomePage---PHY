export interface KeyboardShortcutItem {
  key: string;
  alternative: string;
  desc: string;
}

export const KEYBOARD_SHORTCUTS: KeyboardShortcutItem[] = [
  { key: '/', alternative: 'S', desc: 'Focus Google Search box' },
  { key: ',', alternative: '', desc: 'Open General Settings & Wallpaper' },
  { key: 'D', alternative: '', desc: 'Toggle Dark / Light color mode' },
  { key: '?', alternative: 'Esc', desc: 'Toggle Keyboard Help Sheet' },
  { key: 'Tab', alternative: '', desc: 'Cycle focus across interactive cards' },
  { key: 'Enter', alternative: '', desc: 'Trigger or visit focused links' },
];
