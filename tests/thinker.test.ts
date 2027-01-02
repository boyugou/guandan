// The thread in which the robots think may die or say nothing: the table gets a move all the same, and the next turns a new thread.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { RULES } from '../src/engine/engine';
import type { Done, Task } from '../src/table/brain';
import { engine, Guest, quick } from './kit';

const threads: Thread[] = [];
let broken = false;
class Thread {
  onmessage: (e: { data: Done }) => void = () => {};
  onerror: () => void = () => {};
  mute = false;
  asked = 0;
  over = false;
  constructor() {
    threads.push(this);
    if (broken) setTimeout(() => this.onerror(), 10);
  }
  postMessage(t: Task) {
    if (t.id) this.asked++;
    if (this.mute || broken) return;
    const answer = (d: Omit<Done, 'id'>) => setTimeout(() => this.over || this.onmessage({ data: { id: t.id, ...d } }), 20);
    if (!('game' in t)) return void answer({});
    const g = engine.load(t.game)!;
    answer('hint' in t ? { moves: g.legal() } : { move: g.legal()[0] });
    g.close();
  }
  terminate() {
    this.over = true;
  }
}
vi.mock('../src/load', () => ({ brain: async () => ({ wasm: new ArrayBuffer(1), net: new ArrayBuffer(1) }), brainWorker: () => new Thread() }));
const { Robots, arrived } = await import('../src/table/thinker');
const { Table } = await import('../src/table/table');
const { SETTINGS } = await import('../src/table/settings');

beforeEach(() => {
  threads.length = 0;
  broken = false;
  arrived.value = 0;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => (vi.restoreAllMocks(), vi.useRealTimers()));
const blind = () => engine.open(RULES, [1, 2]).blind(3);
const soon = async <T>(p: Promise<T>, ms: number) => (await vi.advanceTimersByTimeAsync(ms), Promise.race([p, Promise.resolve('not yet' as const)]));

test('a thread that says nothing is given up after nine seconds, and the next turn has a new one', async () => {
  const robots = new Robots(engine);
  expect(await soon(robots.move(blind(), 6), 1000)).toHaveProperty('kind');
  threads[0].mute = true;
  const move = robots.move(blind(), 6);
  expect(await soon(move, 8000)).toBe('not yet');
  expect(await soon(move, 1500)).toHaveProperty('kind');
  expect(threads[0].over).toBe(true);
  expect(await soon(robots.move(blind(), 6), 1000)).toHaveProperty('kind');
  expect([threads.length, threads[1].asked]).toEqual([2, 1]);
});
test('a thread that dies while it thinks is replaced at once', async () => {
  const robots = new Robots(engine);
  await soon(robots.move(blind(), 6), 1000);
  threads[0].mute = true;
  const move = robots.move(blind(), 6);
  threads[0].onerror();
  expect(await soon(move, 100)).toHaveProperty('kind');
  await soon(robots.move(blind(), 6), 1000);
  expect([threads.length, threads[1].asked]).toEqual([2, 1]);
});
test('threads that cannot even begin are not started over and over', async () => {
  broken = true;
  const robots = new Robots(engine);
  expect(await soon(robots.move(blind(), 6), 20_000)).toHaveProperty('kind');
  expect(threads.length).toBeLessThan(5);
  expect(arrived.value).toBe(-1);
});

/** A match in which it is the turn of the host. */
const turn = async (hint: () => Promise<never>) => {
  const thinker = { ...quick, hint: vi.fn(hint) };
  const table = new Table(engine, thinker, SETTINGS);
  const h = new Guest(table, 'host', true);
  table.begin();
  for (let i = 0; i < 100 && h.scene.look!.current !== h.scene.me; i++) await vi.advanceTimersByTimeAsync(500);
  return { table, h, thinker };
};
test('a hint that fails is asked for once more, and then the simplest move is the hint', async () => {
  const { h, thinker, table } = await turn(() => Promise.reject(new Error('no')));
  const got: unknown[] = [];
  h.say({ do: 'hint' });
  await vi.advanceTimersByTimeAsync(100);
  for (const t of h.heard) if (t.at === 'hint') got.push(t.moves);
  expect(got).toEqual([[table.game!.legal()[0]]]);
  expect(thinker.hint).toHaveBeenCalledTimes(2);
});
test('whoever asks again in their next turn is answered, though the first answer is still on its way', async () => {
  let first = true;
  const { h, table } = await turn(() => new Promise<never>((r) => (setTimeout(() => r([] as never), first ? 60_000 : 10), (first = false))));
  h.say({ do: 'hint' });
  const { turn: was } = h.scene;
  h.say({ do: 'play', move: table.game!.legal()[0], turn: was });
  for (let i = 0; i < 100 && (h.scene.look!.current !== h.scene.me || h.scene.turn === was); i++) await vi.advanceTimersByTimeAsync(200);
  h.say({ do: 'hint' });
  await vi.advanceTimersByTimeAsync(61_000);
  expect(h.heard.filter((t) => t.at === 'hint').map((t) => (t as { turn: number }).turn)).toEqual([h.scene.turn]);
});
