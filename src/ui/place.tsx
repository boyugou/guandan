// Where one plays: a table in a real place, seen from above, with the light that falls on it.

import { prefs } from './state';
import { stage } from './stage';

export type PlaceId = 'yard' | 'lamp' | 'lake' | 'feast';
export const PLACES_: [PlaceId, string][] = [['yard', '院子'], ['lamp', '灯下'], ['lake', '湖边'], ['feast', '团圆']];

const files = import.meta.glob<string>('../assets/places/*.webp', { eager: true, query: '?url', import: 'default' });
const eggs = import.meta.glob<string>('../assets/eggs/*.webp', { eager: true, query: '?url', import: 'default' });
const place = (name: string) => files[`../assets/places/${name}.webp`] ?? '';
const egg = (name: string | number) => eggs[`../assets/eggs/${name}.webp`] ?? '';
export const EGGS = [0, 1, 2, 3, 4, 5, 6, 7].map(egg);
export const GOLD = egg('gold');
export const CRACKS = egg('cracked');
import back from '../assets/back.webp?url';
export const BACK = `url(${back})`;

/** The picture whose shape is nearer to that of the stage. */
const shape = () => (stage.value.w / stage.value.h > 1.75 ? 'wide' : 'full');

export function Place({ home }: { home?: boolean }) {
  const id = prefs.value.place;
  const shade = home || id === 'lamp' ? null : id === 'feast' ? 'window' : 'leaves';
  return (
    <div class={`place-picture ${home ? 'home-picture' : id}`} aria-hidden="true">
      <img key={home ? 'home' : id} src={place(`${home ? 'home' : id}-${shape()}`)} alt="" draggable={false} />
      {shade && <><i class="shade-1" style={{ backgroundImage: `url(${place(shade)})` }} /><i class="shade-2" style={{ backgroundImage: `url(${place(shade)})` }} /></>}
    </div>
  );
}
