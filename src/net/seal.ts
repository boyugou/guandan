// What keeps a room secret from the brokers that carry it, and a hand secret from everybody else who was invited.
//
// The link holds 16 bytes: the mark, a hash of the public key of whoever deals. It is never sent anywhere. From it come
// the topic under which the two sides find each other and the key for their first words. With those words they exchange
// public keys (ECDH on P-256); the guest sees by the mark that the answer comes from the right table. All the rest is
// sealed with keys that only these two have, one for each direction, with AES-GCM.

import type { Bytes } from './mqtt';

const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const MARK = 16;
const utf8 = new TextEncoder();
const plain = new TextDecoder();
const join = (...parts: Uint8Array[]): Bytes => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
export const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const toText = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fromText = (s: string): Bytes | null => {
  try {
    return /^[\w-]*$/.test(s) ? Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)) : null;
  } catch {
    return null;
  }
};
const sha = async (...parts: Uint8Array[]): Promise<Bytes> => new Uint8Array(await crypto.subtle.digest('SHA-256', join(...parts)));

async function stretch(secret: Bytes, salt: Bytes, what: string, bytes: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: utf8.encode(what) }, key, bytes * 8));
}
const aes = (raw: Bytes) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

/** Whether this page may use the cryptography of the browser: not over plain http. */
export const canSeal = () => typeof crypto !== 'undefined' && !!crypto.subtle;

// ---- the two sides ----

export interface Keys { secret: CryptoKey; open: Bytes }
export type Kept = JsonWebKey;

export async function newKeys(): Promise<Keys> {
  const pair = await crypto.subtle.generateKey(CURVE, true, ['deriveBits']);
  return { secret: pair.privateKey, open: new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)) };
}
export const keep = (k: Keys): Promise<Kept> => crypto.subtle.exportKey('jwk', k.secret);
export async function restore(kept: Kept): Promise<Keys | null> {
  try {
    const secret = await crypto.subtle.importKey('jwk', kept, CURVE, true, ['deriveBits']);
    const [x, y] = [fromText(kept.x!)!, fromText(kept.y!)!];
    return { secret, open: join(new Uint8Array([4]), x, y) };
  } catch {
    return null;
  }
}

export interface Room { mark: Bytes; topic: string; key: CryptoKey }
export const markOf = async (open: Bytes): Promise<Bytes> => (await sha(utf8.encode('table'), open)).slice(0, MARK);
/** The mark of a room that is kept here, as it stands in its link. */
export const markIn = async (kept: Kept): Promise<string | null> => {
  const keys = await restore(kept);
  return keys && toText(await markOf(keys.open));
};
export const isMark = (s: string) => /^[\w-]{22}$/.test(s) && fromText(s)?.length === MARK;
export async function roomOf(mark: Bytes): Promise<Room> {
  const none = new Uint8Array();
  const [topic, key] = await Promise.all([stretch(mark, none, 'topic', 16), stretch(mark, none, 'first words', 32)]);
  return { mark, topic: hex(topic), key: await aes(key) };
}

/** The keys of one guest and the table. `guest` says which of the two this side is. */
export async function between(own: Keys, other: Bytes, mark: Bytes, guest: boolean): Promise<{ out: CryptoKey; into: CryptoKey }> {
  const theirs = await crypto.subtle.importKey('raw', other, CURVE, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, own.secret, 256));
  const salt = await sha(mark, ...(guest ? [own.open, other] : [other, own.open]));
  const [up, down] = await Promise.all([stretch(shared, salt, 'guest to table', 32).then(aes), stretch(shared, salt, 'table to guest', 32).then(aes)]);
  return guest ? { out: up, into: down } : { out: down, into: up };
}

// ---- messages ----

/** Lengths are told in steps: how many cards somebody holds must not be read from the size of a message. */
const STEP = 512;
const IV = 12;

/** In front of what was pressed, with its length; no JSON begins like that. */
const PRESSED = 1;
/** No message is longer than that, whatever it was pressed from. */
const LARGEST = 2 ** 18;
/** Whether this browser can make messages smaller. A whole table then fits into one packet, which on a bad line is often the difference. */
export const canPress = (() => {
  try {
    return !!new CompressionStream('deflate-raw') && !!new DecompressionStream('deflate-raw');
  } catch {
    return false;
  }
})();
async function through(bytes: Bytes, by: CompressionStream | DecompressionStream): Promise<Bytes> {
  // not by way of a Blob: Safari can fail to read one
  const into = (by.writable as WritableStream<Bytes>).getWriter();
  for (const done of [into.write(bytes), into.close()]) done.catch(() => {});
  const reader = (by.readable as ReadableStream<Bytes>).getReader();
  const parts: Bytes[] = [];
  for (let size = 0; ; ) {
    const { done, value } = await reader.read();
    if (done) return join(...parts);
    parts.push(value);
    if ((size += value.length) > LARGEST) {
      void reader.cancel().catch(() => {});
      throw new Error('too long');
    }
  }
}
async function press(text: Bytes): Promise<Bytes> {
  const body = await through(text, new CompressionStream('deflate-raw'));
  return body.length < 2 ** 16 ? join(new Uint8Array([PRESSED, body.length >> 8, body.length & 255]), body) : text;
}
const unpress = (b: Bytes) => through(b.slice(3, 3 + ((b[1] << 8) | b[2])), new DecompressionStream('deflate-raw'));

/** `where` is not hidden, but the message opens only in the place for which it was sealed. `small`: the other side can read what was pressed. */
export async function seal(key: CryptoKey, where: string, what: unknown, small = false): Promise<Bytes> {
  let text = utf8.encode(JSON.stringify(what));
  if (small && text.length > STEP) text = await press(text).catch(() => text);
  // JSON does not mind blanks at its end
  const padded = new Uint8Array(Math.ceil(text.length / STEP) * STEP).fill(32);
  padded.set(text);
  const iv = crypto.getRandomValues(new Uint8Array(IV));
  return join(iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8.encode(where) }, key, padded)));
}
/** null for whatever was not sealed with this key for this place. */
export async function unseal(key: CryptoKey, where: string, body: Bytes): Promise<unknown> {
  try {
    const text = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: body.subarray(0, IV), additionalData: utf8.encode(where) }, key, body.subarray(IV));
    const bytes = new Uint8Array(text);
    return JSON.parse(plain.decode(bytes[0] === PRESSED ? await unpress(bytes) : bytes));
  } catch {
    return null;
  }
}
/** Who has lent a room proves it with a word of which the other side knows only this. */
export const sealOf = async (word: string) => hex(await sha(utf8.encode(word)));
/** Who somebody is at this table and at no other, so that nobody can take their seat elsewhere with it. */
export const nameAt = async (key: string, mark: Bytes) => hex(await sha(utf8.encode(key), mark)).slice(0, 32);
