import React from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import type {
  AppearanceSettings,
  ClockFormat,
  ContentWidthMode,
  GreetingLanguage,
  GreetingStyle,
  SectionId,
  TextScale,
  UiDensity,
  UserProfile,
} from '../../types';
import type { UserPreferencesPatch } from '../../lib/firestoreWrites';
import {
  SettingsRow,
  SettingsSection,
  SettingsSegmented,
  SettingsToggle,
} from './SettingsControls';

const SECTION_META: Record<SectionId, { title: string; description: string }> = {
  apps: {
    title: 'Google apps & custom apps',
    description: 'Swipeable launcher grid with all 25 locked Google apps and your custom apps.',
  },
  bookmarks: {
    title: 'Synced bookmarks',
    description: 'One-way read-only Chrome copy and local bookmarks (starts collapsed by default).',
  },
  aiAgents: {
    title: 'AI agents',
    description: 'Quick-launch prompt bar and agent tiles with official icons.',
  },
};

const DEFAULT_ORDER: SectionId[] = ['apps', 'bookmarks', 'aiAgents'];

interface PanelBaseProps {
  profile: UserProfile;
  highlightedId: string | null;
  onPatch: (patch: UserPreferencesPatch) => void;
}

export const GeneralPanel: React.FC<PanelBaseProps> = ({
  profile,
  highlightedId,
  onPatch,
}) => (
  <div className="space-y-6">
    <SettingsSection title="Navigation & behavior">
      <SettingsRow
        id="general.openLinksInNewTab"
        highlighted={highlightedId === 'general.openLinksInNewTab'}
        title="Open links in a new tab"
        description="Off keeps apps, pinned shortcuts, and bookmarks opening cleanly in the same tab."
      >
        <SettingsToggle
          label="Open links in a new tab"
          checked={profile.openLinksInNewTab}
          onChange={(v) => onPatch({ openLinksInNewTab: v })}
        />
      </SettingsRow>

      <SettingsRow
        id="general.reducedMotion"
        highlighted={highlightedId === 'general.reducedMotion'}
        title="Reduce motion"
        description="Turns off wallpaper parallax drift and trims scroll and panel transitions."
      >
        <SettingsToggle
          label="Reduce motion"
          checked={profile.reducedMotion ?? false}
          onChange={(v) => onPatch({ reducedMotion: v })}
        />
      </SettingsRow>
    </SettingsSection>

    <SettingsSection title="Optional widgets">
      <SettingsRow
        id="general.showNotes"
        highlighted={highlightedId === 'general.showNotes'}
        title="Show quick notes widget"
        description="Displays a synced scratchpad notes panel below your dashboard sections."
      >
        <SettingsToggle
          label="Show quick notes widget"
          checked={profile.showNotes}
          onChange={(v) => onPatch({ showNotes: v })}
        />
      </SettingsRow>
    </SettingsSection>
  </div>
);

interface LayoutPanelProps extends PanelBaseProps {
  appearance: AppearanceSettings;
  onUpdateAppearance: (next: AppearanceSettings, immediate?: boolean) => void;
}

export const LayoutPanel: React.FC<LayoutPanelProps> = ({
  profile,
  appearance,
  highlightedId,
  onPatch,
  onUpdateAppearance,
}) => {
  const order: SectionId[] =
    profile.sectionOrder && profile.sectionOrder.length === 3
      ? profile.sectionOrder
      : DEFAULT_ORDER;

  const moveSection = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= order.length) return;
    const next = [...order];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    onPatch({ sectionOrder: next });
  };

  const toggleSection = (id: SectionId, visible: boolean) => {
    onUpdateAppearance(
      {
        ...appearance,
        sectionVisibility: {
          ...appearance.sectionVisibility,
          [id]: visible,
        },
      },
      true,
    );
  };

  return (
    <div className="space-y-6">
      <SettingsSection
        title="Below-the-fold sections"
        description="Choose which sections appear when you scroll below the hero and set their order."
      >
        {order.map((id, idx) => {
          const meta = SECTION_META[id];
          const visible = appearance.sectionVisibility[id];
          return (
            <SettingsRow
              key={id}
              id={idx === 0 ? 'layout.sections' : undefined}
              highlighted={highlightedId === 'layout.sections' && idx === 0}
              title={meta.title}
              description={meta.description}
            >
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveSection(idx, -1)}
                  aria-label={`Move ${meta.title} up`}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === order.length - 1}
                  onClick={() => moveSection(idx, 1)}
                  aria-label={`Move ${meta.title} down`}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <div className="pl-1">
                  <SettingsToggle
                    label={`Show ${meta.title}`}
                    checked={visible}
                    onChange={(v) => toggleSection(id, v)}
                  />
                </div>
              </div>
            </SettingsRow>
          );
        })}
      </SettingsSection>

      <SettingsSection title="Page geometry & scale">
        <SettingsRow
          id="layout.contentWidth"
          highlighted={highlightedId === 'layout.contentWidth'}
          title="Content width"
          description="Maximum horizontal width for sections on wide desktop monitors."
        >
          <SettingsSegmented<ContentWidthMode>
            ariaLabel="Content width"
            value={profile.contentWidth ?? 'wide'}
            options={[
              { value: 'normal', label: 'Normal' },
              { value: 'wide', label: 'Wide' },
              { value: 'full', label: 'Full' },
            ]}
            onChange={(v) => onPatch({ contentWidth: v })}
          />
        </SettingsRow>

        <SettingsRow
          id="layout.uiDensity"
          highlighted={highlightedId === 'layout.uiDensity'}
          title="Interface density"
          description="Adjust padding and vertical spacing across panels."
        >
          <SettingsSegmented<UiDensity>
            ariaLabel="Interface density"
            value={profile.uiDensity ?? 'comfortable'}
            options={[
              { value: 'comfortable', label: 'Comfortable' },
              { value: 'compact', label: 'Compact' },
            ]}
            onChange={(v) => onPatch({ uiDensity: v })}
          />
        </SettingsRow>

        <SettingsRow
          id="layout.textScale"
          highlighted={highlightedId === 'layout.textScale'}
          title="Text size"
          description="Adjust base text scale for comfortable reading."
        >
          <SettingsSegmented<TextScale>
            ariaLabel="Text size"
            value={profile.textScale ?? 'md'}
            options={[
              { value: 'sm', label: 'Small' },
              { value: 'md', label: 'Default' },
              { value: 'lg', label: 'Large' },
            ]}
            onChange={(v) => onPatch({ textScale: v })}
          />
        </SettingsRow>
      </SettingsSection>
    </div>
  );
};

