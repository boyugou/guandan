// Everything in one part of the settings as it was at first.

import { useSignal } from '@preact/signals';
import { t } from '../lang';
import { habit } from './hand';
import { Go } from './kit';
import { DEFAULTS, prefer, prefs, type Prefs } from './state';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** How the cards are arranged: what is done to the hand at once, and is taken back there like everything else. */
export const ORDER: (keyof Prefs)[] = ['arrange', 'taste', 'rising', 'levels', 'front'];
function put(to: Partial<Prefs>) {
  const all = Object.entries(to) as [keyof Prefs, unknown][];
  const order = all.filter(([k]) => ORDER.includes(k));
  prefer(Object.fromEntries(all.filter(([k]) => !ORDER.includes(k))));
  if (order.some(([k, v]) => !same(v, prefs.peek()[k]))) habit(Object.fromEntries(order));
}
const some = (of: (keyof Prefs)[], from: Prefs) => Object.fromEntries(of.map((k) => [k, from[k]])) as Partial<Prefs>;
/** At the end of a part, where anything in it is not as it was at first. What it did can be taken back while one is still there. */
export function Reset({ of, part }: { of: (keyof Prefs)[]; part: string }) {
  const was = useSignal<Partial<Prefs> | null>(null);
  const changed = of.some((k) => !same(prefs.value[k], DEFAULTS[k]));
  if (!changed && !was.value) return null;
  // one button for both: whoever pressed it stays on it
  return (
    <Go still aria-label={changed ? t('{part}：恢复默认设置', { part }) : t('{part}：撤销恢复默认设置', { part })} value={changed ? undefined : t('撤销')}
      onClick={() => {
        if (!changed) return put(was.value!), void (was.value = null);
        was.value = some(of, prefs.peek());
        put(some(of, DEFAULTS));
      }}>
      {changed ? t('恢复默认设置') : t('已恢复默认设置')}
    </Go>
  );
}
