// Practising: what is written down of a round, looking back at it, playing it again, and the endgames.
import { afterEach, expect, test } from 'vitest';
import { Kind, Phase, type Judgement, type Move, type Seat } from '../src/engine/engine';
import { lang } from '../src/lang';
import { decisions, replay, roundOf, type Round } from '../src/practice/record';
import { needed, wayFrom } from '../src/practice/endgame';
import PROBLEMS from '../src/practice/problems.json';
import { Review, weigh } from '../src/practice/review';
import { facts } from '../src/practice/why';
import { SETTINGS } from '../src/table/settings';
import { Table, type Saved } from '../src/table/table';
import { engine, FAST, Guest, quick, until } from './kit';

let table: Table;
afterEach(() => table?.close());
const open = () => (table = new Table(engine, quick, SETTINGS, [1, 1, 1, 1], FAST));

/** Plays some legal move at each turn, until `stop`. */
function plays(g: Guest, stop = () => false) {
  let done = -1;
  g.on = () => {
    const { look, me, turn } = g.scene;
    if (!look || look.phase > Phase.Play || look.current !== me || done === turn || stop()) return;
    done = turn;
    const m = table.game!.legal();
    g.say({ do: 'play', turn, move: m[Math.min(1, m.length - 1)] });
  };
  g.on(g);
}
async function one(): Promise<Round> {
  open();
  const g = new Guest(table, '我', true);
  table.begin();
  plays(g);
  await until(() => g.scene.look?.phase === Phase.RoundOver);
  return roundOf(table)!;
}

test('a round played alone is written down and can be gone through again', async () => {
  const round = await one();
  const positions = replay(engine, round)!;
  expect(positions.length).toBe(round.moves.length + 1);
  const end = engine.load(positions.at(-1)!)!;
  expect(end.look(0)).toEqual(table.game!.look(0));
  end.close();
  expect(round.outcome!.order).toEqual(table.game!.look(0).result!.order);
  const steps = decisions(engine, round, positions);
  expect(steps.length).toBeGreaterThan(3);
  expect(steps.every((i) => round.moves[i][0] === round.seat && !round.moves[i][3])).toBe(true);
  // it outlives being put away, in the middle as well
  const saved = JSON.parse(JSON.stringify(table.saved())) as Saved;
  const again = Table.restore(saved, engine, quick, FAST)!;
  expect(roundOf(again)).toEqual({ ...round, at: expect.any(Number), outcome: { ...round.outcome, at: expect.any(Number) } });
  again.close();
});

