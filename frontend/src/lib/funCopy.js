// Playful copy used across ClashCode. Keep it short, friendly and clear.

/** Random pick — only call from event handlers / effects (not during render). */
export function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

/** Stable pick based on a seed string — safe to use during render. */
export function pickStable(list, seed = '') {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return list[Math.abs(h) % list.length];
}

export const fill = (text, vars = {}) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');

export const GREETINGS = [
  'Ready to clash, {name}?',
  '{name} has entered the arena!',
  "Let's cook, {name}.",
  'Back for more, {name}?',
  'Keyboard warmed up, {name}?',
];

export const LOADING_LINES = [
  'Warming up the hamsters…',
  'Summoning test cases…',
  'Compiling good vibes…',
  'Polishing the pixels…',
  'Feeding the judge some coffee…',
];

export const JUDGING_LINES = [
  'The judge is squinting at your code…',
  'Running it through the gauntlet…',
  'Crossing fingers and semicolons…',
  'Asking the test cases nicely…',
];

/** Toast content for each verdict. */
export const VERDICT_TOASTS = {
  ACCEPTED: {
    sticker: 'party',
    tone: 'mint',
    titles: ['GG! All tests passed', 'Flawless victory!', 'Chef’s kiss.', 'You absolute legend!'],
    messages: ['Points are on the board. Keep the streak alive!', 'Clean. Fast. Correct. Next one?', 'Your friends are sweating now.'],
  },
  WRONG_ANSWER: {
    sticker: 'bug',
    tone: 'pink',
    titles: ['Oof, so close!', 'Plot twist: a bug', 'The tests said “nope”'],
    messages: ['Check the failing case and try again.', 'An edge case is hiding somewhere.', 'Look at your output vs the expected one.'],
  },
  TIME_LIMIT_EXCEEDED: {
    sticker: 'clock',
    tone: 'tangerine',
    titles: ['Too slow, speedrunner!', 'Your code took the scenic route'],
    messages: ['Try a faster algorithm — think O(n log n) or better.', 'Loops inside loops? Time to optimise.'],
  },
  MEMORY_LIMIT_EXCEEDED: {
    sticker: 'brain',
    tone: 'tangerine',
    titles: ['Memory overflow, big brain!', 'That’s a lot of RAM'],
    messages: ['Try storing less at once.', 'Do you really need that giant array?'],
  },
  RUNTIME_ERROR: {
    sticker: 'oof',
    tone: 'pink',
    titles: ['Kaboom! Runtime error', 'Your code tripped over something'],
    messages: ['Check for nulls, empty inputs and index bounds.', 'Something blew up while running.'],
  },
  COMPILE_ERROR: {
    sticker: 'brain',
    tone: 'sun',
    titles: ['The compiler is confused', 'Syntax gremlins detected'],
    messages: ['Peek at the compiler output in the console.', 'A missing bracket, maybe?'],
  },
  INTERNAL_ERROR: {
    sticker: 'ghost',
    tone: 'sky',
    titles: ['Our judge tripped', 'Something spooky happened'],
    messages: ['Not your fault! Try running again in a moment.'],
  },
};

export function verdictToast(verdict, mode = 'SUBMIT', passedCount, totalCount) {
  const cfg = VERDICT_TOASTS[verdict] || VERDICT_TOASTS.INTERNAL_ERROR;
  let title = pick(cfg.titles);
  let message = pick(cfg.messages);
  if (mode === 'RUN' && verdict === 'ACCEPTED') {
    title = pick(['Samples passed!', 'Looking good!', 'Green across the board']);
    message = 'Sample cases pass. Hit Submit to face the hidden tests.';
  }
  if (typeof passedCount === 'number' && typeof totalCount === 'number' && totalCount > 0 && verdict !== 'ACCEPTED') {
    message = `${passedCount}/${totalCount} sample cases passed. ${message}`;
  }
  return { sticker: cfg.sticker, tone: cfg.tone, title, message, celebrate: verdict === 'ACCEPTED' && mode === 'SUBMIT' };
}

export const EMPTY_ROOMS = [
  { title: 'Suspiciously quiet in here…', text: 'No open lobbies right now. Start one and drag your friends in!' },
  { title: 'Crickets. Literal crickets.', text: 'Be the hero this arena needs — host the first room.' },
];

// ---------------------------------------------------------------------------
// Runtime / memory flavour text (based on measured percentiles)
// ---------------------------------------------------------------------------

export function formatRuntime(ms) {
  if (ms == null) return '–';
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function formatMemory(kb) {
  if (kb == null || kb <= 0) return '–';
  if (kb < 1024) return `${kb} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

/** Fun label for "faster than X%". */
export function speedLabel(pct) {
  if (pct == null) return null;
  if (pct >= 90) return { text: 'Speed of light', sticker: 'bolt' };
  if (pct >= 70) return { text: 'Caffeinated cheetah', sticker: 'fire' };
  if (pct >= 40) return { text: 'Turtle with a jetpack', sticker: 'rocket' };
  if (pct >= 15) return { text: 'Took the scenic route', sticker: 'coffee' };
  return { text: 'Dial-up modem energy', sticker: 'clock' };
}

/** Fun label for "less memory than X%". */
export function memoryLabel(pct) {
  if (pct == null) return null;
  if (pct >= 90) return { text: 'Memory monk', sticker: 'brain' };
  if (pct >= 70) return { text: 'Light packer', sticker: 'star' };
  if (pct >= 40) return { text: 'Average backpack', sticker: 'heart' };
  if (pct >= 15) return { text: 'Tab hoarder', sticker: 'ghost' };
  return { text: 'RAM-eating dragon', sticker: 'oof' };
}

/** Rotating lines while the judge works, keyed by elapsed seconds. */
export const WAIT_LINES = [
  'Booting a tiny sandbox just for you…',
  'Compiling your masterpiece…',
  'Feeding test cases to your code…',
  'Counting milliseconds with a stopwatch…',
  'Weighing your memory on a tiny scale…',
  'The judge is squinting at your output…',
  'Almost there — polishing the verdict…',
];

/** Sticker + title for each end-of-contest award key. */
export const AWARD_STYLE = {
  FIRST_BLOOD: { sticker: 'fire', tone: 'bg-pink-soft' },
  SPEED_DEMON: { sticker: 'bolt', tone: 'bg-sun-soft' },
  MEMORY_MONK: { sticker: 'brain', tone: 'bg-brand-soft' },
  CLUTCH: { sticker: 'clock', tone: 'bg-tangerine-soft' },
  SHARPSHOOTER: { sticker: 'star', tone: 'bg-mint-soft' },
  NEVER_GIVE_UP: { sticker: 'heart', tone: 'bg-sky-soft' },
  BUG_COLLECTOR: { sticker: 'bug', tone: 'bg-surface-2' },
};
