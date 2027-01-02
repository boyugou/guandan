// Where one plays, and the pictures of those who sit there.

import { signal } from '@preact/signals';
import { each, t } from '../lang';
import { lookOf, outfit, setOf, type Dressed } from '../looks';

export type PlaceId = 'yard' | 'lamp' | 'lake' | 'feast' | 'train' | 'stove' | 'market' | 'desk' | 'summit';
/** The single file has to stay small enough to be sent around: see scripts/single.mjs. */
const SOME = import.meta.env.MODE === 'single';
export const PLACES_: [PlaceId, string][] = each(() => [
  ['yard', t('院子')], ['lamp', t('灯下')], ['feast', t('团圆')], ['lake', t('湖边')],
  ...(SOME ? [] : [['train', t('车上')], ['stove', t('围炉')], ['market', t('夜市')], ['desk', t('书桌')], ['summit', t('云海')]] as [PlaceId, string][]),
]);
/** A place is fetched when somebody chooses it. This one is on its way, `share` of it is here. */
export const onWay = signal<{ id: PlaceId; share: number } | null>(null);
/** This one could not be had. */
export const missed = signal<PlaceId | null>(null);

const files = import.meta.glob<string>('../assets/places/*.webp', { eager: true, query: '?url', import: 'default' });
const eggs = import.meta.glob<string>('../assets/eggs/[0-7].webp', { eager: true, query: '?url', import: 'default' });
/** A small picture by which it is chosen. */
export const thumb = (id: PlaceId) => place(`thumb-${id}`);
/** The table in one of its two styles. */
export const style = (flat: boolean) => place(flat ? 'simple' : 'scenic');
const place = (name: string) => files[`../assets/places/${name}.webp`] ?? '';
const egg = (name: string | number) => eggs[`../assets/eggs/${name}.webp`] ?? '';
const layers = import.meta.glob<string>('../assets/looks/*.webp', { eager: true, query: '?url', import: 'default' });
const layer = (name: string) => layers[`../assets/looks/${name}.webp`] ?? '';
/** What lies on what, in a picture: the base holds the shell, glasses sit over brows, and behind the ear is over the hat. */
const OVER = ['b', 'f', 'g', 'n', 'h', 'e'] as const;
/** The pictures of an egg, one over the other. Each of the eight is a single one. */
export function portrait(who: Dressed, mood?: 'gold' | 'cracked'): string[] {
  const shown = { face: who.face, look: lookOf(who) };
  const o = outfit(shown), set = setOf(shown);
  if (set >= 0 && !mood) return [egg(set)];
  return [layer(mood === 'gold' ? 'gold' : `s${o.s}`), ...(mood === 'cracked' ? [layer('cracked')] : []), ...OVER.filter((k) => o[k]).map((k) => layer(k + o[k]))];
}
import back from '../assets/back.webp?url';
export const BACK = `url(${back})`;
