import type { VoiceSearchLang } from '../types';

export interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

export interface SpeechRecognitionErrorEventLike {
  error: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface WindowWithSpeech {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
}

export function getSpeechRecognitionCtor(
  target: unknown = typeof window !== 'undefined' ? window : undefined,
): SpeechRecognitionCtor | null {
  if (!target || typeof target !== 'object') return null;
  const win = target as WindowWithSpeech;
  if (typeof win.SpeechRecognition === 'function') return win.SpeechRecognition;
  if (typeof win.webkitSpeechRecognition === 'function') return win.webkitSpeechRecognition;
  return null;
}

export function isVoiceSearchSupported(
  target: unknown = typeof window !== 'undefined' ? window : undefined,
): boolean {
  return getSpeechRecognitionCtor(target) !== null;
}

export function resolveVoiceLanguage(
  preference: VoiceSearchLang | undefined,
  navigatorLang?: string,
): string {
  if (preference && preference !== 'auto') {
    return preference;
  }
  const browserLang =
    navigatorLang ?? (typeof navigator !== 'undefined' ? navigator.language : '');
  if (browserLang && browserLang.trim().length >= 2) {
    return browserLang.trim();
  }
  return 'en-IN';
}

export function mapSpeechErrorMessage(errorCode: string): string | null {
  switch (errorCode) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Allow microphone access in your browser.';
    case 'no-speech':
      return 'No speech heard. Try again.';
    case 'network':
      return 'Voice search needs an internet connection.';
    case 'audio-capture':
      return 'No microphone was found on this device.';
    case 'aborted':
      return null;
    default:
      return 'Voice search stopped unexpectedly. Try again.';
  }
}
