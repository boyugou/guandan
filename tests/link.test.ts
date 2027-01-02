import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Door, far } from '../src/net/link';
import { WebRoom, WebWay } from '../src/net/web';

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
    queueMicrotask(() => this.onclose?.());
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

test('whoever finds no seat waits on the same line and asks again', async () => {
  const link = far('ws://x/ws', { key: 'k'.repeat(16), name: '乙', face: 1 });
  const [line] = Line.all;
  line.open();
  line.onmessage({ data: '{"at":"no","why":"full"}' });
  expect(link.state.value).toBe('full');
  await vi.advanceTimersByTimeAsync(8100);
  expect(line.said).toHaveLength(2);
  expect(JSON.parse(line.said[1])).toMatchObject({ do: 'hello', name: '乙' });
  expect(Line.all).toHaveLength(1);
  // the table has gone: it is not known any more whether it is full
  line.close();
  await vi.advanceTimersByTimeAsync(1);
  expect(link.state.value).toBe('joining');
  link.close();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(Line.all).toHaveLength(1);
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

async function wifiRoom() {
  const local = 'http://192.0.2.1/#join';
  const wifi = { open: async () => ({ links: [local] }), close: vi.fn(), send() {}, drop() {}, onguest() {} };
  const door = await Door.open(wifi, () => null);
  const save = vi.fn();
  const online = new WebRoom('https://example.org/', null, save);
  door.web.value = online;
  return { local, wifi, door, online, save };
}

test('closing the Wi-Fi room cancels a pending invitation without saving or connecting', async () => {
  const { wifi, door, online, save } = await wifiRoom();
  const opening = door.also(online);
  door.close();
  await opening;
  expect(wifi.close).toHaveBeenCalledOnce();
  expect(door.links.value).toEqual([]);
  expect(save).not.toHaveBeenCalled();
  expect(Line.all).toHaveLength(0);
  expect(vi.getTimerCount()).toBe(0);
});

test('a new room can still add an online invitation and close both ways in', async () => {
  const { local, wifi, door, online, save } = await wifiRoom();
  expect(Line.all).toHaveLength(0);
  await door.also(online);
  expect(door.links.value).toEqual([local, expect.stringMatching(/^https:.*#r=/)]);
  expect(save).toHaveBeenCalledOnce();
  expect(Line.all.length).toBeGreaterThan(0);
  const attempts = Line.all.length;
  Line.all.forEach((line) => line.close());
  await vi.advanceTimersByTimeAsync(1);
  door.close();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(door.links.value).toEqual([]);
  expect(wifi.close).toHaveBeenCalledOnce();
  expect(Line.all).toHaveLength(attempts);
  expect(Line.all.every((line) => line.readyState === 3)).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

test('leaving a pending guest session before key setup finishes opens no connections', async () => {
  const way = new WebWay('AAAAAAAAAAAAAAAAAAAAAA');
  way.close();
  await way.ready;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(Line.all).toHaveLength(0);
  expect(vi.getTimerCount()).toBe(0);
});
