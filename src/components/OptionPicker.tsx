import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { SiteFavicon } from './SiteFavicon';

export interface OptionPickerItem {
  id: string;
  name: string;
  logoUrl: string;
  /** Used as the origin URL when fetching a fallback favicon for custom items. */
  fallbackUrl?: string;
  /** Invert monochrome dark icons on dark glass surfaces. */
  invertOnDark?: boolean;
  /** Optional quiet secondary line shown under the name inside the menu. */
  description?: string;
  /** Optional quiet inline text tag shown on the right of the name inside the menu. */
  badge?: string;
}

export interface OptionPickerFooterAction {
  id: string;
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
}

export interface OptionPickerProps {
  items: readonly OptionPickerItem[];
  value: string;
  onChange: (id: string) => void;
  /** Accessible label describing what is being chosen (e.g. "Search engine", "AI agent"). */
  label: string;
  placeholder?: string;
  footerActions?: readonly OptionPickerFooterAction[];
  /** Called right after an item is chosen (e.g. to move focus to an adjacent text input). */
  onAfterSelect?: () => void;
  /** Whether to show the selected item's name on narrow (<640px) viewports. Default false. */
  showNameOnMobile?: boolean;
  /** Extra classes applied to the trigger button. */
  triggerClassName?: string;
  menuMinWidth?: number;
  menuMaxWidth?: number;
}

interface MenuPosition {
  isMobileSheet: boolean;
  top?: number;
  bottom?: number;
  left?: number;
  width: number;
  maxHeight: number;
  placement: 'bottom' | 'top' | 'sheet';
}

const ANIMATION_MS = 150;
const MOBILE_BREAKPOINT = 640;

const PickerLogo: React.FC<{
  item: Pick<OptionPickerItem, 'name' | 'logoUrl' | 'fallbackUrl' | 'invertOnDark'>;
  sizeClass: string;
}> = ({ item, sizeClass }) => {
  if (item.logoUrl.startsWith('/')) {
    return (
      <img
        src={item.logoUrl}
        alt=""
        aria-hidden="true"
        className={`${sizeClass} rounded-sm object-contain shrink-0 ${
          item.invertOnDark ? 'invert brightness-110' : ''
        }`}
      />
    );
  }
  return (
    <SiteFavicon
      title={item.name}
      url={item.fallbackUrl || item.logoUrl}
      iconUrl={item.logoUrl}
      sizeClass={sizeClass}
      textClass="text-[11px]"
      roundedClass="rounded-sm"
    />
  );
};

