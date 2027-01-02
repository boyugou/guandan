import { expect, test, vi } from 'vitest';
import { Broker, type Bytes, Cutter, packet } from '../src/net/mqtt';
import { Pair } from '../src/net/pair';
import { between, isMark, keep, markOf, newKeys, restore, roomOf, seal, toText, unseal } from '../src/net/seal';
import { linkTo, roomIn } from '../src/net/web';
import { parseSignal, parseTell } from '../src/table/parse';

test('packets are cut out of a stream that comes in any pieces', () => {
  const all = [packet(0x30, [1, 2], new Uint8Array(300).fill(7)), packet(0xd0, []), packet(0x90, [0, 1, 0])];
  const stream = Uint8Array.from(all.flatMap((p) => [...p]));
  for (const step of [1, 2, 7, 302, 1000]) {
    const cutter = new Cutter();
    const got: number[][] = [];
    for (let i = 0; i < stream.length; i += step) for (const [head, body] of cutter.feed(stream.slice(i, i + step))) got.push([head, body.length]);
    expect(got).toEqual([[0x30, 302], [0xd0, 0], [0x90, 3]]);
  }
  expect(() => [...new Cutter().feed(new Uint8Array([0x30, 255, 255, 255, 255, 255, 1]))]).toThrow();
  expect(() => [...new Cutter().feed(new Uint8Array([0x30, 255, 255, 127]))]).toThrow();
});

test('the link is the hash of a key, and only its owner can answer for it', async () => {
  const host = await newKeys();
  const mark = await markOf(host.open);
  const link = linkTo('https://x/y/', mark);
  expect(roomIn(new URL(link).hash)).toBe(toText(mark));
  expect(isMark(toText(mark))).toBe(true);
  const back = (await restore(await keep(host)))!;
  expect(toText(await markOf(back.open))).toBe(toText(mark));
  const [a, b] = [await newKeys(), await newKeys()];
  const ofA = await between(a, host.open, mark, true);
  const hostA = await between(back, a.open, mark, false);
  const hostB = await between(back, b.open, mark, false);
  const m = await seal(hostA.out, 'a', { hand: [1, 2, 3] });
  expect(await unseal(ofA.into, 'a', m)).toEqual({ hand: [1, 2, 3] });
  // neither another guest with the same link, nor in another place, nor in the other direction, nor with the key of the room
  const ofB = await between(b, host.open, mark, true);
  expect(await unseal(ofB.into, 'a', m)).toBeNull();
  expect(await unseal(hostB.out, 'a', m)).toBeNull();
  expect(await unseal(ofA.into, 'b', m)).toBeNull();
  expect(await unseal(ofA.out, 'a', m)).toBeNull();
  expect(await unseal((await roomOf(mark)).key, 'a', m)).toBeNull();
  // short and long hands look the same
  expect((await seal(hostA.out, 'a', [1])).length).toBe((await seal(hostA.out, 'a', Array(27).fill(53))).length);
});

test('a long message is made smaller for whoever can read that, and nothing can blow it up', async () => {
  const key = (await roomOf(new Uint8Array(16))).key;
  const table = { log: Array.from({ length: 60 }, (_, i) => ({ p: i % 4, m: { kind: 1, key: i % 15, cards: [i] } })), name: '小丁' };
  const [long, small] = [await seal(key, 'x', table), await seal(key, 'x', table, true)];
  expect(small.length).toBeLessThan(long.length / 2);
  expect((small.length - 28) % 512).toBe(0);
  for (const b of [long, small]) expect(await unseal(key, 'x', b)).toEqual(table);
  expect(await unseal(key, 'x', await seal(key, 'x', 'a'.repeat(3e6), true))).toBeNull();
});

test('a message that cannot be made smaller goes as it is', async () => {
  const key = (await roomOf(new Uint8Array(16))).key;
  const long = '小丁'.repeat(600);
  // as in Safari now and then
  vi.stubGlobal('Blob', class { stream() { throw new DOMException('The I/O read operation failed.', 'NotReadableError'); } });
  try {
    expect(await unseal(key, 'x', await seal(key, 'x', long, true))).toBe(long);
    vi.stubGlobal('CompressionStream', class { constructor() { throw new Error('no memory'); } });
    expect(await unseal(key, 'x', await seal(key, 'x', long, true))).toBe(long);
  } finally {
    vi.unstubAllGlobals();
  }
});

