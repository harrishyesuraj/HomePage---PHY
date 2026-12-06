import React, { useEffect, useMemo, useState } from 'react';
import type { GreetingLanguage, GreetingStyle } from '../types';
import {
  extractFirstName,
  getGreetingSubline,
  getStableSessionSublineIndex,
  getTimeGreeting,
  msUntilNextMinute,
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
  const [hour, setHour] = useState<number>(() => new Date().getHours());
  // Chosen once per browser session / page load (never flickers on re-render)
  const sublineIdx = useMemo(() => getStableSessionSublineIndex(), []);

  // Update precisely at the minute boundary and whenever the tab regains focus
  useEffect(() => {
    let timerId = 0;

    const scheduleNext = () => {
      const now = new Date();
      setHour(now.getHours());
      timerId = window.setTimeout(scheduleNext, msUntilNextMinute(now));
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        window.clearTimeout(timerId);
        scheduleNext();
      }
    };

    timerId = window.setTimeout(scheduleNext, msUntilNextMinute(new Date()));
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onVisibility);
    return () => {
      window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onVisibility);
    };
  }, []);

  const greetingPhrase = getTimeGreeting(hour, language);
  const firstName = extractFirstName(displayName, email, nameOverride);
  const subline = getGreetingSubline(sublineIdx, language);

  const shadowClass = isDarkText ? 'hero-text-shadow-light' : 'hero-text-shadow';
  const headlineSize =
    styleVariant === 'small'
      ? 'text-2xl sm:text-3xl md:text-4xl min-h-[2.25rem] sm:min-h-[2.75rem]'
      : 'text-3xl sm:text-5xl md:text-[3.5rem] leading-[1.12] min-h-[2.75rem] sm:min-h-[3.75rem] md:min-h-[4.1rem]';

  return (
    <div className="text-center select-none px-2 max-w-3xl mx-auto">
      <h1
        className={`font-display font-semibold tracking-tight ${headlineSize} ${shadowClass}`}
        style={{ color: 'var(--hero-text, #f8fafc)' }}
      >
        {isLoadingIdentity ? (
          <span
            aria-label="Loading greeting"
            className="inline-block w-64 sm:w-96 h-[0.85em] rounded-2xl bg-white/15 animate-pulse align-middle"
          />
        ) : (
          <>
            {greetingPhrase}, {firstName}
          </>
        )}
      </h1>
      <p
        className={`mt-2 sm:mt-2.5 text-sm sm:text-base md:text-lg font-normal min-h-[1.5rem] ${shadowClass}`}
        style={{ color: 'var(--hero-subtext, rgba(244,244,245,0.84))' }}
      >
        {subline}
      </p>
    </div>
  );
};
