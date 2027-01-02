// What an egg can wear. A look is a short text, `s9h11b9g1`: a letter for the place and a number for what is there, each
// letter at most once. It travels to other devices, also to older and newer ones: what somebody does not know is left off.

/**
 * Whether one can put together an egg of one's own. While this is false there are the eight only: nobody sees anything else,
 * and scripts/parts.mjs leaves the files of all other parts out of the game. Looks are understood on the line all the same.
 */
export const COMPOSE: boolean = true;

/** Shell, head, what it stands in, glasses, face, neck, and behind the ear. */
export const SLOTS = ['s', 'h', 'b', 'g', 'f', 'n', 'e'] as const;
export type Slot = (typeof SLOTS)[number];
export type Outfit = Record<Slot, number>;

/** The highest number of each. 0 is nothing, but a shell there always is. */
export const LAST: Outfit = { s: 18, h: 20, b: 20, g: 2, f: 5, n: 8, e: 6 };
/** The eight players, by their faces. */
export const SETS = ['s0h1b1g1f1', 's1h2b2', 's2h3b3n1', 's3h4b4', 's4h5b5e1', 's5h6b6', 's6h7b7f2', 's7h8b8'];
/**
 * What came together later: whole outfits made of its parts and of older ones, and the numbers that are new in it. Each is
 * shown under a heading of its own, and everything in it can be worn with everything else.
 */
export const COLLECTIONS: { id: 'newyear'; looks: string[]; parts: Partial<Record<Slot, [first: number, last: number]>> }[] = [
  { id: 'newyear', looks: ['s14h17b17n7', 's15h18b18', 's16h19b19e5', 's17h20b20', 's18h9b20f5n2'], parts: { s: [14, 18], h: [17, 20], b: [17, 20], n: [7, 8], e: [5, 6] } },
];
/** Whose voice goes with a shell, as long as nobody chooses another. */
export const VOICE = [0, 1, 2, 3, 4, 5, 6, 7, 5, 1, 7, 6, 0, 3, 5, 1, 2, 7, 3];

/** A look that came from outside, or undefined. It may have parts that are not known here. */
export const cleanLook = (x: unknown) => (typeof x === 'string' && x.length <= 48 && /^s\d{1,3}(?:[a-rt-z]\d{1,3}){0,11}$/.test(x) && new Set(x.match(/[a-z]/g)).size === x.match(/[a-z]/g)!.length ? x : undefined);

/** Who carries this face, and what they wear. */
export interface Dressed { face: number; look?: string }
const worn = ({ face, look }: Dressed) => look ?? SETS[face % 8];
/** What is seen of them here. */
export const lookOf = (who: Dressed) => (COMPOSE ? worn(who) : SETS[who.face % 8]);

/** Only what there is here. A shell that is not known becomes that of the face. */
export function outfit(who: Dressed): Outfit {
  const out: Outfit = { s: who.face % 8, h: 0, b: 0, g: 0, f: 0, n: 0, e: 0 };
  for (const [, slot, n] of worn(who).matchAll(/([a-z])(\d+)/g)) if (slot in LAST && +n <= LAST[slot as Slot]) out[slot as Slot] = +n;
  return out;
}
export const spell = (o: Outfit) => SLOTS.filter((k) => k === 's' || o[k]).map((k) => k + o[k]).join('');
/** The parts by the names of their files. */
export const partsOf = (o: Outfit) => SLOTS.filter((k) => k !== 's' && o[k]).map((k) => k + o[k]);

/** The same egg with something else on. The voice follows the shell until somebody has chosen another. */
export function change(who: Dressed, slot: Slot, to: number): Dressed {
  const o = outfit(who);
  const face = slot === 's' && who.face === VOICE[o.s] ? VOICE[to] : who.face;
  return tidy({ face, look: spell({ ...o, [slot]: to }) });
}
/** A whole outfit. The voice follows its shell, as above. */
export function put(who: Dressed, look: string): Dressed {
  const face = who.face === VOICE[outfit(who).s] ? VOICE[outfit({ face: 0, look }).s] : who.face;
  return tidy({ face, look });
}
/** One of the eight needs no words. */
export const tidy = ({ face, look }: Dressed): Dressed => (look === undefined || look === SETS[face] ? { face } : { face, look });
/** Which of the eight it is, whatever its voice, or -1. */
export const setOf = (who: Dressed) => SETS.indexOf(spell(outfit(who)));

/** The faces that a robot had better not have beside this person: their voice, and whoever has their shell and hat. */
export function near(who: Dressed): number[] {
  return [who.face % 8, ...twin(worn(who))];
}
const twin = (look: string) => {
  const o = outfit({ face: 0, look });
  return SETS.flatMap((set, face) => { const p = outfit({ face, look: set }); return p.s === o.s && p.h === o.h ? [face] : []; });
};

/**
 * The colours of each part by its number, for eggs put together by chance: r red and gold, b blue and white, g leaves and
 * jade, e straw, wood and earth; n goes with all. What draws the eye by itself has a `!`.
 */
const COLOURS = {
  s: 'er bg e r n er en b er bg br! er br! g r! r! r br! r!',
  h: 'n b eg gn n n rbe e b r! n g gr! be e rg! er! r! r! r! rg!',
  b: 'n en e eg nr b eg e er e er r! rg! g r! b er r! b! er r!',
  g: 'n n n',
  f: 'n n n n n rn',
  n: 'n er n r er r rb rn r',
  e: 'n re rg n g r r',
} satisfies Record<Slot, string>;
export const colours = (slot: Slot, n: number) => COLOURS[slot].split(' ')[n];
const loud = (slot: Slot, n: number) => colours(slot, n).includes('!');

/**
 * An egg by chance: everything in the colours of its shell, one thing at most that draws the eye, always something on the
 * head, now and then a small thing or two.
 */
export function surprise(random: () => number = Math.random): Dressed {
  const pick = <T,>(from: T[]) => from[Math.floor(random() * from.length)];
  const s = Math.floor(random() * (LAST.s + 1));
  const own = colours('s', s);
  const colour = pick([...(own.includes('n') ? 'rbge' : own.replace('!', ''))]);
  let quiet = loud('s', s);
  const any = (slot: Slot) => {
    // what goes with all would come too often, and the one loud thing is what people remember
    const often = (i: number) => (quiet && loud(slot, i) ? 0 : colours(slot, i).includes(colour) ? (loud(slot, i) ? 4 : 2) : +colours(slot, i).includes('n'));
    const n = pick(Array.from({ length: LAST[slot] }, (_, i) => i + 1).flatMap((i) => Array<number>(often(i)).fill(i))) ?? 0;
    quiet ||= loud(slot, n);
    return n;
  };
  const o: Outfit = { s, h: 0, b: 0, g: 0, f: 0, n: 0, e: 0 };
  // whichever is chosen first may be the loud one
  for (const slot of pick<Slot[]>([['h', 'b'], ['h', 'b'], ['b', 'h']])) o[slot] = any(slot);
  const small = (['g', 'f', 'n', 'e'] as const).map((slot) => ({ slot, by: random() })).sort((a, b) => a.by - b.by);
  // a painted face has enough on it already
  for (const { slot } of small.slice(0, Math.floor(random() * 3))) if (!(s === 12 && slot === 'f')) o[slot] = any(slot);
  return tidy({ face: VOICE[s], look: spell(o) });
}

/** The four of the front page: one's own egg and three others that do not look like it. */
export const company = (look: string) => [look, ...[2, 4, 6, 0].filter((face) => !twin(look).includes(face)).slice(0, 3).map((face) => SETS[face])];
