import React from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Pencil, Pin, Plus, Trash2 } from 'lucide-react';
import type { CustomAppItem, GoogleAppDef } from '../types';
import { getExternalLinkAttrs } from '../utils/linkAttrs';
import { SiteFavicon } from './SiteFavicon';

interface PinPayload {
  title: string;
  url: string;
  iconUrl?: string;
}

interface GoogleTileProps {
  app: GoogleAppDef;
  openLinksInNewTab: boolean;
  onPinToHome?: (item: PinPayload) => void;
}

/**
 * Locked Google app tile: official local icon, drag-reorderable, no delete/rename/hide controls.
 */
export const GoogleAppTile: React.FC<GoogleTileProps> = ({
  app,
  openLinksInNewTab,
  onPinToHome,
}) => {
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

  const linkAttrs = getExternalLinkAttrs(openLinksInNewTab);

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group relative flex flex-col items-center ${isDragging ? 'z-30 opacity-60 scale-105' : ''}`}
    >
      <div className="w-full" {...attributes} {...listeners}>
        <a
          href={app.url}
          {...linkAttrs}
          draggable={false}
          onClick={(e) => {
            if (isDragging) e.preventDefault();
          }}
          className="w-full min-h-[72px] sm:min-h-[78px] flex flex-col items-center justify-center gap-1.5 rounded-2xl px-1.5 py-2 hover:bg-white/[0.06] active:scale-[0.97] transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-100 select-none"
        >
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white/[0.05] flex items-center justify-center p-1.5 group-hover:bg-white/[0.09] transition-colors">
            <img
              src={app.iconSrc}
              alt={app.title}
              draggable={false}
              className="w-7 h-7 object-contain pointer-events-none"
            />
          </div>
          <span className="text-[11.5px] text-zinc-200 font-medium truncate max-w-full px-0.5 leading-tight">
            {app.title}
          </span>
        </a>
      </div>

      {onPinToHome && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPinToHome({ title: app.title, url: app.url, iconUrl: app.iconSrc });
          }}
          title="Pin to home"
          aria-label={`Pin ${app.title} to home`}
          className="absolute top-0.5 right-0.5 w-5 h-5 rounded-md bg-zinc-900/95 border border-white/15 text-zinc-300 hover:text-white flex items-center justify-center opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity cursor-pointer"
        >
          <Pin className="w-2.5 h-2.5" />
        </button>
      )}
    </div>
  );
};

interface CustomTileProps {
  app: CustomAppItem;
  openLinksInNewTab: boolean;
  onEdit: (app: CustomAppItem) => void;
  onDelete: (app: CustomAppItem) => void;
  onPinToHome?: (item: PinPayload) => void;
}

export const CustomAppTile: React.FC<CustomTileProps> = ({
  app,
  openLinksInNewTab,
  onEdit,
  onDelete,
  onPinToHome,
}) => {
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

  const linkAttrs = getExternalLinkAttrs(openLinksInNewTab);

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group relative flex flex-col items-center ${isDragging ? 'z-30 opacity-60 scale-105' : ''}`}
    >
      <div className="w-full" {...attributes} {...listeners}>
        <a
          href={app.url}
          {...linkAttrs}
          draggable={false}
          onClick={(e) => {
            if (isDragging) e.preventDefault();
          }}
          className="w-full min-h-[72px] sm:min-h-[78px] flex flex-col items-center justify-center gap-1.5 rounded-2xl px-1.5 py-2 hover:bg-white/[0.06] active:scale-[0.97] transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-100 select-none"
        >
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white/[0.05] flex items-center justify-center p-1.5 group-hover:bg-white/[0.09] transition-colors">
            <SiteFavicon
              title={app.title}
              url={app.url}
              iconUrl={app.iconUrl}
              sizeClass="w-7 h-7"
              textClass="text-sm"
              roundedClass="rounded-lg"
            />
          </div>
          <span className="text-[11.5px] text-zinc-200 font-medium truncate max-w-full px-0.5 leading-tight">
            {app.title}
          </span>
        </a>
      </div>

      <div className="absolute top-0.5 right-0.5 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
        {onPinToHome && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPinToHome({ title: app.title, url: app.url, iconUrl: app.iconUrl });
            }}
            title="Pin to home"
            aria-label={`Pin ${app.title} to home`}
            className="w-5 h-5 rounded-md bg-zinc-900/95 border border-white/15 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <Pin className="w-2.5 h-2.5" />
          </button>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEdit(app);
          }}
          aria-label={`Edit ${app.title}`}
          className="w-5 h-5 rounded-md bg-zinc-900/95 border border-white/15 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
        >
          <Pencil className="w-2.5 h-2.5" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete(app);
          }}
          aria-label={`Remove ${app.title}`}
          className="w-5 h-5 rounded-md bg-zinc-900/95 border border-white/15 text-zinc-300 hover:text-rose-300 flex items-center justify-center cursor-pointer"
        >
          <Trash2 className="w-2.5 h-2.5" />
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
      className="w-full min-h-[72px] sm:min-h-[78px] flex flex-col items-center justify-center gap-1.5 rounded-2xl px-1.5 py-2 hover:bg-white/[0.06] active:scale-[0.97] transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-100"
    >
      <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl border border-dashed border-white/25 hover:border-white/45 flex items-center justify-center text-zinc-300 transition-colors">
        <Plus className="w-4 h-4" />
      </div>
      <span className="text-[11.5px] text-zinc-400 font-medium leading-tight">Add app</span>
    </button>
  </div>
);
