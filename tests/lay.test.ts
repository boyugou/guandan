import { expect, test } from 'vitest';
import { Kind, PASS, type Look, type Move, type Seat } from '../src/engine/engine';
import { lay, plan } from '../src/ui/lay';
import { stage } from '../src/ui/stage';

const SIZES = [[568, 320], [667, 375], [669, 390], [669, 470], [678, 380], [678, 466], [844, 390], [932, 430], [951, 580], [951, 669], [760, 320], [1180, 820], [1440, 900], [669, 951], [820, 1180], [1024, 1366]];
let seed = 7;
const below = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
const move = (n: number, kind = Kind.Bomb): Move => ({ kind, key: 1, cards: Array.from({ length: n }, (_, i) => i) });

test('no play lies over another on the plain table, nor under the counter, and all of them are on the page', () => {
  const wrong = new Set<string>();
  const least: Record<string, number> = {};
  let beaten = 0, seen = 0;
  for (const [w, h] of SIZES) for (const people of [4, 6]) for (const counter of [false, true]) for (const hand of w < h ? [0.18, 0.27] : [0.3, 0.36]) {
    stage.value = { ...stage.value, w, h, turned: false };
    const at = plan(h * hand, counter, null, people);
    for (let n = 0; n < 250; n++) {
      // whoever wants plays, the others pass
      const log: Look['log'] = [];
      let p = below(people);
      for (let i = 0; i < 1 + below(5); i++, p = (p + 1 + below(people - 1)) % people) log.push({ p: p as Seat, m: move([1, 2, 3, 5, 5, 6, 4][below(7)]) }, { p: ((p + 1) % people) as Seat, m: PASS });
      const look = { me: 0, round: 1, left: Array(people).fill(null), leads: [0], log } as unknown as Look;
      const all = lay(look, at, w).filter((x) => x.deep < 3);
      const boxes = all.map((x) => {
        const [a, b] = [((1 + (x.m.cards.length - 1) * 0.5) * x.size * x.k) / 2, x.size * x.k * 0.75];
        return [at.pile[0] + x.x - a, at.pile[1] + x.y - b, at.pile[0] + x.x + a, at.pile[1] + x.y + b];
      });
      const where = `${w}x${h}, ${people} people${counter ? ', counter' : ''}`;
      boxes.forEach((a, i) => {
        if (a[0] < 0 || a[2] > w || a[1] < 0 || a[3] > at.acts + 3) wrong.add(`${where}: off the page or over the buttons`);
        for (const b of boxes.slice(i + 1)) if (Math.min(a[2], b[2]) > Math.max(a[0], b[0]) && Math.min(a[3], b[3]) > Math.max(a[1], b[1])) wrong.add(`${where}: one over another`);
        if (counter && at.below && a[2] > w - 266 * at.u && a[1] < at.below - 2 && a[3] > at.count) wrong.add(`${where}: under the counter`);
      });
      const top = all.at(-1)!;
      least[where] = Math.min(least[where] ?? 1, top.size / at.cw);
      if (log.length > 2) beaten++, all.length > 1 && seen++;
    }
  }
  expect([...wrong]).toEqual([]);
  // the one that has to be beaten stays large
  expect(Object.entries(least).filter(([, x]) => x < 0.55)).toEqual([]);
  // and what it has beaten is hardly ever left out
  expect(seen / beaten).toBeGreaterThan(0.9);
});
