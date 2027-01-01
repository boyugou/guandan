import { expect, test, vi } from 'vitest';
import { Cutter, packet } from '../src/net/mqtt';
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

test('everything arrives once and in order over a line that loses, doubles and mixes up', async () => {
  const [h, g] = [await newKeys(), await newKeys()];
  const mark = await markOf(h.open);
  const [hk, gk] = [await between(h, g.open, mark, false), await between(g, h.open, mark, true)];
  vi.stubGlobal('RTCPeerConnection', undefined);
  let a: Pair, b: Pair;
  const bad = (to: () => Pair) => (f: Uint8Array<ArrayBuffer>) => {
    for (let i = Math.floor(Math.random() * 3); i > 0; i--) setTimeout(() => void to().hear(f), Math.random() * 60);
  };
  a = new Pair('x', hk, bad(() => b), false);
  b = new Pair('x', gk, bad(() => a), true);
  const got: string[] = [];
  b.ontext = (t) => got.push(t);
  for (let i = 0; i < 40; i++) a.send('t', String(i));
  await expect.poll(() => got.length, { timeout: 30_000 }).toBe(40);
  expect(got).toEqual(Array.from({ length: 40 }, (_, i) => String(i)));
  const over = vi.fn();
  a.onover = over;
  b.end();
  a.check();
  await expect.poll(() => over.mock.calls.length, { timeout: 8000 }).toBe(1);
  vi.unstubAllGlobals();
});

test('what a strange table or guest says is looked at first', () => {
  const sitter = { kind: 'robot', level: 3, name: '老秦', face: 0 };
  const scene = { seats: [sitter, sitter, sitter, sitter], settings: { rules: {}, clock: 0, recall: 'all', chat: true }, me: 1, host: false, look: null, left: null, turn: 1, ready: [] };
  expect(parseTell(JSON.stringify({ at: 'scene', scene }))).toBeTruthy();
  for (const bad of ['', '{', 'null', '[]', '{"at":"x"}', '{"at":"scene"}', JSON.stringify({ at: 'scene', scene: { ...scene, seats: [sitter] } }), JSON.stringify({ at: 'scene', scene: { ...scene, look: { hand: [99] } } }), JSON.stringify({ at: 'hint', turn: 1, moves: [{ kind: 1, key: 1, cards: ['x'] }] })]) expect(parseTell(bad)).toBeNull();
  const wrote = (text: unknown, seat: unknown = 2) => parseTell(JSON.stringify({ at: 'write', seat, text, more: 1 }));
  expect(wrote(' <b>好</b>\u202e\n牌 ')).toEqual({ at: 'write', seat: 2, text: '<b>好</b> 牌' });
  for (const bad of [wrote('好', 4), wrote(['好']), wrote('\u200b'), wrote('好'.repeat(501))]) expect(bad).toBeNull();
  expect(parseSignal({ no: 1, sdp: { type: 'offer', sdp: 'v=0' } })).toBeTruthy();
  for (const bad of [null, 1, {}, { no: -1, ice: {} }, { no: 1, sdp: { type: 'rollback', sdp: '' } }, { no: 1, ice: { candidate: 'x'.repeat(600) } }]) expect(parseSignal(bad)).toBeNull();
});
