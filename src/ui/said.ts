// What was said at the table lately, and whom one does not want to hear. It is gone with the page.

import { effect, signal } from '@preact/signals';
import { options } from 'preact';
import type { Scene } from '../table/protocol';
import type { Seat } from '../engine/engine';
import { bubble, speech } from './fx';
import { session } from './state';
import { around, FACES, PHRASES } from './words';

export interface Said { key: number; id: string; name: string; mine: boolean; text: string }

/** The last ones, the newest at the end. */
export const lately = signal<Said[]>([]);
/** People whose words are not shown on this device, by their badges. Nobody else learns of it. */
export const silenced = signal<ReadonlySet<string>>(kept());
function kept(): Set<string> {
  try {
    return new Set(JSON.parse(sessionStorage.getItem('guandan.silenced') ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}
effect(() => {
  const all = JSON.stringify([...silenced.value]);
  try {
    sessionStorage.setItem('guandan.silenced', all);
  } catch {
    // not allowed, or no room: it holds until the page is gone
  }
});
/** The field to type in is open. */
export const writing = signal(false);

/** Opens it while the finger is still on the button: an iPhone brings its keyboard only for what happens within a touch. */
export function write() {
  const { debounceRendering } = options;
  options.debounceRendering = (draw) => draw();
  writing.value = true;
  options.debounceRendering = debounceRendering;
}

/** What was typed and has not been answered yet. The table answers in the order in which it came: it tells all, or refuses. */
let sent: string[] = [];
let later: ReturnType<typeof setTimeout>[] = [];
const AGAIN = 2500;
effect(() => {
  // nothing is answered over a broken line, nor where nobody may type
  const link = session.value?.link;
  if (link?.state.value !== 'open' || !link.scene.value?.settings.chat) sent = [];
});
export function tell(text: string) {
  sent.push(text);
  session.peek()?.link.ask({ do: 'write', text });
}
/** Too much was said, phrases and faces as well: the table did not pass it on, and is asked again a little later. */
export function refused() {
  const text = sent.shift();
  if (text !== undefined) later.push(setTimeout(() => tell(text), AGAIN));
}

const KEEP = 30;
let count = 0;
let table: unknown = null;
effect(() => {
  // another table, other people
  const link = session.value?.link ?? null;
  if (link === table) return;
  table = link;
  lately.value = [];
  writing.value = false;
  later.forEach(clearTimeout);
  later = [];
  sent = [];
});

export function silence(id: string, on: boolean) {
  const next = new Set(silenced.peek());
  if (on) next.add(id);
  else next.delete(id);
  silenced.value = next;
}

/** Somebody said something: a number for a face or a phrase, or what they have typed. */
export function heard(scene: Scene | null, seat: number, what: number | string) {
  const who = scene?.seats[seat];
  const me = scene?.look?.me ?? scene?.me ?? 0;
  if (typeof what === 'string' && seat === me) sent.shift();
  if (who?.kind !== 'person' || (silenced.peek().has(who.id) && seat !== me)) return;
  const pan = [0, 0.6, 0, -0.6][around(seat as Seat, me)];
  if (typeof what === 'number') bubble(seat, what, who.face, pan);
  else speech(seat, what, pan);
  const text = typeof what === 'string' ? what : PHRASES[what - FACES.length];
  if (text) lately.value = [...lately.peek(), { key: ++count, id: who.id, name: who.name, mine: seat === me, text }].slice(-KEEP);
}
