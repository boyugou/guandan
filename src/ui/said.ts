// What was said lately is gone with the page. The tab remembers whom to silence.

import { computed, effect, signal } from '@preact/signals';
import { options } from 'preact';
import { Phase } from '../engine/engine';
import type { Scene } from '../table/protocol';
import { blocked, tabMutes } from '../mutes';
import { bubble, bubbles, speech, type Bubble } from './fx';
export type { Bubble };
import { session } from './state';
import { around, FACES, panOf, PHRASES } from './words';

export interface Said { key: number; id: string; name: string; mine: boolean; text: string }

/** The last ones, the newest at the end. */
export const lately = signal<Said[]>([]);
/** People whose words are not shown on this device, by their badges. Nobody else learns of it. */
const textOnly = tabMutes('guandan.silenced');
export const silenced = computed(() => new Set([...textOnly.value, ...blocked.value]));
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
  const next = new Set(textOnly.peek());
  if (on) next.add(id);
  else next.delete(id);
  textOnly.value = next;
}

/** Check the current speaker and the listener’s mute list every time the seat is drawn. */
export function bubbleAt(scene: Scene, seat: number) {
  const who = scene.seats[seat];
  if (who?.kind !== 'person' || (seat !== scene.me && silenced.value.has(who.id))) return;
  return bubbles.value.get(who.id);
}

/** Somebody said something: a number for a face or a phrase, or what they have typed. */
export function heard(scene: Scene | null, seat: number, what: number | string) {
  const who = scene?.seats[seat];
  const me = scene?.look?.me ?? scene?.me ?? 0;
  if (typeof what === 'string' && seat === me) sent.shift();
  if (who?.kind !== 'person' || (silenced.peek().has(who.id) && seat !== me)) return;
  const pan = panOf(around(seat, me, scene!.seats.length), scene!.seats.length);
  if (typeof what === 'number') bubble(who.id, what, who.face, pan);
  else speech(who.id, what, pan, scene!.look?.current === me && scene!.look.phase === Phase.Play ? 5000 : undefined);
  const text = typeof what === 'string' ? what : PHRASES[what - FACES.length];
  if (text) lately.value = [...lately.peek(), { key: ++count, id: who.id, name: who.name, mine: seat === me, text }].slice(-KEEP);
}
