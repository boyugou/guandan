import { expect, test } from 'vitest';
import { connection, disconnect, listens, receive, ticket } from '../services/rooms/wire';
import { packet, type Bytes } from '../src/net/packet';

const room = 'a'.repeat(32);
const address = 'ab'.repeat(8);
const text = (s: string) => [0, s.length, ...new TextEncoder().encode(s)];
const topic = (name: string) => text(room + '/' + name);
const sent = (kind: number) => Uint8Array.from([kind, ...Array(8).fill(171), ...new Uint8Array(540)]);
function client(host: boolean) {
  const c = connection(room);
  const received: Bytes[] = [];
  const forwarded: [string, Bytes][] = [];
  const forward = (to: string, data: Bytes) => forwarded.push([to, data]);
  const put = (b: Bytes, now = 0) => receive(c, b.buffer, now, (p) => received.push(p), forward);
  const will = host ? new Uint8Array(540) : sent(1);
  const hello = packet(0x10, [...text('MQTT'), 4, 6, 0, 20, ...text('clientname'), ...topic(host ? 'a' : 'h'), will.length >> 8, will.length & 255], will);
  put(hello);
  put(packet(0x82, [0, 1, ...topic(host ? 'h' : 'a'), 0, ...(host ? [] : [...topic(address), 0])]));
  return { c, received, forwarded, forward, put, hello };
}

test('the upgrade carries only the public routing tag in one versioned subprotocol', () => {
  expect(ticket('guandan.v1.' + room)).toBe(room);
  for (const value of [null, 'mqtt', 'guandan.v1.' + room + ',mqtt', '#r=AAAAAAAAAAAAAAAAAAAAAA', 'guandan.v1.#']) expect(ticket(value)).toBeUndefined();
});

test('a table and guests route only their own addressed envelopes and keep the last will until disconnect', () => {
  const h = client(true);
  const g = client(false);
  for (const { received } of [h, g]) expect(received.map((p) => p[0])).toEqual([0x20, 0x90]);
  expect(['h', 'a', address].filter((to) => listens(h.c, to))).toEqual(['h']);
  expect(['h', 'a', address].filter((to) => listens(g.c, to))).toEqual(['a', address]);
  for (const kind of [1, 3]) g.put(packet(0x30, topic('h'), sent(kind)));
  for (const kind of [2, 3]) h.put(packet(0x30, topic(address), sent(kind)));
  h.put(packet(0x30, topic('a'), new Uint8Array(540)));
  expect(h.forwarded.map(([to]) => to)).toEqual([address, address, 'a']);
  expect(g.forwarded.map(([to]) => to)).toEqual(['h', 'h']);
  g.put(packet(0xa2, [0, 2, ...topic(address)]));
  expect(listens(g.c, address)).toBe(false);
  // A quiet room can hibernate and still deliver an abrupt disconnect exactly once.
  const after = structuredClone(g.c);
  disconnect(after, g.forward);
  disconnect(after, g.forward);
  expect(g.forwarded).toHaveLength(3);
  h.put(packet(0xe0, []));
  disconnect(h.c, h.forward);
  expect(h.forwarded).toHaveLength(3);
});

test('no cross-room subscription, wildcard, guest broadcast, retained message or oversized packet', () => {
  const { put, hello, forwarded } = client(false);
  for (const message of [
    hello, packet(0x82, [0, 1, ...topic('#'), 0]), packet(0x82, [0, 1, ...topic('h'), 0]),
    packet(0x82, [0, 1, ...text('b'.repeat(32) + '/a'), 0]),
    packet(0x30, topic('a'), new Uint8Array(540)), packet(0x31, topic('h'), sent(1)),
    packet(0x30, topic('h'), sent(2)), packet(0x30, topic('h'), sent(1).slice(1)),
    packet(0x30, topic('h'), new Uint8Array(70000)), new Uint8Array([0xc0, 0, 0]),
  ]) expect(() => put(message)).toThrow();
  expect(forwarded).toHaveLength(0);
});

test('volume limits are per socket and expire without a database', () => {
  const { put } = client(false);
  const ping = packet(0xc0, []);
  for (let i = 0; i < 318; i++) put(ping);
  expect(() => put(ping)).toThrow();
  expect(() => put(ping, 5000)).not.toThrow();
});
