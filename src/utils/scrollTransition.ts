import { computeScrollScrimOpacity } from './themeColors';

export interface ScrollTransitionFrame {
  /** Normalized hero scroll progress clamped to [0, 1] */
  progress: number;
  /** Vertical parallax offset (px, <= 0) for the fixed wallpaper layer (0.3x scroll speed) */
  wallpaperShiftPx: number;
  /** Vertical offset (px, <= 0) for the hero content stack */
  heroShiftPx: number;
  /** Hero content opacity clamped to [0, 1] */
  heroOpacity: number;
  /** Darkening scrim alpha over the wallpaper (0 at top -> ~0.55 when scrolled into sections) */
  scrimOpacity: number;
  /** True after a few pixels of scroll (activates frosted sticky top bar, fades scroll cue) */
  scrolled: boolean;
  /** True after scrolling past most of the hero (reveals "Back to top" button) */
  pastHero: boolean;
}

const WALLPAPER_PARALLAX_FACTOR = 0.3;

/**
 * Pure scroll-progress mapper used by the single passive rAF scroll engine.
 * Clamped cleanly so parallax never reveals wallpaper edges and reduced motion
 * disables movement while keeping a gentle fade + scrim.
 */
export function computeScrollTransition(
  scrollY: number,
  viewportHeight: number,
  minAutoScrim = 0,
  reducedMotion = false,
): ScrollTransitionFrame {
  const vh = Math.max(1, Number.isFinite(viewportHeight) ? viewportHeight : 900);
  const y = Math.max(0, Number.isFinite(scrollY) ? scrollY : 0);

  const progress = Number(Math.max(0, Math.min(1, y / (vh * 0.85))).toFixed(4));
  const maxWallpaperShift = Math.round(vh * 0.28);
  const rawWallpaperShift = Math.min(maxWallpaperShift, Math.round(y * WALLPAPER_PARALLAX_FACTOR));
  const wallpaperShiftPx = reducedMotion ? 0 : -rawWallpaperShift;
  const heroShiftPx = reducedMotion ? 0 : -Math.round(progress * vh * 0.16);
  const heroOpacity = Number(Math.max(0, Math.min(1, 1 - progress * 1.15)).toFixed(3));
  const scrimOpacity = computeScrollScrimOpacity(y, vh, minAutoScrim);

  return {
    progress,
    wallpaperShiftPx,
    heroShiftPx,
    heroOpacity,
    scrimOpacity,
    scrolled: y > 20,
    pastHero: y > vh * 0.65,
  };
}

export interface ScrollControllerOptions {
  minAutoScrim: number;
  forceReducedMotion?: boolean;
  target?: HTMLElement;
}

/**
 * Installs a single passive scroll/resize listener throttled with requestAnimationFrame.
 * Writes ONLY CSS custom properties and data-attributes — NEVER calls React setState.
 * Removes `data-scrolling` (which toggles `will-change: transform`) after 180ms idle.
 */
export function attachSmoothScrollVars(options: ScrollControllerOptions): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }
  const root = options.target ?? document.documentElement;
  let rafId = 0;
  let idleTimer = 0;
  let destroyed = false;

  const isReducedMotion = () =>
    Boolean(options.forceReducedMotion) ||
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  const apply = (markScrolling: boolean) => {
    rafId = 0;
    if (destroyed) return;
    const frame = computeScrollTransition(
      window.scrollY || 0,
      window.innerHeight || 900,
      options.minAutoScrim,
      isReducedMotion(),
    );
    root.style.setProperty('--scroll-progress', String(frame.progress));
    root.style.setProperty('--wallpaper-shift', `${frame.wallpaperShiftPx}px`);
    root.style.setProperty('--hero-shift', `${frame.heroShiftPx}px`);
    root.style.setProperty('--hero-opacity', String(frame.heroOpacity));
    root.style.setProperty('--scroll-scrim', String(frame.scrimOpacity));
    root.dataset.scrolled = frame.scrolled ? 'true' : 'false';
    root.dataset.pastHero = frame.pastHero ? 'true' : 'false';

    if (markScrolling && !isReducedMotion()) {
      root.dataset.scrolling = 'true';
      if (idleTimer !== 0) window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        if (!destroyed) delete root.dataset.scrolling;
      }, 180);
    }
  };

  const onScroll = () => {
    if (rafId !== 0) return;
    rafId = window.requestAnimationFrame(() => apply(true));
  };

  const onResize = () => {
    if (rafId !== 0) return;
    rafId = window.requestAnimationFrame(() => apply(false));
  };

  apply(false);
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize, { passive: true });

  return () => {
    destroyed = true;
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onResize);
    if (rafId !== 0) window.cancelAnimationFrame(rafId);
    if (idleTimer !== 0) window.clearTimeout(idleTimer);
    delete root.dataset.scrolling;
  };
}
