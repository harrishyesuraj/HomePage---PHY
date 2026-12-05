import React from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { CustomAppItem, GoogleAppDef } from '../types';
import { SiteFavicon } from './SiteFavicon';

interface GoogleTileProps {
  app: GoogleAppDef;
}

/**
 * Locked Google app tile: official local icon, drag-reorderable, no delete/rename/hide controls.
 */
export const GoogleAppTile: React.FC<GoogleTileProps> = ({ app }) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: `google:${app.id}` });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group relative flex flex-col items-center ${isDragging ? 'z-30 opacity-60 scale-105' : ''}`}
      {...attributes}
      {...listeners}
    >
      <a
        href={app.url}
        target="_blank"
        rel="noopener noreferrer"
        draggable={false}
        onClick={(e) => {
          if (isDragging) e.preventDefault();
        }}
        className="w-full min-h-[84px] sm:min-h-[92px] flex flex-col items-center justify-center gap-2 rounded-2xl p-2 hover:bg-white/[0.06] active:scale-[0.97] transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-100 select-none"
      >
        <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-white/[0.06] border border-white/[0.08] flex items-center justify-center p-2 group-hover:border-white/[0.16] transition-colors">
          <img
            src={app.iconSrc}
            alt={app.title}
            draggable={false}
            className="w-7 h-7 sm:w-8 sm:h-8 object-contain pointer-events-none"
          />
        </div>
        <span className="text-xs text-zinc-200 font-medium truncate max-w-full px-1 leading-tight">
          {app.title}
        </span>
      </a>
    </div>
  );
};

interface CustomTileProps {
  app: CustomAppItem;
  onEdit: (app: CustomAppItem) => void;
  onDelete: (app: CustomAppItem) => void;
}

export const CustomAppTile: React.FC<CustomTileProps> = ({ app, onEdit, onDelete }) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: `custom:${app.id}` });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group relative flex flex-col items-center ${isDragging ? 'z-30 opacity-60 scale-105' : ''}`}
    >
      <div className="w-full" {...attributes} {...listeners}>
        <a
          href={app.url}
          target="_blank"
          rel="noopener noreferrer"
          draggable={false}
          onClick={(e) => {
            if (isDragging) e.preventDefault();
          }}
          className="w-full min-h-[84px] sm:min-h-[92px] flex flex-col items-center justify-center gap-2 rounded-2xl p-2 hover:bg-white/[0.06] active:scale-[0.97] transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-100 select-none"
        >
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-white/[0.06] border border-white/[0.08] flex items-center justify-center p-2 group-hover:border-white/[0.16] transition-colors">
            <SiteFavicon
              title={app.title}
              url={app.url}
              iconUrl={app.iconUrl}
              sizeClass="w-7 h-7 sm:w-8 sm:h-8"
              textClass="text-sm"
              roundedClass="rounded-lg"
            />
          </div>
          <span className="text-xs text-zinc-200 font-medium truncate max-w-full px-1 leading-tight">
            {app.title}
          </span>
        </a>
      </div>

      <div className="absolute top-1 right-1 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEdit(app);
          }}
          aria-label={`Edit ${app.title}`}
          className="w-6 h-6 rounded-lg bg-zinc-900/90 border border-white/15 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
        >
          <Pencil className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete(app);
          }}
          aria-label={`Remove ${app.title}`}
          className="w-6 h-6 rounded-lg bg-zinc-900/90 border border-white/15 text-zinc-300 hover:text-rose-300 flex items-center justify-center cursor-pointer"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
};

export const AddCustomAppTile: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <div className="flex flex-col items-center">
    <button
      type="button"
      onClick={onClick}
      aria-label="Add custom app"
      className="w-full min-h-[84px] sm:min-h-[92px] flex flex-col items-center justify-center gap-2 rounded-2xl p-2 hover:bg-white/[0.06] active:scale-[0.97] transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-100"
    >
      <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl border border-dashed border-white/25 hover:border-white/45 flex items-center justify-center text-zinc-300 transition-colors">
        <Plus className="w-5 h-5" />
      </div>
      <span className="text-xs text-zinc-400 font-medium leading-tight">Add app</span>
    </button>
  </div>
);
