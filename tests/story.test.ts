import { expect, test } from 'vitest';
import { Kind, Phase, RULES, type Move, type Rules, type Seat } from '../src/engine/engine';
import { parseTell } from '../src/table/parse';
import { SETTINGS } from '../src/table/settings';
import { begun, best, count, moved, tell, type Story } from '../src/table/story';
import { Table } from '../src/table/table';
import { engine, FAST, Guest, quick, until } from './kit';

const bomb = (rank: number, n: number): Move => ({ kind: Kind.Bomb, key: rank, cards: Array.from({ length: n }, (_, i) => rank * 4 + (i % 4)) });
const rounds = (...levels: [number, number][]): Story['rounds'] => levels.map((l, i) => ({ order: [i % 2 ? 1 : 0, 2, 3, i % 2 ? 0 : 1] as Seat[], levels: l }));

test('the biggest bomb is the one that no other beats', () => {
  const look = engine.open(RULES, [1, 2]).look(0);
  let s = begun();
  for (const [seat, m] of [[1, bomb(5, 4)], [2, bomb(9, 5)], [3, bomb(11, 4)], [0, bomb(9, 5)], [3, { kind: Kind.Pair, key: 3, cards: [12, 13] }]] as [Seat, Move][]) s = tell(s, engine, look, seat, m);
  expect(s.bomb).toMatchObject({ seat: 2, move: { key: 9 }, round: 1 });
  expect(moved(s, 2, 1).bomb!.seat).toBe(1);
});

test('the turn is where the winners went ahead for good', () => {
  const told = best({ rounds: rounds([2, 0], [2, 5], [4, 5], [5, 5], [8, 5], [12, 5]), bomb: null }, 0);
  expect(told.turn).toEqual({ round: 5, behind: 3 });
  expect(told.ahead).toBe(false);
  expect(told.firsts).toEqual({ who: [0, 1], times: 3 });
  const other = best({ rounds: rounds([2, 0], [4, 0], [7, 1]), bomb: null }, 0);
  expect([other.turn, other.ahead]).toEqual([null, true]);
  // the first round of all says nothing
  expect(best({ rounds: rounds([2, 0]), bomb: null }, 0)).toEqual({ bomb: null, turn: null, ahead: false, firsts: null });
});

test('matches of one evening are counted for each person, and the next evening begins anew', () => {
  const [a, b, c] = ['a', 'b', 'c'].map((key) => ({ key, name: key.toUpperCase() }));
  let t = count(null, [{ ...a, won: true }, { ...b, won: false }], 0);
  t = count(t, [{ ...a, name: 'AA', won: true }, { ...c, won: true }], 3600e3);
  expect(t).toEqual({ matches: 2, at: 3600e3, people: [{ key: 'a', name: 'AA', won: 2 }, { key: 'b', name: 'B', won: 0 }, { key: 'c', name: 'C', won: 1 }] });
  expect(count(t, [{ ...b, won: true }], 9 * 3600e3)).toMatchObject({ matches: 1, people: [{ key: 'b', won: 1 }] });
});

test('from the second match on everybody is told who has won how many, also after the host was away', async () => {
  let table = new Table(engine, quick, { ...SETTINGS, rules: { ...RULES, rounds: 4 } }, [1, 1, 1, 1], FAST);
  const people = () => [new Guest(table, '甲', true), new Guest(table, '乙')];
  let all = people();
  const match = async () => {
    for (const g of all) {
      let done = -1;
      g.on = () => {
        const { look, me, turn, ready } = g.scene;
        if (!look || me === null) return;
        if (look.phase === Phase.RoundOver && !ready.includes(me)) return g.say({ do: 'ready' });
        if (look.phase > Phase.Play || look.current !== me || done === turn) return;
        done = turn;
        g.say({ do: 'play', turn, move: table.game!.legal().at(1) ?? table.game!.legal()[0] });
      };
    }
    table.begin();
    await until(() => all.every((g) => g.scene.look?.phase === Phase.MatchOver), 60_000);
    return all[1].scene.look!.winner === (all[1].scene.me! & 1);
  };
  const first = await match();
  expect(all[1].scene.evening).toBeUndefined();
  const saved = JSON.parse(JSON.stringify(table.saved()));
  table.close();
  table = Table.restore(saved, engine, quick, FAST)!;
  all = people();
  const second = await match();
  const told = all[1].scene.evening!;
  expect(parseTell(JSON.stringify({ at: 'scene', scene: all[1].scene }))).toMatchObject({ scene: { evening: { matches: 2 } } });
  const own = all[1].scene.seats[all[1].scene.me!] as { id: string };
  expect([told.matches, told.people.length, told.people.find((p) => p.id === own.id)!.won]).toEqual([2, 2, +first + +second]);
  table.closeDoor();
  expect(table.saved().evening).toBeNull();
  table.close();
}, 120_000);

