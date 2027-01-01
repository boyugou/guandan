// How much of what is needed for the first picture has arrived, for the line on the loading screen (index.html).

/** Shares of the whole, by their size. */
const PARTS = { start: 0.1, stage: 0.03, faces: 0.25, eggs: 0.22, place: 0.4 };
const there: Partial<Record<keyof typeof PARTS, number>> = {};

let came = 0;
/** A number that stands still while nothing comes any more, null once everything is there. */
export const coming = () => ((Object.keys(PARTS) as (keyof typeof PARTS)[]).every((k) => there[k] === 1) ? null : came);

const sofar = () => (Object.keys(PARTS) as (keyof typeof PARTS)[]).reduce((n, k) => n + PARTS[k] * (there[k] ?? 0), 0);
/** How many seconds it will take at the pace until now. */
export const left = () => (performance.now() / 1000) * (1 / Math.max(0.01, sofar()) - 1);

export function arrive(part: keyof typeof PARTS, share = 1) {
  came++;
  there[part] = Math.max(there[part] ?? 0, Math.min(1, share));
  document.getElementById('veil')?.style.setProperty('--p', sofar().toFixed(3));
}
/** For the loaders of three.js. */
export const arriving = (part: keyof typeof PARTS) => (e: ProgressEvent) => (e.total > 0 ? arrive(part, e.loaded / e.total) : void came++);
