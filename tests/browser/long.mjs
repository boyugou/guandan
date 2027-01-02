// A phone that plays for hours on one page load: does it get slower or larger? Quick robots, and everything people do beside playing:
// phrases, the menu, the rules, the record, the card counter, another place, the music.
//   node tests/browser/long.mjs [address of a build]. BROWSER=webkit PLAIN=1 ROUNDS=40 EVERY=5. On a Mac.
// Numbers are taken where a round is over, after a collection of garbage.
import { execFileSync } from 'node:child_process';
import { act, browser, errors, open } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const engine = process.env.BROWSER ?? 'chromium';
const rounds = Number(process.env.ROUNDS ?? 40);
const every = Number(process.env.EVERY ?? 5);
const plain = !!process.env.PLAIN;
/** After this round one goes to another place. */
const MOVE = 7;

/** In the page, before anything else: what it makes and does not show by itself. */
const count = () => {
  const made = (window.made = { nodes: [], buffers: [], memories: [], listeners: new Map(), beats: new Set(), workers: 0 });
  const watch = (name, list) => {
    const Own = window[name];
    if (Own) window[name] = new Proxy(Own, { construct: (T, a, N) => { const o = Reflect.construct(T, a, N); list.push(new WeakRef(o)); return o; } });
  };
  for (const n of ['GainNode', 'StereoPannerNode', 'AudioBufferSourceNode', 'OscillatorNode', 'BiquadFilterNode', 'ConvolverNode', 'DynamicsCompressorNode', 'WaveShaperNode', 'ConstantSourceNode']) watch(n, made.nodes);
  watch('AudioBuffer', made.buffers);
  const start = WebAssembly.instantiate;
  WebAssembly.instantiate = async (...a) => { const r = await start.apply(WebAssembly, a); const m = (r.instance ?? r).exports.memory; if (m) made.memories.push(m); return r; };
  // those on what never goes: on an element they go with it
  const lasting = (t) => t === window || t === document || t === window.visualViewport || t === navigator.serviceWorker;
  const { addEventListener: add, removeEventListener: remove } = EventTarget.prototype;
  const ids = new WeakMap();
  let id = 0;
  const key = (t, type, f, o) => `${t === window ? 'window' : t === document ? 'document' : 'other'} ${type} ${ids.get(f) ?? (ids.set(f, ++id), id)} ${!!(typeof o === 'object' ? o?.capture : o)}`;
  EventTarget.prototype.addEventListener = function (type, f, o) {
    const t = this ?? window;
    if (f && lasting(t) && !o?.signal?.aborted) {
      const k = key(t, type, f, o);
      made.listeners.set(k, type);
      if (o?.signal) add.call(o.signal, 'abort', () => made.listeners.delete(k), { once: true });
      if (o?.once) add.call(t, type, () => made.listeners.delete(k), { once: true, capture: !!o.capture });
    }
    return add.call(t, type, f, o);
  };
  EventTarget.prototype.removeEventListener = function (type, f, o) {
    const t = this ?? window;
    if (f && lasting(t)) made.listeners.delete(key(t, type, f, o));
    return remove.call(t, type, f, o);
  };
  made.bombs = 0;
  new MutationObserver((all) => all.forEach((m) => m.addedNodes.forEach((n) => n.nodeType === 1 && /\b(climax|smash)\b/.test(n.className) && made.bombs++))).observe(document, { childList: true, subtree: true });
  const [set, clear] = [window.setInterval, window.clearInterval];
  window.setInterval = (...a) => { const i = set(...a); made.beats.add(i); return i; };
  window.clearInterval = (i) => { made.beats.delete(i); clear(i); };
};