test('a match is told at its end, also after it was put away, and not before', async () => {
  let table = new Table(engine, quick, { ...SETTINGS }, [1, 1, 1, 1], FAST);
  const play = (g: Guest) => {
    g.on = () => {
      const { look, me, turn, ready } = g.scene;
      if (!look || me === null) return;
      if (look.phase < Phase.MatchOver) expect(g.scene.story).toBeUndefined();
      // the rounds so far are known to all, and nothing else of it
      expect(g.scene.rounds!.length).toBe(look.round - (look.phase < Phase.RoundOver ? 1 : 0));
      if (look.phase === Phase.RoundOver && !ready.includes(me)) return g.say({ do: 'ready' });
      if (look.phase <= Phase.Play && look.current === me) g.say({ do: 'play', turn, move: table.game!.legal().at(-1)! });
    };
    g.on(g);
  };
  const first = new Guest(table, '甲', true);
  table.begin();
  play(first);
  await until(() => first.scene.look!.round === 3 && first.scene.look!.log.length > 4, 60_000);
  const kept = JSON.parse(JSON.stringify(table.saved()));
  table.close();
  const old = Table.restore({ ...kept, story: undefined }, engine, quick, FAST)!;
  expect(old.saved().story).toBeNull();
  old.close();
  table = Table.restore(kept, engine, quick, FAST)!;
  const again = new Guest(table, '甲', true);
  play(again);
  await until(() => again.scene.look?.phase === Phase.MatchOver, 60_000);
  const { story, look } = again.scene;
  expect(story!.rounds.length).toBe(look!.round);
  expect(story!.rounds.at(-1)).toEqual({ order: look!.result!.order, levels: look!.result!.after, team: look!.result!.team });
  expect(parseTell(JSON.stringify({ at: 'scene', scene: again.scene }))).toBeTruthy();
  again.on = () => {};
  again.say({ do: 'ready' });
  await until(() => again.scene.look!.phase < Phase.RoundOver);
  expect(table.saved().story!.rounds).toEqual([]);
  table.close();
}, 130_000);

test('what the end of a round would bring is what it brings', { timeout: 130_000 }, () => {
  const seen = new Set<string>();
  const kinds = [{}, { ace: 1 }, { ace: 2, streak: true, double: 4 }, { aceDouble: true }, { rounds: 4 }] as Partial<Rules>[];
  for (let n = 0; n < 60; n++) {
    const game = engine.open({ ...RULES, ...kinds[n % kinds.length] }, [n, 7]);
    for (let look = game.look(0), ahead = engine.ahead(look); look.phase !== Phase.MatchOver; look = game.look(0)) {
      if (look.phase === Phase.RoundOver) {
        game.next();
        look = game.look(0);
        ahead = engine.ahead(look);
        expect(ahead.map((a) => a.length)).toEqual([3, 3]);
      }
      game.play(look.current, game.think(1, 0, n));
      const now = game.look(0), { result } = now;
      if (!result || now.phase < Phase.RoundOver) continue;
      const told = ahead[result.team][result.order.indexOf(((result.order[0] + 2) % 4) as Seat) - 1];
      expect(told).toEqual({ levels: result.after, fails: now.fails, winner: now.winner, passed: result.passed, reset: result.reset });
      seen.add(result.passed ? 'passed' : result.reset ? 'reset' : result.over ? 'over' : now.fails.some(Boolean) ? 'failed' : 'on');
    }
    game.close();
  }
  expect([...seen].sort()).toEqual(['failed', 'on', 'over', 'passed', 'reset']);
  expect(engine.ahead({ rules: [], levels: [0, 0], fails: [0, 0], banker: -1, round: 1 })).toEqual([]);
});
