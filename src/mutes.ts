// A reload can resume the same room. Keep only the players' badges in this tab, separately for text and voice.
import { effect, signal } from '@preact/signals';

export function tabMutes(key: 'guandan.silenced' | 'guandan.muted') {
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
