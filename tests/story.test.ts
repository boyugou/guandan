import { expect, test } from 'vitest';
import { Kind, Phase, RULES, type Move, type Seat } from '../src/engine/engine';
import { parseTell } from '../src/table/parse';
import { SETTINGS } from '../src/table/settings';
import { begun, best, moved, tell, type Story } from '../src/table/story';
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

test('a match is told at its end, also after it was put away, and not before', async () => {
  let table = new Table(engine, quick, { ...SETTINGS }, [1, 1, 1, 1], FAST);
  const play = (g: Guest) => {
    g.on = () => {
      const { look, me, turn, ready } = g.scene;
      if (!look || me === null) return;
      if (look.phase < Phase.MatchOver) expect(g.scene.story).toBeUndefined();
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
  expect(story!.rounds.at(-1)).toEqual({ order: look!.result!.order, levels: look!.result!.after });
  expect(parseTell(JSON.stringify({ at: 'scene', scene: again.scene }))).toBeTruthy();
  again.on = () => {};
  again.say({ do: 'ready' });
  await until(() => again.scene.look!.phase < Phase.RoundOver);
  expect(table.saved().story!.rounds).toEqual([]);
  table.close();
}, 130_000);
