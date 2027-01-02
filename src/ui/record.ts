// Keeps one's own record (src/record.ts) on this device while rounds come to their end.

import { effect, signal } from '@preact/signals';
import { blank, reads, roundOf, written, type Book } from '../record';
import type { Scene } from '../table/protocol';
import { get, put, session } from './state';

const read = () => reads(get<Book>('record'));
export const record = signal<Book>(read());
const keep = (r: Book) => {
  record.value = r;
  put('record', r);
};
/** The round that was last seen being played here. It is kept, for a page that is loaded anew before the round is over. */
let playing = get<string>('playing') ?? '';
/** Whether one has played in the round that is over. */
export const tookPart = (scene: Scene) => playing === roundOf(scene);
effect(() => {
  const scene = session.value?.link.scene.value;
  // what is only tried or looked back at does not count
  if (!scene?.look || scene.watch || session.value?.practice) return;
  if (!scene.look.result) {
    const now = roundOf(scene);
    if (now !== playing) put('playing', (playing = now));
    return;
  }
  // another tab may have written in the meantime
  const old = read();
  const now = written(old, scene, Date.now(), playing);
  if (now !== old) keep(now);
});
window.addEventListener('storage', (e) => (e.key === 'guandan.record' || e.key === null) && (record.value = read()));
/** Nothing is left but the mark of the last round, which would be written down again. */
export const forget = () => keep(blank(record.peek().last));