export const OptionPicker: React.FC<OptionPickerProps> = ({
  items,
  value,
  onChange,
  label,
  placeholder = 'Select an option',
  footerActions,
  onAfterSelect,
  showNameOnMobile = false,
  triggerClassName = '',
  menuMinWidth = 240,
  menuMaxWidth = 300,
}) => {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [entered, setEntered] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [position, setPosition] = useState<MenuPosition | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const closeTimerRef = useRef<number | null>(null);

  const menuId = useId();
  const labelId = useId();

  const activeItem = useMemo(
    () => items.find((item) => item.id === value) ?? items[0] ?? null,
    [items, value],
  );

  const computePosition = useCallback((): MenuPosition | null => {
    if (typeof window === 'undefined') return null;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    if (vw < MOBILE_BREAKPOINT) {
      return {
        isMobileSheet: true,
        width: Math.max(240, vw - 24),
        maxHeight: Math.round(vh * 0.72),
        placement: 'sheet',
      };
    }

    const btn = triggerRef.current;
    if (!btn) return null;
    const rect = btn.getBoundingClientRect();
    const width = Math.max(menuMinWidth, Math.min(menuMaxWidth, rect.width + 96));
    const maxLeft = Math.max(12, vw - width - 12);
    const left = Math.max(12, Math.min(rect.left, maxLeft));

    const gap = 8;
    const viewportMargin = 12;
    const spaceBelow = vh - rect.bottom - gap - viewportMargin;
    const spaceAbove = rect.top - gap - viewportMargin;
    const estimatedHeight = Math.min(360, items.length * 48 + (footerActions?.length ? 96 : 16));

    if (spaceBelow < Math.min(estimatedHeight, 260) && spaceAbove > spaceBelow) {
      return {
        isMobileSheet: false,
        bottom: vh - rect.top + gap,
        left,
        width,
        maxHeight: Math.max(180, Math.min(420, spaceAbove)),
        placement: 'top',
      };
    }

    return {
      isMobileSheet: false,
      top: rect.bottom + gap,
      left,
      width,
      maxHeight: Math.max(180, Math.min(420, spaceBelow)),
      placement: 'bottom',
    };
  }, [items.length, footerActions?.length, menuMinWidth, menuMaxWidth]);

  // Manage smooth mount / enter / exit lifecycle (transform + opacity <= 150ms)
  useEffect(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    if (open) {
      const currentIdx = Math.max(
        0,
        items.findIndex((item) => item.id === activeItem?.id),
      );
      setHighlightedIdx(currentIdx);
      setPosition(computePosition());
      setMounted(true);

      const frame = window.requestAnimationFrame(() => {
        setEntered(true);
      });
      return () => window.cancelAnimationFrame(frame);
    }

    if (mounted) {
      setEntered(false);
      closeTimerRef.current = window.setTimeout(() => {
        setMounted(false);
        closeTimerRef.current = null;
      }, ANIMATION_MS);
    }

    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [open, mounted, items, activeItem?.id, computePosition]);

  // Keep menu anchored while scrolling or resizing (passive + rAF-throttled)
  useEffect(() => {
    if (!open) return;
    let rafId = 0;
    const onReposition = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        setPosition(computePosition());
      });
    };
    window.addEventListener('resize', onReposition, { passive: true });
    window.addEventListener('scroll', onReposition, { capture: true, passive: true });
    return () => {
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
    };
  }, [open, computePosition]);

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // Scroll highlighted option into view during keyboard navigation
  useEffect(() => {
    if (!open || !mounted) return;
    const el = optionRefs.current[highlightedIdx];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [open, mounted, highlightedIdx]);

  const selectItem = useCallback(
    (id: string) => {
      onChange(id);
      setOpen(false);
      if (onAfterSelect) {
        onAfterSelect();
      } else {
        triggerRef.current?.focus();
      }
    },
    [onChange, onAfterSelect],
  );

  const handleKeyNavigation = (e: React.KeyboardEvent) => {
    if (items.length === 0) return;

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setHighlightedIdx((prev) =>
        e.key === 'ArrowDown'
          ? (prev + 1) % items.length
          : (prev - 1 + items.length) % items.length,
      );
      return;
    }

    if (!open) return;

    if (e.key === 'Home') {
      e.preventDefault();
      setHighlightedIdx(0);
      return;
    }
    if (e.key === 'End') {
      e.preventDefault();
      setHighlightedIdx(items.length - 1);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const chosen = items[highlightedIdx];
      if (chosen) {
        selectItem(chosen.id);
      }
      return;
    }
    if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  const activeDescendantId =
    open && items[highlightedIdx] ? `${menuId}-opt-${items[highlightedIdx].id}` : undefined;

  const transformClass = position?.isMobileSheet
    ? entered
      ? 'opacity-100 translate-y-0'
      : 'opacity-0 translate-y-3'
    : position?.placement === 'top'
      ? entered
        ? 'opacity-100 translate-y-0 scale-100'
        : 'opacity-0 translate-y-1.5 scale-[0.98]'
      : entered
        ? 'opacity-100 translate-y-0 scale-100'
        : 'opacity-0 -translate-y-1.5 scale-[0.98]';

  const originClass = position?.isMobileSheet
    ? 'origin-bottom'
    : position?.placement === 'top'
      ? 'origin-bottom-left'
      : 'origin-top-left';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleKeyNavigation}
        aria-label={
          activeItem
            ? `${label}: ${activeItem.name}. Change ${label.toLowerCase()}`
            : `${label}: ${placeholder}`
        }
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={mounted ? menuId : undefined}
        aria-activedescendant={activeDescendantId}
        className={`min-w-[44px] min-h-[44px] h-10 sm:h-11 px-2.5 sm:px-3.5 rounded-full inline-flex items-center justify-center gap-2 text-xs sm:text-sm font-medium text-zinc-100 hover:bg-white/[0.09] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors duration-150 motion-reduce:transition-none cursor-pointer shrink-0 ${triggerClassName}`}
      >
        {activeItem ? (
          <>
            <PickerLogo item={activeItem} sizeClass="w-5 h-5" />
            <span
              className={`${
                showNameOnMobile ? 'inline' : 'hidden sm:inline'
              } max-w-[120px] truncate`}
            >
              {activeItem.name}
            </span>
          </>
        ) : (
          <span className="text-zinc-400 truncate max-w-[120px]">{placeholder}</span>
        )}
        <ChevronDown
          className={`w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform duration-150 motion-reduce:transition-none ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {mounted &&
        position &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            {position.isMobileSheet && (
              <div
                aria-hidden="true"
                onClick={() => setOpen(false)}
                className={`fixed inset-0 z-[59] bg-black/50 transition-opacity duration-150 motion-reduce:transition-none ${
                  entered ? 'opacity-100' : 'opacity-0'
                }`}
              />
            )}
            <div
              ref={menuRef}
              style={
                position.isMobileSheet
                  ? {
                      position: 'fixed',
                      left: 12,
                      right: 12,
                      bottom: 12,
                      maxHeight: position.maxHeight,
                    }
                  : {
                      position: 'fixed',
                      top: position.top,
                      bottom: position.bottom,
                      left: position.left,
                      width: position.width,
                      maxHeight: position.maxHeight,
                    }
              }
              className={`z-[60] glass-popover rounded-2xl p-1.5 shadow-2xl border border-white/[0.12] flex flex-col overflow-hidden transition-[transform,opacity] duration-150 ease-out motion-reduce:transition-none ${originClass} ${transformClass}`}
            >
              {position.isMobileSheet && (
                <div
                  id={labelId}
                  className="px-3 pt-1.5 pb-2 text-xs font-medium text-zinc-400 border-b border-white/[0.07] mb-1 shrink-0"
                >
                  {label}
                </div>
              )}

              <div
                id={menuId}
                role="listbox"
                aria-label={label}
                aria-labelledby={position.isMobileSheet ? labelId : undefined}
                onKeyDown={handleKeyNavigation}
                className="overflow-y-auto scrollbar-thin flex-1 space-y-0.5"
              >
                {items.map((item, idx) => {
                  const isSelected = item.id === activeItem?.id;
                  const isHighlighted = idx === highlightedIdx;
                  return (
                    <button
                      key={item.id}
                      id={`${menuId}-opt-${item.id}`}
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setHighlightedIdx(idx)}
                      onClick={() => selectItem(item.id)}
                      className={`w-full min-h-[44px] flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors duration-150 motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                        isHighlighted
                          ? 'bg-white/[0.12] text-white'
                          : isSelected
                            ? 'bg-white/[0.06] text-zinc-100 hover:bg-white/[0.1]'
                            : 'text-zinc-200 hover:bg-white/[0.08]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className="w-7 h-7 rounded-lg bg-white/[0.06] border border-white/[0.06] flex items-center justify-center shrink-0">
                          <PickerLogo item={item} sizeClass="w-4 h-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline gap-1.5 min-w-0">
                            <span className="text-sm font-medium truncate leading-tight">
                              {item.name}
                            </span>
                            {item.badge && (
                              <span className="text-[11px] text-zinc-400 shrink-0 leading-none">
                                · {item.badge}
                              </span>
                            )}
                          </span>
                          {item.description && (
                            <span className="block text-[11px] text-zinc-400 truncate leading-tight mt-0.5">
                              {item.description}
                            </span>
                          )}
                        </span>
                      </span>
                      {isSelected && (
                        <Check
                          className="w-4 h-4 text-zinc-100 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {footerActions && footerActions.length > 0 && (
                <div className="border-t border-white/[0.08] mt-1 pt-1 shrink-0 space-y-0.5">
                  {footerActions.map((action) => (
                    <button
                      key={action.id}
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        action.onClick();
                      }}
                      className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-zinc-300 hover:text-white hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors duration-150 motion-reduce:transition-none cursor-pointer text-left"
                    >
                      {action.icon && (
                        <span className="text-zinc-400 shrink-0" aria-hidden="true">
                          {action.icon}
                        </span>
                      )}
                      <span className="truncate">{action.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>,
          document.body,
        )}
    </>
  );
};