export const GreetingPanel: React.FC<PanelBaseProps> = ({
  profile,
  highlightedId,
  onPatch,
}) => (
  <div className="space-y-6">
    <SettingsSection title="Hero greeting">
      <SettingsRow
        id="greeting.showGreeting"
        highlighted={highlightedId === 'greeting.showGreeting'}
        title="Show greeting"
        description="Display the time-of-day greeting centered above your search bar."
      >
        <SettingsToggle
          label="Show greeting"
          checked={profile.showGreeting}
          onChange={(v) => onPatch({ showGreeting: v })}
        />
      </SettingsRow>

      <SettingsRow
        id="greeting.style"
        highlighted={highlightedId === 'greeting.style'}
        title="Greeting size"
        description="Large hero headline or compact subtle header."
      >
        <SettingsSegmented<GreetingStyle>
          ariaLabel="Greeting size"
          value={profile.greetingStyle}
          options={[
            { value: 'hero', label: 'Hero' },
            { value: 'small', label: 'Compact' },
          ]}
          onChange={(v) => onPatch({ greetingStyle: v })}
        />
      </SettingsRow>

      <SettingsRow
        id="greeting.nameOverride"
        highlighted={highlightedId === 'greeting.nameOverride'}
        title="Custom display name"
        description="Leave blank to use your Google account's first name."
      >
        <input
          type="text"
          maxLength={40}
          value={profile.greetingNameOverride}
          onChange={(e) => onPatch({ greetingNameOverride: e.target.value })}
          placeholder="Auto (from Google)"
          className="w-full sm:w-52 rounded-lg bg-black/30 border border-white/[0.12] focus:border-white/30 focus:outline-none px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500"
        />
      </SettingsRow>

      <SettingsRow
        id="greeting.language"
        highlighted={highlightedId === 'greeting.language'}
        title="Greeting language"
        description="Choose between English and Tamil greetings."
      >
        <SettingsSegmented<GreetingLanguage>
          ariaLabel="Greeting language"
          value={profile.greetingLanguage}
          options={[
            { value: 'en', label: 'English' },
            { value: 'ta', label: 'தமிழ் (Tamil)' },
          ]}
          onChange={(v) => onPatch({ greetingLanguage: v })}
        />
      </SettingsRow>
    </SettingsSection>

    <SettingsSection title="Top bar clock">
      <SettingsRow
        id="greeting.clock"
        highlighted={highlightedId === 'greeting.clock'}
        title="Show clock"
        description="Displays the live clock in the top-left corner of the top bar."
      >
        <SettingsToggle
          label="Show clock"
          checked={profile.showClock}
          onChange={(v) => onPatch({ showClock: v })}
        />
      </SettingsRow>

      <SettingsRow
        title="Time format"
        description="Choose 12-hour (AM/PM) or 24-hour notation."
      >
        <SettingsSegmented<ClockFormat>
          ariaLabel="Time format"
          value={profile.clockFormat}
          options={[
            { value: '12h', label: '12-hour' },
            { value: '24h', label: '24-hour' },
          ]}
          onChange={(v) => onPatch({ clockFormat: v })}
        />
      </SettingsRow>

      <SettingsRow
        title="Show seconds"
        description="Updates the clock every second instead of once per minute."
      >
        <SettingsToggle
          label="Show seconds"
          checked={profile.showClockSeconds}
          onChange={(v) => onPatch({ showClockSeconds: v })}
        />
      </SettingsRow>
    </SettingsSection>
  </div>
);
