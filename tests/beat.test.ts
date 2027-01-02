// The timers that go on while the page is hidden: one page whose own timers are held back to one a minute, and a worker.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

let hidden = false;
let heard: (() => void)[] = [];
let workers = 0;
/** A clock of our own: the page's timers fire only on whole minutes while it is hidden, those of the worker when they are due. */
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
  const [wait, drop] = [setTimeout, clearTimeout];
  [hidden, heard, workers] = [false, [], 0];
  vi.stubGlobal('document', { get hidden() { return hidden; }, addEventListener: (_: string, f: () => void) => heard.push(f) });
  const held = (ms: number) => (hidden ? Math.ceil((performance.now() + ms) / 60_000) * 60_000 - performance.now() : ms);
  vi.stubGlobal('setTimeout', (f: () => void, ms = 0) => wait(f, held(ms)));
  vi.stubGlobal('Worker', class {
    onmessage = () => {};
    onerror = () => {};
    private t: ReturnType<typeof setTimeout> | undefined;
    constructor() { workers++; }
    postMessage(ms: number) { drop(this.t); this.t = wait(() => this.onmessage(), ms); }
    terminate() { drop(this.t); workers--; }
  });
});
afterEach(() => (vi.unstubAllGlobals(), vi.useRealTimers()));
const show = (on: boolean) => ((hidden = !on), heard.forEach((f) => f()));

test('each comes once and in time, seen or hidden, and the worker is there only while it is needed', async () => {
  const { once, every, stop } = await import('../src/beat');
  const said: string[] = [];
  const say = (x: string) => () => void said.push(`${x} ${performance.now() - began}`);
  const began = performance.now();
  once(say('a'), 300);
  const b = every(say('b'), 1000);
  await vi.advanceTimersByTimeAsync(1100);
  expect([said, workers]).toEqual([['a 300', 'b 1000'], 0]);
  show(false);
  said.length = 0;
  once(say('c'), 500);
  // comes before what the worker was told to wait for
  once(say('d'), 200);
  stop(once(say('never'), 100));
  await vi.advanceTimersByTimeAsync(1000);
  expect([said, workers]).toEqual([['d 1300', 'c 1600', 'b 2000'], 1]);
  show(true);
  expect(workers).toBe(0);
  said.length = 0;
  await vi.advanceTimersByTimeAsync(2000);
  expect(said).toEqual(['b 3000', 'b 4000']);
  stop(b);
  show(false);
  await vi.advanceTimersByTimeAsync(5000);
  expect([said.length, workers]).toEqual([2, 0]);
});

test('a chain of them goes on at its pace for an hour in the background', async () => {
  const { once } = await import('../src/beat');
  show(false);
  let n = 0;
  const go = () => void (n++, once(go, 1000));
  once(go, 1000);
  await vi.advanceTimersByTimeAsync(3_600_000);
  expect(n).toBeGreaterThan(3590);
});

test('one that fails stops none of the others, and without a worker the page still has its own', async () => {
  const { once } = await import('../src/beat');
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  show(false);
  let n = 0;
  once(() => { throw new Error('no'); }, 10);
  once(() => void n++, 10);
  await vi.advanceTimersByTimeAsync(20);
  expect([n, error.mock.calls.length]).toEqual([1, 1]);
  show(true);
  vi.stubGlobal('Worker', class { constructor() { throw new Error('not here'); } });
  show(false);
  once(() => void n++, 10);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(n).toBe(2);
});
