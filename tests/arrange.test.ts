// One's own hand: whatever way it is arranged, moved about or laid out, every card is there exactly once.
import { expect, test } from 'vitest';
import { Kind, Taste, type Move } from '../src/engine/engine';
import { aim, arrange, cardOf, certain, follow, hints, idOf, join, layColumns, layRows, meant, move, NONE, rankOfId, settle, shown as seenOf, TALL, tap, WAYS, without, zones, type Column, type Habits, type Held, type Id } from '../src/ui/arrange';
import { engine } from './kit';

let seed = 7;
const below = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
const deal = (n: number): Id[] => {
  const all = Array.from({ length: 108 }, (_, i) => i);
  for (let i = all.length - 1; i > 0; i--) {
    const j = below(i + 1);
    [all[i], all[j]] = [all[j], all[i]];
  }
  return all.slice(0, n);
};
const USUAL: Habits = { arrange: 'rank', taste: Taste.Even, rising: false, levels: 'strength', front: 'left' };
const every: Habits[] = WAYS.flatMap((way) => ([0, 1, 2, 3, 4] as Taste[]).filter((taste) => way === 'type' || !taste).flatMap((taste) =>
  [false, true].flatMap((rising) => (['strength', 'place', 'apart'] as const).flatMap((levels) => (['left', 'right'] as const).map((front) => ({ arrange: way, taste, rising, levels, front }))))));
const sorted = (ids: Id[]) => [...ids].sort((a, b) => a - b);
const all = (cols: Column[]) => sorted(cols.flatMap((c) => c.ids));
const ranks = (c: Column) => c.ids.map((id) => cardOf(id) >> 2);

test('every card is there once in every way, for many hands and all levels', () => {
  for (let n = 0; n < 130; n++) {
    const ids = deal(n % 4 === 1 ? 28 : n % 4 ? 27 : 1 + below(26));
    const level = n % 13;
    const own = ids.length > 9 && n % 3 === 0 ? [ids.slice(0, 2), ids.slice(4, 9)] : [];
    for (const habits of every) {
      const cols = arrange(ids, own, level, habits, engine);
      expect(all(cols)).toEqual(sorted(ids));
      expect(cols.filter((c) => c.own).map((c) => sorted(c.ids)).sort()).toEqual(own.map(sorted).sort());
      if (habits.arrange === 'type') for (const c of cols) if (!c.own) expect(engine.read(c.ids.map(cardOf), level, null).length).toBeGreaterThan(0);
    }
  }
});

test('the usual way: from the strongest at the left, equal ranks together', () => {
  for (let n = 0; n < 50; n++) {
    const cols = arrange(deal(27), [], n % 13, USUAL, engine);
    const keys = cols.map((c) => {
      const all = new Set(c.ids.map((id) => engine.read([cardOf(id)], n % 13, null)[0].key));
      expect(all.size).toBe(1);
      return [...all][0];
    });
    expect(keys).toEqual([...keys].sort((a, b) => b - a));
    const mirrored = arrange(cols.flatMap((c) => c.ids), [], n % 13, { ...USUAL, rising: true }, engine);
    expect(mirrored.map((c) => sorted(c.ids))).toEqual([...cols].reverse().map((c) => sorted(c.ids)));
  }
});

test('bombs and groups stand where one wants them, level cards too', () => {
  const id = (rank: number, suit: number, second = 0) => (rank * 4 + suit) * 2 + second;
  // four nines, 5 6 7 8 10 of spades, a level card, the wild card, jokers; the level is the 3
  const ids = [id(7, 0), id(7, 1), id(7, 2), id(7, 3), id(3, 0), id(4, 0), id(5, 0), id(6, 0), id(8, 0), id(1, 0), id(1, 1), 104, 106];
  const type = { ...USUAL, arrange: 'type' as const, taste: Taste.Bombs };
  const bomb = (c: Column) => engine.read(c.ids.map(cardOf), 1, null).some((m) => m.kind === Kind.Bomb || m.kind === Kind.StraightFlush);
  expect(bomb(arrange(ids, [], 1, type, engine)[0])).toBe(true);
  expect(bomb(arrange(ids, [], 1, { ...type, front: 'right' }, engine).at(-1)!)).toBe(true);
  const own = [[id(3, 0), id(1, 0)]];
  expect(arrange(ids, own, 1, USUAL, engine)[0].own).toBe(true);
  expect(arrange(ids, own, 1, { ...USUAL, front: 'right' }, engine).at(-1)!.own).toBe(true);
  expect(ranks(arrange(ids, [], 1, { ...USUAL, levels: 'place' }, engine).at(-1)!)).toEqual([1, 1]);
  expect(arrange(ids, [], 1, { ...USUAL, levels: 'apart' }, engine)[0].ids).toEqual([id(1, 1)]);
  const suits = arrange(ids, [], 1, { ...USUAL, arrange: 'suit' }, engine);
  expect(suits[0].ids).toEqual([106, 104, id(1, 1)]);
  expect(ranks(suits[1])).toEqual([8, 7, 6, 5, 4, 3, 1]);
  expect(suits[1].ids.every((x) => (cardOf(x) & 3) === 0)).toBe(true);
});

