// What a picture costs, in every place where one stays for a while: node tests/browser/speed.mjs [address]
// Chromium tells the time of the graphics chip; in both engines the same pictures are drawn flat out as well, because a
// machine that does something else at the same time makes single numbers worthless. Everything is a median of ROUNDS.
import { execFileSync } from 'node:child_process';
import { browser, open, play } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const engine = process.env.BROWSER ?? 'chromium';
const rounds = Number(process.env.ROUNDS ?? 3);
const seconds = Number(process.env.SECONDS ?? 4);
/** Of the processor: 4 is about an old phone. Chromium only. */
const slower = Number(process.env.SLOWER ?? 1);
const prefs = JSON.parse(process.env.PREFS ?? '{}');
const only = process.env.ONLY?.split(',');
const SIZES = { phone: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true }, window: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 } };
const median = (a) => (a.length ? a.slice().sort((x, y) => x - y)[a.length >> 1] : NaN);

/** Seconds of processor time of the WebKit that was started here; it does not say them itself. */
const mine = () => execFileSync('ps', ['-axo', 'pid=,time=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').filter((l) => /ms-playwright\/webkit/.test(l)).map((l) => l.trim().split(/\s+/)).map(([pid, t]) => [pid, t.split(':').reduce((a, x) => a * 60 + Number(x), 0)]);
// the place among the tests is waited for first, or what others start meanwhile would be counted
if (engine === 'webkit') await (await browser()).close();
const others = new Set(engine === 'webkit' ? mine().map(([pid]) => pid) : []);

const b = await browser();
const root = engine === 'chromium' ? await b.newBrowserCDPSession() : null;
let ours = null;
const processor = async () => {
  if (!root) {
    // those that were there as soon as the page was: what another test starts later is not counted
    ours ??= new Set(mine().map(([pid]) => pid).filter((pid) => !others.has(pid)));
    return { all: mine().filter(([pid]) => ours.has(pid)).reduce((n, [, t]) => n + t, 0) };
  }
  const { processInfo } = await root.send('SystemInfo.getProcessInfo');
  return { all: processInfo.reduce((n, p) => n + p.cpuTime, 0) };
};

/** In the page: counts what is drawn, and how long that takes. */
const watch = () => {
  const s = document.querySelector('canvas.world').stage;
  const g = s.renderer.getContext();
  const timer = g.getExtension('EXT_disjoint_timer_query_webgl2');
  const m = (window.speed = { drawn: 0, calls: [], triangles: [], script: [], chip: [], asked: 0, long: 0, shadows: 0 });
  const draw = s.renderer.render.bind(s.renderer);
  const open = [];
  s.renderer.render = (...a) => {
    const q = timer && open.length < 8 ? g.createQuery() : null;
    if (q) g.beginQuery(timer.TIME_ELAPSED_EXT, q);
    draw(...a);
    if (q) g.endQuery(timer.TIME_ELAPSED_EXT), open.push(q);
    m.drawn++;
    m.calls.push(s.renderer.info.render.calls);
    m.triangles.push(s.renderer.info.render.triangles);
    while (open.length && g.getQueryParameter(open[0], g.QUERY_RESULT_AVAILABLE)) m.chip.push(g.getQueryParameter(open[0], g.QUERY_RESULT) / 1e6), g.deleteQuery(open.shift());
  };
  const shadows = s.renderer.shadowMap;
  const cast = shadows.render.bind(shadows);
  shadows.render = (...a) => ((shadows.autoUpdate || shadows.needsUpdate) && m.shadows++, cast(...a));
  const frame = s.frame.bind(s);
  s.frame = (ms) => {
    const t = performance.now();
    const n = m.drawn;
    m.asked++;
    frame(ms);
    if (m.drawn > n) m.script.push(performance.now() - t);
  };
  try {
    new PerformanceObserver((l) => (m.long += l.getEntries().length)).observe({ entryTypes: ['longtask'] });
  } catch {}
};
const clear = () => Object.assign(window.speed, { drawn: 0, calls: [], triangles: [], script: [], chip: [], asked: 0, long: 0, shadows: 0 });
/** ms for one picture, with the pixels read at the end so that the chip has really done it. */
const flatOut = () => {
  const s = document.querySelector('canvas.world').stage;
  const g = s.renderer.getContext();
  const px = new Uint8Array(4);
  const run = (n) => {
    const t = performance.now();
    for (let i = 0; i < n; i++) s.renderer.shadowMap.needsUpdate = true, s.renderer.render(s.scene, s.camera);
    g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
    return performance.now() - t;
  };
  run(5);
  const a = [];
  for (let i = 0; i < 7; i++) a.push(run(20) / 20);
  return Math.min(...a);
};

const rows = [];
async function measure(page, cdp, size, name, begin) {
  if (only && !only.includes(name)) return;
  const all = [];
  for (let r = 0; r < rounds; r++) {
    await page.waitForTimeout(begin ? 300 : 2500);
    const heap = [];
    const before = cdp && (await numbers(cdp));
    const p = await processor();
    const t = Date.now();
    await page.evaluate(clear);
    for (let at = 0; at < seconds * 1000; at += 250) {
      if (begin && at % 2000 === 0) await begin();
      await page.waitForTimeout(250);
      if (cdp) heap.push((await numbers(cdp)).JSHeapUsedSize);
    }
    const m = await page.evaluate(() => window.speed);
    const took = (Date.now() - t) / 1000;
    const cpu = ((await processor()).all - p.all) / took;
    const after = cdp && (await numbers(cdp));
    all.push({
      fps: m.drawn / took, asked: m.asked / took, shadows: m.shadows / took, calls: median(m.calls), triangles: median(m.triangles) / 1e3, script: m.script.reduce((a, x) => a + x, 0) / m.script.length, chip: median(m.chip), cpu: cpu * 100, long: m.long,
      main: after && ((after.TaskDuration - before.TaskDuration) / took) * 100, layouts: after && (after.LayoutCount - before.LayoutCount) / took, styles: after && (after.RecalcStyleCount - before.RecalcStyleCount) / took,
      garbage: heap.slice(1).reduce((n, x, i) => n + Math.max(0, x - heap[i]), 0) / 1e6 / took,
    });
  }
  const flat = await page.evaluate(flatOut);
  const row = { size, name, ...Object.fromEntries(Object.keys(all[0]).map((k) => [k, median(all.map((x) => x[k]))])), flat };
  rows.push(row);
  const f = (x, n = 1) => (Number.isFinite(x) ? x.toFixed(n) : '-');
  console.log(`| ${size} ${name} | ${f(row.asked, 0)} | ${f(row.fps, 0)} | ${f(row.shadows, 0)} | ${f(row.calls, 0)} | ${f(row.triangles, 0)} | ${f(row.script, 2)} | ${f(row.chip, 2)} | ${f(row.flat, 2)} | ${f(row.cpu, 0)} | ${f(row.main, 0)} | ${f(row.garbage)} | ${f(row.styles, 0)}/${f(row.layouts, 0)} | ${f(row.long, 0)} |`);
}
const numbers = async (cdp) => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));

