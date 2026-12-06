import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
} from '@dnd-kit/sortable';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { CustomAppItem, GoogleAppDef } from '../types';
import { buildLauncherPages, computeLauncherGrid } from '../utils/launcherPaging';
import { patchLocalStore, readLocalStore } from '../lib/storage';
import { AddCustomAppTile, CustomAppTile, GoogleAppTile } from './AppLauncherTile';
import { CustomAppModal } from './CustomAppModal';

interface AppLauncherProps {
  googleApps: GoogleAppDef[];
  customApps: CustomAppItem[];
  loading: boolean;
  openLinksInNewTab: boolean;
  onReorderGoogleApps: (orderedIds: string[]) => Promise<void>;
  onAddCustomApp: (input: { title: string; url: string }) => Promise<void>;
  onUpdateCustomApp: (id: string, input: { title: string; url: string }) => Promise<void>;
  onDeleteCustomApp: (id: string) => Promise<void>;
  onReorderCustomApps: (orderedIds: string[]) => Promise<void>;
  onPinToHome?: (item: { title: string; url: string; iconUrl?: string }) => void;
}

export const AppLauncher: React.FC<AppLauncherProps> = ({
  googleApps,
  customApps,
  loading,
  openLinksInNewTab,
  onReorderGoogleApps,
  onAddCustomApp,
  onUpdateCustomApp,
  onDeleteCustomApp,
  onReorderCustomApps,
  onPinToHome,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(960);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [activePage, setActivePage] = useState(() => readLocalStore().lastLauncherPage || 0);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingApp, setEditingApp] = useState<CustomAppItem | null>(null);

  // Measure container width for responsive per-page grid sizing
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => setContainerWidth(el.clientWidth || 960);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const grid = useMemo(() => computeLauncherGrid(containerWidth), [containerWidth]);
  const pages = useMemo(
    () => buildLauncherPages(googleApps, customApps, grid.perPage),
    [googleApps, customApps, grid.perPage],
  );

  const clampedActive = Math.min(activePage, Math.max(0, pages.length - 1));

  // Pointer-events sensors: mouse drag activates after 8px; touch activates on 260ms long-press
  // so normal horizontal touch swipes scroll pages smoothly!
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 260, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const scrollToPage = useCallback(
    (index: number) => {
      const scroller = scrollerRef.current;
      if (!scroller) return;
      const target = Math.max(0, Math.min(index, pages.length - 1));
      scroller.scrollTo({
        left: target * scroller.clientWidth,
        behavior: 'smooth',
      });
      setActivePage(target);
      patchLocalStore({ lastLauncherPage: target });
    },
    [pages.length],
  );

  // Restore last active page after mount
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const target = Math.min(clampedActive, Math.max(0, pages.length - 1));
    scroller.scrollLeft = target * scroller.clientWidth;
    setScrollProgress(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grid.perPage]);

  const handleScroll = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller || scroller.clientWidth === 0) return;
    const progress = scroller.scrollLeft / scroller.clientWidth;
    setScrollProgress(progress);
    const nearest = Math.round(progress);
    if (nearest !== activePage && nearest >= 0 && nearest < pages.length) {
      setActivePage(nearest);
      patchLocalStore({ lastLauncherPage: nearest });
    }
  }, [activePage, pages.length]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      scrollToPage(clampedActive + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      scrollToPage(clampedActive - 1);
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const activeStr = String(active.id);
    const overStr = String(over.id);

    if (activeStr.startsWith('google:') && overStr.startsWith('google:')) {
      const fromId = activeStr.slice(7);
      const toId = overStr.slice(7);
      const ids = googleApps.map((a) => a.id);
      const oldIdx = ids.indexOf(fromId);
      const newIdx = ids.indexOf(toId);
      if (oldIdx !== -1 && newIdx !== -1) {
        await onReorderGoogleApps(arrayMove(ids, oldIdx, newIdx));
      }
    } else if (activeStr.startsWith('custom:') && overStr.startsWith('custom:')) {
      const fromId = activeStr.slice(7);
      const toId = overStr.slice(7);
      const ids = customApps.map((a) => a.id);
      const oldIdx = ids.indexOf(fromId);
      const newIdx = ids.indexOf(toId);
      if (oldIdx !== -1 && newIdx !== -1) {
        await onReorderCustomApps(arrayMove(ids, oldIdx, newIdx));
      }
    }
  };

  const currentLayerLabel =
    pages[clampedActive]?.layer === 'custom' ? 'Custom apps' : 'Google apps';

  const gridColsClass =
    grid.cols === 4
      ? 'grid-cols-4'
      : grid.cols === 6
        ? 'grid-cols-6'
        : grid.cols === 8
          ? 'grid-cols-8'
          : grid.cols === 9
            ? 'grid-cols-9'
            : 'grid-cols-10';

  return (
    <section
      ref={containerRef}
      aria-label="App launcher"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="group/launcher relative glass-surface rounded-2xl px-3 sm:px-5 pt-3 pb-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400"
    >
      <div className="flex items-center justify-between px-1.5 mb-1.5">
        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <h2 className="font-display text-sm font-semibold text-zinc-100">{currentLayerLabel}</h2>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            Page {clampedActive + 1} of {pages.length}
          </span>
        </div>
        <span className="hidden sm:inline text-[11px] text-zinc-500">
          Swipe or drag to reorder
        </span>
      </div>

      {/* Desktop hover left/right navigation arrows */}
      {clampedActive > 0 && (
        <button
          type="button"
          onClick={() => scrollToPage(clampedActive - 1)}
          aria-label="Previous launcher page"
          className="hidden md:flex absolute left-1.5 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-zinc-900/90 border border-white/15 text-zinc-200 hover:text-white hover:bg-zinc-800 items-center justify-center opacity-0 group-hover/launcher:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      )}
      {clampedActive < pages.length - 1 && (
        <button
          type="button"
          onClick={() => scrollToPage(clampedActive + 1)}
          aria-label="Next launcher page"
          className="hidden md:flex absolute right-1.5 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-zinc-900/90 border border-white/15 text-zinc-200 hover:text-white hover:bg-zinc-800 items-center justify-center opacity-0 group-hover/launcher:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      )}

      {loading ? (
        <div className={`grid ${gridColsClass} gap-1.5 sm:gap-2 px-1 py-1`}>
          {Array.from({ length: grid.perPage }).map((_, i) => (
            <div key={i} className="min-h-[84px] sm:min-h-[92px] flex flex-col items-center justify-center gap-2">
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-white/[0.06] animate-pulse" />
              <div className="w-12 h-2.5 rounded bg-white/[0.06] animate-pulse" />
            </div>
          ))}
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <div
            ref={scrollerRef}
            onScroll={handleScroll}
            className="flex overflow-x-auto snap-x snap-mandatory scrollbar-none scroll-smooth"
          >
            {pages.map((page) => (
              <div
                key={page.pageIndex}
                className="w-full shrink-0 snap-center px-1"
              >
                {page.layer === 'google' ? (
                  <SortableContext
                    items={page.googleItems.map((a) => `google:${a.id}`)}
                    strategy={rectSortingStrategy}
                  >
                    <div className={`grid ${gridColsClass} gap-1 sm:gap-1.5`}>
                      {page.googleItems.map((app) => (
                        <GoogleAppTile
                          key={app.id}
                          app={app}
                          openLinksInNewTab={openLinksInNewTab}
                          onPinToHome={onPinToHome}
                        />
                      ))}
                    </div>
                  </SortableContext>
                ) : (
                  <SortableContext
                    items={page.customItems.map((a) => `custom:${a.id}`)}
                    strategy={rectSortingStrategy}
                  >
                    <div className={`grid ${gridColsClass} gap-1 sm:gap-1.5`}>
                      {page.customItems.map((app) => (
                        <CustomAppTile
                          key={app.id}
                          app={app}
                          openLinksInNewTab={openLinksInNewTab}
                          onPinToHome={onPinToHome}
                          onEdit={(item) => {
                            setEditingApp(item);
                            setModalOpen(true);
                          }}
                          onDelete={(item) => {
                            onDeleteCustomApp(item.id);
                          }}
                        />
                      ))}
                      {page.showAddTile && (
                        <AddCustomAppTile
                          onClick={() => {
                            setEditingApp(null);
                            setModalOpen(true);
                          }}
                        />
                      )}
                    </div>
                  </SortableContext>
                )}
              </div>
            ))}
          </div>
        </DndContext>
      )}

      {/* High-contrast pagination dots (clearly visible on dark theme) */}
      <div
        role="tablist"
        aria-label="Launcher pages"
        className="flex items-center justify-center gap-2 pt-1.5"
      >
        {pages.map((page) => {
          const distance = Math.min(1, Math.abs(scrollProgress - page.pageIndex));
          const intensity = 1 - distance; // 1 when active, 0 when inactive
          const isActive = clampedActive === page.pageIndex;
          const widthPx = 8 + intensity * 14; // 8px inactive circle -> 22px active solid pill
          const opacity = 0.34 + intensity * 0.66; // clearly visible dim white -> solid white

          return (
            <button
              key={page.pageIndex}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-current={isActive ? 'page' : undefined}
              aria-label={`Page ${page.pageIndex + 1}: ${page.layer === 'google' ? 'Google apps' : 'Custom apps'}`}
              onClick={() => scrollToPage(page.pageIndex)}
              className="py-2 px-0.5 flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white rounded-full"
            >
              <span
                style={{
                  width: `${widthPx.toFixed(1)}px`,
                  backgroundColor: `rgba(255, 255, 255, ${opacity.toFixed(2)})`,
                  transform: `scale(${(0.95 + intensity * 0.1).toFixed(3)})`,
                }}
                className="block h-2 rounded-full transition-colors duration-150"
              />
            </button>
          );
        })}
      </div>

      <CustomAppModal
        open={modalOpen}
        editing={editingApp}
        onClose={() => {
          setModalOpen(false);
          setEditingApp(null);
        }}
        onSave={async (input) => {
          if (editingApp) {
            await onUpdateCustomApp(editingApp.id, input);
          } else {
            await onAddCustomApp(input);
          }
        }}
      />
    </section>
  );
};
