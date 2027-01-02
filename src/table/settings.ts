// What the host chooses for the table, and what of it each seat is then shown.

import { Phase, RULES, type Look, type Rules, type Start } from '../engine/engine';
import type { Lookup, Recall, Settings } from './protocol';

/**
 * Played cards can all be looked up unless the host says otherwise: everybody saw them, all four seats get the same,
 * and whoever was called away from a phone, or has a worse memory, is not left behind. Tournaments allow nothing.
 */
export const SETTINGS: Settings = { rules: RULES, clock: 0, recall: 'all', counter: true, hint: true, chat: true };

const RECALLS: Recall[] = ['all', 'last', 'none'];
/** Older versions had one choice for both: who could look up everything had the counter, and nobody else. */
const lookup = (kept: Partial<Lookup> | null | undefined): Lookup => {
  const recall = RECALLS.includes(kept?.recall as Recall) ? kept!.recall! : SETTINGS.recall;
  return { recall, counter: typeof kept?.counter === 'boolean' ? kept.counter : recall === 'all', hint: kept?.hint !== false };
};
/** The length of the match as it was chosen, also where the host has ended it early. */
export const planned = ({ rules, early }: Settings): Rules => (early === undefined ? rules : { ...rules, rounds: early });
/** What may be looked up, and the rules, as the host wants them now, perhaps only from the next round on. */
export const wanted = (s: Settings): Lookup & { rules: Rules } => {
  const { recall, counter, hint, rules } = s.next ?? s;
  return { recall, counter, hint, rules: (s.next && rules) || planned(s) };
};
/** As it is from the next round on. */
export const onward = (s: Settings): Settings => {
  const { next, ...settings } = s;
  if (!next?.rules) return { ...settings, ...next };
  // a match that is to end early does so whatever else has changed; the length is then for when that is taken back
  return s.early === undefined ? { ...settings, ...next, rules: next.rules } : { ...settings, ...next, rules: { ...next.rules, rounds: s.rules.rounds }, early: next.rules.rounds };
};
/** As it is for the next match. */
export const anew = (s: Settings): Settings => {
  const { early: _, ...settings } = onward(s);
  return { ...settings, rules: planned(onward(s)) };
};
/** Whether the length can no longer change after this round: it is the last one, or there is an extra one. */
export const atEnd = ({ rules: { rounds } }: Settings, { round }: Pick<Look, 'round'>) => rounds > 0 && round >= rounds;
/** The round after which the match ends if the host says so now: this one, or between two rounds the next. null where it ends then anyway, or is over. */
export function endsAfter(s: Settings, look: Pick<Look, 'round' | 'phase'>): number | null {
  const round = look.round + +(look.phase === Phase.RoundOver);
  return s.early !== undefined || look.phase === Phase.MatchOver || atEnd(s, look) || round === s.rules.rounds || round > 99 ? null : round;
}
/** Whether that can still be taken back: until the round is over. */
export const mayGoOn = (s: Settings, look: Pick<Look, 'round' | 'phase'>) => s.early !== undefined && (look.round < s.rules.rounds || (look.round === s.rules.rounds && look.phase < Phase.RoundOver));

const LENGTHS = [0, 4, 8];
const rulesOf = (kept: Partial<Rules> | null | undefined): Rules => ({ ...RULES, ...kept });
const isStart = (s: Partial<Start> | null | undefined): s is Start =>
  Array.isArray(s?.levels) && s.levels.length === 2 && s.levels.every((l) => Number.isInteger(l) && l >= 0 && l < 13) && (s.banker === 0 || s.banker === 1);

/** Whether a misclick may be taken back. Where nobody chose: unless it is played as at tournaments, where nothing may be looked up. */
export const mayUndo = ({ undo, recall }: Pick<Settings, 'undo' | 'recall'>) => undo ?? recall !== 'none';

/** Settings that were kept, perhaps by an older version: what is missing or unknown is as usual. */
export function settle(kept: Partial<Settings> | null | undefined): Settings {
  return {
    rules: rulesOf(kept?.rules),
    clock: kept?.clock ?? SETTINGS.clock,
    ...lookup(kept),
    chat: kept?.chat ?? SETTINGS.chat,
    ...(typeof kept?.undo === 'boolean' && { undo: kept.undo }),
    ...(kept?.next && { next: { ...lookup(kept.next), ...(kept.next.rules && { rules: rulesOf(kept.next.rules) }) } }),
    ...(LENGTHS.includes(kept?.early as number) && { early: kept!.early }),
    ...(isStart(kept?.start) && { start: kept.start }),
  };
}

/** Sets of rules that belong together. Whether people may type is left as it is. */
export type Plan = 'usual' | 'contest' | 'short';
export const SETS: Record<Plan, Omit<Settings, 'chat'>> = {
  usual: { rules: RULES, clock: SETTINGS.clock, recall: SETTINGS.recall, counter: SETTINGS.counter, hint: SETTINGS.hint },
  // as at tournaments: docs/rules.md, sections 7 and 9 to 12
  contest: { rules: { ...RULES, ace: 1, report: 10, rounds: 8 }, clock: 30, recall: 'none', counter: false, hint: false },
  short: { rules: { ...RULES, rounds: 4 }, clock: SETTINGS.clock, recall: SETTINGS.recall, counter: SETTINGS.counter, hint: SETTINGS.hint },
};
export const same = (a: Omit<Settings, 'chat'>, b: Omit<Settings, 'chat'>) =>
  a.clock === b.clock && a.recall === b.recall && a.counter === b.counter && a.hint === b.hint && mayUndo(a) === mayUndo(b) && (Object.keys(RULES) as (keyof Rules)[]).every((k) => k === 'people' || a.rules[k] === b.rules[k]);

/**
 * What was chosen for the next table. Tournament rules that were kept before hints could be forbidden are still those rules,
 * which are without hints now. Only for a table that has not begun: a match that was put away goes on as it was played.
 */
export function chosen(kept: Partial<Settings> | null | undefined): Settings {
  const now = settle(kept);
  return kept && kept.hint === undefined && same({ ...now, hint: false }, SETS.contest) ? { ...now, hint: false } : now;
}

/** What a seat may look up. The trick on the table is always told, for its cards lie there. */
export function recalled(look: Look, { recall: may, counter }: Pick<Lookup, 'recall' | 'counter'>): Look {
  // once the round is over all hands lie open
  if (look.result || (may === 'all' && counter)) return look;
  const { out, ...bare } = look;
  const rest = counter ? { ...bare, out } : bare;
  if (may === 'all') return rest;
  const tricks = Math.max(0, look.leads.length - (may === 'last' ? 2 : 1));
  const gone = look.leads[tricks] ?? 0;
  return {
    ...rest,
    log: look.log.slice(gone),
    leads: look.leads.slice(tricks).map((i) => i - gone),
    gone,
    goneTricks: tricks,
    // who gave what is seen until the first card is played
    tribute: look.log.length ? [] : look.tribute,
  };
}

/** What everybody sees, made out of what seat 0 is shown. `other` is what somebody else is shown, for whom seat 0 is one of the others. */
export function open(look: Look, other: Look): Look {
  const { can, give, out, hand, ...rest } = look;
  return { ...rest, hand: [], left: look.left.map((n, i) => (i === look.me ? other.left[i] : n)) };
}

/** How many plays there have been, with those that are not told any more. */
export const played = (look: Look) => (look.gone ?? 0) + look.log.length;

/** What was played in `now` and not yet in `before`, as far as it is told. */
export const since = (before: Look, now: Look) => now.log.slice(Math.max(0, played(before) - (now.gone ?? 0)));