test('one that is missing is sent again as soon as a later one has come', async () => {
  const [h, g] = [await newKeys(), await newKeys()];
  const mark = await markOf(h.open);
  const [hk, gk] = [await between(h, g.open, mark, false), await between(g, h.open, mark, true)];
  const got: string[] = [];
  let lose = 0;
  // 20 ms each way
  const a: Pair = new Pair('x', hk, (f) => lose-- > 0 || setTimeout(() => void b.hear(f), 20), false, true);
  const b: Pair = new Pair('x', gk, (f) => setTimeout(() => void a.hear(f), 20), true, true);
  b.ontext = (t) => got.push(t);
  try {
    for (const t of ['1', '2', '3']) a.send('t', t), await new Promise((r) => setTimeout(r, 250));
    lose = 1;
    a.send('t', '4');
    await new Promise((r) => setTimeout(r, 120));
    const began = Date.now();
    a.send('t', '5');
    await vi.waitFor(() => expect(got).toEqual(['1', '2', '3', '4', '5']), { interval: 10 });
    expect(Date.now() - began).toBeLessThan(300);
  } finally {
    a.end();
    b.end();
  }
});

test('what is missing is sent again, and who is gone is found out, also when the clock of the device has been set back', async () => {
  const [h, g] = [await newKeys(), await newKeys()];
  const mark = await markOf(h.open);
  const [hk, gk] = [await between(h, g.open, mark, false), await between(g, h.open, mark, true)];
  const got: string[] = [];
  let lose = 1, set = 0, cut = false;
  const now = Date.now.bind(Date);
  vi.spyOn(Date, 'now').mockImplementation(() => now() + set);
  const a: Pair = new Pair('x', hk, (f) => cut || lose-- > 0 || setTimeout(() => void b.hear(f), 20), false);
  const b: Pair = new Pair('x', gk, (f) => cut || setTimeout(() => void a.hear(f), 20), true);
  b.ontext = (t) => got.push(t);
  const over = vi.fn();
  a.onover = over;
  try {
    a.send('t', '1');
    await new Promise((r) => setTimeout(r, 300));
    set = -3600_000;
    await vi.waitFor(() => expect(got).toEqual(['1']), { timeout: 4000, interval: 20 });
    cut = true;
    a.check(500);
    set = -7200_000;
    await vi.waitFor(() => expect(over).toHaveBeenCalledTimes(1), 9000);
  } finally {
    a.end();
    b.end();
    vi.restoreAllMocks();
  }
}, 15_000);

test('a line on which answers take long is not given up because the table asks for a quick one', async () => {
  const [h, g] = [await newKeys(), await newKeys()];
  const mark = await markOf(h.open);
  const [hk, gk] = [await between(h, g.open, mark, false), await between(g, h.open, mark, true)];
  let cut = false;
  // 400 ms each way
  const a: Pair = new Pair('x', hk, (f) => setTimeout(() => cut || void b.hear(f), 400), false);
  const b: Pair = new Pair('x', gk, (f) => setTimeout(() => cut || void a.hear(f), 400), true);
  const over = vi.fn();
  b.onover = over;
  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
  try {
    b.send('t', '1');
    await pause(1200);
    b.check(500);
    await pause(1300);
    expect(over).not.toHaveBeenCalled();
    // who is really gone is still found out soon
    cut = true;
    b.check(500);
    await vi.waitFor(() => expect(over).toHaveBeenCalledTimes(1), 9000);
  } finally {
    a.end();
    b.end();
  }
}, 15_000);

test('everything arrives once and in order over a line that loses, doubles and mixes up', async () => {
  const [h, g] = [await newKeys(), await newKeys()];
  const mark = await markOf(h.open);
  const [hk, gk] = [await between(h, g.open, mark, false), await between(g, h.open, mark, true)];
  const first: Bytes[] = [], retries: Bytes[] = [], receipts: Bytes[] = [];
  vi.useFakeTimers();
  const a = new Pair('x', hk, (f, all) => (all ? retries : first).push(f), false);
  const b = new Pair('x', gk, (f) => receipts.push(f), true);
  try {
    const got: string[] = [];
    b.ontext = (t) => got.push(t);
    const messages = Array.from({ length: 40 }, (_, i) => String(i));
    // Lose the first message for sure, even if the others finish sealing out of order.
    a.send('t', messages[0]);
    await vi.waitFor(() => expect(first).toHaveLength(1));
    for (const t of messages.slice(1)) a.send('t', t);
    await vi.waitFor(() => expect(first).toHaveLength(messages.length));
    for (let i = first.length - 1; i > 0; i--) {
      if (i % 3 === 0) continue;
      await b.hear(first[i]);
      if (i % 2 === 0) await b.hear(first[i]);
    }
    expect(got).toEqual([]);

    await vi.advanceTimersByTimeAsync(2000);
    expect(retries).toHaveLength(messages.length);
    // The timer has fired. Let the receipt finish sealing without advancing the retry clock.
    await vi.waitFor(() => expect(receipts.length).toBeGreaterThan(0), { interval: 0 });
    receipts.length = 0;
    for (const f of retries) await b.hear(f);
    expect(got).toEqual(messages);
    await vi.advanceTimersByTimeAsync(250);
    await vi.waitFor(() => expect(receipts).toHaveLength(1));
    await a.hear(receipts[0]);
    await vi.advanceTimersByTimeAsync(6000);
    expect(retries).toHaveLength(messages.length);

    const over = vi.fn();
    a.onover = over;
    b.end();
    a.check();
    await vi.advanceTimersByTimeAsync(8000);
    expect(over).toHaveBeenCalledTimes(1);
  } finally {
    a.end();
    b.end();
    vi.useRealTimers();
  }
});