test('moved by hand, played from and given to, nothing is lost', () => {
  for (let n = 0; n < 400; n++) {
    const level = n % 13;
    const key = (c: number) => engine.read([c], level, null)[0].key;
    let ids = deal(28);
    const late = ids.pop()!;
    let cols = arrange(ids, [], level, every[n % every.length], engine);
    for (let i = 0; i < 8; i++) {
      const moved = ids.filter(() => below(7) === 0);
      if (!moved.length) continue;
      const left = without(cols, moved);
      const at = below(left.length + 1);
      const into = below(2) === 0 && at < left.length;
      const next = move(cols, moved, at, into);
      expect(all(next)).toEqual(sorted(ids));
      if (into) expect(next[at].ids).toEqual(expect.arrayContaining([...moved, ...left[at].ids]));
      cols = next;
      const played = ids.filter(() => below(11) === 0);
      ids = ids.filter((id) => !played.includes(id));
      cols = without(cols, played);
      expect(all(cols)).toEqual(sorted(ids));
    }
    expect(all(join(cols, [late], key))).toEqual(sorted([...ids, late]));
  }
  // a card that comes finds its rank
  const cols = arrange([0, 1, 8, 16, 24], [], 12, USUAL, engine);
  expect(join(cols, [10], (c) => engine.read([c], 12, null)[0].key).map((c) => c.ids.length)).toEqual([1, 1, 2, 2]);
  expect(join(cols, [32], (c) => engine.read([c], 12, null)[0].key)[0].ids).toEqual([32]);
});

test('in every layout every card has its place, in order, and none is out of the room', () => {
  for (let n = 0; n < 200; n++) {
    const ids = deal(1 + (n % 27));
    const cols = arrange(ids, [], n % 13, every[(n * 7) % every.length], engine);
    const room = 400;
    for (const laid of [
      layColumns(cols, { room, most: 60, strip: 20, gap: n % 3 }),
      ...([undefined, 1, 2] as const).map((rows) => layRows(cols, { room, most: 40, least: 20, gap: () => 2, rows })),
    ]) {
      expect(sorted(laid.parts.flatMap((p) => p.cards.map((c) => c.id)))).toEqual(sorted(ids));
      expect(laid.tall).toBeLessThanOrEqual(TALL + 1);
      for (const p of laid.parts) {
        for (const c of p.cards) expect(Math.abs(c.x)).toBeLessThanOrEqual(room / 2 + 1);
        for (const [i, c] of p.cards.slice(1).entries()) expect(c.x > p.cards[i].x || c.y < p.cards[i].y).toBe(true);
      }
      const spots = laid.parts.flatMap((p) => p.cards.map((c) => `${p.row} ${c.x.toFixed(3)} ${c.y}`));
      expect(new Set(spots).size).toBe(ids.length);
      // wherever the finger lets go, it is a place
      for (let x = -260; x <= 260; x += 13) for (let row = 0; row < laid.rows; row++) {
        const { at, into } = aim(laid, x, row, 60);
        expect(at).toBeGreaterThanOrEqual(0);
        expect(at).toBeLessThanOrEqual(into ? cols.length - 1 : cols.length);
      }
    }
  }
});

const card = (name: string): number => '♠♥♣♦'.indexOf(name.at(-1)!) + '2 3 4 5 6 7 8 9 10 J Q K A'.split(' ').indexOf(name.slice(0, -1)) * 4;
/** The first of its kind, or with a stroke the second. */
const id = (name: string): Id => (name.endsWith("'") ? card(name.slice(0, -1)) * 2 + 1 : card(name) * 2);
const idsOf = (names: string) => names.split(' ').map(id);
const LEVEL = 0;
const plays = (ids: Id[]) => engine.read(ids.map(cardOf), LEVEL, null).length > 0;
const strong = (c: number) => engine.read([c], LEVEL, null)[0].key;
const col = (names: string, own = false, whole = own): Column => ({ ids: idsOf(names), own, whole });
const shown = (cols: Column[]) => cols.map((c) => c.ids);
const after = (was: Column[], hand: Id[], chosen: Id[] = []) =>
  follow({ ids: was.flatMap((c) => c.ids), own: was.filter((c) => c.own).map((c) => c.ids), fixed: was }, hand.map(cardOf), new Set(chosen), was, strong, plays);

