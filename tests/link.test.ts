import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { far } from '../src/net/link';

/** A line that the test holds at its other end. */
class Line extends EventTarget {
  static OPEN = 1;
  static all: Line[] = [];
  readyState = 0;
  said: string[] = [];
  onopen = () => {};
  onclose = () => {};
  onmessage = (_: { data: string }) => {};
  constructor() {
    super();
    Line.all.push(this);
  }
  send(t: string) {
    this.said.push(t);
  }
  close() {
    this.readyState = 3;
    queueMicrotask(() => this.onclose());
  }
  open() {
    this.readyState = 1;
    this.onopen();
  }
}
beforeEach(() => {
  vi.useFakeTimers();
  Line.all = [];
  vi.stubGlobal('WebSocket', Line);
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('removeEventListener', () => {});
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} });
});
afterEach(() => (vi.unstubAllGlobals(), vi.useRealTimers()));

test('after a break a guest may say again what was lost', async () => {
  const link = far('ws://x/ws', { key: 'k'.repeat(16), name: '乙', face: 1 });
  Line.all[0].open();
  const again = vi.fn();
  link.onno = again;
  Line.all[0].close();
  await vi.advanceTimersByTimeAsync(400);
  Line.all[1].open();
  expect(JSON.parse(Line.all[1].said[0])).toMatchObject({ do: 'hello' });
  expect(again).toHaveBeenCalledWith('turn');
  link.close();
});

test('a line that has gone silent is given up, one that says it is there is not', async () => {
  const link = far('ws://x/ws', { key: 'k'.repeat(16), name: '乙', face: 1 });
  Line.all[0].open();
  link.state.value = 'open';
  for (let i = 0; i < 12; i++) {
    await vi.advanceTimersByTimeAsync(5000);
    Line.all[0].onmessage({ data: '{"at":"here"}' });
  }
  expect(Line.all.length).toBe(1);
  expect(link.state.value).toBe('open');
  await vi.advanceTimersByTimeAsync(23_000);
  expect(link.state.value).toBe('lost');
  expect(Line.all.length).toBeGreaterThan(1);
  link.close();
  const n = Line.all.length;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(Line.all.length).toBe(n);
});
