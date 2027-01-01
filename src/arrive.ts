// How much of what is needed for the first picture has arrived, for the line on the loading screen (index.html).

/** Shares of the whole, by their size. What is left at the end goes to the first drawing. */
const PARTS = { start: 0.06, stage: 0.1, faces: 0.14, eggs: 0.32, place: 0.32 };
const there: Partial<Record<keyof typeof PARTS, number>> = {};

let came = 0;
/** A number that stands still while nothing comes any more, null once everything is there. */
export const coming = () => ((Object.keys(PARTS) as (keyof typeof PARTS)[]).every((k) => there[k] === 1) ? null : came);

export function arrive(part: keyof typeof PARTS, share = 1) {
  came++;
  there[part] = Math.max(there[part] ?? 0, Math.min(1, share));
  const sum = (Object.keys(PARTS) as (keyof typeof PARTS)[]).reduce((n, k) => n + PARTS[k] * (there[k] ?? 0), 0);
  document.getElementById('veil')?.style.setProperty('--p', sum.toFixed(3));
}
/** For the loaders of three.js. */
export const arriving = (part: keyof typeof PARTS) => (e: ProgressEvent) => (e.total > 0 ? arrive(part, e.loaded / e.total) : void came++);