test('what a strange table or guest says is looked at first', () => {
  const sitter = { kind: 'robot', level: 3, name: '老秦', face: 0 };
  const scene = { seats: [sitter, sitter, sitter, sitter], settings: { rules: {}, clock: 0, recall: 'all', chat: true }, me: 1, host: false, look: null, left: null, turn: 1, ready: [] };
  expect(parseTell(JSON.stringify({ at: 'scene', scene }))).toBeTruthy();
  // as tables said it before there were messages to type
  const before = { ...scene, settings: { rules: scene.settings.rules, clock: 0 } };
  expect(parseTell(JSON.stringify({ at: 'scene', scene: before }))).toMatchObject({ scene: { settings: { recall: 'all', counter: true, chat: false } } });
  const told = (settings: object) => parseTell(JSON.stringify({ at: 'scene', scene: { ...scene, settings: { ...scene.settings, ...settings } } }));
  // a table that knows one choice for both has the counter only where all may be looked up
  expect(told({ recall: 'last' })).toMatchObject({ scene: { settings: { recall: 'last', counter: false } } });
  expect(told({ recall: 'none', counter: true, next: { recall: 'all', counter: false } })).toMatchObject({ scene: { settings: { counter: true, next: { recall: 'all', counter: false, hint: true } } } });
  for (const bad of [{ counter: 1 }, { next: 3 }, { next: { recall: 'all' } }, { next: { recall: 'some', counter: true } }]) expect(told(bad)).toBeNull();
  for (const bad of ['', '{', 'null', '[]', '{"at":"x"}', '{"at":"scene"}', JSON.stringify({ at: 'scene', scene: { ...scene, seats: [sitter] } }), JSON.stringify({ at: 'scene', scene: { ...scene, look: { hand: [99] } } }), JSON.stringify({ at: 'hint', turn: 1, moves: [{ kind: 1, key: 1, cards: ['x'] }] })]) expect(parseTell(bad)).toBeNull();
  const wrote = (text: unknown, seat: unknown = 2) => parseTell(JSON.stringify({ at: 'write', seat, text, more: 1 }));
  expect(wrote(' <b>好</b>\u202e\n牌 ')).toEqual({ at: 'write', seat: 2, text: '<b>好</b> 牌' });
  for (const bad of [wrote('好', 6), wrote(['好']), wrote('\u200b'), wrote('好'.repeat(501))]) expect(bad).toBeNull();
  expect(parseSignal({ no: 1, sdp: { type: 'offer', sdp: 'v=0' } })).toBeTruthy();
  for (const bad of [null, 1, {}, { no: -1, ice: {} }, { no: 1, sdp: { type: 'rollback', sdp: '' } }, { no: 1, ice: { candidate: 'x'.repeat(600) } }]) expect(parseSignal(bad)).toBeNull();
});

test('where every broker takes longer to be ready than it is given at first, one still gets through', async () => {
  vi.useFakeTimers();
  let dialled = 0;
  // ready 9 s after it was dialled, as on a mobile network that hardly holds
  vi.stubGlobal('WebSocket', class {
    static OPEN = 1;
    readyState = 0;
    onopen = () => {};
    onmessage = (_: { data: ArrayBuffer }) => {};
    private readonly timers = [
      setTimeout(() => ((this.readyState = 1), this.onopen()), 7500),
      setTimeout(() => this.onmessage({ data: new Uint8Array([0x20, 2, 0, 0, 0x90, 3, 0, 1, 0]).buffer }), 9000),
    ];
    constructor() {
      dialled++;
    }
    send() {}
    close() {
      this.timers.forEach(clearTimeout);
    }
  });
  const broker = new Broker('wss://x', () => ['a'], null, { change() {}, hear() {}, served: false });
  try {
    await vi.advanceTimersByTimeAsync(60_000);
    expect(broker.up).toBe(true);
    expect(dialled).toBeLessThan(4);
  } finally {
    broker.close();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
