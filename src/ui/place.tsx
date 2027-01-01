// Where one plays: a table in a real place, seen from above, with the light that falls on it.

import { signal } from '@preact/signals';
import { stage } from './stage';
import { each, t } from '../lang';

export type PlaceId = 'yard' | 'lamp' | 'lake' | 'feast' | 'train';
/** The single file has to stay small enough to be sent around: see scripts/single.mjs. */
const SOME = import.meta.env.MODE === 'single';
export const PLACES_: [PlaceId, string][] = each(() => [
  ['yard', t('院子')], ['lamp', t('灯下')], ['feast', t('团圆')], ['lake', t('湖边')],
  ...(SOME ? [] : [['train', t('车上')]] as [PlaceId, string][]),
]);
/** A place is fetched when somebody chooses it. This one is on its way, `share` of it is here. */
export const coming = signal<{ id: PlaceId; share: number } | null>(null);
/** This one could not be had. */
export const missed = signal<PlaceId | null>(null);

const files = import.meta.glob<string>('../assets/places/*.webp', { eager: true, query: '?url', import: 'default' });
const eggs = import.meta.glob<string>('../assets/eggs/*.webp', { eager: true, query: '?url', import: 'default' });
/** A small picture by which it is chosen. */
export const thumb = (id: PlaceId) => place(`thumb-${id}`);
const place = (name: string) => files[`../assets/places/${name}.webp`] ?? '';
const egg = (name: string | number) => eggs[`../assets/eggs/${name}.webp`] ?? '';
export const EGGS = [0, 1, 2, 3, 4, 5, 6, 7].map(egg);
export const GOLD = egg('gold');
export const CRACKS = egg('cracked');
import back from '../assets/back.webp?url';
export const BACK = `url(${back})`;

/** The picture whose shape is nearer to that of the stage. */
const shape = () => (stage.value.w / stage.value.h > 1.75 ? 'wide' : 'full');

/** For the plain picture there is the yard alone. */
export function Place({ home }: { home?: boolean }) {
  const shade = { backgroundImage: `url(${place('leaves')})` };
  return (
    <div class={`place-picture ${home ? 'home-picture' : 'yard'}`} aria-hidden="true">
      <img src={place(`yard-${shape()}`)} alt="" draggable={false} />
      <i class="shade-1" style={shade} /><i class="shade-2" style={shade} />
    </div>
  );
}