test('moved by hand: a tribute comes and a card goes back, and nothing else moves', () => {
  const was = [col('5♠ 6♠ 7♠ 8♠ 9♠', true), col('K♠ K♦'), col('3♠'), col('J♥ J♣'), col('4♦ 4♣')];
  const got = after(was, [...was.flatMap((c) => c.ids).filter((x) => x !== id('3♠')), id('J♦')]);
  expect(shown(got.fixed!)).toEqual([idsOf('5♠ 6♠ 7♠ 8♠ 9♠'), idsOf('K♠ K♦'), idsOf('J♥ J♣ J♦'), idsOf('4♦ 4♣')]);
  // by suits it goes among its suit
  const suits = [col('A♠ Q♠ 9♠ 3♠'), col('K♥ 8♥ 4♥')];
  expect(shown(after(suits, [...suits.flatMap((c) => c.ids), id('10♠')]).fixed!)).toEqual([idsOf('A♠ Q♠ 10♠ 9♠ 3♠'), idsOf('K♥ 8♥ 4♥')]);
  // never into what the player has put together
  const held = [col('J♥ J♣', true), col('10♥')];
  expect(shown(after(held, [...held.flatMap((c) => c.ids), id('J♦')]).fixed!)).toContainEqual(idsOf('J♥ J♣'));
});

test('part of a group is played: what is left stays a group while it is a play, in its place', () => {
  const was = [col('9♠'), col('Q♠ Q♥ Q♦ 7♠ 7♥', true), col('5♣')];
  const rest = (gone: string) => was.flatMap((c) => c.ids).filter((x) => !idsOf(gone).includes(x));
  const pair = after(was, rest('7♠ 7♥')).fixed!;
  expect(pair[1]).toEqual(col('Q♠ Q♥ Q♦', true));
  const broken = after(was, rest('Q♠ 7♥')).fixed!;
  expect(broken[1]).toEqual(col('Q♥ Q♦ 7♠'));
  // what never was a play is kept together all the same
  const odd = [col('9♠ 4♥ K♦', true)];
  expect(after(odd, idsOf('9♠ K♦')).fixed).toEqual([col('9♠ K♦', true)]);
});

test('of two equal cards the chosen one goes, and else the one in no group', () => {
  const was = [col('8♠ 8♥ 8♣', true), col("8♠'")];
  expect(after(was, idsOf('8♠ 8♥ 8♣')).gone).toEqual([id("8♠'")]);
  expect(after(was, idsOf('8♠ 8♥ 8♣'), [id('8♠')]).gone).toEqual([id('8♠')]);
});

test('taking one card out of a straight leaves four single ones', () => {
  const was = [col('5♠ 6♥ 7♠ 8♠ 9♠', true)];
  expect(settle(was, move(was, idsOf('9♠'), 1, false), plays)).toEqual([col('5♠ 6♥ 7♠ 8♠'), col('9♠')]);
});

test('a finger over several ranks means a straight or a tube, and never breaks a bomb', () => {
  expect(meant(idsOf('9♠ 9♥ 8♣ 7♦ 6♠ 6♥ 5♦'), plays).map((x) => x >> 3)).toEqual([7, 6, 5, 4, 3]);
  // all of one suit, if they are there
  expect(meant(idsOf('9♥ 9♠ 8♠ 7♦ 7♠ 6♠ 5♠ 5♥'), plays)).toEqual(idsOf('9♠ 8♠ 7♠ 6♠ 5♠'));
  expect(meant(idsOf('9♥ 9♠ 9♦ 8♠ 8♦ 7♠ 7♥ 7♣'), plays)).toEqual(idsOf('9♥ 9♠ 8♠ 8♦ 7♠ 7♥'));
  // anything else is what it is
  for (const names of ['9♥ 9♠ 9♦ 9♣ 8♠ 8♦ 8♣', '9♥ 8♠ 8♥ 8♦ 8♣ 7♠ 6♠ 5♦', '9♥ 9♠ 8♠ 7♠ 7♦ 6♠ 6♦ 5♠ 4♣', '9♥ 9♠ 4♠ 4♦ J♠ J♥ J♦', 'K♥ K♠ Q♠ Q♦ 7♠ 7♥ 5♣', '9♠ 9♥ 9♣ 8♠ 8♥']) expect(meant(idsOf(names), plays)).toEqual(idsOf(names));
});

