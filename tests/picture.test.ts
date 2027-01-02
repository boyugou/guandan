import { expect, test } from 'vitest';
import { changed, clean, early, Pace, pictureOf, PRESETS, ratesFor, ratio, recall, screenOf, shareOf, shownAt, tickOf } from '../src/picture';

test('a name sets everything, one change makes it one\'s own, and changing it back gives the name again', () => {
  for (const drive of ['auto', 'save', 'full'] as const) expect(pictureOf({ drive })).toEqual(PRESETS[drive]);
  const own = changed({ drive: 'save' }, { shadow: false });
  // the share of the pixels is one's own then, and stays as it is
  const { gives, ...save } = PRESETS.save;
  expect([gives, own]).toEqual([true, { drive: 'own', own: { ...save, shadow: false } }]);
  expect('gives' in own.own!).toBe(false);
  expect(changed(own, { shadow: true })).toEqual({ drive: 'save' });
  // from one's own to a name and on from there: nothing of one's own is left
  expect(changed({ drive: 'auto', own: own.own }, { rate: 60 }).own).toEqual({ ...PRESETS.auto, rate: 60 });
});

test('what was kept by another version can be drawn', () => {
  expect(pictureOf({ drive: 'auto' })).toBe(PRESETS.auto);
  expect(pictureOf({ drive: 'flat' as never })).toEqual(PRESETS.auto);
  expect(pictureOf({ drive: 'own' })).toEqual(PRESETS.auto);
  expect(clean({ rate: 7, sharp: 3, shadow: 'no' as never, life: false })).toEqual({ ...PRESETS.auto, life: false });
});

test('a limit is offered only where the screen shows a difference', () => {
  expect(ratesFor(60)).toEqual([30]);
  expect(ratesFor(120)).toEqual([30, 60]);
  expect(ratesFor(90)).toEqual([30, 60]);
  expect(ratesFor(144)).toEqual([30, 60, 90]);
  expect(ratesFor(240)).toEqual([30, 60, 90, 120]);
  expect(ratesFor(30)).toEqual([]);
  expect([shownAt(60, 144), shownAt(30, 60), shownAt(90, 240)]).toEqual([48, 30, 80]);
});

/** A screen, and a machine that needs `cost` seconds for a picture of full size: what is drawn while something moves. */
function machine({ hz = 60, cost = (_: number) => 0.004, pixels = 0.8, rate = 0, seconds = 60, seed = 1, pace = new Pace() }) {
  const tick = 1 / hz;
  const drawn: number[] = [], sizes: [number, number][] = [];
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.0008;
  let at = 0, last = 0, free = 0;
  for (let n = 1; n * tick < seconds; n++) {
    const now = n * tick + noise();
    // the chip still works at the picture before
    if (now < free) continue;
    const limit = rate ? 1 / rate : pace.even ? 1 / 60 : 0;
    if (early(now - last, limit, tick)) continue;
    const gone = now - last;
    last = at = now;
    drawn.push(gone);
    if (pace.step(gone, at, tick, rate)) sizes.push([at, pace.sharp]);
    free = now + cost(at) * (1 - pixels + pixels * pace.sharp ** 2) - 0.0005;
  }
  const end = drawn.slice(-200);
  return { pace, sizes, fps: end.length / end.reduce((a, x) => a + x, 0), uneven: Math.max(...end) / Math.min(...end), drawn };
}

test('the limit is kept, evenly, on every screen', () => {
  for (const [hz, rate, shown] of [[60, 30, 30], [120, 60, 60], [120, 30, 30], [144, 60, 48], [144, 90, 72], [90, 60, 45], [240, 120, 120]]) {
    const m = machine({ hz, rate });
    expect(m.fps).toBeCloseTo(shown, 0);
    expect(m.uneven).toBeLessThan(1.25);
    expect(m.sizes).toEqual([]);
  }
});

test('a fast machine keeps all its pixels', () => {
  for (const hz of [60, 120]) {
    const m = machine({ hz });
    expect(m.sizes).toEqual([]);
    expect(m.fps).toBeCloseTo(hz, 0);
    expect(m.pace.even).toBe(false);
  }
});

test('a weak machine gets fewer pixels within two seconds, and its 60 pictures', () => {
  const m = machine({ cost: () => 0.024 });
  expect(m.sizes[0][0]).toBeLessThan(2.5);
  expect(m.fps).toBeGreaterThan(58);
  expect(m.pace.sharp).toBeLessThan(1);
});

test('a phone that grows hot gives up pixels, and has them back when it has cooled', () => {
  const m = machine({ cost: (at) => (at > 30 && at < 90 ? 0.026 : 0.010), seconds: 300 });
  const during = m.sizes.filter(([at]) => at < 90);
  expect(during[0][0]).toBeGreaterThan(30);
  expect(during[0][0]).toBeLessThan(34);
  expect(m.pace.sharp).toBe(1);
  // it does not try all the time
  expect(m.sizes.length).toBeLessThan(14);
});

test('where less would not help all the pixels stay: a phone that saves power, and a slow processor', () => {
  for (const [hz, cost, pixels] of [[30, 0.004, 0.8], [60, 0.03, 0.05]]) {
    const m = machine({ hz, cost: () => cost, pixels, seconds: 400 });
    expect(m.pace.sharp).toBe(1);
    expect(m.sizes.length).toBeLessThan(9);
  }
});

