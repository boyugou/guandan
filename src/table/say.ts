// Sentences that people type. They are shown as plain text and nothing else, and kept nowhere.

/** Characters in one message. */
export const LONGEST = 60;
/** So many messages in so many ms, and a pause after each. */
export const RATE = { many: 5, within: 15_000, pause: 900 };

/** One line of ordinary characters: nothing invisible, nothing that turns the direction of writing, no towers of accents. */
export function cleanWords(text: string): string {
  const line = text
    .replace(/[\p{Cc}\p{Z}]+/gu, ' ')
    .replace(/[\p{Cf}\p{Co}\p{Cs}\u115f\u1160\u2800\u3164\uffa0]/gu, '')
    .replace(/(\p{M}{2})\p{M}+/gu, '$1')
    .trim();
  return [...line].slice(0, LONGEST).join('').trim();
}

/** Whether somebody may speak now, given when they spoke lately. Keeps the list short. */
export function maySpeak(times: number[], now: number): boolean {
  while (times.length && now - times[0] > RATE.within) times.shift();
  if (times.length >= RATE.many || now - (times.at(-1) ?? -Infinity) < RATE.pause) return false;
  times.push(now);
  return true;
}

/** By this others tell a person apart, whatever they call themselves. It does not lead back to the key. */
export function badge(key: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}
