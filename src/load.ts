// Where the engine and the network come from: beside the page, or out of the page itself in the single file.
import rulesUrl from './engine/rules.wasm?url';
import brainUrl from './engine/brain.wasm?url';
import netUrl from './nets/brain.bin?url';
// Inline, because a page opened from a disk may not start a worker from a file.
import BrainWorker from './table/brain?worker&inline';
import { arrive } from './arrive';
import { renewed } from './fresh';

/** Bytes of the network: a server that compresses tells another length, or none. */
declare const __NET_SIZE__: number;

export type Progress = (share: number) => void;

/** The smallest module with a SIMD instruction. */
const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

const single = import.meta.env.MODE === 'single';

/** It did not come: no connection, or the other side does not answer. Not that the browser could not do with it. */
export class Missed extends Error {}
const get = (name: string, url: string, size = 0, onProgress?: Progress) =>
  fetched(name, url, size, onProgress).catch(async (e) => {
    // nothing more to do here while the page goes
    if (!single && (await renewed())) return new Promise<never>(() => {});
    throw single ? e : new Missed(`${name}: ${e?.message ?? e}`);
  });
async function fetched(name: string, url: string, size: number, onProgress?: Progress): Promise<ArrayBuffer> {
  if (single) return unpack(name, onProgress);
  // a download from which nothing more comes is given up, and asked for again later
  const stop = new AbortController();
  let still: ReturnType<typeof setTimeout> | undefined;
  const alive = () => {
    clearTimeout(still);
    still = setTimeout(() => stop.abort(new Error(`${name}: nothing comes`)), 20_000);
  };
  alive();
  const answer = await fetch(url, { signal: stop.signal });
  // An app that serves its own files may leave the status at 0.
  if (!answer.ok && answer.status) throw new Error(`${name}: ${answer.status}`);
  if (!answer.body) return answer.arrayBuffer().finally(() => clearTimeout(still));
  if (!size || !onProgress) {
    const parts: BlobPart[] = [];
    const reader = answer.body.getReader();
    for (;;) {
      alive();
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
    }
    clearTimeout(still);
    return new Blob(parts).arrayBuffer();
  }
  const out = new Uint8Array(size);
  const reader = answer.body.getReader();
  let at = 0;
  for (;;) {
    alive();
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > size) throw new Error(`${name}: too long`);
    out.set(value, at);
    onProgress((at += value.length) / size);
  }
  clearTimeout(still);
  if (at !== size) throw new Error(`${name}: cut short`);
  return out.buffer;
}

export const rules = async () => {
  const wasm = await get('rules.wasm', rulesUrl);
  arrive('start');
  return wasm;
};

/** The engine for the thread in which the robots think, and the 7 MB of what they have learnt. */
export async function brain(onProgress?: Progress): Promise<{ wasm: ArrayBuffer; net: ArrayBuffer }> {
  const [wasm, net] = await Promise.all([
    WebAssembly.validate(SIMD) ? get('brain.wasm', brainUrl) : rules(),
    get('brain.bin', netUrl, __NET_SIZE__, onProgress),
  ]);
  return { wasm, net };
}

export const brainWorker = (): Worker => new BrainWorker();