test('a fast screen that is often missed is given 60 even pictures', () => {
  const m = machine({ hz: 120, cost: (at) => (Math.floor(at * 7) % 2 ? 0.007 : 0.011) });
  expect(m.pace.even).toBe(true);
  expect(m.pace.sharp).toBe(1);
  expect(m.fps).toBeCloseTo(60, 0);
  expect(m.uneven).toBeLessThan(1.2);
});

test('pictures that stick while shaders are made say nothing about the machine', () => {
  const m = machine({ cost: (at) => (at < 2 && at % 0.4 < 0.02 ? 0.15 : 0.006) });
  expect(m.sizes).toEqual([]);
  const quiet = new Pace();
  quiet.settle(0, 2);
  for (let i = 0; i < 40; i++) expect(quiet.step(0.05, i * 0.05, 1 / 60)).toBe(false);
});

test('how many pixels: as the screen has, as was chosen, and as the machine can', () => {
  const { auto, save, full } = PRESETS;
  expect(ratio(full, 844, 390, 3, 1)).toBe(3);
  expect(ratio(auto, 844, 390, 3, 1)).toBe(2.5);
  expect(ratio(auto, 844, 390, 3, 0.6)).toBeCloseTo(1.5);
  expect((ratio(save, 844, 390, 3, 1) / 3) ** 2).toBeCloseTo(0.5);
  // 省电 is never larger than 自动, one's own share is what it is
  for (const [w, h, dpr] of [[844, 390, 3], [844, 390, 2], [1440, 900, 2], [2560, 1440, 2], [1920, 1080, 1]]) for (const afford of [1, 0.72, 0.55]) expect(ratio(save, w, h, dpr, afford)).toBeLessThanOrEqual(ratio(auto, w, h, dpr, afford));
  for (const own of [full, clean(save)]) expect(ratio(own, 844, 390, 3, 0.55)).toBe(ratio(own, 844, 390, 3, 1));
  // also where a point of the page is one of the screen there is something to save
  expect(ratio(auto, 1920, 1080, 1, 0.7)).toBeCloseTo(0.7);
  expect(ratio(full, 2560, 1440, 1, 1)).toBe(1);
});

test('省电 begins where 自动 had to go, gives way at 30 pictures too, and never draws more in a second', () => {
  const share = shareOf(PRESETS.save, 844, 390, 3);
  expect(share).toBeCloseTo(0.8485, 3);
  for (const hz of [30, 50, 60, 120]) for (const ms of [4, 20, 24, 30, 45, 70, 120]) {
    const cost = () => ms / 1000;
    const auto = machine({ hz, cost, pixels: 0.95, seconds: 200 }), pace = auto.pace, found = pace.sharp;
    const drawn = auto.fps * found ** 2;
    pace.again();
    pace.hold(share);
    expect(pace.sharp).toBe(Math.min(found, share));
    const save = machine({ hz, cost, pixels: 0.95, seconds: 200, rate: 30, pace });
    for (const [, sharp] of save.sizes) expect(sharp).toBeLessThanOrEqual(share);
    expect(save.fps * pace.sharp ** 2, `${hz} Hz, ${ms} ms`).toBeLessThanOrEqual(drawn * 1.02);
  }
  // never in 自动: too slow for 30 pictures of its share
  const pace = new Pace();
  pace.hold(share);
  const m = machine({ cost: () => 0.06, rate: 30, pace });
  expect(pace.sharp).toBeLessThan(share);
  expect(m.fps).toBeGreaterThan(28);
  // and back to its share, not beyond it, when the machine is faster again
  machine({ rate: 30, pace, seconds: 300 });
  expect(pace.sharp).toBe(share);
});

test('what was found is there again after the page has been loaded, for the same picture and version, and tried higher after a day', () => {
  const day = 86_400_000, kept = { sharp: 0.55, pixels: 2_000_000, version: 'a', at: 5 * day };
  const back = (by: object = {}, pixels = 2_000_000, now = 5.5 * day) => recall({ ...kept, ...by }, pixels, 'a', now);
  expect([back(), back({}, 2_100_000), back({}, 3_000_000), back({ version: 'b' })]).toEqual([0.55, 0.55, 1, 1]);
  expect(back({}, 2_000_000, 6.5 * day)).toBeCloseTo(0.6875);
  expect(back({ at: 9 * day })).toBeCloseTo(0.6875);
  for (const bad of [null, {}, { ...kept, sharp: 0 }, { ...kept, sharp: '0.6' }, { ...kept, at: null }, { ...kept, pixels: undefined }]) expect(recall(bad as never, 2_000_000, 'a', 5.5 * day)).toBe(1);
  const pace = new Pace();
  pace.begin(0.55);
  const m = machine({ pace, cost: () => 0.05, seconds: 18 });
  expect([pace.sharp, m.sizes]).toEqual([0.55, []]);
  // and a machine that can do more has it back soon
  machine({ pace, seconds: 120 });
  expect([pace.sharp, pace.known, pace.times > 0]).toEqual([1, 1, true]);
});

test('the screen is told from the times between its turns, whatever was late', () => {
  const gaps = (hz: number) => Array.from({ length: 40 }, (_, i) => (i % 5 === 0 ? 2 : 1) / hz + (i % 3 - 1) * 0.0002);
  for (const hz of [30, 60, 90, 120, 144]) expect(screenOf(gaps(hz))).toBe(hz);
  expect(tickOf(gaps(60))).toBeCloseTo(1 / 60, 3);
});
