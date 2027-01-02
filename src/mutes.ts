// Whom one has blocked, and whose voice alone one does not want to hear, by their badges. A friend's link is often opened
// in a new tab, so this is kept for the device and not for the tab. A badge belongs to one room on the web; those of a
// local room stay the same, so that the choice ends by itself after a while.
import { effect, signal } from '@preact/signals';

/** ms for which a choice holds, from the last time that the page was opened. */
export const HOLDS = 12 * 3600_000;
const MOST = 100;

export function kept(key: 'guandan.blocked' | 'guandan.muted') {
  const badges = signal<ReadonlySet<string>>(new Set());
  const read = (): string[] => {
    try {
      const { at, ids }: { at?: unknown; ids?: unknown } = JSON.parse(localStorage.getItem(key) ?? '{}');
      return typeof at === 'number' && Math.abs(Date.now() - at) < HOLDS && Array.isArray(ids) ? ids.filter((s) => typeof s === 'string' && s) : [];
    } catch { /* storage can be disabled */ }
    return [];
  };
  badges.value = new Set(read());
  effect(() => {
    const ids = badges.value;
    try {
      if (ids.size) localStorage.setItem(key, JSON.stringify({ at: Date.now(), ids: [...ids].slice(-MOST) }));
      else localStorage.removeItem(key);
    } catch { /* the choice still holds until the page is gone */ }
  });
  return badges;
}

/** Whose messages, phrases, reminders and voice this device leaves out. One list, wherever it is changed. Nobody else learns of it. */
export const blocked = kept('guandan.blocked');
export function block(id: string, on: boolean) {
  const next = new Set(blocked.peek());
  if (on) next.add(id);
  else next.delete(id);
  blocked.value = next;
}
