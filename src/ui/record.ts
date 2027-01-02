// Keeps one's own record (src/record.ts) on this device while rounds come to their end.

import { effect, signal } from '@preact/signals';
import { blank, reads, roundOf, seatIn, written, type Book, type Played } from '../record';
import type { Scene } from '../table/protocol';
import { get, put, session } from './state';

const read = () => reads(get<Book>('record'));
export const record = signal<Book>(read());
const keep = (r: Book) => {
  record.value = r;
  put('record', r);
};
/** The round that was last seen being played here. It is kept, for a page that is loaded anew before the round is over. */
let playing = get<Played>('playing') ?? '';
/** Whether one has played in the round that is over. */
export const tookPart = (scene: Scene) => seatIn(scene, playing) !== null;
effect(() => {
  const scene = session.value?.link.scene.value;
  // what is only tried or looked back at does not count
  if (!scene?.look || scene.watch || session.value?.practice) return;
  if (!scene.look.result) {
    const now = { round: roundOf(scene), seat: scene.look.me };
    if (typeof playing === 'string' || now.round !== playing.round || now.seat !== playing.seat) put('playing', (playing = now));
    return;
  }
  // another tab may have written in the meantime
  const old = read();
  const now = written(old, scene, Date.now(), playing);
  if (now !== old) keep(now);
});
window.addEventListener('storage', (e) => (e.key === 'guandan.record' || e.key === null) && (record.value = read()));
/** Nothing is left but the marks of the rounds, which would be written down again. */
export const forget = () => keep(blank(record.peek().last, record.peek().done));