test('what goes without saying comes along: cards that are in every answer with the chosen ones', () => {
  const hand = idsOf("3♣ 4♠ 5♠ 6♦ 8♣ 9♠ 9♥ 9♣ 10♦ J♠ J♥ J♦ J♣ K♠ K♦ A♠ 2♥");
  const on = (last: string, chosen: string) => {
    const [m] = engine.read(idsOf(last).map(cardOf), LEVEL, null);
    return certain(idsOf(chosen), hand, LEVEL, engine.answers(hand.map(cardOf), LEVEL, m), new Set()).map((x) => cardOf(x) >> 2).sort((a, b) => a - b).map((r) => '23456789'[r] ?? ['10', 'J', 'Q', 'K', 'A'][r - 8]).join(' ');
  };
  // a pair, a triple, and three with two in two taps
  expect(on('7♠ 7♦', '9♥')).toBe('9');
  expect(on('7♠ 7♦', 'K♦')).toBe('K');
  expect(on('7♠ 7♦ 7♣', '9♠')).toBe('9 9');
  expect(on('7♠ 7♦ 7♣ 3♠ 3♦', '9♠')).toBe('9');
  expect(on('7♠ 7♦ 7♣ 3♠ 3♦', '9♠ 9♥ K♠')).toMatch(/^(9 K|K)$/);
  // the two ends of a straight, where the 7 is the wild card
  expect(on('2♠ 3♦ 4♣ 5♥ 6♠', '4♠ 8♣')).toBe('2 5 6');
  // the wild card with a card that is alone, and a bomb where nothing else beats it
  expect(on('7♠ 7♦', 'A♠')).toBe('2');
  expect(on('A♦ A♣', 'J♠')).toBe('J J J');
  // nothing that beats it, and what is an answer already
  expect(on('A♦ A♣', '9♠')).not.toContain('K');
  expect(on('7♠', '9♠')).toBe('');
  expect(on('7♠ 7♦', '9♠ 9♥')).toBe('');
});

test('what comes along is always part of an answer, for many hands', () => {
  for (let n = 0; n < 400; n++) {
    const hand = deal(10 + below(18)), other = deal(27), level = n % 13;
    const all = engine.sort(other.map(cardOf), level);
    const last = all[below(all.length)];
    const answers = engine.answers(hand.map(cardOf), level, last);
    for (const m of answers) expect(engine.read(m.cards, level, last).length).toBeGreaterThan(0);
    for (const id of hand.slice(0, 6)) {
      const more = certain([id], hand, level, answers, new Set());
      const got = [id, ...more];
      expect(new Set(got).size).toBe(got.length);
      expect(got.every((x) => hand.includes(x))).toBe(true);
      if (more.length) expect(answers.some((m) => m.cards.length >= got.length)).toBe(true);
      if (more.length && answers.every((m) => m.cards.length === got.length)) expect(engine.read(got.map(cardOf), level, last).length).toBeGreaterThan(0);
    }
  }
});

/** What is chosen after these taps, as ranks. */
const tapped = (names: string, hand: string, last: string | null, cols?: Column[]) => {
  const ids = idsOf(hand);
  const on = last ? engine.read(idsOf(last).map(cardOf), LEVEL, null)[0] : null;
  const h: Held = {
    cols: cols ?? arrange(ids, [], LEVEL, USUAL, engine), level: LEVEL, answers: engine.answers(ids.map(cardOf), LEVEL, on), flush: null,
    plays: (c) => engine.read(c.map(cardOf), LEVEL, on).length > 0, beats: !!on,
  };
  let now = NONE, was = '';
  for (const n of names.split(' ')) now = tap(now, id(n.replace('+', '')), n === `${was}+`, h), was = n;
  return [...now.chosen].sort((a, b) => a - b);
};
const these = (names: string) => idsOf(names).sort((a, b) => a - b);

test('leading: two ends bring a straight, a triple and one more card the three with two, and one card nothing', () => {
  const hand = "4♠ 5♠ 5♥ 6♦ 7♣ 8♠ J♠ J♥ J♦ K♠ K♦";
  expect(tapped('5♠', hand, null)).toEqual(these('5♠'));
  expect(tapped('J♠ J♠+ K♠', hand, null)).toEqual(these('J♠ J♥ J♦ K♠ K♦'));
  expect(tapped('4♠ 8♠', hand, null)).toEqual(these(hand.replace(/ 5♥| J.*/g, '')));
  // a six and a seven are part of two straights, and only what is in both comes along
  expect(tapped('6♦ 7♣', '4♠ 5♠ 6♦ 7♣ 8♠ 9♥', null).length).toBe(4);
  // and the same tap again takes back what it has brought
  expect(tapped('4♠ 8♠ 8♠', hand, null)).toEqual(these('4♠'));
});

