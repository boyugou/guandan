// The room goes to another device between two rounds: what is sent, and what of it is believed.
//
//   the table                      the friend
//   offer                     ->   is asked
//                             <-   yes, with the robots loaded (or no, or busy: another page of theirs deals)
//   state                     ->   reads it
//                             <-   ready
//   go, and deals no more     ->   opens the room under the same key
//
// off: it comes to nothing. No hand is in it that is not open to everybody, nor what the next deals come from.

import type { Kept } from '../net/seal';
import { cleanLook } from '../looks';
import { areRules, isStory, list, MATCH, some, whole } from './parse';
import { GUEST, type Level, ME, type Settings } from './protocol';
import { settle } from './settings';
import { isTally } from './story';
import { cleanName, type Gone, type Saved } from './table';

export interface Given { saved: Saved; /** the key of the room, which its link leads to */ room: Kept; /** whom the host has removed, the last one first */ out: Gone[]; /** the room is lent: null when it goes back to whoever it belongs to */ loan: Loan | null }
/** Whose room it is: how they are called in it, and by what the page that borrowed it knows that they deal again (seal.ts, `sealOf`). `spent`: the words of earlier loans, said to whoever had the room then and does not know yet that it is over. */
export interface Loan { owner: string; name: string; seal: string; spent?: string[] }

/** ms within which the other device has to open the room, and after which the first one takes it back if nobody has. */
export const OPENS = 12_000, BACK = 20_000;
/** So many earlier loans are remembered. */
export const SPENT = 8;

/** The same match, where people go by other keys. `host`: who deals. */
export function rekeyed(s: Saved, key: (k: string) => string, host: string | null): Saved {
  return {
    ...s,
    chairs: s.chairs.map(({ person: p, ...c }) => ({ ...c, ...(p && { person: { ...p, key: key(p.key), host: key(p.key) === host, name: p.name === ME ? GUEST : p.name } }) })),
    ...(s.sat && { sat: s.sat.map((x) => ({ ...x, key: key(x.key) })) }),
    ...(s.known && { known: s.known.map(([k, mark]) => [key(k), mark] as [string, string]) }),
    ...(s.evening && { evening: { ...s.evening, people: s.evening.people.map((p) => ({ ...p, key: key(p.key) })) } }),
  };
}

const KEY = /^[\w-]{16,64}$/;
const isKey = (x: unknown): x is string => typeof x === 'string' && KEY.test(x);
const isName = (x: unknown) => typeof x === 'string' && x.length <= 64;
const flag = (x: unknown) => x === undefined || typeof x === 'boolean';
const near = (x: unknown) => whole(x, 2 ** 31);
const dressed = (p: Record<string, unknown>) => ({ key: p.key as string, name: cleanName(p.name as string) || GUEST, face: (p.face as number) % 8, ...(cleanLook(p.look) && { look: cleanLook(p.look) }) });
const isOne = (p: unknown): p is Record<string, unknown> => some(p) && isKey(p.key) && isName(p.name) && whole(p.face, 1000);
const coordinate = (x: unknown): x is string => typeof x === 'string' && /^[\w-]{43}$/.test(x);

/** Only what is known is taken over, piece by piece: it comes from a friend, but it came over the line. */
export function parseGiven(g: unknown): Given | null {
  if (!some(g) || !some(g.saved) || !some(g.room) || !list(g.out, 100, isOne)) return null;
  const { saved: s, room: r, loan: l } = g;
  if (l !== null && !(some(l) && isKey(l.owner) && isName(l.name) && typeof l.seal === 'string' && /^[0-9a-f]{64}$/.test(l.seal) && (l.spent === undefined || list(l.spent, SPENT, (x) => typeof x === 'string' && /^[0-9a-f]{48}$/.test(x))))) return null;
  if (!coordinate(r.x) || !coordinate(r.y) || !coordinate(r.d)) return null;
  const { settings } = s;
  if (!some(settings) || !areRules(settings.rules) || ![0, 15, 30, 60].includes(settings.clock as number) || !['all', 'last', 'none'].includes(settings.recall as string) || ![settings.counter, settings.hint, settings.chat].every((x) => typeof x === 'boolean') || !flag(settings.undo)) return null;
  const { people } = settings.rules as { people?: unknown };
  if (people !== 4 && people !== 6) return null;
  // what was chosen for the next round or match, when it ends early, and where the next one begins: settle() reads the rest
  const { next } = settings;
  if (next !== undefined && !(some(next) && (next.rules === undefined || (areRules(next.rules) && (next.rules as { people?: unknown }).people === people)))) return null;
  const isChair = (c: unknown) => some(c) && whole(c.robot, 8) && c.robot > 0 && (c.face === undefined || c.face === -1 || whole(c.face, 64)) && flag(c.stand) && (c.person === undefined || (isOne(c.person) && whole(c.person.place, 1e9) && typeof c.person.loud === 'boolean'));
  if (!list(s.chairs, people, isChair) || (s.chairs as unknown[]).length !== people) return null;
  if (s.game !== null && !(typeof s.game === 'string' && s.game.length < 40_000 && /^[\w+/]+=*$/.test(s.game))) return null;
  if (!list(s.sat, 24, (x) => some(x) && isKey(x.key) && whole(x.seat, people) && whole(x.place, 1e9) && near(x.round) && (x.name === undefined || isName(x.name)))) return null;
  if (!list(s.known, 24, (x) => Array.isArray(x) && isKey(x[0]) && typeof x[1] === 'string' && x[1].length < 40)) return null;
  const tally = isTally(s.evening) && s.evening.people.length <= 24 && s.evening.people.every((p) => isKey(p.key) && isName(p.name)) ? s.evening : null;
  return {
    saved: {
      v: 1,
      settings: settle(settings as unknown as Settings),
      chairs: (s.chairs as Record<string, unknown>[]).map((c) => {
        const p = c.person as Record<string, unknown> | undefined;
        return { robot: c.robot as Level, ...(typeof c.face === 'number' && c.face >= 0 && { face: c.face }), stand: !!c.stand, ...(p && { person: { ...dressed(p), host: false, place: p.place as number, loud: p.loud as boolean } }) };
      }),
      game: s.game as string | null,
      ...(typeof s.match === 'string' && MATCH.test(s.match) && { match: s.match }),
      story: isStory(s.story) ? s.story : null,
      sat: (s.sat as Record<string, unknown>[]).map((x) => ({ key: x.key as string, seat: x.seat as 0, place: x.place as number, round: x.round as number, ...(typeof x.name === 'string' && { name: cleanName(x.name) }) })),
      round: null,
      evening: tally,
      known: (s.known as string[][]).map(([k, mark]) => [k, mark]),
    },
    room: { kty: 'EC', crv: 'P-256', x: r.x, y: r.y, d: r.d, ext: true, key_ops: ['deriveBits'] },
    out: (g.out as Record<string, unknown>[]).map(dressed),
    loan: l && { owner: l.owner as string, name: cleanName(l.name as string) || GUEST, seal: l.seal as string, ...(l.spent !== undefined && { spent: l.spent as string[] }) },
  };
}
