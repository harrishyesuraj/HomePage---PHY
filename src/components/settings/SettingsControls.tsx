import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface SettingsSectionProps {
  title?: string;
  description?: string;
  children: React.ReactNode;
}

export const SettingsSection: React.FC<SettingsSectionProps> = ({
  title,
  description,
  children,
}) => (
  <div className="space-y-2.5">
    {(title || description) && (
      <div className="px-0.5">
        {title && (
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
            {title}
          </h3>
        )}
        {description && <p className="text-xs text-zinc-500 mt-0.5">{description}</p>}
      </div>
    )}
    <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] divide-y divide-white/[0.06]">
      {children}
    </div>
  </div>
);

interface SettingsRowProps {
  id?: string;
  highlighted?: boolean;
  title: string;
  description?: string;
  vertical?: boolean;
  children: React.ReactNode;
}

export const SettingsRow: React.FC<SettingsRowProps> = ({
  id,
  highlighted,
  title,
  description,
  vertical = false,
  children,
}) => (
  <div
    id={id ? `setting-${id}` : undefined}
    className={`px-4 py-3.5 transition-colors duration-300 ${
      highlighted ? 'bg-white/[0.09] ring-1 ring-inset ring-white/25' : ''
    } ${
      vertical
        ? 'flex flex-col gap-3'
        : 'flex flex-col sm:flex-row sm:items-center justify-between gap-3'
    }`}
  >
    <div className="min-w-0 space-y-0.5">
      <div className="text-sm font-medium text-zinc-100">{title}</div>
      {description && <p className="text-xs text-zinc-400 leading-relaxed">{description}</p>}
    </div>
    <div className={vertical ? 'w-full' : 'shrink-0 flex items-center gap-2'}>{children}</div>
  </div>
);

interface SettingsToggleProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}

export const SettingsToggle: React.FC<SettingsToggleProps> = ({
  checked,
  onChange,
  label,
  disabled,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
      checked
        ? 'bg-[var(--bd-accent,#818cf8)] border-white/20'
        : 'bg-white/[0.09] border-white/[0.14]'
    }`}
  >
    <span
      className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform duration-150 ${
        checked ? 'translate-x-5.5' : 'translate-x-1'
      }`}
    />
  </button>
);

interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface SettingsSegmentedProps<T extends string> {
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (next: T) => void;
  ariaLabel: string;
}

export function SettingsSegmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: SettingsSegmentedProps<T>) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="inline-flex flex-wrap items-center gap-0.5 p-0.5 rounded-lg bg-black/30 border border-white/[0.09]"
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap min-h-[32px] ${
              active
                ? 'bg-white/[0.16] text-white shadow-sm'
                : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

interface SettingsSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (next: number) => void;
}

export const SettingsSlider: React.FC<SettingsSliderProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
}) => (
  <div className="space-y-1.5 w-full">
    <div className="flex items-center justify-between text-xs">
      <span className="text-zinc-300">{label}</span>
      <span className="text-zinc-400 tabular-nums font-medium">
        {value}
        {unit}
      </span>
    </div>
    <input
      type="range"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-[var(--bd-accent,#818cf8)] cursor-pointer h-1.5 bg-white/15 rounded-lg"
    />
  </div>
);

interface SettingsDangerZoneProps {
  title?: string;
  children: React.ReactNode;
}

export const SettingsDangerZone: React.FC<SettingsDangerZoneProps> = ({
  title = 'Danger zone',
  children,
}) => (
  <div className="space-y-2.5 pt-2">
    <div className="flex items-center gap-1.5 px-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-rose-300/90">
      <AlertTriangle className="w-3.5 h-3.5" />
      <span>{title}</span>
    </div>
    <div className="rounded-xl bg-rose-500/[0.06] border border-rose-500/25 divide-y divide-rose-500/15">
      {children}
    </div>
  </div>
);