test('what could also be a bomb or a straight flush is left open', () => {
  // the pair of eights, or one of them in the straight flush
  expect(tapped('8♠', '5♠ 6♠ 7♠ 8♠ 8♥ 9♠ Q♦', '3♠ 3♦')).toEqual(these('8♠'));
  // the straight with the king, or four kings
  expect(tapped('K♠', '9♠ 10♦ J♠ Q♥ K♠ K♥ K♦ K♣', '3♠ 4♦ 5♠ 6♥ 7♠')).toEqual(these('K♠'));
  expect(tapped('K♠', '9♠ 10♦ J♠ Q♥ K♠', '3♠ 4♦ 5♠ 6♥ 7♠').length).toBe(5);
  // whoever takes the wild card means something by it
  expect(tapped('2♥', "2♥ 2♥' 5♠ 5♥ 5♦", '9♠ 9♦')).toEqual(these('2♥'));
});

test('a combination is chosen as a whole only where it is of use, and the same card again means only this one', () => {
  const cols = [col('5♠ 6♥ 7♠ 8♠ 9♠', false, true), col('Q♠ Q♥ Q♦', false, true), col('3♦')];
  const hand = '5♠ 6♥ 7♠ 8♠ 9♠ Q♠ Q♥ Q♦ 3♦';
  expect(tapped('7♠', hand, null, cols)).toEqual(these('5♠ 6♥ 7♠ 8♠ 9♠'));
  expect(tapped('7♠ 7♠+', hand, null, cols)).toEqual(these('7♠'));
  expect(tapped('7♠ 7♠', hand, null, cols)).toEqual(these('7♠'));
  expect(tapped('7♠ 7♠ 7♠', hand, null, cols)).toEqual([]);
  // another card of it: these two
  expect(tapped('Q♠ Q♦', hand, null, cols)).toEqual(these('Q♠ Q♦'));
  expect(tapped('9♠', hand, '8♦', cols)).toEqual(these('9♠'));
  expect(tapped('9♠ 9♠+', hand, '8♦', cols)).toEqual(these('5♠ 6♥ 7♠ 8♠ 9♠'));
  expect(tapped('Q♠', hand, '8♦ 8♣', cols)).toHaveLength(2);
  // on top of something nothing stands in the way: the straight that beats it as a whole, and one card of it alone
  expect(tapped('7♠', hand, '3♠ 4♦ 5♦ 6♠ 7♦', cols)).toHaveLength(5);
  // what the player has put together is taken as a whole by whoever leads, though it is no play
  expect(tapped('3♦', hand, null, [col('5♠ 6♥ 7♠ 8♠ 9♠ Q♠ Q♥ Q♦ 3♦', true)])).toHaveLength(9);
  // a fifth card makes the bomb of four a larger one
  expect(tapped('9♠ 9♦', "9♠ 9♥ 9♣ 9♦ 9♠' 3♦", '8♠ 8♥ 8♣ 8♦').length).toBeGreaterThanOrEqual(4);
});

test('nothing that came along ever has to be put back, whatever one plays and in whatever order one taps it', () => {
  for (let n = 0; n < 500; n++) {
    const ids = deal(12 + below(16)), level = n % 13, wild = level * 4 + 1;
    const last = n % 3 ? engine.sort(deal(27).map(cardOf), level)[below(5)] : null;
    const answers = engine.answers(ids.map(cardOf), level, last);
    const h: Held = { cols: arrange(ids, [], level, USUAL, engine), level, answers, beats: !!last, plays: (c) => engine.read(c.map(cardOf), level, last).length > 0, flush: null };
    for (let i = 0; i < 8 && answers.length; i++) {
      const m = answers[below(answers.length)];
      const kind = (c: number) => (c === wild || c > 51 || m.kind === Kind.StraightFlush ? c : 100 + (c >> 2));
      const need = (sel: ReadonlySet<Id>, c: number) => m.cards.filter((x) => kind(x) === kind(c)).length - [...sel].filter((x) => kind(cardOf(x)) === kind(c)).length;
      let now = NONE;
      for (;;) {
        expect([...now.chosen].every((x) => need(now.chosen, cardOf(x)) >= 0)).toBe(true);
        const open = ids.filter((x) => !now.chosen.has(x) && need(now.chosen, cardOf(x)) > 0);
        if (!open.length) break;
        now = tap(now, open[below(open.length)], false, h);
      }
      expect(now.chosen.size).toBe(m.cards.length);
    }
  }
});