const pids = (what) => execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').filter((l) => what.test(l)).map((l) => /^\s*(\d+)/.exec(l)[1]);
const WEB = engine === 'webkit' ? /ms-playwright\/webkit.*WebContent/ : /ms-playwright\/chromium.*--type=renderer/;
await (await browser()).close();
const others = new Set(pids(WEB));
const b = await browser();
const page = await (async () => {
  const context = b.newContext.bind(b);
  b.newContext = async (o) => { const c = await context(o); await c.addInitScript(count); return c; };
  return open(b, url, { deviceScaleFactor: 3, hasTouch: true, pace: 0.02, prefs: { place: 'yard', sound: 0.8, music: 0.8, voice: 2, air: true, ...(plain && { flat: true }) } });
})();
const ours = pids(WEB).filter((p) => !others.has(p));
/** MB that the process of the page takes, its threads and the sound with it. */
const footprint = () => ours.map((p) => {
  try {
    const [, n, unit] = /Footprint: ([\d.]+) (KB|MB|GB)/.exec(execFileSync('footprint', ['-p', p], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
    return n * { KB: 1 / 1024, MB: 1, GB: 1024 }[unit];
  } catch { return 0; }
}).reduce((a, x) => Math.max(a, x), 0);
const cdp = engine === 'chromium' ? await page.context().newCDPSession(page) : null;
await cdp?.send('Performance.enable');

const median = (a) => (a.length ? a.slice().sort((x, y) => x - y)[a.length >> 1] : NaN);
const press = (q) => page.locator(q).first().click({ timeout: 8000 });
const table = [];
const begun = Date.now();
async function measure(round) {
  for (let i = 0; i < 3; i++) {
    await (cdp ? cdp.send('HeapProfiler.collectGarbage') : page.requestGC());
    await page.waitForTimeout(400);
  }
  const m = cdp ? Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value])) : {};
  const size = footprint();
  const r = await page.evaluate(async () => {
    const s = document.querySelector('canvas.world')?.stage;
    const alive = (list) => { const left = list.filter((x) => x.deref()); list.splice(0, list.length, ...left); return left; };
    const nodes = alive(window.made.nodes).length;
    const buffers = alive(window.made.buffers).map((x) => x.deref()).filter(Boolean);
    // how regularly pictures come, and what one costs when nothing is waited for
    const gaps = [];
    let last = 0;
    for (let i = 0; i < 90; i++) await new Promise((ok) => requestAnimationFrame((t) => (last && gaps.push(t - last), (last = t), ok())));
    const costs = [], script = [];
    if (s) {
      const g = s.renderer.getContext();
      const frame = s.frame;
      s.frame = function (...a) { const t = performance.now(); const r = frame.apply(this, a); script.push(performance.now() - t); return r; };
      await new Promise((ok) => setTimeout(ok, 1200));
      delete s.frame;
      if (s.frame !== frame) s.frame = frame;
      for (let i = 0; i < 40; i++) {
        const t = performance.now();
        s.renderer.render(s.scene, s.camera);
        g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4));
        costs.push(performance.now() - t);
      }
    }
    const what = {};
    for (const e of document.querySelectorAll('body *')) { const k = e.closest('.hand, .pile, .past, .result, .counter, .sheet, .unseen, .seats, header')?.className || 'else'; what[k] = (what[k] ?? 0) + 1; }
    const store = Object.keys(localStorage).map((k) => localStorage[k].length);
    let attached = 1;
    for (const w = document.createTreeWalker(document); w.nextNode(); ) attached++;
    return {
      attached, elements: document.querySelectorAll('*').length, lasting: window.made.listeners.size, kinds: [...window.made.listeners.values()].sort().join(' '), beats: window.made.beats.size, nodes,
      samples: buffers.reduce((n, x) => n + x.length * x.numberOfChannels * 4, 0) / 1e6, engine: window.made.memories.reduce((n, x) => n + x.buffer.byteLength, 0) / 1e6,
      geometries: s?.renderer.info.memory.geometries, textures: s?.renderer.info.memory.textures, programs: s?.renderer.info.programs.length, objects: s && (() => { let n = 0; s.scene.traverse(() => n++); return n; })(),
      match: (localStorage['guandan.table'] ?? '').length, store: store.reduce((a, x) => a + x, 0), gaps, costs, script, what,
    };
  });
  // how long the menu takes to open
  const opens = await page.evaluate(async () => {
    const all = [];
    for (let i = 0; i < 5; i++) {
      const t = performance.now();
      document.querySelector('.playing [aria-label="菜单"], [aria-label="菜单"]').click();
      await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok)));
      all.push(performance.now() - t);
      if (!document.querySelector('.sheet.settings, .settings')) throw new Error('the menu did not open');
      dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await new Promise((ok) => setTimeout(ok, 350));
    }
    return all;
  });
  table.push({ round, minutes: (Date.now() - begun) / 60e3, heap: m.JSHeapUsedSize / 1e6, dom: m.Nodes, listeners: m.JSEventListeners, ...r, size, workers: page.workers().length, gap: median(r.gaps), cost: Math.min(...r.costs), middle: median(r.costs), script: median(r.script), opens: median(opens) });
  const x = table.at(-1);
  // nodes that are not on the page any more, but are still held
  x.detached = x.dom - x.attached;
  const f = (n, d = 0) => (Number.isFinite(n) ? n.toFixed(d) : '-');
  console.log(`| ${[round, f(x.minutes, 1), f(x.heap, 1), f(x.size), f(x.dom), x.elements, f(x.detached), f(x.listeners), x.lasting, x.beats, `${x.geometries ?? '-'}/${x.textures ?? '-'}/${x.programs ?? '-'}/${x.objects ?? '-'}`, x.nodes, f(x.samples, 1), f(x.engine, 1), x.workers, f(x.gap, 1), `${f(x.cost, 1)}/${f(x.middle, 1)}`, f(x.script, 2), f(x.opens), x.match, x.store].join(' | ')} |`);
  if (process.env.LOUD) console.log(JSON.stringify(x.what));
}

