// What the graphics chip holds, counted from what the page asks of it: node tests/browser/memory.mjs [address]
// At home, in the room, in a match, and after going through all places; the most of it at any moment as well.
import { browser } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const SIZES = { phone: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true }, window: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 } };

/** In the page, before anything else: every texture, buffer and surface, with what it takes. */
const count = () => {
  const P = WebGL2RenderingContext.prototype;
  const m = (window.held = { now: 0, most: 0, things: new Map(), kinds: {} });
  const bound = { textures: new Map(), buffers: new Map(), surface: null, unit: 0, array: null };
  const BYTES = { 0x8058: 4, 0x8c43: 4, 0x881a: 8, 0x8814: 16, 0x81a6: 4, 0x88f0: 4, 0x8cac: 4, 0x8cad: 8, 0x81a5: 2, 0x8229: 1, 0x822b: 2, 0x8c3a: 4, 0x8d70: 16, 0x8d7c: 4, 0x822d: 2, 0x822f: 4, 0x1908: 4, 0x1907: 4 };
  const put = (o, kind, size, what) => {
    if (!o) return;
    const was = m.things.get(o)?.size ?? 0;
    m.now += size - was;
    m.most = Math.max(m.most, m.now);
    if (size) m.things.set(o, { kind, size, what });
    else m.things.delete(o);
  };
  const wrap = (name, f) => {
    const own = P[name];
    P[name] = function (...a) {
      const r = own.apply(this, a);
      f.call(this, a, r);
      return r;
    };
  };
  const key = (t) => `${bound.unit}:${t >= 0x8515 && t <= 0x851a ? 0x8513 : t}`;
  const texture = (t) => bound.textures.get(key(t));
  const levels = new WeakMap();
  const level = (t, target, l, w, h, bytes, d = 1) => {
    const o = texture(target);
    if (!o) return;
    const all = levels.get(o) ?? levels.set(o, {}).get(o);
    all[`${target}:${l}`] = w * h * d * bytes;
    put(o, 'texture', Object.values(all).reduce((a, x) => a + x, 0), all.what ?? (Object.defineProperty(all, 'what', { value: `${w}x${h}` }), all.what));
  };
  wrap('activeTexture', ([u]) => (bound.unit = u));
  wrap('bindTexture', ([t, o]) => bound.textures.set(key(t), o));
  const storage = ([t, n, f, w, h], d = 1) => {
    const o = texture(t);
    let size = 0;
    for (let i = 0; i < n; i++) size += Math.max(1, w >> i) * Math.max(1, h >> i) * d;
    const packed = { 0x9272: 1, 0x93b0: 1, 0x9278: 1, 0x9279: 1, 0x93d0: 1, 0x8e8c: 1, 0x8e8d: 1, 0x8dbd: 1, 0x8dbe: 1, 0x83f3: 1, 0x8c4f: 1, 0x9274: 0.5, 0x9275: 0.5, 0x8dbb: 0.5, 0x8dbc: 0.5, 0x83f0: 0.5, 0x8c4c: 0.5 }[f];
    if (!(f in BYTES) && !packed) console.warn('no size known for format 0x' + f.toString(16));
    put(o, 'texture', size * (packed ?? BYTES[f] ?? 4) * (t === 0x8513 ? 6 : 1), `${w}x${h}${packed ? ' packed' : ''}`);
  };
  wrap('texStorage2D', (a) => storage(a));
  wrap('texStorage3D', (a) => storage(a, a[5]));
  wrap('texImage2D', function (a) {
    if (a.length >= 9) level(0, a[0], a[1], a[3], a[4], BYTES[a[2]] ?? 4);
    else level(0, a[0], a[1], a[5]?.width ?? 0, a[5]?.height ?? 0, BYTES[a[2]] ?? 4);
  });
  wrap('generateMipmap', ([t]) => {
    const o = texture(t);
    const all = levels.get(o);
    if (all) put(o, 'texture', (Object.entries(all).filter(([k]) => k.endsWith(':0')).reduce((n, [, x]) => n + x, 0) * 4) / 3, all.what);
  });
  wrap('deleteTexture', ([o]) => put(o, 'texture', 0));
  wrap('bindRenderbuffer', ([, o]) => (bound.surface = o));
  wrap('renderbufferStorage', ([, f, w, h]) => put(bound.surface, 'surface', w * h * (BYTES[f] ?? 4), `${w}x${h}`));
  wrap('renderbufferStorageMultisample', ([, n, f, w, h]) => put(bound.surface, 'surface', w * h * (BYTES[f] ?? 4) * Math.max(1, n), `${w}x${h} x${n}`));
  wrap('deleteRenderbuffer', ([o]) => put(o, 'surface', 0));
  wrap('bindVertexArray', ([o]) => (bound.array = o));
  wrap('bindBuffer', ([t, o]) => bound.buffers.set(t, o));
  wrap('bufferData', ([t, a]) => put(bound.buffers.get(t), 'geometry', typeof a === 'number' ? a : a?.byteLength ?? 0, ''));
  wrap('deleteBuffer', ([o]) => put(o, 'geometry', 0));
  const lose = WebGL2RenderingContext.prototype.getExtension;
  P.getExtension = function (n) {
    const e = lose.call(this, n);
    if (n === 'WEBGL_lose_context' && e && !e.counted) {
      const own = e.loseContext.bind(e);
      e.counted = true;
      // one page has one picture: with its context everything goes
      e.loseContext = () => (own(), m.things.clear(), (m.now = 0));
    }
    return e;
  };
};