test('whoever taps every card of a play once, in any order, has chosen just these, in every way to arrange them', () => {
  for (let n = 0; n < 600; n++) {
    const ids = deal(8 + below(20)), level = n % 13;
    const last = n % 3 ? engine.sort(deal(27).map(cardOf), level)[below(5)] : null;
    const answers = engine.answers(ids.map(cardOf), level, last);
    const h: Held = { cols: arrange(ids, [], level, every[below(every.length)], engine), level, answers, beats: !!last, plays: (c) => engine.read(c.map(cardOf), level, last).length > 0, flush: null };
    for (let i = 0; i < 12 && answers.length; i++) {
      const pool = [...ids];
      // also with another card of the same rank, or the wild card for one of them, as long as it is a play
      const these = answers[below(answers.length)].cards.map((c) => {
        const fits = pool.filter((x) => cardOf(x) === c || (below(2) === 0 && (x >> 3 === c >> 2 || cardOf(x) === level * 4 + 1)));
        const at = pool.indexOf(fits[below(fits.length)] ?? pool.find((x) => cardOf(x) === c));
        return at < 0 ? -1 : pool.splice(at, 1)[0];
      });
      // the one exception: one card of a combination that is led stands for all of it
      if (these.includes(-1) || (these.length === 1 && !last) || !h.plays(these)) continue;
      const order = these.map((x) => [below(1000), x]).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
      expect(sorted([...order.reduce((c, x) => tap(c, x, false, h), NONE).chosen])).toEqual(sorted(these));
    }
  }
});

// ---- three decks, for six at once ----

const all3 = Array.from({ length: 54 * 3 }, (_, i) => idOf(i % 54, Math.floor(i / 54)));
const deal3 = (n: number): Id[] => {
  const pool = [...all3];
  return Array.from({ length: n }, () => pool.splice(below(pool.length), 1)[0]);
};
const strongAt = (level: number) => (c: number) => engine.read([c], level, null)[0].key;

test('of three equal cards each has an id of its own, and those of two decks stay what they were', () => {
  expect(new Set(all3).size).toBe(162);
  for (const [i, x] of all3.entries()) expect(cardOf(x)).toBe(i % 54);
  for (let c = 0; c < 54; c++) expect([idOf(c, 0), idOf(c, 1)]).toEqual([c * 2, c * 2 + 1]);
  expect(rankOfId(idOf(51, 2))).toBe(12);
});

test('three decks: every card once by rank and by suit, equal ones side by side, moved and laid out', () => {
  for (let n = 0; n < 120; n++) {
    const level = n % 13;
    // now and then all twelve of a rank, all six jokers and all three wild cards
    const much = n % 4 ? [] : all3.filter((x) => rankOfId(x) === (level + 3) % 13 || cardOf(x) >= 52 || cardOf(x) === level * 4 + 1);
    const ids = [...much, ...deal3(162).filter((x) => !much.includes(x))].slice(0, 27);
    for (const habits of every.filter((h) => h.arrange !== 'type')) {
      const cols = arrange(ids, [], level, habits, engine);
      expect(all(cols)).toEqual(sorted(ids));
      const line = cols.flatMap((c) => c.ids.map(cardOf));
      if (habits.levels === 'strength') for (const c of new Set(line)) expect(line.lastIndexOf(c) - line.indexOf(c)).toBe(line.filter((x) => x === c).length - 1);
      for (const laid of [layColumns(cols, { room: 400, most: 60, strip: 20, gap: 1 }), layRows(cols, { room: 400, most: 40, least: 20, gap: () => 2 })]) {
        expect(sorted(laid.parts.flatMap((p) => p.cards.map((c) => c.id)))).toEqual(sorted(ids));
        expect(laid.tall).toBeLessThanOrEqual(TALL);
        for (const c of laid.parts.flatMap((p) => p.cards)) expect(Math.abs(c.x)).toBeLessThanOrEqual(201);
      }
    }
    // a card is played and the third of its kind comes
    const cols = arrange(ids, [], level, USUAL, engine);
    const hand = ids.map(cardOf);
    const out = hand.splice(below(hand.length), 1)[0];
    const now = follow({ ids, own: [], fixed: cols }, [...hand, out], new Set(), cols, strongAt(level), () => false);
    expect([now.fresh, now.gone]).toEqual([[], []]);
    const less = follow({ ids, own: [], fixed: cols }, hand, new Set(), cols, strongAt(level), () => false);
    const again = follow({ ids: less.ids, own: [], fixed: less.fixed }, [...hand, out], new Set(), less.fixed, strongAt(level), () => false);
    expect(again.ids.map(cardOf).sort((a, b) => a - b)).toEqual([...hand, out].sort((a, b) => a - b));
    expect(new Set(again.ids).size).toBe(ids.length);
  }
});

test('the largest bombs stand side by side in stacks that are no higher than others', () => {
  const twelve = all3.filter((x) => rankOfId(x) === 5), jokers = all3.filter((x) => cardOf(x) >= 52), wilds = all3.filter((x) => cardOf(x) === 1);
  const whole = (ids: Id[]): Column => ({ ids, own: false, whole: true });
  for (const [ids, stacks] of [[twelve, 3], [[...twelve, ...wilds], 3], [jokers, 2]] as [Id[], number][]) {
    const laid = layColumns([whole(ids)], { room: 400, most: 60, strip: 20, gap: 1 });
    expect(laid.parts).toHaveLength(stacks);
    expect(laid.tall).toBe(ids.length / stacks);
  }
  // the three big jokers stand apart from the small ones
  const laid = layColumns([whole([...jokers].sort((a, b) => cardOf(b) - cardOf(a)))], { room: 400, most: 60, strip: 20, gap: 1 });
  for (const p of laid.parts) expect(new Set(p.cards.map((c) => cardOf(c.id))).size).toBe(1);
});

