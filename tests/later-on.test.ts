// What comes after the table may come late: a round that was over before is written down all the same.
import { expect, test, vi } from 'vitest';
import { Phase } from '../src/engine/engine';
import { roundOf, type Round } from '../src/practice/record';
import { SETTINGS } from '../src/table/settings';
import { Table, type Ended, type Saved } from '../src/table/table';
import { engine, FAST, Guest, quick, until } from './kit';

const late = vi.hoisted(() => {
  let come = () => {};
  return { hooks: {} as { write?: (t: Ended, s: Saved) => void }, wait: new Promise<void>((r) => (come = r)), come: () => come() };
});
vi.mock('../src/ui/state', () => ({ hooks: late.hooks, sheet: {}, dressing: {} }));
vi.mock('../src/practice/opened', () => ({ opened: {} }));
vi.mock('../src/ui/kit', () => ({}));
vi.mock('../src/ui/lending', () => ({}));
const rounds: Round[] = [];
// like `write` in src/practice/session.ts
const write = (t: Ended, s: Saved) => {
  const r = t.game!.look(0).phase >= Phase.RoundOver && roundOf(t, s);
  if (r && rounds[0]?.start !== r.start) rounds.unshift(r);
};
vi.mock('../src/ui/more', async () => (await late.wait, (late.hooks.write = write), {}));

test('rounds are over before the rest of the program is there, and meanwhile the next one is played or the match is ended', async () => {
  await import('../src/ui/later-on');
  const orders: string[] = [];
  const tables = [false, true].map((ends, i) => {
    const table = new Table(engine, quick, SETTINGS, [1, 1, 1, 1], FAST);
    const me = new Guest(table, '我', true);
    table.onsave = (s) => {
      const look = table.game?.look(0);
      if (!look) return;
      late.hooks.write!(table, s);
      if (look.phase !== Phase.RoundOver || orders[i]) return;
      orders[i] = `${look.result!.order}`;
      queueMicrotask(() => (ends ? table.end() : table.goOn()));
    };
    table.begin();
    me.say({ do: 'auto', on: true });
    return table;
  });
  await until(() => !!orders[0] && !!orders[1] && tables[0].game!.look(0).round > 1);
  late.come();
  await until(() => rounds.length > 1, 3000).catch(() => {});
  tables.forEach((t) => t.close());
  expect(rounds.map((r) => `${r.outcome!.order}`)).toEqual(expect.arrayContaining(orders));
});