console.log(`${engine}, processor ${slower} times slower, medians of ${rounds} × ${seconds} s, ${url}`);
console.log('| where | asked/s | drawn/s | shadows/s | calls | 1000 triangles | script ms | chip ms | flat out ms | processor % | main thread % | garbage MB/s | styles/layouts a second | long tasks |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const [size, options] of Object.entries(SIZES)) {
  if (process.env.SIZE && process.env.SIZE !== size) continue;
  const begun = Date.now();
  const page = await open(b, url, { ...options, pace: 1, prefs: { sound: 0, ...prefs } });
  const start = Date.now() - begun;
  ours = null;
  await processor();
  const cdp = engine === 'chromium' ? await page.context().newCDPSession(page) : null;
  await cdp?.send('Performance.enable');
  if (slower > 1) await cdp?.send('Emulation.setCPUThrottlingRate', { rate: slower });
  await page.evaluate(watch);
  await measure(page, cdp, size, 'home');
  const press = (text) => page.evaluate((text) => [...document.querySelectorAll('button')].filter((x) => x.textContent.includes(text)).sort((a, b) => (b.textContent === text || b.ariaLabel === text) - (a.textContent === text || a.ariaLabel === text))[0].click(), text);
  await press('人机对战');
  await page.waitForSelector('.begin');
  await measure(page, cdp, size, 'room');
  await page.evaluate(() => document.querySelector('.begin').click());
  await page.waitForFunction(() => [...document.querySelectorAll('.playing button')].some((x) => ['出牌', '要不起'].includes(x.textContent)), null, { timeout: 60000 });
  await measure(page, cdp, size, 'turn');
  // the same hand is dealt again and again
  await measure(page, cdp, size, 'dealt', () => page.evaluate(() => {
    const s = document.querySelector('canvas.world').stage;
    const c = s.columns;
    s.setHand([], new Set(), 0);
    s.setHand(c, new Set(), 0);
  }));
  await measure(page, cdp, size, 'bomb', () => page.evaluate(() => document.querySelector('canvas.world').stage.land({ kind: 8, cards: [1, 2, 3, 4, 5, 6] }, 2)));
  if (!only || only.includes('over')) {
    await play(page, { until: () => page.evaluate(() => !!document.querySelector('.finale')), minutes: 5 });
    // whoever won: two hop and two sulk
    await page.evaluate(() => document.querySelector('canvas.world').stage.eggs.forEach((e, i) => (e.mood = i % 2 ? 'glad' : 'sad')));
    await measure(page, cdp, size, 'over');
  }
  const info = await page.evaluate(() => {
    const s = document.querySelector('canvas.world').stage;
    const { textures, geometries } = s.renderer.info.memory;
    return `${s.canvas.width} × ${s.canvas.height}, ${textures} textures, ${geometries} geometries, ${s.renderer.info.programs.length} programs, sharp ${s.pace.sharp}`;
  });
  console.log(`${size}: ${info}, there after ${start} ms`);
  await page.context().close();
}
await b.close();