test('a hint takes nothing apart where something whole will do, and a bomb comes last', () => {
  // level 2: a 5, three 6, a 9, four K
  const hand = [12, 16, 18, 19, 28, 44, 45, 46, 47];
  const single = engine.read([8], 0, null)[0];
  const all = hints(hand, 0, single, engine);
  expect(all.slice(0, 2).map((m) => m.cards)).toEqual([[12], [28]]);
  expect(all[2].cards.map((c) => c >> 2)).toEqual([4]);
  expect(all.at(-1)!.kind).toBe(Kind.Bomb);
  expect(all).toHaveLength(engine.answers(hand, 0, single).length);
  expect(hints(hand, 0, null, engine).at(-1)!.kind).toBe(Kind.Bomb);
});

// what the engine is asked at a table of six
const six = {
  read: (c: number[], level: number, last: Move | null) => engine.read(c, level, last, 6),
  answers: (c: number[], level: number, last: Move | null) => engine.answers(c, level, last, 6),
  sort: (c: number[], level: number, taste?: Taste) => engine.sort(c, level, taste, 6),
};

test('six: by type every group is a play, the largest bombs stay whole, and the cards find their places', () => {
  for (let n = 0; n < 150; n++) {
    const level = n % 13;
    const much = [[], all3.filter((x) => rankOfId(x) === (level + 3) % 13), all3.filter((x) => cardOf(x) >= 52), all3.filter((x) => cardOf(x) === level * 4 + 1 || rankOfId(x) === (level + 3) % 13)][n % 4];
    const ids = [...much, ...deal3(162).filter((x) => !much.includes(x))].slice(0, 27);
    for (const habits of every.filter((h) => h.arrange === 'type')) {
      const cols = arrange(ids, [], level, habits, six);
      expect(all(cols)).toEqual(sorted(ids));
      for (const c of cols) expect(six.read(c.ids.map(cardOf), level, null).length).toBeGreaterThan(0);
      if (n % 4 === 2) expect(cols.some((c) => c.ids.length === 6 && c.ids.every((x) => cardOf(x) >= 52))).toBe(true);
      const laid = layColumns(cols, { room: 400, most: 60, strip: 20, gap: 1 });
      expect(laid.tall).toBeLessThanOrEqual(TALL + 1);
    }
  }
});

test('six: tapping, and what goes without saying, with three equal cards', () => {
  for (let n = 0; n < 150; n++) {
    const level = n % 13, much = n % 3 === 1 ? all3.filter((x) => rankOfId(x) === (level + 3) % 13 || cardOf(x) === level * 4 + 1) : [], ids = [...much, ...deal3(162).filter((x) => !much.includes(x))].slice(0, 27), hand = ids.map(cardOf);
    const last = n % 3 ? six.sort(deal3(27).map(cardOf), level)[below(4)] : null;
    const answers = six.answers(hand, level, last);
    for (const m of answers) expect(six.read(m.cards, level, last).length).toBeGreaterThan(0);
    const cols = arrange(ids, [], level, every[below(every.length)], six);
    const h: Held = { cols, level, answers, beats: !!last, plays: (c) => six.read(c.map(cardOf), level, last).length > 0, flush: null };
    for (let i = 0; i < 12; i++) {
      const id = ids[below(27)];
      const once = tap(NONE, id, false, h);
      expect(once.chosen.has(id)).toBe(true);
      expect([...once.chosen].every((x) => ids.includes(x))).toBe(true);
      // whoever goes on tapping the same card has only this one on the way, and at the end none
      const again = tap(once, id, false, h);
      expect([0, 1]).toContain(again.chosen.size);
      expect(again.chosen.size ? tap(again, id, false, h).chosen.size : 0).toBe(0);
    }
    // every card of a play tapped once, in any order, is just this play: also bombs of many cards and three wild cards
    for (const m of answers) {
      if (m.cards.length === 1 && !last) continue;
      const pool = [...ids], these = m.cards.map((c) => pool.splice(pool.findIndex((x) => cardOf(x) === c), 1)[0]);
      const order = these.map((x) => [below(1000), x]).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
      expect(sorted([...order.reduce((c, x) => tap(c, x, false, h), NONE).chosen])).toEqual(sorted(these));
    }
    const all = hints(hand, level, last, six);
    for (const m of all) expect(six.read(m.cards, level, last).length).toBeGreaterThan(0);
    if (last) expect(all).toHaveLength(answers.length);
  }
});

