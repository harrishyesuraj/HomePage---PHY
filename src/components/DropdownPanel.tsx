import React from 'react';
import { createPortal } from 'react-dom';

/**
 * Shared dropdown surface class constants so OptionPicker and the search
 * suggestions/history dropdown always share the exact same glass surface,
 * border, shadow, corner radius, animation, and reduced-motion behavior.
 */
export const DROPDOWN_PANEL_SURFACE_CLASS =
  'z-[60] glass-popover rounded-2xl p-1.5 shadow-2xl border border-white/[0.12] flex flex-col overflow-hidden transition-[transform,opacity] duration-150 ease-out motion-reduce:transition-none';

export const DROPDOWN_ROW_BASE_CLASS =
  'w-full min-h-[44px] flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors duration-150 motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40';

export const DROPDOWN_ROW_HIGHLIGHT_CLASS = 'bg-white/[0.12] text-white';
export const DROPDOWN_ROW_IDLE_CLASS = 'text-zinc-200 hover:bg-white/[0.08]';

export interface DropdownPanelProps {
  panelRef?: React.Ref<HTMLDivElement>;
  style: React.CSSProperties;
  entered: boolean;
  placement?: 'bottom' | 'top' | 'sheet';
  showBackdrop?: boolean;
  onBackdropClick?: () => void;
  className?: string;
  onMouseDown?: React.MouseEventHandler<HTMLDivElement>;
  children: React.ReactNode;
}

export const DropdownPanel: React.FC<DropdownPanelProps> = ({
  panelRef,
  style,
  entered,
  placement = 'bottom',
  showBackdrop = false,
  onBackdropClick,
  className = '',
  onMouseDown,
  children,
}) => {
  if (typeof document === 'undefined') return null;

  const transformClass =
    placement === 'sheet'
      ? entered
        ? 'opacity-100 translate-y-0'
        : 'opacity-0 translate-y-3'
      : placement === 'top'
        ? entered
          ? 'opacity-100 translate-y-0 scale-100'
          : 'opacity-0 translate-y-1 scale-[0.98]'
        : entered
          ? 'opacity-100 translate-y-0 scale-100'
          : 'opacity-0 -translate-y-1 scale-[0.98]';

  const originClass =
    placement === 'sheet'
      ? 'origin-bottom'
      : placement === 'top'
        ? 'origin-bottom-left'
        : 'origin-top-left';

  return createPortal(
    <>
      {showBackdrop && (
        <div
          aria-hidden="true"
          onClick={onBackdropClick}
          className={`fixed inset-0 z-[59] bg-black/50 transition-opacity duration-150 motion-reduce:transition-none ${
            entered ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
      <div
        ref={panelRef}
        style={style}
        onMouseDown={onMouseDown}
        className={`${DROPDOWN_PANEL_SURFACE_CLASS} ${originClass} ${transformClass} ${className}`}
      >
        {children}
      </div>
    </>,
    document.body,
  );
};
