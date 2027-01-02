// Who of the others has turned to another tab or app. A page says so at once, as a phone may stop it the next moment; here it
// is believed only after a while, so that nobody is reported for a glance at a message.

import { effect, signal } from '@preact/signals';
import { session } from './state';

const WHILE = 3000;
/** Their badges. */
export const out = signal<ReadonlySet<string>>(new Set());
const waits = new Map<string, ReturnType<typeof setTimeout>>();
effect(() => {
  const scene = session.value?.link.scene.value;
  const away = new Set(scene?.seats.flatMap((s, i) => (s.kind === 'person' && s.here && s.away && i !== scene.me ? [s.id] : [])));
  for (const [id, timer] of waits) if (!away.has(id)) clearTimeout(timer), waits.delete(id);
  const still = [...out.peek()].filter((id) => away.has(id));
  if (still.length < out.peek().size) out.value = new Set(still);
  for (const id of away) if (!waits.has(id)) waits.set(id, setTimeout(() => (out.value = new Set([...out.peek(), id])), WHILE));
});