test('six: the whole of a rank answers, up to fifteen cards, and nothing beats six jokers', () => {
  const twelve = all3.filter((x) => rankOfId(x) === 5), wilds = all3.filter((x) => cardOf(x) === 1), jokers = all3.filter((x) => cardOf(x) >= 52);
  const [most] = six.read([...twelve, ...wilds].map(cardOf), 0, null), [top] = six.read(jokers.map(cardOf), 0, null);
  expect([most.kind, most.cards.length, top.kind]).toEqual([Kind.Bomb, 15, Kind.JokerBomb]);
  const hand = [...twelve, ...wilds, ...jokers].map(cardOf);
  expect(six.answers(hand, 0, most).map((m) => m.kind)).toEqual([Kind.JokerBomb]);
  expect(six.answers(hand, 0, top)).toEqual([]);
});

test('what is said about cards that are held together: the play, one name for all single cards, and what a wild card stands for', () => {
  const c = (rank: number, suit: number) => (rank * 4 + suit) * 2;
  const wild = 1 * 2;
  // K Q J and 9 of clubs with the wild card at the 2, a pair of 5, two single cards
  const ids = [c(11, 2), c(10, 2), c(9, 2), c(7, 2), wild, c(3, 0), c(3, 3), c(5, 0), c(1, 3)];
  const cols = arrange(ids, [], 0, { ...USUAL, arrange: 'type', taste: Taste.Flushes }, engine);
  const all = zones(cols, 0, engine);
  expect(all.map((z) => z.move?.kind)).toEqual([Kind.StraightFlush, Kind.Pair, Kind.Single]);
  // it stands between the J and the 9, as a 10
  expect(cols[0].ids.indexOf(wild)).toBe(3);
  expect(all[0].stands).toEqual([[wild, 8]]);
  expect([all[2].from, all[2].to]).toEqual([2, 3]);
  // by rank nothing is a play, and so nothing is said
  expect(zones(arrange(ids, [], 0, USUAL, engine), 0, engine).every((z) => !z.move)).toBe(true);
});

test('by type: bombs at one end and single cards at the other, wherever one wants them', () => {
  const bombs = [Kind.Bomb, Kind.StraightFlush, Kind.JokerBomb];
  for (let n = 0; n < 150; n++) for (const front of ['left', 'right'] as const) for (const rising of [false, true]) {
    const all = zones(arrange(deal(27), [], n % 13, { ...USUAL, arrange: 'type', front, rising }, engine), n % 13, engine).map((z) => z.move!.kind);
    if (front === 'right') all.reverse();
    // all single ones together, and after the last bomb no other
    if (all.includes(Kind.Single)) expect(all.indexOf(Kind.Single)).toBe(all.length - 1);
    const strong = all.filter((k) => bombs.includes(k)).length;
    expect(all.slice(0, strong).every((k) => bombs.includes(k))).toBe(true);
  }
});

test('plays that stand apart stay on a narrow page, from the left to the right', () => {
  let worst = 0;
  for (let n = 0; n < 300; n++) {
    const cols = arrange(deal(27), [], n % 13, { ...USUAL, arrange: 'type', taste: (n % 5) as Taste }, engine);
    // in cm, as an upright page of 669 × 951 has it on the real table
    const xs = layColumns(cols, { room: 32.7, most: 4.4, strip: 1.72, gap: 0, apart: [6.2, 7.4] }).parts.map((p) => p.cards[0].x);
    worst = Math.max(worst, ...xs.map(Math.abs));
    for (const [i, x] of xs.slice(1).entries()) expect(x - xs[i]).toBeGreaterThan(0.5);
  }
  expect(worst).toBeLessThan(32.7 / 2 + 0.01);
});

test('how much is seen of a card: up to the next one in its row, and all of it at the end and where only cards below lie on it', () => {
  const ids = [9, 8, 7, 6, 5].map((r, i) => (r * 4 + (i % 4)) * 2), cols = arrange(ids, [], 0, { ...USUAL, arrange: 'type' }, engine);
  const line = layRows(cols, { room: 10, most: 1, least: 0.1, gap: () => 0, rows: 1 });
  const at = line.parts.flatMap((p) => p.cards);
  for (const [i, c] of at.entries()) expect(seenOf(line, c.id)).toBeCloseTo(i + 1 < at.length ? at[i + 1].x - c.x : Infinity, 5);
  const stacks = layColumns(cols, { room: 10, most: 1, strip: 0.3, gap: 0 });
  for (const c of stacks.parts.flatMap((p) => p.cards)) expect(seenOf(stacks, c.id)).toBe(Infinity);
});