test('with a second person at the table nothing can be looked back at, and no scene tells of it', async () => {
  open();
  const a = new Guest(table, '甲', true);
  const b = new Guest(table, '乙');
  table.begin();
  plays(a);
  plays(b);
  await until(() => a.scene.look?.phase === Phase.RoundOver);
  expect(roundOf(table)).toBeNull();
  for (const t of [...a.heard, ...b.heard]) expect(JSON.stringify(t)).not.toMatch(/"(start|round|moves)":[["{]/);
});

test('while the round goes on, practising deals the hands of the others anew', async () => {
  open();
  const g = new Guest(table, '我', true);
  table.begin();
  plays(g, () => table.round!.moves.filter((m) => m[0] === 0).length >= 4);
  await until(() => g.scene.look!.current === 0 && table.round!.moves.filter((m) => m[0] === 0).length >= 4);
  const round = roundOf(table)!;
  expect(round.outcome).toBeNull();
  const review = Review.of(engine, round)!;
  let other = 0;
  for (let at = 0; at <= review.end; at++) {
    const { game } = review.from(at);
    const fork = engine.load(game)!;
    const mine = fork.look(0);
    expect(mine.current).toBe(0);
    const real = review.positions.map((_, i) => review.look(i)).find((l) => l.current === 0 && l.log.length === mine.log.length)!;
    expect(mine).toEqual(real);
    const then = review.positions[review.positions.findIndex((_, i) => review.look(i).log.length === mine.log.length)];
    const was = engine.load(then)!;
    other += +([1, 2, 3].some((s) => String(fork.look(s as Seat).hand) !== String(was.look(s as Seat).hand)));
    was.close();
    fork.close();
  }
  expect(other).toBe(review.end + 1);
});

test('the look-back asks without the hands of the others, looks twice only where it must, and can be stopped', async () => {
  const round = await one();
  const review = Review.of(engine, round)!;
  const bad = review.steps[1];
  const asked: number[] = [];
  const judge = async (game: Uint8Array, move: Move, _: number, budget: number): Promise<Judgement> => {
    const g = engine.load(game)!;
    const look = g.look(round.seat);
    const at = review.steps.find((s) => review.look(s).log.length === look.log.length && String(review.look(s).hand) === String(look.hand))!;
    const real = engine.load(review.positions[at])!;
    if (look.log.length < 60) expect([1, 2, 3].some((s) => String(g.look(s as Seat).hand) !== String(real.look(s as Seat).hand))).toBe(true);
    const best = g.legal()[0];
    g.close();
    real.close();
    expect(move).toEqual(review.played(at));
    if (budget) asked.push(at);
    return { best, gap: at === bad ? 0.5 : 0.05, sums: budget ? [24, 40, 24, 48] : [0, 0, 0, 0] };
  };
  await review.run(judge);
  expect(asked).toEqual([bad, bad, bad, bad]);
  expect(Object.keys(review.verdicts.value).map(Number).sort((a, b) => a - b)).toEqual(review.steps);
  expect(review.verdicts.value[bad]).toMatchObject({ cost: 1, sure: true });
  expect(review.verdicts.value[review.steps[0]].sure).toBe(false);
  expect(review.done.value).toBe(1);
  const second = Review.of(engine, round)!;
  void second.run(judge);
  second.stop();
  await new Promise((r) => setTimeout(r, 20));
  expect(second.done.value).toBe(0);
});

test('a loss is only told where it is clear', () => {
  const j = (sums: Judgement['sums']): Judgement => ({ best: { kind: Kind.Pass, key: 0, cards: [] }, gap: 0.3, sums });
  expect(weigh([j([24, 24, 24, 24])]).sure).toBe(true);
  // the same mean, but all over the place
  expect(weigh([j([24, 24, 24, 24 * 9])]).sure).toBe(false);
  // clear, but next to nothing
  expect(weigh([j([96, 96, 9.6, 1])]).sure).toBe(false);
  // too few tries
  expect(weigh([j([8, 8, 16, 32])]).sure).toBe(false);
  expect(weigh([j([0, 0, 0, 0])])).toMatchObject({ cost: 0, error: 0, sure: false });
});

test('what is said about two plays is true', () => {
  const look = (hand: number[], more = {}) => ({ hand, level: 0, me: 0 as Seat, last: null, lastPlayer: 0 as Seat, left: [hand.length, null, null, null], out: Array(15).fill(4), ...more }) as never;
  const read = (cards: number[], kind?: Kind) => engine.read(cards, 0, null).find((m) => kind === undefined || m.kind === kind)!;
  const four = [20, 21, 22, 23];
  lang.value = 'zh';
  // four sevens and a three: a single seven tears the bomb
  expect(facts(engine, look([...four, 4]), read([20]), read([4]))).toContain('这一手拆开了一个炸弹');
  expect(facts(engine, look([...four, 4]), read([4]), read([4]))).toEqual([]);
  const partner = { last: read([4]), lastPlayer: 2 as Seat };
  const pass = { kind: Kind.Pass, key: 0, cards: [] };
  expect(facts(engine, look([...four, 8], partner), read(four), pass)).toEqual(['这一轮队友的牌已经最大', '你用了炸弹，AI 没有用']);
  expect(facts(engine, look([53, 4, 8]), read([4]), read([53]))).toContain('别人手里没有更大的单张');
  expect(facts(engine, look([52, 4, 8]), read([4]), read([52])).join()).not.toContain('外面没有');
  expect(facts(engine, look([4, 9], { left: [2, 3, null, null] }), read([9]), read([4]))).toContain('下家只剩 3 张');
});

test('each endgame has one way, and it leads to where it says', () => {
  const same = (m: Move, level: number) => `${m.kind} ${m.key} ${m.cards.map((c) => (c === level * 4 + 1 ? 'w' : c >> 2)).sort()}`;
  const seen = new Set<string>();
  for (const [goal, hex] of (PROBLEMS as [number, string][][]).flat()) {
    expect(seen.has(hex)).toBe(false);
    seen.add(hex);
    const g = engine.pose(hex.match(/../g)!.map((x) => parseInt(x, 16)))!;
    const { current: me, level } = g.look(0);
    const all = g.solve();
    const good = all.filter((x) => x.value >= needed(goal));
    expect(new Set(good.map((x) => same(x.move, level))).size).toBe(1);
    expect(all.length).toBeGreaterThan(good.length + 2);
    expect(Math.max(...all.map((x) => x.value))).toBe(goal);
    // what is shown to whoever has missed it begins with that one
    const way = wayFrom(engine, g.save(), me);
    expect(same(way[0], level)).toBe(same(good[0].move, level));
    while (g.look(0).phase === Phase.Play) expect(g.play(g.look(0).current, g.reply())).toBe(true);
    const r = g.look(0).result!;
    expect(r.team === (me & 1) ? r.gain : -r.gain).toBe(goal);
    g.close();
  }
  expect(engine.pose([0, 0, 1])).toBeNull();
  expect([1, 2, 3].map(needed)).toEqual([1, 1, 3]);
});
