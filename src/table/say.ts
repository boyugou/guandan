// Sentences that people type. They are shown as plain text and nothing else, and kept nowhere.

import filters from './filters.txt?raw';

// These patterns are data for the filter. They are never displayed or included in the UI font.
const [links, abusive] = filters.trim().split(/\r?\n\r?\n/).map((group) => new RegExp(group.split(/\r?\n/).join('|')));

/** Characters in one message. */
export const LONGEST = 60;
/** So many messages in so many ms, and a pause after each. */
export const RATE = { many: 5, within: 15_000, pause: 900 };

/** Local checks for common threats, harassment, slurs and unsolicited links.
 * Keep ordinary card terms ("bomb", "炸弹") and names intact. Never send text to a moderation service. */
export function objectionable(text: string) {
  const norm = text.normalize('NFKD').toLowerCase().replace(/[\p{M}\p{C}]/gu, '');
  const compact = norm.replace(/[^\p{L}\p{N}]/gu, '');
  return links.test(norm)
    || abusive.test(compact)
    || /fuck(?:you|off|ing|er)|motherfuck|asshole|kill(?:yourself|urself)|iwillkillyou|gokillyourself|sendnudes|suckmydick|n[i1]gg(?:er|a)|faggot/.test(compact)
    || /(?:^|[^a-z])(?:fuck|bitch|cunt|kys|dickhead|shithead|whore)(?![a-z])/.test(norm);
}

/** One line of ordinary characters: nothing invisible, nothing that turns the direction of writing, no towers of accents. */
export function cleanWords(text: string): string {
  const line = text
    .replace(/[\p{Cc}\p{Z}]+/gu, ' ')
    .replace(/[\p{Cf}\p{Co}\p{Cs}\u115f\u1160\u2800\u3164\uffa0]/gu, '')
    .replace(/(\p{M}{2})\p{M}+/gu, '$1')
    .trim();
  const words = [...line].slice(0, LONGEST).join('').trim();
  return objectionable(words) ? '' : words;
}

/** Whether somebody may speak now, given when they spoke lately. Keeps the list short. */
export function maySpeak(times: number[], now: number): boolean {
  while (times.length && now - times[0] > RATE.within) times.shift();
  if (times.length >= RATE.many || now - (times[times.length - 1] ?? -Infinity) < RATE.pause) return false;
  times.push(now);
  return true;
}

/** By this others tell a person apart, whatever they call themselves. It does not lead back to the key. */
export function badge(key: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}
