export type DayPeriod = 'morning' | 'afternoon' | 'evening' | 'night' | 'midnight';

export type CreativeGreetingScope = 'any' | DayPeriod;

export interface CreativeGreetingEntry {
  readonly scope: CreativeGreetingScope;
  readonly template: string;
}

/**
 * Pool of 30 creative English greetings shown on subsequent opens within the
 * same part of the day. Use `{name}` for the user's first name.
 * Edit or append entries here to customize the pool.
 */
export const CREATIVE_GREETINGS: readonly CreativeGreetingEntry[] = [
  // any (1-22)
  { scope: 'any', template: "Hey {name}, what's on your mind today?" },
  { scope: 'any', template: 'Welcome back, {name}. Where to next?' },
  { scope: 'any', template: 'Ready when you are, {name}.' },
  { scope: 'any', template: "{name}, let's make something great today." },
  { scope: 'any', template: 'What are we exploring today, {name}?' },
  { scope: 'any', template: 'Good to see you again, {name}.' },
  { scope: 'any', template: 'Hi {name}, what can I help you find?' },
  { scope: 'any', template: "Back at it, {name}? Let's go." },
  { scope: 'any', template: '{name}, your next idea starts here.' },
  { scope: 'any', template: "What's the plan, {name}?" },
  { scope: 'any', template: 'Hello again, {name}. Curious about anything?' },
  { scope: 'any', template: "Let's get started, {name}." },
  { scope: 'any', template: 'Hey {name}, what are we building today?' },
  { scope: 'any', template: 'Nice to have you back, {name}.' },
  { scope: 'any', template: "So, {name}, what's first on the list?" },
  { scope: 'any', template: 'Your home base is ready, {name}.' },
  { scope: 'any', template: "What's new with you, {name}?" },
  { scope: 'any', template: '{name}, the web is waiting.' },
  { scope: 'any', template: 'Time to explore, {name}.' },
  { scope: 'any', template: 'Hey {name}, anything you want to look up?' },
  { scope: 'any', template: "Let's pick up where you left off, {name}." },
  { scope: 'any', template: 'Another great day to learn something, {name}.' },
  // morning only (23-24)
  { scope: 'morning', template: 'Rise and shine, {name}. Big day ahead?' },
  { scope: 'morning', template: "Fresh start, {name}. What's today's goal?" },
  // afternoon only (25)
  { scope: 'afternoon', template: "Hope your afternoon's going well, {name}. What's next?" },
  // evening only (26)
  { scope: 'evening', template: 'Evening, {name}. What are we wrapping up?' },
  // night only (27-28)
  { scope: 'night', template: "Still up, {name}? Let's make it count." },
  { scope: 'night', template: 'Quiet night, {name}. Perfect for focus.' },
  // midnight only (29-30)
  { scope: 'midnight', template: 'Burning the midnight oil, {name}?' },
  { scope: 'midnight', template: 'Late-night ideas hit different, {name}.' },
];
