// Whoever finds the table full looks on, and never sees a card that not everybody sees.
import { afterEach, expect, test } from 'vitest';
import { Phase } from '../src/engine/engine';
import { parseTell } from '../src/table/parse';
import type { Scene } from '../src/table/protocol';
import { SETTINGS } from '../src/table/settings';
import { Table } from '../src/table/table';
import { engine, FAST, Guest, quick, until } from './kit';

let table: Table;
afterEach(() => table?.close());
const plays = (g: Guest) => {
  let done = -1;
  g.on = () => {
    const { look, me, turn, ready } = g.scene;
    if (!look || me === null) return;
    if (look.phase === Phase.RoundOver && !ready.includes(me)) return g.say({ do: 'ready' });
    if (look.phase > Phase.Play || look.current !== me || done === turn) return;
    done = turn;
    g.say({ do: 'play', turn, move: table.game!.legal().at(1) ?? table.game!.legal()[0] });
  };
  g.on(g);
};
const shown = (g: Guest) => g.heard.flatMap((t) => (t.at === 'watch' ? [t.scene] : []));

test('five friends: the fifth sees what everybody sees, no hand, and takes the seat of one who lost', async () => {
  table = new Table(engine, quick, { ...SETTINGS, rules: { ...SETTINGS.rules, rounds: 4 } }, [1, 1, 1, 1], FAST);
  const four = ['甲', '乙', '丙', '丁'].map((n, i) => new Guest(table, n, !i));
  const five = new Guest(table, '戊');
  expect(five.heard).toEqual([{ at: 'no', why: 'full' }]);
  let checked = 0;
  table.begin();
  four.forEach(plays);
  await until(() => four.every((g) => g.scene.look?.phase === Phase.MatchOver), 60_000);
  for (const s of shown(five) as Scene[]) {
    const look = s.look!;
    expect([s.me, s.watch, look.hand, look.can, look.give, look.out]).toEqual([null, true, [], undefined, undefined, undefined]);
    // the hands lie open only when the round is over, as for everybody
    if (!look.result) expect(look.rest).toBeUndefined();
    expect(parseTell(JSON.stringify({ at: 'watch', scene: s }))).not.toBeNull();
    checked++;
  }
  expect(checked).toBeGreaterThan(50);
  // what is known of the cards of seat 0 is what another seat knows
  const last = four[1].heard.flatMap((t) => (t.at === 'scene' && t.scene.look ? [t.scene] : []));
  const own = last.find((s) => s.me !== 0 && s.look!.phase === Phase.Play && s.look!.log.length > 5)!;
  const same = (shown(five) as Scene[]).find((s) => s.turn === own.turn)!;
  expect(same.look!.left[0]).toBe(own.look!.left[0]);
  const { winner } = four[0].scene.look!;
  expect(table.losers).toBe(1);
  table.rotate();
  expect(five.scene.me! & 1).toBe(1 - winner);
  const out = four.filter((g) => g.heard.at(-2)?.at === 'no' || g.heard.slice(-3).some((t) => t.at === 'no' && t.why === 'full'));
  expect(out.length).toBe(1);
  expect(out[0].name).not.toBe('甲');
  // the next round goes on with the five of them, and who got up waits in turn
  const waits: string[][] = [];
  table.onqueue = (n) => waits.push(n);
  out[0].say({ do: 'hello', v: 1, key: out[0].key, name: out[0].name, face: 1, seats: 6 });
  table.end();
  expect(out[0].heard.at(-1)).toEqual({ at: 'watch', scene: null });
}, 90_000);
