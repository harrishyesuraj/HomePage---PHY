import React, { useEffect, useMemo } from 'react';
import type { GreetingLanguage, GreetingStyle } from '../types';
import {
  decidePageLoadGreeting,
  extractFirstName,
  formatGreetingHeadline,
  getGreetingSubline,
  getStableSessionSublineIndex,
  getTimeGreeting,
  persistPageLoadGreeting,
} from '../utils/greeting';

interface HeroGreetingProps {
  displayName?: string | null;
  email?: string | null;
  nameOverride?: string;
  language: GreetingLanguage;
  styleVariant: GreetingStyle;
  isLoadingIdentity: boolean;
  isDarkText: boolean;
}

export const HeroGreeting: React.FC<HeroGreetingProps> = ({
  displayName,
  email,
  nameOverride,
  language,
  styleVariant,
  isLoadingIdentity,
  isDarkText,
}) => {
  // Decided once per page load (module-level singleton; never flips on re-render, refocus, or minute tick)
  const decision = useMemo(() => decidePageLoadGreeting(), []);
  const sublineIdx = useMemo(() => getStableSessionSublineIndex(), []);

  // Persist the period key & shuffle bag state after the decision, never during rendering
  useEffect(() => {
    persistPageLoadGreeting();
  }, []);

  const firstName = extractFirstName(displayName, email, nameOverride);
  const isTamil = language === 'ta';
  const isCreative = !isTamil && decision.kind === 'creative';

  const headline = isTamil
    ? `${getTimeGreeting(decision.hour, 'ta')}, ${firstName}`
    : formatGreetingHeadline(decision.template, firstName);

  const subline = getGreetingSubline(sublineIdx, language);

  const shadowClass = isDarkText ? 'hero-text-shadow-light' : 'hero-text-shadow';
  const headlineSize =
    styleVariant === 'small'
      ? 'text-2xl sm:text-3xl md:text-4xl min-h-[2.25rem] sm:min-h-[2.75rem]'
      : 'text-3xl sm:text-5xl md:text-[3.5rem] leading-[1.12] min-h-[2.75rem] sm:min-h-[3.75rem] md:min-h-[4.1rem]';

  return (
    <div className="text-center select-none px-2 max-w-3xl mx-auto">
      <h1
        className={`font-display font-semibold tracking-tight text-balance ${headlineSize} ${shadowClass}`}
        style={{ color: 'var(--hero-text, #f8fafc)' }}
      >
        {isLoadingIdentity ? (
          <span
            aria-label="Loading greeting"
            className="inline-block w-64 sm:w-96 h-[0.85em] rounded-2xl bg-white/15 animate-pulse align-middle"
          />
        ) : (
          headline
        )}
      </h1>
      <p
        aria-hidden={isCreative || undefined}
        className={`mt-2 sm:mt-2.5 text-sm sm:text-base md:text-lg font-normal min-h-[1.5rem] ${shadowClass}`}
        style={{ color: 'var(--hero-subtext, rgba(244,244,245,0.84))' }}
      >
        {isCreative ? '' : subline}
      </p>
    </div>
  );
};
