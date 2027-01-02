// What the host chooses for the table, and what of it each seat is then shown.

import { RULES, type Look } from '../engine/engine';
import type { Lookup, Recall, Settings } from './protocol';

/**
 * Played cards can all be looked up unless the host says otherwise: everybody saw them, all four seats get the same,
 * and whoever was called away from a phone, or has a worse memory, is not left behind. Tournaments allow nothing.
 */
export const SETTINGS: Settings = { rules: RULES, clock: 0, recall: 'all', counter: true, chat: true };

const RECALLS: Recall[] = ['all', 'last', 'none'];
/** Older versions had one choice for both: who could look up everything had the counter, and nobody else. */
const lookup = (kept: Partial<Lookup> | null | undefined): Lookup => {
  const recall = RECALLS.includes(kept?.recall as Recall) ? kept!.recall! : SETTINGS.recall;
  return { recall, counter: typeof kept?.counter === 'boolean' ? kept.counter : recall === 'all' };
};
/** What may be looked up as the host wants it now, perhaps only from the next round on. */
export const wanted = ({ recall, counter, next }: Settings): Lookup => next ?? { recall, counter };
/** As it is from the next round on. */
export const onward = ({ next, ...settings }: Settings): Settings => ({ ...settings, ...next });

/** Whether a misclick may be taken back. Where nobody chose: unless it is played as at tournaments, where nothing may be looked up. */
export const mayUndo = ({ undo, recall }: Settings) => undo ?? recall !== 'none';

/** Settings that were kept, perhaps by an older version: what is missing or unknown is as usual. */
export function settle(kept: Partial<Settings> | null | undefined): Settings {
  return {
    rules: { ...RULES, ...kept?.rules },
    clock: kept?.clock ?? SETTINGS.clock,
    ...lookup(kept),
    chat: kept?.chat ?? SETTINGS.chat,
    ...(typeof kept?.undo === 'boolean' && { undo: kept.undo }),
    ...(kept?.next && { next: lookup(kept.next) }),
  };
}

/** What a seat may look up. The trick on the table is always told, for its cards lie there. */
export function recalled(look: Look, { recall: may, counter }: Lookup): Look {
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