/** What one does beside playing, something else each time. */
const beside = [
  async () => { await press('.talk-button'); await press('.talk .phrases button'); },
  async () => { await press('[aria-label="菜单"]'); await page.waitForTimeout(150); await page.mouse.wheel(0, 900); await page.waitForTimeout(150); await page.keyboard.press('Escape'); },
  async () => { await press('.talk-button'); await press('.talk .faces button'); },
  async () => { await press('[aria-label="菜单"]'); await page.locator('.sides-of button').nth(1).click(); await page.waitForTimeout(150); await page.keyboard.press('Escape'); },
  async () => { await press('[aria-label="菜单"]'); await page.locator('.sides-of button').first().click(); await page.locator('.menu button', { hasText: '战绩' }).click(); await page.waitForTimeout(150); await page.keyboard.press('Escape'); },
  async () => { const c = page.locator('[aria-label="记牌器"]').first(); if (await c.count()) { await c.click({ timeout: 8000 }); await c.click({ timeout: 8000 }); } },
];
const shut = async () => { for (let i = 0; i < 4 && (await page.locator('.sheet:not(.over), .talk').count()); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(300); } };

console.log(`${engine}, ${plain ? 'the plain table' : 'the real table'}, 844 x 390 x 3\n| round | min | JS heap MB | process MB | DOM nodes | elements | nodes off the page | listeners | on window | intervals | geometries/textures/programs/objects | audio nodes | sound buffers MB | engine MB | workers | ms between pictures | ms a picture, least/median | script ms | menu ms | match, characters | all kept |\n|${'---|'.repeat(21)}`);
await page.evaluate(() => [...document.querySelectorAll('.unseen button, .home button')].find((x) => x.textContent.includes('人机对战')).click());
await page.waitForSelector('.begin');
await page.evaluate(() => document.querySelector('.begin').click());
let [round, acts, asides, idle] = [0, 0, 0, Date.now()];
const did = {};
while (round < rounds) {
  const over = await page.evaluate(() => (document.querySelector('.sheet.over, .finale.match') ? 'match' : [...document.querySelectorAll('.result button')].some((x) => x.textContent.trim() === '下一副' && !x.disabled) ? 'round' : null));
  if (over) {
    round++;
    did[over] = (did[over] ?? 0) + 1;
    acts = 0;
    if (round === 1 || round % every === 0) await measure(round), await shut();
    if (round >= rounds) break;
    for (const end = Date.now() + 30e3; ; ) {
      if (['next', 'again'].includes(await act(page, { next: 'again' }))) break;
      if (Date.now() > end) throw new Error('the next round does not begin');
      await page.waitForTimeout(100);
    }
    idle = Date.now();
    await page.waitForTimeout(300);
    continue;
  }
  const what = await act(page, { next: false });
  if (what) {
    did[what] = (did[what] ?? 0) + 1;
    idle = Date.now();
    acts++;
    if (acts === 4) {
      await beside[asides++ % beside.length]().catch((e) => { did.missed = (did.missed ?? 0) + 1; if (process.env.LOUD) console.log(e.message.split('\n').slice(0, 3).join(' ')); });
      await shut();
      if (round === MOVE && !plain) {
        await press('[aria-label="菜单"]');
        await page.locator('.sides-of button').nth(1).click();
        await page.getByText('湖边').first().click();
        await page.waitForFunction(() => document.querySelector('canvas.world').stage.world.place === 'lake', null, { timeout: 30e3 });
        await shut();
      }
    }
  } else if (Date.now() - idle > 90e3) {
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/long-stuck.png` });
    throw new Error('nothing has happened for a minute and a half');
  }
  await page.waitForTimeout(what ? 15 : 30);
}
did.bombs = await page.evaluate(() => window.made.bombs);
console.log(JSON.stringify(did));
console.log('on window and document:', table.at(-1).kinds);
if (!did.bombs || !did.give || did.missed || (rounds >= 40 && !did.match)) errors.push(`not everything happened: ${JSON.stringify(did)}`);
// Elements, listeners and audio nodes are only shown: they follow the cards on the table and the notes of the music.
// By then all has been opened once and the other place is there. A single number goes up and down, with the music above all; what stays behind raises the lowest.
const late = table.filter((x) => x.round >= 15);
const half = late.length >> 1;
// a match that is over is not kept: 0
const least = (list, k) => Math.min(...list.map((x) => x[k]).filter((x) => x || k !== 'match'));
const LIMITS = { heap: 1.5, size: 40, detached: 60, lasting: 1, beats: 0, geometries: 4, textures: 4, programs: 3, objects: 20, samples: 3, engine: 0.5, workers: 0, match: 1500, cost: 3, gap: 3, opens: 15 };
if (half) for (const [k, much] of Object.entries(LIMITS)) {
  const [from, to] = [least(late.slice(0, half), k), least(late.slice(half), k)];
  if (to - from > much) errors.push(`${k} has grown from ${from} to ${to}`);
}
if (errors.length) console.error(errors.slice(0, 8).join('\n'));
else console.log('ok  many rounds on one page load');
await b.close();
process.exit(errors.length ? 1 : 0);
