// Signatures as BIP 340 has them, which relays of Nostr ask for. The keys are made for one visit and thrown away, and
// prove nothing about anybody: what is said is sealed in seal.ts, long before it comes here. So this is short, and does
// not hide how long it takes.
// https://github.com/bitcoin/bips/blob/master/bip-0340.mediawiki

import type { Bytes } from './mqtt';
import { hex } from './seal';

const P = 2n ** 256n - 2n ** 32n - 977n;
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
type Point = [x: bigint, y: bigint, z: bigint];
const G: Point = [0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n, 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n, 1n];

const mod = (a: bigint, m = P) => ((a % m) + m) % m;
function inverse(a: bigint): bigint {
  let [x, y, u, v] = [mod(a), P, 1n, 0n];
  while (x > 1n) {
    const q = y / x;
    [x, y, u, v] = [y - q * x, x, v - q * u, u];
  }
  return mod(u);
}
const double = ([x, y, z]: Point): Point => {
  const [a, b] = [x * x, mod(y * y)];
  const [c, d, e] = [b * b, 4n * x * b, 3n * a];
  const X = mod(e * e - 2n * d);
  return [X, mod(e * (d - X) - 8n * c), mod(2n * y * z)];
};
function add(p: Point | null, q: Point): Point {
  if (!p) return q;
  const [a, b] = [mod(p[2] * p[2]), mod(q[2] * q[2])];
  const u = mod(p[0] * b), s = mod(p[1] * q[2] * b);
  const h = mod(q[0] * a - u), r = mod(q[1] * p[2] * a - s);
  if (!h && !r) return double(p);
  const hh = mod(h * h), hhh = mod(h * hh), v = mod(u * hh);
  const x = mod(r * r - hhh - 2n * v);
  return [x, mod(r * (v - x) - s * hhh), mod(p[2] * q[2] * h)];
}
/** `k` times G, as x and y. */
function times(k: bigint): [bigint, bigint] {
  let sum: Point | null = null;
  for (let at = G; k; k >>= 1n, at = double(at)) if (k & 1n) sum = add(sum, at);
  const i = inverse(sum![2]);
  return [mod(sum![0] * i * i), mod(sum![1] * i * i * i)];
}

const number = (b: Uint8Array) => BigInt(`0x${hex(b)}`);
const bytes = (n: bigint): Bytes => Uint8Array.from(n.toString(16).padStart(64, '0').match(/../g)!, (x) => parseInt(x, 16));
const sha = async (...parts: Uint8Array[]): Promise<Bytes> => new Uint8Array(await crypto.subtle.digest('SHA-256', await new Blob(parts as Bytes[]).arrayBuffer()));
const tagged = async (tag: string, ...parts: Uint8Array[]) => {
  const t = await sha(new TextEncoder().encode(tag));
  return sha(t, t, ...parts);
};

export interface Signer { open: Bytes; sign(message: Uint8Array, salt?: Uint8Array): Promise<Bytes> }
export function signer(secret: Uint8Array = crypto.getRandomValues(new Uint8Array(32))): Signer {
  const s = mod(number(secret), N);
  const [x, y] = times(s);
  const d = y & 1n ? N - s : s;
  const open = bytes(x);
  return {
    open,
    async sign(message, salt = crypto.getRandomValues(new Uint8Array(32))) {
      const t = bytes(d ^ number(await tagged('BIP0340/aux', salt)));
      const k = mod(number(await tagged('BIP0340/nonce', t, open, message)), N);
      const [rx, ry] = times(k);
      const r = bytes(rx);
      const e = mod(number(await tagged('BIP0340/challenge', r, open, message)), N);
      const out = new Uint8Array(64);
      out.set(r);
      out.set(bytes(mod((ry & 1n ? N - k : k) + e * d, N)), 32);
      return out;
    },
  };
}
