import { expect, test } from 'vitest';
import { Kind, Phase, RULES, type Move, type Rules, type Seat } from '../src/engine/engine';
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

test('when the host starts another match at once, its story and mark are fresh and survive being put away', async () => {
  let table = new Table(engine, quick, { ...SETTINGS, rules: { ...SETTINGS.rules, rounds: 4, tribute: false, bunched: true } }, [1, 1, 1, 1], FAST);
  const play = (g: Guest) => {
    g.on = () => {
      const { look, me, turn, ready } = g.scene;
      if (!look || me === null) return;
      if (look.phase === Phase.RoundOver && !ready.includes(me)) return g.say({ do: 'ready' });
      if (look.phase > Phase.Play || look.current !== me) return;
      g.say({ do: 'play', turn, move: table.game!.legal()[0] });
    };
    g.on(g);
  };
  const host = new Guest(table, '甲', true), guest = new Guest(table, '乙');
  table.begin();
  const first = host.scene.match!;
  expect(first).toMatch(/^[a-f0-9]{16}$/);
  play(host);
  play(guest);
  await until(() => host.scene.look?.phase === Phase.MatchOver && guest.scene.look?.phase === Phase.MatchOver, 30_000);
  expect(host.scene.story!.rounds.length).toBe(host.scene.look!.round);
  host.say({ do: 'ready' });
  table.goOn();
  expect(host.scene.look!.phase).toBeLessThan(Phase.RoundOver);
  expect(host.scene.look!.round).toBe(1);
  const second = host.scene.match!;
  expect(second).not.toBe(first);
  expect(table.saved().story).toEqual({ rounds: [], bomb: null });
  // put away in the middle of the new match: the story belongs to it, not to the one before
  const kept = JSON.parse(JSON.stringify(table.saved()));
  expect(kept.match).toBe(second);
  expect(kept.story.rounds).toEqual([]);
  table.close();
  table = Table.restore(kept, engine, quick, FAST)!;
  const backHost = new Guest(table, '甲', true, host.key), backGuest = new Guest(table, '乙', false, guest.key);
  play(backHost);
  play(backGuest);
  expect(backHost.scene.match).toBe(second);
  expect(table.saved().story).toBeTruthy();
  await until(() => backHost.scene.look?.phase === Phase.MatchOver, 30_000);
  expect(backHost.scene.story!.rounds.length).toBe(backHost.scene.look!.round);
  table.close();
}, 60_000);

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
