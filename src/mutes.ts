// A reload can resume the same room. Keep only the players' badges in this tab, separately for text and voice.
import { effect, signal } from '@preact/signals';

export function tabMutes(key: 'guandan.silenced' | 'guandan.muted' | 'guandan.blocked' | 'guandan.excluded') {
  const badges = signal<ReadonlySet<string>>(new Set());
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(key) ?? '[]');
    if (Array.isArray(saved)) badges.value = new Set(saved.filter((s) => typeof s === 'string' && s));
  } catch { /* storage can be disabled */ }
  effect(() => {
    const ids = badges.value;
    try {
      if (ids.size) sessionStorage.setItem(key, JSON.stringify([...ids]));
      else sessionStorage.removeItem(key);
    } catch { /* the choice still holds until the page is gone */ }
  });
  return badges;
}

/** Personal blocking and the host's room exclusions are separate. Neither is sent to another player. */
export const blocked = tabMutes('guandan.blocked');
export const excluded = tabMutes('guandan.excluded');
export function block(id: string, on: boolean) {
  const next = new Set(blocked.peek());
  if (on) next.add(id);
  else next.delete(id);
  blocked.value = next;
}
