import React from 'react';
import type { WallpaperPreset } from '../types';

interface WallpaperTuningBarProps {
  preset: WallpaperPreset;
  glassOpacity: number;
  onChangePreset: (preset: WallpaperPreset) => void;
  onChangeGlassOpacity: (value: number) => void;
}

const PRESETS: Array<{ id: WallpaperPreset; label: string; preview: string }> = [
  { id: 'midnight', label: 'Midnight', preview: 'linear-gradient(135deg, #1b2244, #06080d)' },
  { id: 'aurora', label: 'Aurora', preview: 'linear-gradient(135deg, #0d3a36, #1f2251)' },
  { id: 'ocean', label: 'Ocean', preview: 'linear-gradient(135deg, #0a3156, #040914)' },
  { id: 'ember', label: 'Ember', preview: 'linear-gradient(135deg, #431823, #0b0708)' },
  { id: 'graphite', label: 'Graphite', preview: 'linear-gradient(135deg, #272930, #090a0d)' },
];

export const WallpaperTuningBar: React.FC<WallpaperTuningBarProps> = ({
  preset,
  glassOpacity,
  onChangePreset,
  onChangeGlassOpacity,
}) => {
  return (
    <section
      aria-label="Wallpaper and glass tuning"
      className="glass-surface rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-zinc-300 mr-1">Backdrop</span>
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onChangePreset(p.id)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer ${
              preset === p.id
                ? 'border-white/35 bg-white/[0.12] text-white'
                : 'border-white/[0.08] bg-white/[0.03] text-zinc-300 hover:bg-white/[0.08]'
            }`}
          >
            <span
              className="w-3 h-3 rounded-full border border-white/20"
              style={{ background: p.preview }}
            />
            {p.label}
          </button>
        ))}
      </div>

      <label className="flex items-center gap-2.5 text-xs text-zinc-300">
        <span>Glass opacity</span>
        <input
          type="range"
          min={45}
          max={92}
          step={1}
          value={glassOpacity}
          onChange={(e) => onChangeGlassOpacity(Number(e.target.value))}
          className="w-28 accent-indigo-500 cursor-pointer"
        />
        <span className="tabular-nums text-zinc-400 w-8 text-right">{glassOpacity}%</span>
      </label>
    </section>
  );
};