/** The page itself is a surface too: two or three of them, one with four samples and its depth. */
const canvas = () => {
  const c = document.querySelector('canvas.world');
  return c ? { w: c.width, h: c.height, size: c.width * c.height * (4 * 3 + 4 * 4 + 4 * 4) } : { size: 0 };
};
const mb = (n) => (n / 1e6).toFixed(0);
const b = await browser();

const show = async (page, name, list) => {
  const got = await page.evaluate(() => {
    const by = {};
    for (const { kind, size } of window.held.things.values()) by[kind] = (by[kind] ?? 0) + size;
    const most = window.held.most;
    window.held.most = window.held.now;
    return { by, most, things: [...window.held.things.values()].sort((a, b) => b.size - a.size) };
  });
  const c = await page.evaluate(canvas);
  const { texture = 0, surface = 0, geometry = 0 } = got.by;
  console.log(`| ${name} | ${mb(texture)} | ${mb(geometry)} | ${mb(surface)} | ${mb(c.size)} | ${mb(texture + geometry + surface + c.size)} | ${mb(got.most + c.size)} |`);

  if (list) {
    const n = new Map();
    for (const t of got.things) {
      const k = `${t.kind} ${t.what}`;
      const x = n.get(k) ?? n.set(k, { n: 0, size: 0 }).get(k);
      x.n++;
      x.size += t.size;
    }
    console.log([...n].sort((a, b) => b[1].size - a[1].size).slice(0, 14).map(([k, x]) => `    ${mb(x.size).padStart(4)} MB  ${x.n} x ${k}`).join('\n'));
  }
};
for (const [size, options] of Object.entries(SIZES)) {
  if (process.env.SIZE && process.env.SIZE !== size) continue;
  const context = await b.newContext({ locale: 'zh-CN', ...options });
  await context.addInitScript(count);
  await context.addInitScript(() => localStorage.setItem('guandan.prefs', JSON.stringify({ sound: 0, tempo: 1, place: 'yard' })));
  const page = await context.newPage();
  page.on('console', (m) => /no size known/.test(m.text()) && console.log(m.text()));
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('canvas.world') && !document.querySelector('#veil:not(.gone)'), null, { timeout: 60000 });
  await page.waitForTimeout(3000);
  console.log(`\n${size} ${options.viewport.width} x ${options.viewport.height} x ${options.deviceScaleFactor}, MB held on the graphics chip\n| where | textures | geometry | other surfaces | the picture itself | in all | the most since the line before |\n|---|---|---|---|---|---|---|`);
  await show(page, 'home', true);
  const press = (text) => page.evaluate((text) => [...document.querySelectorAll('button')].filter((x) => x.textContent.includes(text)).sort((a, b) => (b.textContent === text || b.ariaLabel === text) - (a.textContent === text || a.ariaLabel === text))[0].click(), text);
  await press('人机对战');
  await page.waitForSelector('.begin');
  await page.waitForTimeout(2500);
  await show(page, 'room');
  await page.evaluate(() => document.querySelector('.begin').click());
  await page.waitForFunction(() => document.querySelectorAll('.hand .card').length > 20, null, { timeout: 60000 });
  await page.waitForTimeout(5000);
  await show(page, 'match', true);
  for (const place of ['lamp', 'feast', 'lake', 'train', 'stove', 'market', 'yard']) {
    await page.evaluate((p) => document.querySelector('canvas.world').stage.enter(p), place);
    await page.waitForTimeout(2500);
    await show(page, place);
  }
  await context.close();
}
await b.close();
