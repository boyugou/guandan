import { expect, test } from 'vitest';
import { APART, bow, bows, others, seating } from '../src/scene/seating';

/** The ways at the end of a match, as `crown` in the stage lays them: own egg may still be on its way from where it looked on. */
const ends = [4, 6].flatMap((n) => [true, false].flatMap((won) => [0, 0.3, 0.41, 1].map((own) => {
  const s = seating(n), now = s.seats.map(([x, z]) => [x, z]);
  for (const [at, x, z] of s.moved) now[at] = [x, z];
  now[0] = [0, 1].map((k) => s.watch[k] + (now[0][k] - s.watch[k]) * own);
  const ours = n > 4 ? [4, 0, 2] : [0, 2], theirs = others(n).filter((at) => at & 1).reverse();
  const to = [...s.front, ...s.back];
  return { name: `${n} ${won ? 'won' : 'lost'} own ${own}`, ways: (won ? [...ours, ...theirs] : [...theirs, ...ours]).map((at, i) => ({ from: now[at] as [number, number], to: [to[i][0], to[i][1]] as [number, number] })) };
})));

test.each(ends)('nobody comes too near to another on the way: $name', ({ ways }) => {
  const by = bows(ways);
  const at = (i: number, t: number) => [0, 1].map((k) => ways[i].from[k] + (ways[i].to[k] - ways[i].from[k]) * t + by[i][k] * bow(t));
  const gap = (i: number, j: number, t: number) => Math.hypot(...[0, 1].map((k) => at(i, t)[k] - at(j, t)[k]));
  let worst = 0;
  for (let i = 0; i < ways.length; i++) for (let j = i + 1; j < ways.length; j++) {
    const least = Math.min(APART, gap(i, j, 0), gap(i, j, 1));
    for (let t = 0; t <= 1; t += 0.01) worst = Math.max(worst, least - gap(i, j, t));
  }
  expect(worst).toBeLessThan(0.15);
  expect(Math.max(...by.map(([x, z]) => Math.hypot(x, z)))).toBeLessThan(12);
});
