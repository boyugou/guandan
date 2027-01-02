// Keeps one's own record (src/record.ts) on this device while rounds come to their end.

import { effect, signal } from '@preact/signals';
import { blank, cleared, reads, roundOf, seatOf, tookPart as tookPartIn, written, type Book, type Playing } from '../record';
import type { Scene } from '../table/protocol';
import { get, put, session } from './state';

/** Whether a write of the record failed; the visible numbers are then left as they were last saved. */
export const recordFailed = signal(false);
const read = () => reads(get<Book>('record'));
export const record = signal<Book>(read());
{
  const migrated = record.peek();
  if (JSON.stringify(get<Book>('record')) !== JSON.stringify(migrated) && put('record', migrated)) recordFailed.value = false;
}
const keep = (r: Book): boolean => {
  if (!put('record', r)) {
    recordFailed.value = true;
    return false;
  }
  recordFailed.value = false;
  record.value = r;
  return true;
};

const readPlaying = (): Playing | string | null => {
  const raw = get<unknown>('playing');
  if (typeof raw === 'string') return raw || null;
  if (raw && typeof raw === 'object' && typeof (raw as Playing).key === 'string' && Number.isInteger((raw as Playing).seat)) return { key: (raw as Playing).key, seat: (raw as Playing).seat };
  return null;
};
/** The round this device last saw being played here, with the seat that played it. Kept across a page load. */
export const playing = signal<Playing | string | null>(readPlaying());
const savePlaying = (p: Playing | null) => {
  playing.value = p;
  if (!put('playing', p)) recordFailed.value = true;
};
/** Whether one has played in the round that is over. */
export const tookPart = (scene: Scene) => tookPartIn(scene, playing.value);
/** The seat that played this settlement, even if the person has moved to another seat since. */
export const resultSeat = (scene: Scene) => seatOf(scene, playing.value);

/** One serialized update at a time, also between tabs of the same origin where the browser has locks. */
let chain: Promise<void> = Promise.resolve();
const withLock = (job: () => void): Promise<void> => new Promise((done, fail) => {
  const nav = globalThis.navigator as { locks?: { request(name: string, f: () => Promise<void>): Promise<void> } } | undefined;
  if (nav?.locks?.request) {
    nav.locks.request('guandan.record', async () => job()).then(() => done(), fail);
    return;
  }
  if (typeof indexedDB !== 'undefined') {
    try {
      const req = indexedDB.open('guandan-lock', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('locks');
      req.onerror = () => {
        try { job(); done(); } catch (e) { fail(e as Error); }
      };
      req.onsuccess = () => {
        const db = req.result;
        try {
          const tx = db.transaction('locks', 'readwrite');
          tx.objectStore('locks').get('record');
          tx.oncomplete = () => { db.close(); done(); };
          tx.onerror = tx.onabort = () => { db.close(); fail(tx.error ?? new Error('lock failed')); };
          job();
        } catch (e) {
          db.close();
          fail(e as Error);
        }
      };
      return;
    } catch { /* falls back to a local queue */ }
  }
  try { job(); done(); } catch (e) { fail(e as Error); }
});
const inTurn = (job: () => void): Promise<void> => {
  const next = chain.then(() => withLock(job));
  chain = next.catch(() => {});
  return next;
};

effect(() => {
  const scene = session.value?.link.scene.value;
  // what is only tried or looked back at does not count
  if (!scene?.look || session.value?.practice) return;
  if (!scene.look.result) {
    const key = roundOf(scene);
    if (!key) return;
    const current = playing.peek();
    // the first valid in-progress scene names the round and the seat; result frames never change it
    if (typeof current === 'object' && current !== null && current.key === key) return;
    savePlaying({ key, seat: scene.look.me });
    return;
  }
  const played = playing.peek();
  void inTurn(() => {
    // another tab may have written in the meantime: read, check, accumulate and write together
    const old = read();
    const next = written(old, scene, Date.now(), played);
    if (next !== old) return void keep(next);
    // another tab may have counted it just before: show what is kept, and migrate old fields if needed
    const saved = get<Book>('record');
    if (JSON.stringify(old) !== JSON.stringify(saved)) keep(old);
    else if (JSON.stringify(record.peek()) !== JSON.stringify(old)) record.value = old;
  });
});
window.addEventListener('storage', (e) => {
  if (e.key === 'guandan.record' || e.key === null) record.value = read();
  if (e.key === 'guandan.playing' || e.key === null) playing.value = readPlaying();
});
/** Nothing visible is left, but processed rounds stay so an old settlement cannot refill the book. */
export const forget = () => {
  const r = cleared(record.peek());
  keep(r);
};
export { blank };
