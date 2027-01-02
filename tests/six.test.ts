import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Engine, Kind, MOST, Phase, RULES, type Move, type Seat } from '../src/engine/engine';

const engine = await Engine.start(readFileSync('src/engine/rules.wasm'));
const ALL: Seat[] = [0, 1, 2, 3, 4, 5];

test('six people play whole rounds with the simplest moves', () => {
  const g = engine.open({ ...RULES, people: 6 }, [7, 1]);
  let gifts = 0;
  for (let round = 1; round <= 12; round++) {
    for (let steps = 0; ; steps++) {
      expect(steps).toBeLessThan(5000);
      const looks = ALL.map((s) => g.look(s));
      const { phase, current, left, rules, last } = looks[0];
      expect(left).toHaveLength(6);
      expect(rules[9]).toBe(6);
      if (phase === Phase.RoundOver || phase === Phase.MatchOver) break;
      const look = looks[current];
      const [m] = g.legal();
      if (phase === Phase.Return) {
        gifts++;
        expect(m.kind).toBe(Kind.Tribute);
        expect(look.give).toContain(m.cards[0]);
      } else {
        expect(m.kind).toBe(last ? Kind.Pass : Kind.Single);
        expect(engine.answers(look.hand, look.level, last, 6).length > 0).toBe(look.can);
      }
      expect(look.hand.length).toBeLessThanOrEqual(MOST.hand);
      expect(look.tribute.length).toBeLessThanOrEqual(MOST.tribute);
      expect(g.play(((current + 1) % 6) as Seat, m)).toBe(false);
      const good = g.hint(1);
      expect(good.length).toBe(g.legal().length);
      const plays = (x: Move) => JSON.stringify([x.kind, x.key, x.cards]);
      expect(g.legal().map(plays)).toContain(plays(good[0]));
      // what a player is given knows no hand but that of the one to move, and that is enough for the same move
      const blind = engine.load(g.blind(7))!;
      expect(blind.look(current).hand).toEqual(look.hand);
      for (const level of [1, 3]) expect(blind.think(level, 0, 5)).toEqual(g.think(level, 0, 5));
      blind.close();
      expect(g.play(current, m)).toBe(true);
    }
    const { result, rest, finished } = g.look(5);
    expect([...result!.order].sort()).toEqual(ALL);
    expect(result!.order.slice(0, finished.length)).toEqual(finished);
    expect(result!.team).toBe(result!.order[0] % 2);
    expect(rest).toHaveLength(6);
    const again = engine.load(g.save())!;
    expect(again.look(3)).toEqual(g.look(3));
    again.close();
    g.next();
  }
  expect(gifts).toBeGreaterThan(0);
  g.close();
});

test('cards are read by the number of people', () => {
  const wild = 1; // the 2 of hearts when the 2 is played
  const nines = [28, 29, 30, 31].flatMap((c) => [c, c, c]);
  expect(engine.read([52, 52, 53, 53], 0, null)[0].kind).toBe(Kind.JokerBomb);
  expect(engine.read([52, 52, 53, 53], 0, null, 6)).toEqual([]);
  expect(engine.read([52, 52, 52, 53, 53, 53], 0, null, 6)[0].kind).toBe(Kind.JokerBomb);
  const most = [...nines, wild, wild, wild];
  const [bomb] = engine.read(most, 0, null, 6);
  expect([bomb.kind, bomb.cards.length]).toEqual([Kind.Bomb, MOST.play]);
  expect(engine.read(nines, 0, bomb, 6)).toEqual([]);
  expect(engine.read(most, 0, { ...bomb, cards: nines }, 6)).toHaveLength(1);
  expect(engine.read(nines, 0, null)).toEqual([]);
  expect(engine.answers(most, 0, { ...bomb, cards: nines }, 6).map((m) => m.cards.length)).toEqual([15, 14, 13]);
  expect(engine.answers([52, 52, 52, 53, 53, 53], 0, bomb, 6)).toHaveLength(1);
});
