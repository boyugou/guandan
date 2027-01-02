// Rooms that a plain web page opens, in real browsers: in by the link, whole rounds, pages loaded anew, brokers that die,
// no direct connection, strangers, and whether anything that leaves a page can be read by somebody it was not meant for.
//   node tests/browser/web.mjs [the folder of a build] [direct relay …]        BROWSER=webkit for the other engine
import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { COMPOSE, lookOf } from '../../src/looks.ts';
import { act, browser, done, errors, ready } from './player.mjs';
import { supportOrigin } from '../../src/net/service.ts';
import { Broker, detour, Relay, Weather } from './broker.mjs';

const [root = 'dist', ...only] = process.argv.slice(2);
if (only.some((name) => name === 'live' || name === 'dedicated')) {
  const port = Number(process.env.ROOM_PORT);
  if (process.env.ROOM_DEPLOYED !== '1' && !(Number.isInteger(port) && port > 0 && port < 65536)) {
    throw new Error('Set ROOM_PORT for the local Worker or ROOM_DEPLOYED=1 for an intentional remote test');
  }
}
const SHOTS = process.env.SHOTS;
const OLD = process.env.OLD?.split(',') ?? [];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer((q, a) => {
  if (q.url.startsWith('/sleep?')) return void setTimeout(() => a.writeHead(204).end(), Number(q.url.slice(7)));
  const path = decodeURIComponent(q.url.split('?')[0]);
  // older builds, for `versions`
  const [, old, rest] = /^\/old\/(\d)\/(.*)$/.exec(path) ?? [];
  const file = old ? join(OLD[old], rest || 'index.html') : join(root, path === '/' ? 'index.html' : path);
  if (!existsSync(file) || !statSync(file).isFile()) return a.writeHead(404).end();
  a.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((ok) => server.listen(Number(process.env.PORT ?? 5410), '127.0.0.1', ok));
const AT = `http://127.0.0.1:${server.address().port}/`;

const say = (ok, what) => {
  console.log(`${ok ? '  ok  ' : '  BAD '}${what}`);
  if (!ok) errors.push(what);
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, name, ms = 60_000) {
  for (const end = Date.now() + ms; Date.now() < end; await pause(50)) {
    const got = await what();
    if (got) return got;
  }
  throw new Error(`never: ${name}`);
}
const where = await browser();

// ---- the engine, to look into what the host keeps ----
const wasm = readFileSync(join(root, 'assets', readdirSync(join(root, 'assets')).find((f) => /^rules.*\.wasm$/.test(f))));
const { exports: x } = (await WebAssembly.instantiate(wasm, { env: { now: () => performance.now() } })).instance;
function looks(saved) {
  const bytes = Buffer.from(saved.game, 'base64');
  const at = x.gd_room(bytes.length);
  new Uint8Array(x.memory.buffer, at, bytes.length).set(bytes);
  const id = x.gd_load();
  const all = saved.chairs.map((_, s) => {
    // the memory may grow while it looks, and is another buffer then
    const size = x.gd_look(id, s);
    return JSON.parse(Buffer.from(x.memory.buffer, x.gd_answer(), size).toString());
  });
  x.gd_close(id);
  return all;
}

async function person(name, url, brokers, { called = name, at = where, live = false, direct = true, consent = true, flat = true, face = 0, look, recall, rounds, lang, view = { width: 844, height: 390 }, sound = 0, voice = 0, weather, tempo = 0.05, skip = false, init, more = [] } = {}) {
  const context = await at.newContext({ viewport: view, deviceScaleFactor: 1, locale: 'zh-CN', hasTouch: true });
  await context.addInitScript(detour({ urls: live ? null : [...brokers, ...more].map((b) => `${b.url}?${encodeURIComponent(name)}`), direct, consent }));
  await context.addInitScript((prefs) => {
    if (location.protocol === 'about:') return;
    if (!localStorage.getItem('guandan.prefs')) localStorage.setItem('guandan.prefs', JSON.stringify(prefs));
    // what each scene says that this page is told
    window.scenes = [];
    window.hellos = 0;
    // everything that becomes sound: voices of people, and what the game plays, by the length of the cut or the buffer
    window.voices = [];
    const { Audio, AudioBufferSourceNode: Source, OfflineAudioContext: Offline } = window;
    window.Audio = function () { const a = new Audio(); window.voices.push(a); return a; };
    window.noise = [];
    const begin = Source.prototype.start;
    Source.prototype.start = function (at, from, length) {
      if (!(this.context instanceof Offline)) window.noise.push([length ? 'cut' : 'made', Math.round((length ?? this.buffer.duration) * 1000)]);
      return begin.apply(this, [at, from, length].filter((x) => x !== undefined));
    };
    const parse = JSON.parse;
    JSON.parse = (t, r) => {
      const o = parse(t, r);
      if (o?.at === 'scene') window.scenes.push(o.scene), note('came', o.scene.turn);
      if (o?.do === 'play') note('asked', o.turn);
      return o;
    };
    // when a move set out, and when it was there: all pages have the same clock
    window.post = [];
    const note = (what, turn) => window.post.some((p) => p[0] === what && p[1] === turn) || window.post.push([what, turn, Date.now()]);
    const { stringify } = JSON;
    JSON.stringify = (x, ...a) => {
      if (x?.do === 'hello') window.hellos++;
      if (x?.at === 'scene') note('told', x.scene.turn);
      if (x?.do === 'play') note('asks', x.turn);
      return stringify(x, ...a);
    };
  }, { name: called, face, flat, tempo, sound, voice, skip, counter: true, ...(look && { look }), ...(lang && { lang }) });
  // WebKit has none, and the page asks only once whether there is one
  await context.addInitScript(() => void (navigator.vibrate ||= () => true));
    if (init) await context.addInitScript(init);
  if (recall) await context.addInitScript((may) => location.protocol === 'about:' || localStorage.getItem('guandan.setup') || localStorage.setItem('guandan.setup', JSON.stringify({ settings: may })), typeof recall === 'string' ? { recall } : recall);
  if (rounds) await context.addInitScript((rules) => location.protocol === 'about:' || localStorage.getItem('guandan.setup') || localStorage.setItem('guandan.setup', JSON.stringify({ settings: { rules } })), { rounds });
  const page = await context.newPage();
  const p = { name, page, context };
  if (weather) await under(p, brokers, weather);
  page.on('pageerror', (e) => errors.push(`${name}: ${e.stack ?? e.message}`));
  page.on('console', (m) => m.type() === 'error' && !/WebSocket|ERR_|network connection|RTCDataChannel/i.test(m.text()) && errors.push(`${name}: ${m.text()}`));
  await page.goto(url);
  await ready(page);
  return p;
}
/** Puts somebody under a weather, and in Chromium keeps the direct way under the same one. */
async function under(p, brokers, weather) {
  p.weather = weather;
  for (const b of brokers) b.weathers[p.name] = weather;
  if (where.browserType().name() !== 'chromium') return;
  const line = await p.context.newCDPSession(p.page);
  await line.send('Network.enable');
  // it is felt only by connections that were made while there was some
  p.feel = (loss = weather.out ? 100 : weather.loss) => line.send('Network.emulateNetworkConditions', { offline: false, latency: Math.max(1, weather.delay / 2), downloadThroughput: -1, uploadThroughput: -1, packetLoss: loss });
  await p.feel();
}
/** A microphone that beeps, and nobody who asks whether it may. */
const BEEP = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'];
/** Like a finger: where the button is, and only if nothing lies over it. */
/** From a match back to the seats, out of the open menu. The page may be one of an older version, which did not ask and had other words. */
const ends = async (p) => {
  const old = await until(() => p.page.evaluate(() => { const all = [...document.querySelectorAll('.sheet button')].map((x) => x.textContent); return all.some((x) => x.startsWith('结束牌局')) ? 'no' : all.some((x) => x.startsWith('不打了')) && 'yes'; }), `${p.name} can end it`);
  if (old === 'yes') return press(p, '不打了');
  await press(p, '结束牌局', '.go');
  await press(p, '结束牌局', '.sheet.instead button');
};
/** The host sends a guest away at the seats: an older page has a button under each of them. */
const sends = async (p, name) => {
  const old = await p.page.evaluate((name) => {
    const seat = [...document.querySelectorAll('.seat')].find((x) => x.textContent.includes(name) && !/你(?!的)/.test(x.querySelector('.sitter').textContent));
    (seat.querySelector('.dismiss') ?? seat.querySelector('.sitter')).click();
    return !!seat.querySelector('.dismiss');
  }, name);
  if (old) return;
  await press(p, '移出房间', '.dismiss');
  await press(p, '移出房间', '.sheet.instead button');
};
/** What buttons were called in versions that may still sit at a table with the new one. */
const OLDER = { 好友对战: '开房间', 邀请好友: '开房间', 输入文字: '写一句', 开始: '开打', 移出房间: '请离座' };
const press = async (p, text, q = 'button') => {
  let before = '';
  // a panel that slides in is not where it will be
  const still = (at) => {
    const same = at && (at === 'done' || before === `${at}`);
    before = `${at}`;
    return same ? at : null;
  };
  const at = await until(async () => still(await p.page.evaluate(([q, text, older]) => {
    if (older && ![...document.querySelectorAll(q)].some((b) => b.textContent.includes(text) || b.ariaLabel?.includes(text))) text = older;
    // the whole text first: one label may be part of another
    const whole = (b) => b.textContent === text || b.ariaLabel === text;
    for (const b of [...document.querySelectorAll(q)].sort((a, b) => whole(b) - whole(a))) {
      if (b.disabled || !(b.textContent.includes(text) || b.ariaLabel?.includes(text)) || (b.closest('.unseen') && !b.closest('.front'))) continue;
      // the menu of the real place is a picture; its places are tried in again.mjs
      if (b.closest('.front .unseen')) return b.click(), 'done';
      // on a small phone the menu is longer than the screen
      if (b.matches('.sheet .go')) b.scrollIntoView({ block: 'nearest' });
      const r = b.getBoundingClientRect();
      const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
      const hit = document.elementFromPoint(x, y);
      if (r.width && hit && (b.contains(hit) || hit.contains(b))) return b.contains(hit) ? [x, y] : null;
    }
    return null;
  }, [q, text, OLDER[text]])), `${p.name} presses ${text}`);
  if (at !== 'done') await p.page.touchscreen.tap(...at);
};
const sees = (p, text, ms) => until(() => p.page.evaluate((text) => document.body.innerText.includes(text), text), `${p.name} sees ${text}`, ms);
/** What `sees` finds in the page may still be cut off or lie under something. */
const readable = async (p, text) => say(await p.page.evaluate((text) => {
  const e = [...document.querySelectorAll('.news')].find((n) => n.textContent.includes(text));
  if (!e) return false;
  e.style.pointerEvents = 'auto';
  const r = e.getBoundingClientRect();
  const all = [[0.05, 0.2], [0.5, 0.5], [0.95, 0.8]].every(([x, y]) => e.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y)));
  e.style.pointerEvents = '';
  return all;
}, text), `${p.name} can read: ${text}`);
const scene = (p) => p.page.evaluate(() => window.scenes.at(-1));
const over = (p) => p.page.evaluate(() => !!document.querySelector('.result'));
const kept = (r) => r.host.page.evaluate(() => JSON.parse(localStorage.getItem('guandan.table')));
const shot = async (p, name) => SHOTS && p.page.screenshot({ path: join(SHOTS, `${name}.png`) });
const open = (p) => p.page.evaluate(() => window.calls.some((c) => c.connectionState === 'connected'));

/** Who opens a room finds it for six, as on a device that had one the last time. */
const SIX = () => void (location.protocol === 'about:' || localStorage.getItem('guandan.setup') || localStorage.setItem('guandan.setup', JSON.stringify({ settings: { rules: { people: 6 } } })));
/** The timers of a page, which fire only at every `window.held` ms once that is set, also those that run already. */
const HOLD = () => {
  const [wait, drop] = [window.setTimeout.bind(window), window.clearTimeout.bind(window)];
  const all = new Map();
  let n = 0;
  const due = (ms) => (window.held ? Math.ceil((performance.now() + ms) / window.held) * window.held - performance.now() : ms);
  const set = (f, ms = 0, again, a) => {
    const id = ++n;
    const go = () => {
      // one that was set before the page was held back waits for the next moment too
      const look = () => (window.held && performance.now() % window.held > 100 ? all.set(id, wait(run, due(0))) : run());
      const run = () => {
        if (!all.has(id)) return;
        if (again) go();
        else all.delete(id);
        f(...a);
      };
      all.set(id, wait(look, due(ms)));
    };
    go();
    return id;
  };
  window.setTimeout = (f, ms, ...a) => set(f, ms, false, a);
  window.setInterval = (f, ms, ...a) => set(f, ms, true, a);
  window.clearTimeout = window.clearInterval = (id) => (drop(all.get(id)), all.delete(id));
};
async function room(o = {}) {
  // Two channels share the production origin. Reserve additional test routes only for old clients.
  const brokers = await Promise.all([0, 1].map(() => new Broker().start()));
  if (o.dead) for (const b of brokers) b.die();
  if (o.one) for (const b of brokers.slice(0, 1)) b.die();
  const host = await person('阿庄', o.page ?? AT, brokers, o);
  await press(host, '好友对战');
  await host.page.waitForSelector('.invitation .code:not(.off)');
  await host.page.evaluate(() => (navigator.clipboard.writeText = async (t) => void (window.copied = t)));
  await press(host, '复制链接');
  const link = await until(() => host.page.evaluate(() => window.copied), 'the link');
  const people = [host];
  return {
    brokers, host, people, link,
    async join(name, more) {
      const p = await person(name, more?.page ? more.page + link.slice(link.indexOf('#')) : link, brokers, { ...o, face: people.length, ...more });
      const began = Date.now();
      await press(p, '进房间');
      await until(() => scene(p), `${name} is in`);
      p.took = Date.now() - began;
      people.push(p);
      return p;
    },
    begin: async () => {
      await press(host, '开始', '.begin');
      for (const p of people) await p.page.waitForSelector('.table, .live:not(.front)');
    },
    async close() {
      for (const p of people) await p.context.close();
      for (const b of brokers) await b.close();
    },
  };
}
async function play(people, stop = () => false) {
  let halt = false;
  const end = Date.now() + 6 * 60e3;
  await Promise.all(people.map(async (p) => {
    while (!halt && !(await over(p))) {
      if (Date.now() > end) throw new Error(`${p.name}: the round does not end`);
      const what = await act(p.page, { next: false });
      if (await stop()) halt = true;
      await pause(what ? 20 : 60);
    }
  }));
}
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
/** The hand of a guest is the one that the host has for them. */
async function agrees(r, p) {
  return until(async () => {
    const [s, k] = [await scene(p), await kept(r)];
    return s?.look && k?.game && same(s.look.hand, looks(k)[s.me].hand);
  }, `${p.name} has the hand that is theirs`);
}
/** What a guest types is read at the table of the host. */
async function writes(r, p, message) {
  const words = message ?? `听得见吗，<i>${p.name}</i>`;
  await p.page.evaluate(() => document.querySelector('.talk-button').click());
  await press(p, '输入文字');
  await p.page.locator('.writer input').fill(words);
  await p.page.keyboard.press('Enter');
  for (const q of r.people) await until(() => q.page.evaluate((w) => [...document.querySelectorAll('.says.typed, .bubble.typed')].some((x) => x.textContent === w), words), `${q.name} reads what ${p.name} has typed`);
  say(true, 'what a guest types is read by everybody');
}
/** What the brokers have seen is noise, and nobody got a scene of another seat. */
async function secrets(r) {
  const all = r.brokers.flatMap((b) => b.log);
  let readable = 0;
  let uneven = 0;
  let bits = 0;
  let size = 0;
  const met = new Set();
  for (const [topic, body] of all) {
    const text = body.toString('latin1');
    if (/"(hand|name|sdp|scene|do|at|cards|open)"|candidate|阿庄|guandan/i.test(text) || /guandan/.test(topic)) readable++;
    // type and id (not for what is said to all), iv and tag around steps of 512 bytes
    if ((body.length - (topic.endsWith('/a') ? 0 : 9) - 12 - 16) % 512) uneven++;
    // the same message goes to several brokers, and would count several times
    if (met.has(text)) continue;
    met.add(text);
    for (const b of body.subarray(9)) for (let i = b; i; i &= i - 1) bits++;
    size += body.length - 9;
  }
  say(!readable && !uneven && Math.abs(bits / size / 8 - 0.5) < 2.5 / Math.sqrt(size * 8), `${all.length} messages on the brokers: none readable, lengths in steps, ${((bits / size / 8) * 100).toFixed(2)}% ones`);
  for (const p of r.people.slice(1)) {
    const wrong = await p.page.evaluate(() => window.scenes.filter((s) => s.look && (s.look.me !== s.me || (s.look.phase < 2 && s.look.rest))).length);
    say(wrong === 0, `${p.name} was told of no other seat`);
  }
}
const order = async (p) => p.page.evaluate(() => document.querySelector('.result h2').textContent);

/**
 * Plays as people do, and more than the hints: long plays first, what just beats,
 * a bomb now and then, and mostly nothing against a partner. The cards are chosen and played with the mouse.
 */
function player(r, n) {
  const answers = (l) => {
    const at = x.gd_room(l.hand.length);
    new Uint8Array(x.memory.buffer, at, l.hand.length).set(l.hand);
    const size = x.gd_answers(l.level, l.last?.kind ?? 0, l.last?.key ?? 0, l.last?.cards.length ?? 0, n);
    return JSON.parse(Buffer.from(x.memory.buffer, x.gd_answer(), size).toString());
  };
  let near = false, fell = false;
  const wants = (l) => {
    if (l.phase === 0) return [l.give[Math.floor(Math.random() * l.give.length)]];
    const all = answers(l).sort((a, b) => a.cards.length - b.cards.length || a.key - b.key);
    const [plain, bombs] = [all.filter((m) => m.kind < 8), all.filter((m) => m.kind >= 8)];
    if (!l.last) return (Math.random() < 0.25 ? all[Math.floor(Math.random() * all.length)] : plain.reverse()[0] ?? bombs[0]).cards;
    if (l.lastPlayer % 2 === l.me % 2 && Math.random() < 0.7) return null;
    // one side plays worse, so that the other comes to the ace; there it is worse itself, until it has failed three times
    if (l.fails[0] === 2) near = true;
    if (near && l.levels[0] < 12) fell = true;
    if (l.me % 2 === (l.levels[0] === 12 && !fell ? 0 : 1) && Math.random() < Number(process.env.BIAS ?? 0)) return null;
    return (plain[0] ?? (Math.random() < 0.3 || l.hand.length < 9 ? bombs[0] : null))?.cards ?? null;
  };
  const look = async (p) => {
    if (p !== r.host) return (await scene(p).catch(() => null))?.look ?? null;
    const k = await kept(r).catch(() => null);
    return k?.game ? looks(k)[k.chairs.findIndex((c) => c.person?.host)] : null;
  };
  const click = async (p, find, arg) => {
    const at = await p.page.evaluate(find, arg);
    if (at) await p.page.mouse.click(...at);
    return !!at;
  };
  const button = (p, words) => click(p, (words) => {
    const b = [...document.querySelectorAll('.playing button, .readings .main')].find((b) => !b.disabled && !b.classList.contains('weak') && words.some((w) => b.textContent.trim().startsWith(w) || (w === '*' && b.closest('.readings'))));
    if (!b) return null;
    const q = b.getBoundingClientRect();
    return [q.left + q.width / 2, q.top + q.height / 2];
  }, words);
  /** One step; what it did. */
  return async (p) => {
    const l = await look(p);
    if (!l || l.phase > 1 || l.current !== l.me) return act(p.page, { next: true });
    const cards = wants(l);
    if (!cards) return (await button(p, ['要不起', '不出'])) && (await pause(120), 'pass');
    for (let i = 0; i <= 30; i++) {
      // another time something else, and for now what the hint says
      if (i === 30) return act(p.page, { next: true });
      // one that is missing is chosen, one too many is put back
      const more = await p.page.evaluate((cards) => {
        const want = [...cards];
        const all = [...document.querySelectorAll('.hand .card')].map((e) => ({ e, card: +e.dataset.id < 108 ? +e.dataset.id >> 1 : +e.dataset.id - 108, on: e.classList.contains('chosen') }));
        const extra = all.filter((c) => c.on).find(({ card }) => { const k = want.indexOf(card); return k < 0 || void want.splice(k, 1); });
        // a tap can take or put back a whole combination: by chance, or one goes round in circles
        const missing = all.filter((c) => !c.on && want.includes(c.card));
        const next = extra ?? missing[Math.floor(Math.random() * missing.length)];
        if (!next) return want.length ? 'gone' : null;
        const q = next.e.getBoundingClientRect();
        for (const [dx, dy] of [[0.2, 0.1], [0.1, 0.05], [0.3, 0.15], [0.5, 0.5], [0.2, 0.3]]) {
          const at = [q.left + q.width * dx, q.top + q.height * dy];
          if (next.e.contains(document.elementFromPoint(...at))) return at;
        }
        return 'covered';
      }, cards);
      if (typeof more === 'string') return act(p.page, { next: true });
      if (!more) break;
      await p.page.mouse.click(...more);
      await pause(25);
    }
    if (!(await button(p, ['出牌', '还贡']))) return null;
    await pause(80);
    await button(p, ['*']);
    await pause(80);
    return 'play';
  };
}
// The browser must open a plain external page without exposing the invitation, conversation or player's tab.
async function checkContact(p, link, path) {
  const target = supportOrigin + path;
  if (await link.getAttribute('href') !== null && await link.getAttribute('href') !== target) throw new Error('Unexpected support address');
  let request;
  const respond = (route) => {
    request = route.request();
    return route.fulfill({ contentType: 'text/html', body: '<p>Private support</p>' });
  };
  await p.context.route(supportOrigin + '/**', respond);
  const [page] = await Promise.all([p.context.waitForEvent('page'), link.click()]);
  try {
    await page.waitForLoadState();
    say(request.url() === target.split('#')[0] && request.method() === 'GET' && !request.headers().referer &&
      page.url() === target && await page.evaluate(() => !window.opener && !document.referrer),
      'contact opens separately without referrer, player details or access to the game');
  } finally {
    await page.close();
    await p.context.unroute(supportOrigin + '/**', respond);
  }
}

const T = {
  async erase() {
    for (const lang of ['zh', 'en']) {
      const p = await person('阿庄', AT, [], { lang, consent: false, view: { width: 568, height: 320 } });
      const { page } = p;
      try {
        await press(p, lang === 'zh' ? '设置' : 'Settings');
        await checkContact(p, page.locator('.settings .contact-developer'), lang === 'zh' ? '/' : '/en/');
        await page.locator('.settings .privacy summary').click();
        const box = page.locator('.erase-game');
        const start = () => box.locator('.prepare').click();
        const confirm = () => box.locator('.main').click();
        const old = await page.evaluate(() => {
          for (const store of [localStorage, sessionStorage]) {
            store.setItem('unrelated.app', 'preserve');
            store.setItem('guandan.probe', 'old');
          }
          localStorage.setItem('guandan.room', JSON.stringify({ expired: true }));
          localStorage.setItem('guandan.blocked', JSON.stringify({ at: Date.now(), ids: ['test'] }));
          return localStorage.getItem('guandan.key');
        });
        await start();
        await pause(350);
        await box.locator('.main').scrollIntoViewIfNeeded();
        await shot(p, 'erase-' + lang);
        await box.locator('.quiet').click();
        say(old && await page.evaluate((k) => localStorage.getItem('guandan.key') === k && !!localStorage.getItem('guandan.room') && !!localStorage.getItem('guandan.blocked'), old), 'cancelling the reset preserves game data');
        await start();
        await page.evaluate(() => {
          window.guandanApp = { erase: () => new Promise((resolve, reject) => { window.finishErase = resolve; window.failErase = reject; }) };
        });
        await confirm();
        await page.waitForFunction(() => window.failErase);
        await page.evaluate(() => window.failErase(new Error('test')));
        await box.locator('[role=alert]').waitFor();
        await start();
        await page.evaluate(() => { delete window.finishErase; });
        await confirm();
        await page.waitForFunction(() => window.finishErase);
        say(await page.evaluate(() => !localStorage.getItem('guandan.room') && !localStorage.getItem('guandan.blocked') && !localStorage.getItem('guandan.key')), 'waits for the native copy before restarting');
        await Promise.all([page.waitForEvent('load'), page.evaluate(() => window.finishErase())]);
        await ready(page);
        say(await page.evaluate((old) => [localStorage, sessionStorage].every((s) => s.getItem('unrelated.app') === 'preserve' && !s.getItem('guandan.probe')) &&
          !localStorage.getItem('guandan.room') && !localStorage.getItem('guandan.blocked') && localStorage.getItem('guandan.key') && localStorage.getItem('guandan.key') !== old, old),
          'starts with a fresh ID, leaving unrelated storage intact');
      } finally { await p.context.close(); }
    }
  },
  async safety() {
    const r = await room({ direct: false, view: { width: 568, height: 320 }, flat: !process.env.SAFETY_CLASSIC });
    const host = r.host;
    const guest = await r.join('小丁');
    const button = '.safety .switch';
    const close = (p) => press(p, '关闭', '.safety button');
    const menu = async (p, label = '菜单') => {
      await press(p, label);
      await press(p, '屏蔽玩家', '.settings button');
      await p.page.waitForSelector('.safety');
    };
    const blocked = () => host.page.locator(button).getAttribute('aria-checked');
    const write = async (text) => {
      await guest.page.locator('.writer input').fill(text);
      await guest.page.keyboard.press('Enter');
    };
    try {
      await menu(host, '设置');
      await press(host, '小丁', button);
      await pause(450);
      await shot(host, 'blocked');
      say(await blocked() === 'true', 'the host can block a guest in the lobby');
      await close(host);
      await r.begin();
      // there is such a button at the seats too, whose panel goes when the match begins
      await guest.page.waitForSelector('.hand .card');
      await press(guest, '', '.talk-button');
      await press(guest, '输入文字');
      await write('去 死 吧');
      await sees(guest, '请修改内容后再发送', 3000);
      await pause(400);
      await shot(guest, 'filtered');
      await write('看得到吗');
      await sees(guest, '看得到吗');
      await press(host, '', '.talk-button');
      await press(host, '聊天记录');
      await sees(host, '暂无消息');
      await pause(400);
      await shot(host, 'quiet');
      say(await host.page.locator('.silence button', { hasText: '小丁' }).getAttribute('aria-pressed') === 'true', 'it is the same list beside the recent messages');
      await host.page.keyboard.press('Escape');
      await guest.page.reload();
      await until(async () => (await scene(guest))?.look, 'the guest reconnects');
      await host.page.reload();
      await until(async () => (await scene(guest))?.look && await host.page.locator('.talk-button').count(), 'the host resumes');
      await menu(host);
      say(await blocked() === 'true', 'blocking follows the guest after both pages reload');
      await press(host, '把小丁移出房间', '.safety .go');
      await sees(guest, '暂时不能再次加入', 15000);
      await press(guest, '返回首页');
      say(!new URL(guest.page.url()).hash, 'who is refused is not led back to the same link');
      const back = async () => {
        await guest.page.goto('about:blank');
        await guest.page.goto(r.link);
        await ready(guest.page);
        await press(guest, '进房间');
      };
      await back();
      await sees(guest, '暂时不能再次加入', 15000);
      say(!await scene(guest), 'a refused guest cannot retrieve another scene');
      await press(guest, '返回首页');
      say(!new URL(guest.page.url()).hash, 'who is refused is not led back to the same link');
      await press(host, '已移出 1 人', '.safety .go');
      await press(host, '允许加入', '.sheet.replace button');
      await press(host, '关闭', '.sheet.replace button');
      await back();
      await until(async () => (await scene(guest))?.look, 'the host allowed re-entry');
      await menu(host);
      say(await blocked() === 'true', 'letting someone sit down does not turn their messages back on');
      await press(host, '小丁', button);
      await close(host);
      await writes(r, guest);
    } finally { await r.close(); }
  },
  async relayChoice() {
    // Neither party should even construct an RTCPeerConnection or gather candidate IPs on a relay-only path.
    const relayOnly = (p) => p.page.evaluate(() => !window.calls.length);
    for (const hostChooses of [true, false]) {
      const r = await room({ consent: hostChooses ? 'relay' : true });
      try {
        const b = await r.join('小丁', { consent: hostChooses ? true : 'relay' });
        await r.begin();
        await agrees(r, b);
        await writes(r, b);
        say(await relayOnly(b) && await relayOnly(r.host), 'either player can prevent gathering candidate IPs');
        say(!await b.page.locator('.mic:not(.quiet) button').count(), 'no guest microphone on a relay-only path');
        const choice = hostChooses ? r.host : b;
        const before = hostChooses ? await b.page.evaluate(() => window.hellos) : 0;
        await choice.page.reload();
        await choice.page.waitForSelector('.hand');
        // A cached hand is visible before the new guest handshake. Wait for the live route.
        await until(() => b.page.evaluate((n) => window.hellos > n && !document.querySelector('.line'), before), 'a new handshake');
        await agrees(r, b);
        await writes(r, b, '回来啦');
        say(await relayOnly(b) && await relayOnly(r.host), 'reload keeps the relay-only choice');
      } finally { await r.close(); }
    }
    const r = await room();
    try {
      const b = await r.join('小丁', { consent: 'relay' });
      const c = await r.join('老魏');
      await until(() => open(c), 'the consenting guest connects directly');
      await r.begin();
      await writes(r, b);
      say(await relayOnly(b) && await open(c), 'a second direct guest never upgrades the private seat');
    } finally { await r.close(); }
  },
  /** The host is asked again after loading anew, says no, and invites later: the friends still have the old link. */
  async samelink() {
    for (const playing of [true, false]) {
      const r = await room();
      const h = r.host;
      try {
        const b = await r.join('小丁');
        if (playing) {
          await r.begin();
          await agrees(r, b);
        }
        const seat = (await scene(b)).me;
        await h.context.addInitScript(() => location.protocol === 'about:' || sessionStorage.getItem('asked') || (sessionStorage.setItem('asked', '1'), localStorage.removeItem('guandan.online')));
        const before = await b.page.evaluate(() => window.hellos);
        // the answer is given by hand from here on
        await h.context.addInitScript(() => { const { click } = HTMLElement.prototype; HTMLElement.prototype.click = function () { if (!this.matches('.accept-online')) click.call(this); }; });
        await h.page.reload();
        await press(h, '暂不连接');
        await until(async () => !(await h.page.$('.online-notice')), 'the question is gone');
        if (playing) await press(h, '菜单');
        await press(h, '邀请好友');
        await press(h, '允许直连');
        await h.page.waitForSelector('.invitation .code:not(.off)');
        await h.page.evaluate(() => (navigator.clipboard.writeText = async (t) => void (window.copied = t)));
        await press(h, '复制链接');
        say(await until(() => h.page.evaluate(() => window.copied), 'the link') === r.link, 'whoever says no first and invites later has the same room');
        await until(() => b.page.evaluate((n) => window.hellos > n && !document.querySelector('.line'), before), 'the friend is back without a new link', 30_000);
        say((await scene(b)).me === seat, 'on the same chair');
        if (playing) await agrees(r, b);
      } finally { await r.close(); }
    }
  },
  async privacy() {
    // The browser quit without closing a borrowed room. Its removal list should expire with the loan.
    const expired = await person('小丁', AT, [], { consent: false, init: () => {
      if (location.protocol === 'about:' || localStorage.getItem('guandan.out')) return;
      localStorage.setItem('guandan.borrowed', JSON.stringify({ at: Date.now(), room: { x: 'borrowed' } }));
      localStorage.setItem('guandan.out', JSON.stringify(['own', 'borrowed'].map((room) => ({ room, out: [{ key: room, name: '阿庄', face: 1 }] }))));
    } });
    try {
      say(await expired.page.evaluate(() => {
        const loan = JSON.parse(localStorage.getItem('guandan.borrowed'));
        localStorage.setItem('guandan.borrowed', JSON.stringify({ ...loan, at: Date.now() - 30 * 60_000 }));
        return loan?.room.x === 'borrowed' && JSON.parse(localStorage.getItem('guandan.out')).length === 2;
      }), 'a current loan keeps both removal lists');
      await expired.page.reload();
      await ready(expired.page);
      say(await expired.page.evaluate(() => !localStorage.getItem('guandan.borrowed') &&
        JSON.parse(localStorage.getItem('guandan.out')).map((x) => x.room).join() === 'own'),
        'expiry clears the borrowed removal list and preserves the host’s own list');
    } finally { await expired.context.close(); }
    const brokers = [await new Broker().start()];
    const quiet = async (p) => !brokers[0].clients.size && await p.page.evaluate(() => !window.relayed.frames && !window.calls.length);
    const native = await person('本地', AT, brokers, { consent: false, init: () => {
      window.guandanLan = { open: async () => ({ links: ['http://192.168.1.20:8000/'] }), send() {}, close() {}, drop() {} };
    } });
    try {
      await press(native, '好友对战');
      await native.page.waitForSelector('.invitation .address');
      await native.page.locator('.invitation .ways-in button').nth(1).click();
      await native.page.locator('.open-web').click();
      await press(native, '暂不连接');
      say(await quiet(native), 'the local room stays local when its optional web link is declined');
      await native.page.locator('.open-web').click();
      await press(native, '允许直连');
      await native.page.waitForSelector('.invitation .code:not(.off)');
      say(brokers[0].clients.size === 1, 'an accepted web link works alongside the local room');
      const copied = async () => {
        await native.page.waitForSelector('.invitation .code:not(.off)');
        await native.page.evaluate(() => { window.copied = ''; navigator.clipboard.writeText = async (t) => void (window.copied = t); });
        await press(native, '复制', '.copy');
        return until(() => native.page.evaluate(() => window.copied), 'the online invitation');
      };
      const first = await copied();
      await press(native, '关闭房间');
      await until(() => !brokers[0].clients.size, 'closing a combined room disconnects the host');
      await press(native, '邀请好友', '.offer button');
      await native.page.locator('.invitation .ways-in button').nth(1).click();
      await native.page.locator('.open-web').click();
      say(first.includes('#r=') && (await copied()) === first, 'reopening a combined room reuses its online link');
      await press(native, '换新链接', '.renew');
      await press(native, '换新链接', '.sheet button');
      await until(async () => (await copied()) !== first, 'New link replaces the combined room’s online invitation');
      await press(native, '关闭房间');
      await until(() => !brokers[0].clients.size, 'the new invitation disconnects too');
    } finally { await native.context.close(); }
    const host = await person('阿庄', AT, brokers, { consent: false, view: { width: 568, height: 320 } });
    try {
      await press(host, '设置');
      // the policy is a file of its own, asked for when it is opened, and it can be asked for again
      const asked = [];
      host.page.on('request', (q) => /PRIVACY/.test(q.url()) && asked.push(q.url()));
      await host.page.route(/PRIVACY/, (r) => r.abort());
      await host.page.locator('.settings .privacy summary').click();
      await sees(host, '下载没有完成', 5000);
      await host.page.unroute(/PRIVACY/);
      await host.page.locator('.settings .privacy button', { hasText: '重试' }).click();
      await host.page.waitForSelector('.settings .privacy h3');
      say(asked.length === 2 && asked.every((u) => !u.includes('PRIVACY.en')), 'the policy comes when it is opened, in one language');
      await until(() => host.page.locator('.settings .privacy p').first().evaluate((p) => {
        const b = p.closest('.body').getBoundingClientRect();
        const r = p.getBoundingClientRect();
        return r.top >= Math.max(b.top, p.closest('.body').querySelector('.parts').getBoundingClientRect().bottom) && r.bottom <= b.bottom;
      }), 'the first paragraph comes into view');
      await shot(host, 'privacy');
      await host.page.keyboard.press('Escape');
      await press(host, '好友对战');
      await host.page.waitForSelector('.accept-online');
      await pause(500);
      await shot(host, 'notice');
      await press(host, '暂不连接');
      say(await quiet(host), 'policy and a declined invitation leave the host offline');
      await press(host, '好友对战');
      await press(host, '允许直连');
      await host.page.waitForSelector('.invitation .code:not(.off)');
      say(brokers[0].clients.size === 1, 'the host connects after agreeing');
      await press(host, '关闭房间');
      await until(() => !brokers[0].clients.size, 'close disconnects the host');
      // one question on one device: the answer is kept, and can be changed
      await press(host, '邀请好友');
      await host.page.waitForSelector('.invitation .code:not(.off)');
      say(!await host.page.locator('.online-notice').count(), 'who has agreed is not asked again');
      await press(host, '关闭房间');
      await until(() => !brokers[0].clients.size, 'closed once more');
      const settle = async (way) => {
        await press(host, '设置');
        const row = host.page.getByRole('radiogroup', { name: '连接方式' });
        await row.scrollIntoViewIfNeeded();
        await row.getByRole('radio', { name: way }).click();
        return row;
      };
      const row = await settle('只用中转');
      await sees(host, '不能语音，可能慢一些');
      await pause(300);
      await shot(host, 'connection');
      say((await host.page.evaluate(() => JSON.parse(localStorage.getItem('guandan.online')))).way === 'relay', 'the connection is changed in the settings');
      await row.getByRole('radio', { name: '先询问' }).click();
      await row.getByRole('radio', { name: '直接连接' }).click();
      await host.page.waitForSelector('.online-notice');
      await press(host, '暂不连接');
      say(!await host.page.evaluate(() => localStorage.getItem('guandan.online')) && !brokers[0].clients.size, 'who wants to be asked is asked before anything goes online');
      await host.page.keyboard.press('Escape');
      await host.page.reload();
      await ready(host.page);
      say(await quiet(host) && !await host.page.locator('.invitation').count(), 'a closed room stays closed across reloads');
      const guest = await person('小丁', AT + '#r=AAAAAAAAAAAAAAAAAAAAAA', brokers, { consent: false, lang: 'en', view: { width: 568, height: 320 },
        init: () => {
          localStorage.setItem('guandan.online', JSON.stringify({ services: 3, way: 'direct' }));
          sessionStorage.setItem('guandan.tab', 'online-v1/' + location.hash.slice(3));
        } });
      try {
        await pause(500);
        say(await quiet(guest), 'old public relay consent and a link preview cannot authorize the new service');
        await guest.page.locator('.guest .button.main').click();
        await guest.page.waitForSelector('.accept-online');
        await pause(500);
        await shot(guest, 'notice-en');
        await guest.page.locator('.online-notice .privacy summary').click();
        await guest.page.keyboard.press('Escape');
        await guest.page.locator('.guest .button.quiet').click();
        say(await quiet(guest) && !new URL(guest.page.url()).hash, 'a guest can read, decline and play alone without contacting a relay or peer');
      } finally { await guest.context.close(); }
    } finally {
      await host.context.close();
      await brokers[0].close();
    }
  },
  async direct() {
    const r = await room();
    say(/#r=[\w-]{22}$/.test(r.link), 'one short link');
    await shot(r.host, 'room-host');
    const b = await r.join('小丁', { look: 's9h11b9g1' });
    say(true, `in by the link in ${b.took} ms`);
    // an egg that somebody put together is seen on the other page, part for part
    const worn = () => r.host.page.evaluate(() => [...document.querySelectorAll('.sitter .egg')].map((e) => [...e.querySelectorAll('img')].filter((x) => x.complete && x.naturalWidth).map((x) => /(\w+)-[\w-]{8}\.webp/.exec(x.src)?.[1] ?? 'inline').join()));
    await until(async () => (await worn()).some((x) => (COMPOSE ? x.split(',').length === 4 : x === '1')) && !(await worn()).includes(''), 'the guest in the look they made');
    say(true, COMPOSE ? 'a guest sits there in a look of their own' : 'a guest with a look of a later version sits there as one of the eight');
    await shot(b, 'room-guest');
    await r.join('老魏');
    await until(async () => (await open(b)) && (await open(r.people[2])), 'direct connections');
    say(true, 'both guests are connected directly');
    await r.begin();
    await agrees(r, b);
    await writes(r, b);
    await pause(3000);
    const before = r.brokers.map((x) => x.log.length).reduce((m, n) => m + n);
    await play(r.people);
    const after = r.brokers.map((x) => x.log.length).reduce((m, n) => m + n);
    say(after - before < 5, `a round to its end, ${after - before} messages over the brokers meanwhile`);
    say((await order(r.host)) && (await order(b)), 'everybody sees the result');
    return r;
  },
  async relay() {
    const r = await room({ direct: false });
    const b = await r.join('小丁');
    await r.begin();
    await writes(r, b);
    await play(r.people);
    say(!(await open(b)) && (await over(b)), 'a round over the brokers alone');
    const n = r.brokers.map((x) => x.log.length);
    const bytes = r.brokers.flatMap((x) => x.log).reduce((s, [, x]) => s + x.length, 0);
    say(true, `${n.join(' + ')} messages, ${Math.round(bytes / 1024)} KB for a round with one guest`);
    return r;
  },
  async reload() {
    for (const direct of [true, false]) {
      const r = await room({ direct });
      const b = await r.join('小丁');
      await r.begin();
      await play(r.people, async () => (await kept(r))?.game && looks(await kept(r))[0].log.length > 6);
      const seat = (await scene(b)).me;
      // the guest has put the lowest card in front
      const made = () => b.page.evaluate(() => JSON.parse(localStorage.getItem('guandan.hand')));
      const [from, to] = await b.page.evaluate(() => [...document.querySelectorAll('.hand .card')].map((c) => c.getBoundingClientRect()).sort((p, q) => p.left - q.left).filter((_, i, all) => !i || i === all.length - 1).reverse().map((c) => [c.left + 8, c.bottom - 12]));
      await b.page.mouse.move(...from);
      await b.page.mouse.down();
      await pause(400);
      await b.page.mouse.move(to[0] - 20, to[1], { steps: 6 });
      await b.page.mouse.up();
      await until(async () => (await made()).fixed, 'a card moved by hand');
      const was = (await made()).fixed;
      await b.page.reload();
      await until(() => scene(b), 'back after loading anew');
      await agrees(r, b);
      const is = await made();
      const line = (cols) => cols.flatMap((c) => c.ids).filter((id) => is.ids.includes(id)).join();
      say(is.fixed && is.ids.length > 1 && line(is.fixed) === line(was), 'and finds the cards in the order that was made by hand');
      say((await scene(b)).me === seat, `${direct ? 'direct' : 'relay'}: a guest loads anew and is back at once, same seat and hand`);
      await b.page.evaluate(() => (window.scenes.length = 0));
      await r.host.page.reload();
      const began = Date.now();
      await r.host.page.waitForSelector('.table');
      await until(async () => (await scene(r.host))?.seats?.[seat]?.here || (await r.host.page.evaluate(() => !document.querySelector('.about .away'))), 'the guest is here');
      await until(() => scene(b), 'news from the table');
      say((await scene(b)).me === seat, `the host loads anew: the same table under the same link after ${Date.now() - began} ms`);
      await until(() => b.page.evaluate(() => !document.querySelector('.line')), 'no notice any more');
      await play(r.people);
      say((await over(b)) && (await over(r.host)), 'and the round comes to its end');
      await secrets(r);
      await r.close();
    }
  },
  async brokers() {
    const r = await room({ direct: false });
    const b = await r.join('小丁');
    await r.begin();
    let n = 0;
    const killing = (async () => {
      for (const x of r.brokers.slice(0, 1)) {
        await pause(2500);
        x.die();
        n++;
      }
    })();
    await play(r.people, () => n === 1);
    await killing;
    await play(r.people);
    say(await over(b), 'one of two channels dies and the round goes on');
    for (const x of r.brokers) x.die();
    await sees(b, '连接已断开');
    await shot(b, 'lost');
    say(true, 'without any broker and any direct way the guest is told');
    for (const x of r.brokers) x.on = true;
    await until(() => b.page.evaluate(() => !document.querySelector('.line')), 'back', 90_000);
    say(true, 'when the brokers are back, so is the game');
    return r;
  },
  async dead() {
    const r = await room();
    const b = await r.join('小丁');
    await until(() => open(b), 'a direct connection');
    await pause(500);
    for (const x of r.brokers) x.die();
    await r.begin();
    await play(r.people);
    say(await over(b), 'all brokers dead: a direct connection goes on by itself');
    await secrets(r);
    await r.close();
    // nobody there
    const q = await room();
    await q.host.context.close();
    const c = await person('小丁', q.link, q.brokers);
    await press(c, '进房间');
    await sees(c, '房主暂时没有响应', 20_000);
    await shot(c, 'nobody');
    say(true, 'a guest is told that the host does not answer');
    for (const x of q.brokers) x.die();
    await c.context.setOffline(true);
    await sees(c, '网络未连接', 20_000);
    say(true, 'and that there is no network');
    await c.context.close();
    for (const x of q.brokers) await x.close();
  },
  /** A network that lets web pages through, and not the ports of the brokers: for the guest, and for the host. */
  async barred() {
    for (const how of ['refuses', 'swallows']) {
      const r = await room();
      const bar = (p, on) => r.brokers.forEach((x) => (how === 'refuses' ? x.cut(p, on) : ((x.weathers[p] ??= new Weather()).out = on)));
      bar('小丁', true);
      const b = await person('小丁', r.link, r.brokers);
      let asked = 0;
      b.page.on('request', (q) => q.method() === 'HEAD' && asked++);
      const began = Date.now();
      await press(b, '进房间');
      await sees(b, '改用手机流量', 25_000);
      say(asked === 1, `the network of the guest ${how} the brokers: after ${Date.now() - began} ms it is said what helps, and our own site was asked ${asked} times`);
      await pause(400);
      await shot(b, `barred-guest-${how}`);
      bar('小丁', false);
      const t = Date.now();
      await until(() => scene(b), 'in by itself');
      say(true, `on another network they are in by themselves after ${Date.now() - t} ms, though nobody told the page`);
      await b.context.close();
      await r.close();
    }
    const brokers = await Promise.all([0, 1].map(() => new Broker().start()));
    for (const x of brokers) x.cut('阿庄', true);
    const host = await person('阿庄', AT, brokers);
    await press(host, '好友对战');
    await sees(host, '改用手机流量', 25_000);
    await pause(400);
    await shot(host, 'barred-host');
    for (const x of brokers) x.cut('阿庄', false);
    await host.page.waitForSelector('.invitation .code:not(.off)');
    say(true, 'the host is told too, and the room opens by itself afterwards');
    await host.context.close();
    for (const x of brokers) await x.close();
  },
  /** The internet goes away in the middle, and the network between the devices stays: the match goes on as if nothing had been. */
  async indoors() {
    const loud = await browser('chromium', ...BEEP, '--autoplay-policy=user-gesture-required');
    const relays = await Promise.all([0, 1].map(() => new Relay().start()));
    const r = await room({ at: loud, more: relays });
    for (const n of ['小丁', '老魏']) await r.join(n);
    const [host, b, c] = r.people;
    await until(async () => (await open(b)) && (await open(c)), 'directly');
    const lines = async (p) => {
      await p.page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.ariaLabel === '设置' || x.ariaLabel === '菜单').click());
      await press(p, '连接状态', '.go');
      await until(() => p.page.evaluate(() => { const all = [...document.querySelectorAll('.whom.out small')]; return all.length && all.every((x) => x.textContent); }), 'the kinds are there');
      await pause(400);
      const all = await p.page.evaluate(() => [...document.querySelectorAll('.whom.out')].map((x) => `${x.querySelector('.label').textContent} ${x.querySelector('small').textContent}`));
      await shot(p, `lines-${p.name}`);
      await p.page.keyboard.press('Escape');
      return all.join(', ');
    };
    const pairs = await b.page.evaluate(async () => {
      const all = [];
      for (const x of window.calls.filter((x) => x.connectionState === 'connected')) {
        const s = await x.getStats(), t = [...s.values()].find((v) => v.type === 'transport');
        const p = s.get(t.selectedCandidatePairId);
        all.push([s.get(p.localCandidateId).candidateType, s.get(p.remoteCandidateId).candidateType].join('/'));
      }
      return all.join();
    });
    say(pairs === 'host/host', `no server in between: the chosen pair is ${pairs}`);
    const seen = [await lines(host), await lines(b)];
    say(seen[0].split(', ').sort().join() === '小丁 同一网络直连,老魏 同一网络直连' && seen[1] === '阿庄 同一网络直连', `it is said so: ${seen.join(' | ')}`);
    await r.begin();
    await press(b, '打开麦克风');
    await until(() => c.page.evaluate(() => !!document.querySelector('.ear.loud')), 'heard');
    for (const p of r.people) await p.page.evaluate(() => {
      window.worries = new Set();
      setInterval(() => document.querySelectorAll('.slow, .line, .news').forEach((x) => window.worries.add(x.textContent)), 50);
    });
    let n = 0;
    await play(r.people, () => ++n > 12);
    for (const x of r.brokers) x.die();
    for (const p of r.people) await p.context.setOffline(true);
    const began = Date.now();
    say(await b.page.evaluate(() => !navigator.onLine), 'the internet is gone');
    await play(r.people);
    // longer than any of the lines may be silent
    await until(() => Date.now() - began > 45_000, 'a while');
    for (const p of r.people) await press(p, '下一副', '.result button');
    await until(async () => (await scene(b)).look?.round === 2, 'the second round');
    let k = 0;
    await play(r.people, () => ++k > 12);
    for (const p of r.people.slice(1)) await agrees(r, p);
    // from the moment the table said it until the guest had it
    const post = async (p, what) => new Map((await p.page.evaluate(() => window.post)).filter((x) => x[0] === what && x[2] > began).map((x) => [x[1], x[2]]));
    const told = await post(host, 'told'), came = await post(c, 'came');
    const took = [...told].flatMap(([turn, at]) => (came.has(turn) ? [came.get(turn) - at] : []));
    const worries = await Promise.all(r.people.map((p) => p.page.evaluate(() => [...window.worries])));
    say(!worries.flat().some((x) => /网络|断开|连接|中转/.test(x)), `a round and the next one without it, ${Math.round((Date.now() - began) / 1000)} s, and nobody reads of any trouble: ${JSON.stringify(worries)}`);
    say(took.length > 40 && Math.max(...took) < 500, `${took.length} news of the table were at the guest after ${Math.max(...took)} ms at most`);
    say(await c.page.evaluate(() => new Promise((ok) => { let i = 0; const t = setInterval(() => { const loud = !!document.querySelector('.ear.loud'); if (loud || ++i > 80) clearInterval(t), ok(loud); }, 50); })), 'and they still hear each other');
    for (const p of r.people) await p.context.setOffline(false);
    for (const x of r.brokers) x.on = true;
    const d = await r.join('阿梅');
    say(true, `the internet is back: the next friend is in after ${d.took} ms`);
    await r.close();
    for (const x of relays) await x.close();
    await loud.close();
    // where the router keeps the devices apart
    const q = await room({ direct: false });
    const e = await q.join('小丁');
    await pause(1000);
    const apart = [await lines(q.host), await lines(e)];
    say(apart.join() === '小丁 经中转连接,阿庄 经中转连接', `without a direct way: ${apart.join(' | ')}`);
    await q.begin();
    await agrees(q, e);
    await q.close();
  },
  /** The provider outage must not send IPs or encrypted traffic to a public fallback. */
  async second() {
    const r = await room();
    const b = await r.join('小丁', { consent: 'relay' });
    try {
      await r.begin();
      for (const x of r.brokers) x.die();
      await sees(b, '连接已断开', 45_000);
      await pause(10_000);
      for (const p of r.people) {
        say(await p.page.evaluate(() => window.relayed.legacy === 0 && !window.calls.length),
          'a relay outage never starts public fallback or ICE');
      }
      for (const x of r.brokers) x.on = true;
      await until(() => b.page.evaluate(() => !document.querySelector('.line')), 'reconnected to the original service');
      await agrees(r, b);
    } finally { await r.close(); }
  },
  async strangers() {
    const r = await room({ direct: false });
    const b = await r.join('小丁');
    await r.begin();
    await play(r.people, async () => (await scene(b)).look?.log.length > 3);
    const [topic] = r.brokers[0].log.find(([t]) => t.endsWith('/h'));
    const old = [...r.brokers[0].log];
    const logs = r.brokers.map((x) => [...x.log]);
    const turn = async () => JSON.stringify(looks(await kept(r)).map((l) => [l.hand, l.log.length]));
    // the robots play on until it is the turn of a person
    await pause(3000);
    const before = await turn();
    // all that was ever said, again; the same spoilt; and noise
    for (const x of r.brokers.slice(0, 2)) {
      for (const [t, body] of old) x.publish(t, body);
      for (const [t, body] of old.slice(-80)) x.publish(t, Buffer.concat([body.subarray(0, 30), Buffer.from([body[30] ^ 1]), body.subarray(31)]));
      for (let i = 0; i < 100; i++) x.publish(topic, Buffer.from(Array.from({ length: (i * 37) % 600 }, () => Math.random() * 256)));
      x.publish(topic, Buffer.alloc(70_000, 1));
    }
    r.brokers.forEach((x, i) => (x.log = logs[i]));
    await pause(2500);
    say((await turn()) === before, 'whoever knows only the topic changes nothing: old, spoilt and senseless messages');
    say((await scene(b)).seats.filter((s) => s.kind === 'person').length === 2, 'and nobody new sits down');
    say(await b.page.evaluate(() => !document.querySelector('.line')), 'and nobody is thrown out');
    // somebody with the link who talks to the table in their own way
    const evil = await person('生人', r.link, r.brokers, { direct: false });
    await evil.page.evaluate(() => {
      const { stringify } = JSON;
      const junk = ['{', 'null', { do: 'play', move: { kind: 1, key: 0, cards: [0] }, turn: 1e99 }, { do: 'hello', v: 1, key: '../..', name: 'x', face: 0 }, { at: 'scene' }, 'x'.repeat(5000)];
      JSON.stringify = (x, ...a) => {
        if (x?.k === 't' && !String(x.d).includes('hello')) return stringify({ ...x, d: junk[Math.floor(Math.random() * junk.length)] }, ...a);
        return stringify(x, ...a);
      };
    });
    await press(evil, '进房间');
    await until(() => scene(evil), 'somebody with the link is in');
    await until(async () => (await scene(evil)).look, 'the match of somebody');
    const hand = (await scene(evil)).look.hand;
    for (let i = 0; i < 12; i++) await act(evil.page), await pause(100);
    say(same((await scene(evil)).look.hand.filter((c) => hand.includes(c)), (await scene(evil)).look.hand), 'nonsense instead of moves is not heard');
    await evil.page.close();
    await play([r.host, b]);
    say((await over(r.host)) && (await over(b)), 'nonsense from a guest does not stop the round');
    await evil.context.close();
    return r;
  },
  async leaving() {
    const r = await room();
    const b = await r.join('小丁');
    await b.page.close();
    await until(async () => (await scene(r.host)) === undefined || (await r.host.page.evaluate(() => !document.body.innerText.includes('小丁'))), 'gone', 15_000);
    say(true, 'who closes the page is gone within seconds');
    const c = await r.join('老魏');
    const more = [await r.join('大伟'), await r.join('小美')];
    const e = await person('老五', r.link, r.brokers);
    await press(e, '进房间');
    await sees(e, '座位已满', 20_000);
    await press(c, '避免回声');
    await c.page.waitForSelector('.together');
    await press(r.host, '关闭房间');
    await sees(c, '房间已关闭', 10_000);
    say(true, 'when the room closes the guests are told');
    await sees(e, '房间已关闭', 10_000);
    say(true, 'and whoever waited for a seat');
    await press(c, '知道了');
    await until(() => c.page.evaluate(() => !!document.querySelector('.home, .front') && !document.querySelector('.shade')), 'the front page after that');
    say(true, 'and get back to the front page, whatever was open');
    for (const p of [b, e, ...more]) await p.context.close();
    r.people.splice(1, 1);
    r.people.splice(2);
    return r;
  },
  /** Test a real relay process. Only the broken network is simulated. */
  async dedicated() {
    const options = { live: true, direct: false, consent: 'relay' };
    const r = await room(options);
    const cut = (p, indexes) => p.page.evaluate((down) => {
      window.relayed.cut = down;
      for (const i of down) window.relayed.sockets[i]?.close();
      if (!down.length) dispatchEvent(new Event('online'));
    }, indexes);
    try {
      const b = await r.join('小丁');
      const seat = (await scene(b)).me;
      await until(() => b.page.evaluate(() => window.relayed.sockets.filter((s) => s.readyState === 1).length === 2), 'both lines');
      await cut(b, [0]);
      await r.begin();
      await agrees(r, b);
      await writes(r, b);
      say(!await open(b), 'one line survives and the game and chat work without a direct connection');
      await cut(b, [0, 1]);
      await sees(b, '连接已断开', 45_000);
      await cut(b, []);
      await until(() => b.page.evaluate(() => !document.querySelector('.line')), 'the relay reconnects');
      await agrees(r, b);
      say((await scene(b)).me === seat, 'lost both lines and rejoined with the original seat and hand');
      await b.page.reload();
      await agrees(r, b);
      // A saved hand or a scene still in flight from the old page can precede the new handshake.
      const beforeReload = await b.page.evaluate(() => window.hellos);
      await r.host.page.reload();
      await until(() => r.host.page.evaluate(() => !!document.querySelector('.hand')), 'the host resumed');
      await until(() => b.page.evaluate((n) => window.hellos > n && !document.querySelector('.line'), beforeReload), 'the new connection was accepted');
      await agrees(r, b);
      await writes(r, b);
      say((await scene(b)).me === seat, 'both pages resume the same private room on reload');
    } finally { await r.close(); }
    const q = await room(options);
    try {
      const b = await q.join('小丁');
      await press(q.host, '关闭房间');
      await sees(b, '房间已关闭', 15_000);
      await press(q.host, '邀请好友');
      await q.host.page.waitForSelector('.invitation .code:not(.off)');
      await q.host.page.evaluate(() => (window.copied = ''));
      await press(q.host, '复制链接');
      const fresh = await until(() => q.host.page.evaluate(() => window.copied), 'the new link');
      say(q.link !== fresh, 'the new room has a new invitation');
      const old = await person('大伟', q.link, q.brokers, options);
      q.people.push(old);
      await press(old, '进房间');
      await sees(old, '房主暂时没有响应', 20_000);
      say(!await scene(old), 'the revoked link cannot get a seat');
    } finally { await q.close(); }
  },
  /** The real room service, locally with ROOM_PORT or deployed. Only when asked for. */
  async live() {
    for (const direct of [true, false]) {
      const r = await room({ direct, live: true, consent: direct ? true : 'relay' });
      const b = await r.join('小丁');
      say(true, `dedicated relay: in after ${b.took} ms`);
      const began = Date.now();
      if (direct) {
        await until(() => open(b), 'a direct connection', 20_000);
        say(true, `directly connected ${Date.now() - began} ms later`);
      }
      await r.begin();
      await play(r.people, async () => (await kept(r))?.game && looks(await kept(r))[0].log.length > 24);
      say(Date.now() - began < 90_000, `24 moves ${direct ? 'directly' : 'over the brokers'}: ${Date.now() - began} ms`);
      await r.close();
    }
  },
  /** Talking: Chromium brings a microphone that beeps. With BROWSER=webkit that one deals, and passes the voices on. */
  async voice() {
    const loud = await browser('chromium', ...BEEP, '--autoplay-policy=user-gesture-required');
    const r = await room(process.env.BROWSER === 'webkit' ? {} : { at: loud });
    const [b, c] = [await r.join('小丁', { at: loud }), await r.join('老魏', { at: loud })];
    const all = [r.host, b, c];
    await until(async () => (await open(b)) && (await open(c)), 'direct connections');
    const sending = (p) => p.page.evaluate(() => window.calls.flatMap((x) => (x.connectionState === 'connected' ? x.getSenders() : [])).filter((s) => s.track).length);
    await pause(800);
    say((await Promise.all(all.map(sending))).every((n) => n === 0) && (await Promise.all(all.map((p) => p.page.evaluate(() => document.querySelectorAll('.ear, .mic.on').length)))).every((n) => n === 0), 'nobody is heard before they tap the microphone');
    await r.begin();
    // each listener by itself: the microphone beeps about once a second, and two signs may light up in turn
    const ear = (p, who) => p.page.evaluate((who) => document.querySelector(`.ear[aria-label*="${who}"]`)?.className ?? null, who);
    await press(b, '打开麦克风');
    await Promise.all([[r.host, '小丁'], [c, '小丁']].map(([p, who]) => until(async () => /loud/.test((await ear(p, who)) ?? ''), `${p.name} hears ${who}`)));
    say(true, 'one speaks, and the host and the other guest hear it, and see who it is');
    await until(() => b.page.evaluate(() => !!document.querySelector('.mic.on.loud')), 'one sees that one is heard');
    await shot(r.host, 'voice-host');
    await shot(c, 'voice-guest');
    await press(c, '静音：小丁');
    say(/off/.test(await ear(c, '小丁')) && !/off/.test(await ear(r.host, '小丁')), 'muted for one, still heard by the other');
    // An update can reload the listener's page in the middle of a hand.
    const muted = () => c.page.evaluate(() => window.voices.find((a) => a.srcObject?.active)?.muted);
    await c.page.reload();
    await until(async () => (await ear(c, '小丁')) && (await muted()) !== undefined, 'the same speaker after rejoining');
    say(/off/.test(await ear(c, '小丁')) && (await muted()) === true, 'a muted speaker stays silent after the listener reloads');
    await press(c, '取消静音：小丁');
    say((await muted()) === false && !/off/.test(await ear(c, '小丁')), 'the listener can turn the voice back on');
    await press(c, '菜单');
    await press(c, '屏蔽玩家', '.settings button');
    await press(c, '小丁', '.safety .switch');
    await press(c, '关闭', '.safety button');
    await until(() => c.page.evaluate(() => !!document.querySelector('.ear.off:disabled')), 'blocked voice cannot be turned on separately');
    say(await muted() === true && !/off/.test(await ear(r.host, '小丁')), 'a personal block mutes the live audio track for this listener only');
    await c.page.reload();
    await until(async () => await muted() === true && await c.page.evaluate(() => !!document.querySelector('.ear.off:disabled')), 'block through a reload');
    await press(c, '菜单');
    await press(c, '屏蔽玩家', '.settings button');
    await press(c, '小丁', '.safety .switch');
    await press(c, '关闭', '.safety button');
    say(await muted() === false, 'the separate mute setting is restored on unblock');
    await press(c, '打开麦克风');
    await Promise.all([[b, '老魏'], [r.host, '老魏']].map(([p, who]) => until(async () => /loud/.test((await ear(p, who)) ?? ''), `${p.name} hears ${who}`)));
    say(true, 'two speak at once, from guest to guest as well');
    if (process.env.BROWSER !== 'webkit') {
      await press(r.host, '打开麦克风');
      await Promise.all([[b, '阿庄'], [c, '阿庄']].map(([p, who]) => until(async () => /loud/.test((await ear(p, who)) ?? ''), `${p.name} hears ${who}`)));
      say(true, 'and the host');
      await press(r.host, '关闭麦克风');
    }
    await press(b, '关闭麦克风');
    await until(async () => (await ear(c, '小丁')) === null && (await ear(r.host, '小丁')) === null, 'silence');
    // the microphone is closed at once; that the line lets go of it takes the browser a moment
    const lines = () => b.page.evaluate(async () => {
      const senders = window.calls.flatMap((x) => (x.connectionState === 'connected' ? x.getSenders() : []));
      const held = senders.map((s) => s.track?.readyState ?? null);
      const sent = (await Promise.all(senders.map((s) => s.getStats()))).flatMap((r) => [...r.values()]).filter((v) => v.type === 'outbound-rtp').reduce((n, v) => n + v.packetsSent, 0);
      return { held, sent };
    });
    const first = await lines();
    await until(async () => (await lines()).held.every((h) => h === null), 'the line lets go');
    const then = await lines();
    await pause(1500);
    const last = await lines();
    say(!first.held.includes('live') && then.sent > 0 && last.sent === then.sent, `off is off: the microphone is closed at once, nothing is sent any more, and all see it (${JSON.stringify([first, then, last])})`);
    await c.page.reload();
    await until(() => scene(c), 'back');
    await until(() => open(c), 'directly');
    await until(async () => (await ear(b, '老魏')) === null, 'their microphone is off');
    say((await sending(c)) === 0, 'after loading anew the microphone is off');
    await play(all);
    r.people.splice(1);
    await secrets(r);
    await r.close();
    for (const p of [b, c]) await p.context.close();
    await loud.close();
  },
  /**
   * Two in one room and one far away. What each page plays is counted at the place where it would become sound: voices
   * in <audio>, everything else in the nodes of Web Audio that lead to the loudspeaker.
   */
  async together() {
    const loud = await browser('chromium', ...BEEP);
    const o = { at: loud, sound: 0.8, voice: 2 };
    const r = await room(o);
    const [b, c] = [await r.join('小丁', o), await r.join('老魏', o)];
    const all = [r.host, b, c];
    await until(async () => (await open(b)) && (await open(c)), 'direct connections');
    const voices = (p) => p.page.evaluate(() => window.voices.filter((a) => !a.paused && !a.muted && a.srcObject?.getTracks().some((t) => t.readyState === 'live')).length);
    const sends = (p) => p.page.evaluate(() => window.calls.flatMap((x) => (x.connectionState === 'connected' ? x.getSenders() : [])).filter((s) => s.track?.readyState === 'live').length);
    const noise = (p) => p.page.evaluate(() => window.noise);
    const on = (p) => p.page.evaluate(() => !!document.querySelector('.mic.on'));
    const hushed = (p) => p.page.evaluate(() => !!document.querySelector('.mic.quiet'));
    const state = async () => JSON.stringify(await Promise.all(all.map(async (p) => [await voices(p), await sends(p), await on(p)])));
    const becomes = async (want, what) => {
      await until(async () => (await state()) === want, `${what}: wanted ${want}`).catch(async (e) => { throw new Error(`${e.message}, is ${await state()}`); });
      say(true, `${what} ${want}`);
    };
    // the guest says that they sit with the host: it is their own device that falls silent
    await press(b, '避免回声');
    await b.page.waitForSelector('.together');
    await press(b, '部分人坐在一起', '.answers button');
    await press(b, '阿庄', '.chip');
    await until(() => hushed(b), 'silent');
    await sees(b, '只有阿庄的设备播放声音');
    await pause(300);
    await readable(r.host, '你和小丁坐在一起');
    await shot(b, 'together-sheet');
    await b.page.locator('.together header button').click();
    await pause(300);
    await shot(r.host, 'together-host');
    await shot(b, 'together-guest');
    say(!(await hushed(r.host)) && !(await hushed(c)), 'one of them is silent and says so, the others are as before');
    await press(r.host, '打开麦克风');
    // as [voices that play, tracks that are sent, microphone], for the host, the one beside them, and the one far away
    await becomes('[[0,1,true],[0,0,false],[1,0,false]]', 'the host speaks: only the one far away hears it');
    await press(c, '打开麦克风');
    await becomes('[[1,1,true],[0,0,false],[1,1,true]]', 'the far one answers: heard once in the room');
    await until(() => c.page.evaluate(() => ['阿庄', '小丁'].every((n) => [...document.querySelectorAll('.chats')].some((e) => e.textContent.includes(n)))), 'both are seen to speak');
    say(true, 'from afar the whole room is seen to speak');
    await press(b, '改用本机播放');
    // what the host sends now is only the voice from afar, passed on to the device beside it
    await becomes('[[0,1,false],[1,0,false],[0,1,true]]', 'the other device takes over: the microphone of the first is closed');
    await press(b, '打开麦克风');
    await becomes('[[0,2,false],[1,1,true],[1,1,true]]', 'and opens its own');
    await r.begin();
    for (const p of all) await p.page.evaluate(() => (window.noise = []));
    await play(all);
    say(!(await Promise.all(all.map((p) => p.page.evaluate(() => !!document.querySelector('.news'))))).some(Boolean), 'who sits together is said once, and not again with every move');
    const heard = await Promise.all(all.map(noise));
    // the sounds that one person needs, as they were cut out of the recordings; “turn” is computed, in two takes of different length
    const cuts = JSON.parse(readFileSync(new URL('../../src/assets/sounds.json', import.meta.url))).sounds;
    const own = new Set(['tap', 'pick', 'sort', 'tick', 'hop'].flatMap((n) => cuts[n] ?? []).map(([, l]) => Math.round(l * 1000)));
    const shared = heard.map((n) => n.filter(([how, ms]) => how === 'cut' && !own.has(ms)).length);
    const made = heard.map((n) => new Set(n.filter(([how]) => how === 'made').map(([, ms]) => ms)).size);
    say(shared[0] === 0 && made[0] <= 2 && made[1] > 2 && shared[1] > 20 && shared[2] > 20, `a whole round: the silent device plays nothing of what all hear; recordings ${shared}, kinds of computed sounds ${made}`);
    await b.page.close();
    await until(async () => !(await hushed(r.host)), 'the host is heard again', 30000);
    say((await voices(r.host)) === 1, 'the device that was heard is gone: the other one in the room takes over, with the voice from afar');
    r.people.splice(1);
    await secrets(r);
    await r.close();
    for (const p of [b, c]) await p.context.close();
    await loud.close();
  },
  /** Everybody in one room, said once, by a guest or on the device of the host alone: one device is heard, and the others say why they are not. */
  async oneroom() {
    const view = { width: +(process.env.WIDTH ?? 844), height: +(process.env.HEIGHT ?? 390) };
    const file = (n, what) => `oneroom-${n}-${view.width}-${what}`;
    for (const n of (process.env.PEOPLE ?? '4,6').split(',').map(Number)) {
      const r = await room({ view, flat: !process.env.REAL, ...(n === 6 && { init: SIX }) });
      const quiet = (p) => p.page.evaluate(() => !!document.querySelector('.mic.quiet') && !!document.querySelector('.mic [aria-label^="本机已静音"]'));
      const mute = async () => (await Promise.all(r.people.map(quiet))).map(Number).join('');
      const becomes = (want, what) => until(async () => (await mute()) === want, `${n}: ${what} (${want})`).then(() => say(true, `${n}: ${what}`), async (e) => { throw new Error(`${e.message}, is ${await mute()}`); });
      say(!(await r.host.page.evaluate(() => document.body.innerText.includes('避免回声'))), `${n}: alone at the table there is nothing to ask`);
      const b = await r.join('小丁');
      for (const name of ['阿梅', '大刘', '小周', '老魏'].slice(0, n - 2)) await r.join(name);
      const ones = '1'.repeat(n - 1);
      // one tap of a guest, for everybody
      await press(b, '避免回声');
      await pause(500);
      await shot(b, file(n, 'apart'));
      await press(b, '所有人都坐在一起', '.answers button');
      await becomes(`0${ones}`, 'one tap of a guest, and only the device of the host is heard');
      await sees(b, '现在只有阿庄的设备播放声音，其他设备已静音。你们坐在一起，不需要打开麦克风。');
      await pause(300);
      await shot(b, file(n, 'all'));
      // another device, by name
      await press(b, '阿梅', '.chip');
      await becomes(`11${'0'}${'1'.repeat(n - 3)}`, 'and any other device, by the name of whose it is');
      await b.page.locator('.together header button').click();
      await pause(300);
      await shot(b, file(n, 'guest'));
      // the sign on a device that is silent
      await press(b, '改用本机播放');
      await becomes(`10${'1'.repeat(n - 2)}`, 'one tap on the sign, and this one is heard instead');
      await r.begin();
      // the rest on the device of the host, during the match
      await press(r.host, '菜单');
      await pause(400);
      await shot(r.host, file(n, 'menu'));
      await press(r.host, '避免回声', '.go');
      await press(r.host, '部分人坐在一起', '.answers button');
      await press(r.host, '阿梅', '.chip');
      await becomes(`100${'1'.repeat(n - 3)}`, 'the host takes one out: they are somewhere else, and heard there');
      await press(r.host, '大刘', '.chip');
      await becomes(`1000${'1'.repeat(n - 4)}`, 'and another one');
      await r.host.page.evaluate(() => document.querySelector('.together .body > .button').scrollIntoView());
      await press(r.host, '添加另一处', '.together .button');
      const second = async (name) => {
        await r.host.page.evaluate((name) => [...document.querySelectorAll('.together section')].at(-1).querySelectorAll('.chips[role=group] .chip').forEach((x) => x.textContent.includes(name) && x.click()), name);
        await pause(300);
      };
      await second('阿梅');
      await second('大刘');
      await becomes(`1001${'1'.repeat(n - 4)}`, 'these two share another room, and one of them is heard');
      await shot(r.host, file(n, 'some'));
      await r.host.page.evaluate(() => document.querySelector('.together .body').scrollTo(0, 9999));
      await pause(200);
      await shot(r.host, file(n, 'some-below'));
      const wide = await r.host.page.evaluate(() => [...document.querySelectorAll('.together, .together .body, .answers, .chips')].every((e) => e.scrollWidth <= e.clientWidth + 1) && [...document.querySelectorAll('.chip, .answers button')].every((e) => e.getBoundingClientRect().height >= 43));
      say(wide, `${n}: nothing is wider than the sheet, and everything is as high as a finger`);
      await r.host.page.evaluate(() => document.querySelector('.together .body').scrollTo(0, 0));
      await press(r.host, '没有人坐在一起', '.answers button');
      await becomes('0'.repeat(n), 'each somewhere else: every device is heard');
      await sees(r.host, '每台设备都播放声音。要说话');
      await secrets(r);
      await r.close();
    }
  },
  /** The counter and looking back, each on its own: chosen in the room, read by everybody, and changed from one round to the next. */
  async lookup() {
    const view = { width: +(process.env.WIDTH ?? 844), height: +(process.env.HEIGHT ?? 390) };
    const file = (n, what) => `lookup-${n}-${view.width}-${what}`;
    const has = (p, label) => p.page.evaluate((label) => !!document.querySelector(`.tools [aria-label="${label}"]`), label);
    const tools = async (p) => [await has(p, '记牌器'), await has(p, '回看出牌') || await has(p, '看出过的牌')].map(Number).join('');
    const pick = (p, row, text) => p.page.evaluate(([row, text]) => {
      const b = [...document.querySelectorAll(`.choice[aria-label="${row}"] button`)].find((x) => x.textContent.trim() === text);
      b.scrollIntoView({ block: 'center' });
      b.click();
    }, [row, text]);
    const shut = (p) => p.page.locator('.sheet.settings > header button').last().click();
    for (const n of (process.env.PEOPLE ?? '4,6').split(',').map(Number)) {
      const r = await room({ view, flat: !process.env.REAL, ...(n === 6 && { init: SIX }) });
      const b = await r.join('小丁');
      // an older page sits at the same table, where there is one
      const old = n === 4 && OLD.length ? await r.join('老魏', { page: `${AT}old/0/` }) : await r.join('老魏');
      for (const name of ['阿梅', '大刘', '小周'].slice(0, n - 3)) await r.join(name);
      await pause(600);
      await shot(r.host, file(n, 'room-host'));
      await press(r.host, '房间设置', '.gist');
      await pause(500);
      await shot(r.host, file(n, 'settings'));
      await pick(r.host, '回看出牌', '只看上一轮');
      await pause(200);
      await shot(r.host, file(n, 'chosen'));
      await shut(r.host);
      await until(() => b.page.evaluate(() => document.querySelector('.gist').textContent.includes('只能回看上一轮')), 'the guest reads it');
      say(!(await b.page.evaluate(() => document.querySelector('.gist').textContent.includes('没有记牌器'))), `${n}: chosen in the room, and every guest reads it`);
      await shot(b, file(n, 'room-guest'));
      await r.begin();
      await until(async () => (await scene(b)).look, 'dealt');
      const told = async (p) => { const { look, settings } = await scene(p); return JSON.stringify([look.round, settings.recall, 'out' in look, look.leads.length]); };
      const wrong = [];
      let round = 1;
      let want = { recall: 'last', counter: true };
      const watch = async () => {
        for (const p of [b, old]) {
          const { look } = await scene(p);
          if (look && !look.result && look.round === round && (('out' in look) !== want.counter || look.leads.length > { all: 1e3, last: 2, none: 1 }[want.recall])) wrong.push(await told(p));
        }
        return wrong.length > 0;
      };
      let seen = 0;
      await play(r.people, async () => (await watch()) || ++seen > 40);
      say(!wrong.length && (await tools(b)) === '11' && (await tools(old)) === '11', `${n}: the counter is there though only the last trick may be looked at ${wrong}`);
      await shot(b, file(n, 'counter'));
      // during the round the host wants it the other way round
      await press(r.host, '菜单');
      await press(r.host, '房间设置', '.sides-of button');
      await pick(r.host, '记牌器', '不允许');
      await pick(r.host, '回看出牌', '所有轮');
      await pause(300);
      await shot(r.host, file(n, 'match'));
      await shut(r.host);
      await sees(b, '下一副生效：没有记牌器，能回看每一轮');
      await pause(500);
      say(await b.page.evaluate(() => {
        const e = document.querySelector('.comings'), r = e.getBoundingClientRect();
        e.style.pointerEvents = 'auto';
        const all = e.scrollWidth <= e.clientWidth + 1 && [0.03, 0.5, 0.97].every((x) => document.elementFromPoint(r.left + r.width * x, r.top + r.height / 2) === e);
        e.style.pointerEvents = '';
        return all && getComputedStyle(e).opacity === '1';
      }), `${n}: nothing lies over what they are told`);
      await shot(b, file(n, 'told'));
      say((await tools(b)) === '11' && !(await watch()), `${n}: everybody is told, and this round goes on as it began`);
      await press(b, '菜单');
      await press(b, '房间设置', '.sides-of button');
      await pause(300);
      say(await b.page.evaluate(() => ((all) => all.length === 2 && all.every((x) => x.textContent.includes('下一副生效') && !x.querySelector('button')))([...document.querySelectorAll('.fact')].filter((x) => /^(记牌器|回看出牌)/.test(x.textContent)))), `${n}: a guest reads in the menu what holds, and changes nothing`);
      await shot(b, file(n, 'match-guest'));
      await shut(b);
      await play(r.people, watch);
      for (const p of r.people) await press(p, '下一副', '.result button');
      await until(async () => (await scene(b)).look?.round === 2, 'the second round');
      [round, want, seen] = [2, { recall: 'all', counter: false }, 0];
      await play(r.people, async () => (await watch()) || (await scene(b)).look.leads.length > 2);
      say(!wrong.length && (await tools(b)) === '01' && (await tools(old)) === '01' && (await scene(b)).look.leads.length > 2, `${n}: in the next round there is no counter, and every trick may be looked at ${wrong}`);
      await shot(b, file(n, 'no-counter'));
      await secrets(r);
      await r.close();
    }
  },
  /** What happens to a microphone and to voices on real devices, played by the page: a call, headphones, a lock screen. */
  async mishaps() {
    const loud = await browser('chromium', ...BEEP, '--autoplay-policy=user-gesture-required');
    const r = await room({ at: loud });
    const [b, c] = [await r.join('小丁', { at: loud }), await r.join('老魏', { at: loud })];
    await until(async () => (await open(b)) && (await open(c)), 'direct connections');
    await b.page.evaluate(() => {
      const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      window.mic = { how: 'real', all: [] };
      navigator.mediaDevices.getUserMedia = async (o) => {
        if (window.mic.how === 'refused') throw new DOMException('', 'NotAllowedError');
        const s = window.mic.how === 'still' ? new AudioContext().createMediaStreamDestination().stream : await real(o);
        window.mic.all.push(s.getAudioTracks()[0]);
        return s;
      };
      window.turns = (what, value, event) => {
        const t = window.mic.all.at(-1);
        Object.defineProperty(t, what, { value, configurable: true });
        t.dispatchEvent(new Event(event));
      };
    });
    const ear = (p, who = '小丁') => p.page.evaluate((who) => document.querySelector(`.ear[aria-label*="${who}"]`)?.className ?? null, who);
    const heard = (p) => until(async () => /loud/.test((await ear(p)) ?? ''), `${p.name} hears 小丁`);
    const mic = (p) => p.page.evaluate(() => document.querySelector('.mic').className);
    await r.begin();
    await b.page.evaluate(() => (window.mic.how = 'refused'));
    await press(b, '打开麦克风');
    await sees(b, '没有麦克风权限');
    await pause(300);
    await readable(b, '没有麦克风权限');
    say(/off/.test(await mic(b)), 'not allowed: it says so, and the microphone stays off');
    await b.page.evaluate(() => (window.mic.how = 'real'));
    await press(b, '打开麦克风');
    await Promise.all([r.host, c].map(heard));
    await b.page.evaluate(() => window.turns('muted', true, 'mute'));
    await sees(b, '麦克风正被电话或其他应用占用');
    say(/lost/.test(await mic(b)), 'a call has the microphone: it says so and looks like it');
    await b.page.evaluate(() => window.turns('muted', false, 'unmute'));
    await until(async () => /on/.test(await mic(b)) && !/lost/.test(await mic(b)), 'after the call');
    say(true, 'after the call it goes on by itself');
    await b.page.evaluate(() => window.turns('readyState', 'ended', 'ended'));
    await until(() => b.page.evaluate(() => window.mic.all.length === 2), 'the next microphone');
    await pause(700);
    await Promise.all([r.host, c].map(heard));
    say(/on/.test(await mic(b)), 'headphones pulled out: the microphone that is there now takes over, and is heard');
    await b.page.evaluate(() => { window.mic.how = 'refused'; window.turns('readyState', 'ended', 'ended'); });
    await sees(b, '麦克风已断开');
    await until(async () => (await ear(c)) === null, 'their microphone is off');
    say(/off/.test(await mic(b)), 'and if there is none, it is off, and it says so');
    await b.page.evaluate(() => (window.mic.how = 'still'));
    await press(b, '打开麦克风');
    await sees(b, '没有收到声音', 12_000);
    say(true, 'a microphone that is switched off somewhere: it says that nothing comes in');
    await press(b, '关闭麦克风');
    await b.page.evaluate(() => (window.mic.how = 'real'));
    await press(b, '打开麦克风');
    await heard(c);
    // the system stops what a page plays while it is not seen
    const plays = (p) => p.page.evaluate(() => window.voices.filter((a) => a.srcObject && !a.paused).length);
    await c.page.evaluate(() => { for (const a of window.voices) a.pause(); document.dispatchEvent(new Event('visibilitychange')); });
    await until(async () => (await plays(c)) === 1, 'voices again');
    say(true, 'after the page was in the background voices go on by themselves');
    // Loaded anew and not touched yet: an iPhone lets nothing be heard. Chromium still counts the touches of before, so the page does it here.
    await c.page.addInitScript(() => {
      const { play } = HTMLMediaElement.prototype;
      let touched = false;
      addEventListener('pointerup', () => (touched = true), true);
      HTMLMediaElement.prototype.play = function () { return touched ? play.call(this) : Promise.reject(new DOMException('', 'NotAllowedError')); };
    });
    await c.page.reload();
    await sees(c, '点击屏幕即可收听');
    await pause(3000);
    await readable(c, '点击屏幕即可收听');
    await shot(c, 'mishap-touch');
    say((await plays(c)) === 0, 'a page that was not touched yet says what to do');
    await c.page.touchscreen.tap(300, 120);
    await until(async () => (await plays(c)) === 1, 'after the touch');
    await until(() => c.page.evaluate(() => !document.body.innerText.includes('点击屏幕即可收听')), 'the notice is gone');
    await heard(c);
    say(true, 'one touch anywhere, and friends are heard');
    for (const x of r.brokers) x.die();
    await c.page.evaluate(() => window.calls.forEach((x) => (x.close(), x.onconnectionstatechange?.())));
    await c.page.evaluate(() => window.calls.length = 0);
    await sees(c, '语音连接已断开', 20_000);
    say(true, 'whoever only listens is told too when the connection breaks');
    await r.close();
    await loud.close();
  },
  /** No voice where there can be none, and then it is said why. */
  async mute() {
    const loud = await browser('chromium', ...BEEP);
    const r = await room({ direct: false, at: loud });
    const b = await r.join('小丁');
    const mic = (p) => p.page.evaluate(() => document.querySelector('.mic').className);
    for (const p of [r.host, b]) {
      await press(p, '打开麦克风');
      await sees(p, '正在连接语音');
      await pause(300);
      await readable(p, '正在连接语音');
    }
    await shot(b, 'voice-soon');
    await press(r.host, '再点一次取消');
    say(/off/.test(await mic(r.host)), 'who presses again does not wait any longer');
    await sees(b, '设备之间无法直接连接', 40_000);
    await pause(300);
    await readable(b, '设备之间无法直接连接');
    say(/off/.test(await mic(b)), 'and where no direct connection comes it is said, and the microphone is closed');
    await shot(b, 'voice-never');
    await r.close();
    // pressed before the direct connection is there, which takes its time
    const early = await room({ at: loud });
    await early.host.page.evaluate(() => {
      const real = RTCPeerConnection.prototype.setRemoteDescription;
      RTCPeerConnection.prototype.setRemoteDescription = async function (...a) {
        await new Promise((ok) => setTimeout(ok, 4000));
        return real.apply(this, a);
      };
    });
    const d = await early.join('小丁');
    await press(d, '打开麦克风');
    await until(async () => /waiting/.test(await mic(d)), 'the microphone waits');
    say(!(await open(d)) && !(await early.host.page.evaluate(() => document.querySelector('.ear'))), 'while it waits nobody hears anything');
    await until(async () => /on/.test(await mic(d)) && !/waiting/.test(await mic(d)), 'the microphone turns on by itself');
    await until(() => early.host.page.evaluate(() => !!document.querySelector('.ear.loud')), 'the host hears it');
    say(true, 'pressed too early it turns on by itself when the connection is there');
    await early.close();
    await loud.close();
    const q = await room();
    const c = await q.join('小丁');
    await until(() => open(c), 'directly');
    // A native web view can expose the capture API even though the app only listens.
    await c.page.evaluate(() => {
      window.guandanApp = {};
      window.captureRequests = 0;
      navigator.mediaDevices.getUserMedia = async () => {
        window.captureRequests++;
        throw new DOMException('', 'NotAllowedError');
      };
    });
    await press(c, '打开麦克风');
    await sees(c, '应用暂不支持麦克风');
    say(await c.page.evaluate(() => !window.captureRequests && !document.querySelector('.mic.on')), 'the app explains listening without requesting microphone access');
    await c.page.evaluate(() => { delete window.guandanApp; });
    await until(async () => (await press(c, '打开麦克风'), await pause(300), c.page.evaluate(() => document.body.innerText.includes('没有麦克风权限'))), 'refused');
    say(!(await c.page.evaluate(() => document.querySelector('.mic.on'))), 'without a direct connection or a permission it says so, and the microphone stays off');
    await q.close();
  },
  /** Four sit, and a fifth waits. */
  async full() {
    const r = await room();
    const [b, c] = [await r.join('小丁'), await r.join('老魏')];
    const d = await r.join('大伟');
    const at = () => Promise.all([b, c, d].map(async (p) => (await scene(p)).me));
    const before = (await at()).join();
    await r.host.page.reload();
    await r.host.page.waitForSelector('.begin');
    await until(() => r.host.page.evaluate(() => ['小丁', '老魏', '大伟'].every((n) => document.querySelector('.room, main').textContent.includes(n))), 'all are back');
    await pause(1000);
    say((await at()).join() === before, `the host loads anew at the seats: everybody sits where they sat, ${before}`);
    const e = await person('老五', r.link, r.brokers);
    await press(e, '进房间');
    await sees(e, '座位已满', 20_000);
    const seat = (await scene(b)).me;
    await b.page.reload();
    await until(() => scene(b), 'back at the seats');
    await pause(10_000);
    say((await scene(b)).me === seat && (await e.page.evaluate(() => document.body.innerText.includes('座位已满'))), 'who loads anew at the seats does not lose the seat to the one who waits');
    await r.begin();
    const lines = r.brokers.map((x) => x.clients.size).join();
    await press(c, '菜单');
    await press(c, '离开');
    await until(async () => (await scene(e))?.look, 'a seat for the fifth', 20_000);
    await agrees(r, e);
    say(true, `a seat is free, and the fifth sits down by itself; lines on the brokers before: ${lines}`);
    r.people.splice(r.people.indexOf(c), 1, e);
    await play(r.people);
    await secrets(r);
    await c.context.close();
    await r.close();
  },
  /**
   * The host in a tab that nobody sees, where browsers hold back what the page itself is to do later: to whole seconds, and
   * after some minutes to whole minutes. Nobody touches that tab: its turns end by the limit. NOBEAT=1 shows it without src/beat.ts,
   * ALL=1 tries more.
   */
  async behind() {
    for (const [held, direct] of [[60_000, false], ...(process.env.ALL ? [[60_000, true], [1000, false]] : [])]) {
      const how = `${direct ? 'direct' : 'relay'}, timers of the page every ${held / 1000} s`;
      const r = await room({ direct, tempo: 1, recall: { clock: 15 }, init: HOLD });
      const b = await r.join('小丁');
      if (direct) await until(() => open(b), 'a direct connection');
      await r.begin();
      await pause(4000);
      await r.host.page.evaluate(([held, without]) => {
        if (without) window.Worker = class { constructor() { throw new Error('none'); } };
        for (const [name, value] of [['hidden', true], ['visibilityState', 'hidden']]) Object.defineProperty(document, name, { configurable: true, get: () => value });
        window.held = held;
        document.dispatchEvent(new Event('visibilitychange'));
      }, [held, !!process.env.NOBEAT]);
      let [was, at, lost, gone] = [await scene(b), Date.now(), 0, 0];
      const robots = [], limits = [];
      for (const end = Date.now() + 90_000; Date.now() < end && (await scene(b)).look.phase < 2; await pause(60)) {
        const now = await scene(b);
        if (now.look.log.length > was.look.log.length) {
          const { kind, host } = was.seats[was.look.current];
          if (kind === 'robot') robots.push(Date.now() - at);
          else if (host) limits.push(Date.now() - at);
        }
        if (now.look.log.length !== was.look.log.length) [was, at] = [now, Date.now()];
        lost += await b.page.evaluate(() => +!!document.querySelector('.line'));
        gone += now.seats.filter((x) => x.kind === 'person' && !x.here).length;
        await act(b.page, { next: false });
      }
      const s = (all) => all.map((x) => (x / 1000).toFixed(1)).join(' ');
      say(robots.length > 8 && Math.max(...robots) < 6000, `${how}: ${robots.length} moves of robots, the slowest after ${s([Math.max(...robots)])} s`);
      say(limits.length > 0 && Math.max(...limits) < 19_000, `${how}: the turns of the host end after ${s(limits)} s`);
      say(!lost && !gone, `${how}: the guest has its line all the time, and nobody is taken for gone`);
      await secrets(r);
      await r.close();
    }
  },
  /** Somebody looks away: what they are told, what the others see, and that knocking is no nuisance. */
  async away() {
    const r = await room({ flat: process.env.REAL !== '1', view: { width: 568, height: 320 } });
    const all = [r.host, await r.join('小丁丁'), await r.join('老魏')];
    await r.begin();
    for (const p of all) await p.page.evaluate(() => { window.felt = 0; navigator.vibrate = () => ++window.felt; });
    const hide = (p, on) => p.page.evaluate((on) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => on });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (on ? 'hidden' : 'visible') });
      document.dispatchEvent(new Event('visibilitychange'));
    }, on);
    const text = (p) => p.page.evaluate(() => document.body.innerText);
    const title = (p) => p.page.title();
    const guest = all[1];
    const look = async () => (await scene(guest)).look;
    const seats = { [(await scene(guest)).me]: guest, [(await scene(all[2])).me]: all[2], 0: r.host };
    /** Whose turn it is, once it is that of a person; those before them play. */
    const waited = async (not) => {
      for (const end = Date.now() + 60_000; Date.now() < end; await pause(80)) {
        const { current, phase, log } = await look();
        const p = phase < 2 && log.length > 2 && seats[current];
        if (p && p !== not) return p;
        for (const q of all) await act(q.page, { next: false });
      }
      throw new Error('nobody is waited for');
    };
    const x = await waited();
    const others = all.filter((p) => p !== x);
    await hide(x, true);
    say((await title(x)).startsWith('轮到你了'), 'the tab says that it is their turn');
    say(!(await text(others[0])).includes('暂时离开'), 'nobody is reported for a glance');
    for (const p of others) await sees(p, '暂时离开');
    await until(() => others[0].page.evaluate(() => !!document.querySelector('.waits button')), 'one may knock', 25_000);
    await pause(500);
    await shot(others[0], 'away-knock');
    await x.page.mouse.move(5, 300); // the second call is due 20 s from here
    const due = Date.now() + 20_000;
    await press(others[0], '提醒');
    await until(() => x.page.evaluate(() => window.felt > 0), 'the knock is felt');
    await sees(others[1], '轮到你了');
    await pause(700);
    say(!(await others[0].page.evaluate(() => !!document.querySelector('.waits button'))) && !(await others[1].page.evaluate(() => !!document.querySelector('.waits button'))), 'and nobody knocks again right away');
    await shot(others[1], 'away-knocked');
    if (others[1] !== r.host) {
      await others[1].page.reload();
      await until(async () => (await scene(others[1]))?.look, 'loaded anew');
      await pause(2500);
      say(await others[1].page.evaluate(() => !!document.querySelector('.waits') && !document.querySelector('.waits button')), 'also on a page loaded anew no button is shown that would do nothing');
    }
    // a phone that was stopped over the moment of the second call: on waking its clocks come before the news that it is seen
    await pause(due - 3000 - Date.now());
    await x.page.evaluate(() => {
      window.felt = 0;
      setTimeout(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
        document.dispatchEvent(new Event('visibilitychange'));
      }, 3200);
      for (const end = Date.now() + 7500; Date.now() < end;);
    });
    await until(async () => !(await title(x)).includes('轮到你了'), 'the title is as before');
    await until(async () => !(await text(others[0])).includes('暂时离开'), 'back again');
    // in front of the page, but elsewhere with one's thoughts
    await pause(15_000);
    say(!(await x.page.evaluate(() => window.felt)), 'who comes back has the whole time anew');
    await until(() => x.page.evaluate(() => window.felt === 1 && !!document.querySelector('.called')), 'called a second time', 10_000);
    await pause(500);
    await shot(x, 'away-called');
    await pause(22_000);
    say((await x.page.evaluate(() => window.felt)) === 1, 'and not a third time');
    await x.page.mouse.move(9, 310);
    await until(() => x.page.evaluate(() => !document.querySelector('.called')), 'quiet once one is there');
    // somebody who is not waited for goes away, and the others play on
    const y = await waited(x).then(() => others[0]);
    const before = (await look()).log.length;
    await hide(y, true);
    for (const end = Date.now() + 40_000; Date.now() < end && (await look()).log.length < before + 5 && (await look()).phase < 2; await pause(80)) for (const q of all) await act(q.page, { next: false });
    await pause(4200);
    // what the page plays by itself, as where nothing can be played, does not mean that somebody is there
    const other = [guest, all[2]].find((p) => p !== y);
    const sits = (await scene(other)).seats[y === r.host ? 0 : (await scene(y)).me];
    say(sits.away === true && (await text(other)).includes('暂时离开'), 'who is away stays so, whatever their page plays by itself');
    await hide(y, false);
    await until(async () => /你离开期间打了 \d+ 手/.test(await text(y)), 'told what was missed', 10_000);
    await pause(500);
    await shot(y, 'away-missed');
    await press(y, '查看');
    await until(() => y.page.evaluate(() => !!document.querySelector('.sheet.past li')), 'and shown');
    await pause(500);
    await shot(y, 'away-past');
    say(true, 'who comes back is told what was played, and may look at it');
    await r.close();
  },
  /** The evening of whoever deals, on a phone: somebody at the door, one who goes home, a low battery, a locked screen, and leaving. */
  async host() {
    const power = () => {
      window.power = Object.assign(new EventTarget(), { level: 0.6, charging: false });
      Object.defineProperty(Navigator.prototype, 'getBattery', { configurable: true, value: async () => window.power });
    };
    const r = await room({ flat: process.env.REAL !== '1', view: { width: 568, height: 320 }, init: power });
    const h = r.host;
    const [b, c, d] = [await r.join('小丁'), await r.join('老魏'), await r.join('大伟')];
    const e = await person('老五', r.link, r.brokers);
    await press(e, '进房间');
    await sees(h, '老五正在排队', 20_000);
    await pause(700);
    await shot(h, 'host-door');
    // whoever is selected can be sent away: the button is there, whole, and over no seat and nobody's egg
    for (const name of ['小丁', '老魏', '大伟']) {
      const tap = () => h.page.evaluate((name) => [...document.querySelectorAll('.sitter')].find((x) => x.textContent.includes(name)).click(), name);
      await tap();
      await pause(500);
      await shot(h, `host-selected-${name}`);
      const wrong = await h.page.evaluate(() => {
        const b = document.querySelector('.dismiss'), r = b?.getBoundingClientRect();
        if (!r) return 'not there';
        if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) return 'not whole';
        if (![[0.1, 0.5], [0.5, 0.5], [0.9, 0.5], [0.5, 0.1], [0.5, 0.9]].every(([i, j]) => b.contains(document.elementFromPoint(r.left + r.width * i, r.top + r.height * j)))) return 'covered';
        return [...document.querySelectorAll('.real .sitter, .plain .sitter > span:last-child, .plain .sitter .egg canvas, .skill, .ear, .begin, .comings, aside')].filter((x) => { const k = x.getBoundingClientRect(); return k.width && k.left < r.right && k.right > r.left && k.top < r.bottom && k.bottom > r.top; }).map((x) => x.className + x.textContent.slice(0, 12)).join();
      });
      say(!wrong, `${name} can be sent away, and the button lies on nothing: ${wrong}`);
      await tap();
      await pause(200);
    }
    const covered = await h.page.evaluate(() => [...document.querySelectorAll('.dismiss')].filter((x) => { const k = x.getBoundingClientRect(); return ![[0.1, 0.5], [0.5, 0.5], [0.9, 0.5]].every(([i, j]) => x.contains(document.elementFromPoint(k.left + k.width * i, k.top + k.height * j))); }).length);
    const over = await h.page.evaluate(() => { const n = document.querySelector('.comings')?.getBoundingClientRect(); return !n ? 'nothing is said' : [...document.querySelectorAll('.dismiss, .sitter b, .skill')].filter((x) => { const k = x.getBoundingClientRect(); return k.left < n.right && k.right > n.left && k.top < n.bottom && k.bottom > n.top; }).map((x) => x.textContent).join(); });
    say(!covered && !over, `who waits at the door is told beside the seats, on no button: ${over}`);
    await press(e, '离开');
    await until(async () => !(await h.page.evaluate(() => document.querySelector('.queue'))), 'nobody waits any more');
    await e.context.close();
    await r.begin();
    await pause(3500);
    await press(d, '菜单');
    await press(d, '离开');
    await sees(h, '大伟离开了');
    say(/大伟离开了，由机器人.+（普通）接替/.test(await h.page.evaluate(() => document.querySelector('.comings').textContent)), 'and how well the robot plays that takes over');
    await pause(500);
    await shot(h, 'host-left-one');
    const seat = (await scene(h))?.seats ?? (await scene(b)).seats;
    const at = seat.findIndex((x) => x.kind === 'robot');
    await press(h, '菜单');
    await pause(500);
    await shot(h, 'host-menu');
    await press(h, '房间设置', '.sides-of button');
    await press(h, '水平', '.sheet .go');
    await press(h, '资深');
    await until(async () => (await scene(b)).seats[at].level === 5, 'another level in the middle of a round');
    await pause(500);
    await shot(h, 'host-skill');
    // back to where the robots are set, and then to the table
    await press(h, '关闭');
    await press(h, '关闭');
    await h.page.evaluate(() => { window.power.level = 0.12; window.power.dispatchEvent(new Event('levelchange')); });
    await sees(h, '只剩 12%');
    await pause(500);
    await shot(h, 'host-power');
    // a locked phone: nothing runs there
    const hand = (await scene(b)).look.hand;
    const asleep = h.page.evaluate(() => { for (const end = Date.now() + 34_000; Date.now() < end;); });
    await sees(b, '房主不在线', 33_000);
    say(!(await b.page.evaluate(() => document.body.innerText.includes('机器人代打'))), 'nobody is told that a robot plays while nobody deals');
    await shot(b, 'host-asleep');
    await asleep;
    await until(() => b.page.evaluate(() => !document.querySelector('.line')), 'the host is back', 20_000);
    await agrees(r, b);
    say(same((await scene(b)).look.hand, hand) || (await scene(b)).look.log.length > 0, 'and the cards are the same');
    // going home
    await press(h, '菜单');
    await press(h, '牌局', '.sides-of button');
    await press(h, '保存并离开');
    await sees(h, '离开后牌局会暂停');
    await pause(500);
    await shot(h, 'host-leaving');
    say(await b.page.evaluate(() => !document.querySelector('.line')), 'one tap ends nothing');
    await press(h, '不离开，开启托管');
    await until(async () => (await scene(b)).seats.find((x) => x.host).auto, 'a robot plays for the host');
    await press(h, '菜单');
    await press(h, '保存并离开');
    const was = await scene(b);
    await press(h, '暂停并离开');
    await sees(b, '房主已离开');
    await pause(500);
    await shot(b, 'host-gone');
    await press(b, '等待房主');
    await press(c, '等待房主');
    await sees(b, '房主暂时没有响应', 20_000);
    await press(h, '继续牌局');
    for (const p of [b, c]) await until(() => p.page.evaluate(() => !document.querySelector('.line') && !!document.querySelector('.table, .live:not(.front)')), `${p.name} is back at the table`, 30_000);
    const is = await scene(b);
    say(is.me === was.me && is.look.round === was.look.round, 'who waited is back on their seat when the host comes back, under the same link');
    await agrees(r, b);
    await d.context.close();
    await r.close();
  },
  /** Four have played a match and one goes home: the fifth, who waits, gets that seat and plays the next one. */
  async relief() {
    const r = await room({ rounds: 4 });
    const [b, c, d] = [await r.join('小丁'), await r.join('老魏'), await r.join('大伟')];
    const look = async () => (await scene(b)).look;
    await r.begin();
    const e = await person('老五', r.link, r.brokers);
    await press(e, '进房间');
    await sees(e, '座位已满', 20_000);
    await shot(e, 'relief-waits');
    for (let n = 1; ; n++) {
      await play(r.people);
      const { phase, round } = await look();
      if (phase === 3) break;
      if (n > 12) throw new Error('the match does not end');
      await press(r.host, '下一副');
      await press(r.host, '不等待，直接开始');
      await until(async () => { const k = await look(); return k.round === round + 1 && k.phase < 2 && !(await Promise.all(r.people.map(over))).some(Boolean); }, `round ${round + 1} begins`);
    }
    say(await e.page.evaluate(() => document.body.innerText.includes('座位已满')), 'the fifth has waited for the whole match');
    const seat = (await scene(d)).me;
    await press(d, '菜单');
    await press(d, '离开');
    await sees(r.host, '大伟离开了');
    await sees(r.host, '老五加入了', 20_000);
    say((await scene(e)).me === seat, 'the fifth has the seat of who went home');
    await shot(r.host, 'relief-came');
    await shot(e, 'relief-in');
    await sees(e, '这一场已结束');
    const book = (p) => p.page.evaluate(() => { const b = JSON.parse(localStorage.getItem('guandan.record')); return b ? [b.matches[0], b.rounds[0]].join() : 'none'; });
    say((await book(e)) === 'none' && (await book(b)).startsWith('1,'), `a match counts for who has played it: ${await book(b)}, and not for who came after it: ${await book(e)}`);
    r.people.splice(r.people.indexOf(d), 1, e);
    for (const p of r.people) await press(p, '再来一场');
    await until(async () => { const k = await look(); return k.round === 1 && k.phase < 2; }, 'the next match');
    await agrees(r, e);
    await play(r.people);
    say((await scene(e)).me === seat, 'and plays a round of the next match there');
    say((await book(e)) === '0,1', 'which then counts for them');
    await secrets(r);
    await d.context.close();
    await r.close();
  },
  /** A new version is published while two play, and each of them needs something that is gone since. */
  async renew() {
    const r = await room();
    const b = await r.join('小丁');
    await r.begin();
    let n = 0;
    await play(r.people, () => ++n > 12);
    for (const p of [b, r.host]) {
      const before = await agrees(r, b);
      const seat = (await scene(b)).me;
      const hand = () => p.page.evaluate(() => [...document.querySelectorAll('.hand .card')].map((c) => c.dataset.id >> 1).sort().join());
      const held = await hand();
      let gone = true;
      await p.page.route(/assets\/stage-.*\.js/, (q) => (gone ? q.abort() : q.continue()));
      await p.page.route(/sw\.js/, (q) => ((gone = false), q.fulfill({ contentType: 'text/javascript', body: 'const FILES=[];' })));
      await p.page.evaluate(() => (window.old = true));
      await press(p, '菜单');
      await press(p, '个人设置', '.sides-of button');
      await p.page.locator('[aria-label="牌桌样式"]').scrollIntoViewIfNeeded();
      await press(p, '实景', '[aria-label="牌桌样式"] button');
      await until(() => p.page.evaluate(() => !window.old && !!document.querySelector('canvas.world') && !!document.querySelector('.live .hand .card')).catch(() => false), `${p.name} is back on the new version`);
      await agrees(r, b);
      say(before && (await scene(b)).me === seat && (await hand()) === held, `${p === b ? 'the guest' : 'the host'} finds the same seat and hand on the new version`);
    }
    await play(r.people);
    say(true, 'and the round comes to its end');
    await r.close();
  },
  /** The same people once more: the host waits for nobody against their will, and between two matches seats outlive a reload. */
  async onward() {
    const r = await room();
    const b = await r.join('小丁丁');
    await r.begin();
    await play(r.people);
    await press(r.host, '下一副');
    await sees(r.host, '等 小丁丁');
    if (SHOTS) await pause(2500);
    await shot(r.host, 'onward-wait');
    await press(r.host, '不等待，直接开始');
    await until(async () => (await scene(b)).look.round === 2 && (await scene(b)).look.phase < 2, 'the next round has begun without waiting');
    await press(r.host, '菜单');
    await ends(r.host);
    await until(async () => !(await scene(b)).look, 'everybody is back at the seats');
    await press(b, '', '.seat.at1 .sitter');
    const seat = await until(async () => { const { me } = await scene(b); return me !== 2 && me; }, 'the guest takes another seat');
    await r.host.page.reload();
    await ready(r.host.page);
    await r.host.page.waitForSelector('.invitation .code:not(.off)');
    await until(async () => (await r.host.page.evaluate(() => [...document.querySelectorAll('.seat .sitter')].filter((x) => x.ariaLabel?.includes('移出房间')).length)) === 1, 'the guest is back in the room', 60e3);
    say((await scene(b)).me === seat, 'and sits where they sat');
    await r.close();
  },
  /** A whole match of four rounds with a guest, then another: one touch and not waiting, with seats and rules as they were. */
  async rematch() {
    const r = await room();
    for (const text of ['设置', '房间设置', '短场']) await press(r.host, text);
    await press(r.host, '关闭');
    const b = await r.join('小丁丁');
    await press(b, '', '.seat.at1 .sitter');
    const seat = await until(async () => { const { me } = await scene(b); return me !== 2 && me; }, 'the guest takes another seat');
    await r.begin();
    const look = async () => (await scene(b)).look;
    const begun = (round) => until(async () => { const k = await look(); return k.round === round && k.phase < 2 && !(await over(r.host)) && !(await over(b)); }, `round ${round} begins`);
    for (let n = 1; ; n++) {
      await play(r.people);
      const { phase, round } = await look();
      if (phase === 3) { say(round >= 4, `the match is over after round ${round}`); break; }
      if (n > 12) throw new Error('the match does not end');
      await press(r.host, '下一副');
      await press(r.host, '不等待，直接开始');
      await begun(round + 1);
    }
    await press(r.host, '再来一场');
    await sees(r.host, '等 小丁丁');
    await sees(b, '阿庄在等你准备');
    if (SHOTS) await pause(2500);
    await shot(r.host, 'rematch-wait');
    await press(r.host, '不等待，直接开始');
    await begun(1);
    say((await scene(b)).me === seat, 'another match: the guest has the same seat');
    say((await kept(r)).settings.rules.rounds === 4, 'and the same rules hold');
    // whoever goes after a round is named, and keeps the place they came in at
    await play(r.people);
    const order = () => r.host.page.evaluate(() => document.querySelector('.verdict .order').textContent);
    const was = await order();
    await press(b, '菜单');
    await press(b, '离开');
    await sees(r.host, '小丁丁离开了，');
    const now = await order();
    say(was.includes('小丁丁') && now === was, `the result still names who has left: ${was} / ${now}`);
    await r.close();
  },
  /** Five friends at a table for four: the fifth looks on, and sits down when somebody leaves. */
  async watch() {
    for (const flat of [true, false]) {
      const r = await room({ flat, view: { width: 568, height: 320 } });
      for (const name of ['小丁丁', '老魏', '大伟']) await r.join(name, { flat: true });
      const five = await person('戊戊', r.link, r.brokers, { flat, view: { width: 568, height: 320 } });
      await press(five, '进房间');
      await sees(five, '座位已满');
      await r.begin();
      await until(() => five.page.evaluate(() => document.body.innerText.includes('正在观看')), 'the fifth looks on');
      await play(r.people, async () => (await scene(r.people[1])).look.log.length > 6);
      await pause(flat ? 600 : 3500);
      await shot(five, `watch-${flat ? 'plain' : 'real'}`);
      const at = await five.page.evaluate(() => ({ hand: document.querySelectorAll('.hand .card').length, blocked: !!document.querySelector('.shade') }));
      say(!at.hand && !at.blocked, `${flat ? 'plain' : 'real'}: who waits sees the table, and no hand ${JSON.stringify(at)}`);
      // the table is seen from the first chair, and it is not theirs: that one has had a turn by now
      const said = await five.page.evaluate(() => [...document.querySelectorAll('[role=log], .laid, .past, .calls, .relay, .called')].map((x) => x.textContent).join(' '));
      say(said.includes('阿庄') && !/你/.test(said), `${flat ? 'plain' : 'real'}: nobody at the table is called 你 ${/.{0,8}你.{0,8}/.exec(said) ?? ''}`);
      const dead = () => five.page.evaluate(() => document.querySelectorAll('.mic, .talk-button, [aria-label=托管]').length);
      say(!(await dead()), `${flat ? 'plain' : 'real'}: no button that the table would not hear`);
      const gone = r.people.splice(3, 1)[0];
      await press(gone, '菜单');
      await press(gone, '离开');
      await until(async () => (await scene(five))?.me === 3 || (await scene(five))?.me >= 0, 'the fifth has the seat');
      r.people.push(five);
      await agrees(r, five);
      await until(() => five.page.evaluate(() => document.querySelectorAll('.hand .card').length > 0 && !document.body.innerText.includes('正在观看')), 'and the hand');
      say((await dead()) >= 2, 'and sits down when somebody leaves, with all the buttons');
      await play(r.people);
      await gone.context.close();
      await r.close();
    }
  },
  /** A misclick: the opponent is asked, and the cards come back. */
  async undo() {
    /** What is said lies within the screen, and on no name, no card in the hand and no other button. */
    const clear = async (p) => {
      const on = await p.page.evaluate(() => {
        const q = document.querySelector('.undo').getBoundingClientRect();
        const bad = q.left < 0 || q.right > innerWidth || q.top < 0 || q.bottom > innerHeight ? ['the edge'] : [];
        for (const x of document.querySelectorAll('.hand .card, .acts button, .who, .player .name, .player b, .tags span')) {
          if (x.closest('.undo') || x.closest('.unseen')) continue;
          const r = x.getBoundingClientRect();
          if (r.width && r.left < q.right - 1 && r.right > q.left + 1 && r.top < q.bottom - 1 && r.bottom > q.top + 1) bad.push(x.className || x.textContent);
        }
        return bad;
      });
      say(!on.length, `${p.name}: what is said of taking back lies on nothing ${on}`);
    };
    for (const n of (process.env.PEOPLE ?? '4,6').split(',').map(Number)) for (const flat of [true, false]) {
      const r = await room({ flat, ...(n === 6 && { init: SIX }), skip: true, tempo: 0.45, view: { width: 568, height: 320 } });
      await r.join('小丁丁');
      await press(r.host, '小丁丁', '.seat .sitter').catch(() => {});
      const b = r.people[1];
      // the two are opponents
      if (((await scene(b)).me & 1) === 0) await r.host.page.evaluate(() => 0), await press(r.host, (await scene(b)).seats[1].name, '.seat .sitter');
      await until(async () => ((await scene(b)).me & 1) === 1, 'they sit in two teams');
      await r.begin();
      const mine = async () => { const { look, me } = await scene(b); return look?.phase === 1 && look.current === me; };
      let before = 0;
      // the host may have nothing to play and pass by themselves: then it is too late, and the next turn will do
      for (let k = 0; ; k++) {
        if (k > 30) throw new Error('never: a play that can be taken back');
        await play(r.people, mine);
        before = (await scene(b)).look.hand.length;
        for (let i = 0; i < 40 && (await mine()); i++) await act(b.page, { next: false }), await pause(60);
        if ((await scene(b)).look.hand.length === before) continue;
        await pause(400);
        if (await b.page.evaluate(() => !!document.querySelector('.undo.may'))) break;
      }
      await clear(b);
      await shot(b, `undo-offer-${n}-${flat ? 'plain' : 'real'}`);
      await press(b, '收回这手牌');
      await sees(r.host, '小丁丁想收回刚才出的牌');
      // longer than it takes to pass by oneself when nothing can be played
      await pause(1500);
      await clear(r.host);
      await shot(r.host, `undo-asked-${n}-${flat ? 'plain' : 'real'}`);
      say(await r.host.page.evaluate(() => document.body.innerText.includes('小丁丁想收回刚才出的牌')), `${n}-${flat ? 'plain' : 'real'}: the question stays until it is answered`);
      await press(r.host, '同意', '.undo button');
      await until(async () => (await scene(b)).look.hand.length === before, 'the cards are back');
      await sees(r.host, '小丁丁收回了刚才出的牌');
      await pause(900);
      say((await b.page.evaluate(() => document.querySelectorAll('.hand .card').length)) === before, `${n}-${flat ? 'plain' : 'real'}: the cards are in the hand again`);
      await agrees(r, b);
      await play(r.people);
      await r.close();
    }
  },
  /** Alone against robots: they have played, and one still takes back what one played before. */
  async solo() {
    for (const n of (process.env.PEOPLE ?? '4,6').split(',').map(Number)) for (const flat of [true, false]) {
      const p = await person('阿庄', AT, [], { flat, ...(n === 6 && { init: SIX }), view: { width: 568, height: 320 } });
      await press(p, '人机对战');
      await press(p, '开始', '.begin');
      // who deals is sent no scenes: the match as it is kept says the same
      const now = async () => { const s = await kept({ host: p }); return s?.game ? looks(s)[0] : null; };
      const mine = async () => { const l = await now(); return l?.phase === 1 && l.current === 0; };
      let was, at;
      for (let k = 0; ; k++) {
        if (k > 30) throw new Error('never: cards of one\'s own');
        await until(mine, 'my turn');
        was = (await now());
        for (let i = 0; i < 40 && (await now()).log.length === was.log.length; i++) await act(p.page, { next: false }), await pause(60);
        await until(mine, 'my turn again').catch(async (e) => {
          await shot(p, 'solo-stuck');
          const l = await now();
          throw new Error(`${e.message}: ${JSON.stringify({ k, phase: l?.phase, current: l?.current, log: l?.log.length, was: was.log.length, hand: l?.hand.length, left: l?.counts })}`);
        });
        at = (await now());
        if (at.hand.length < was.hand.length) break;
      }
      // a bomb has its moment first
      await pause(2800);
      await shot(p, `solo-${n}-${flat ? 'plain' : 'real'}`);
      await press(p, '收回这手牌', flat ? '.take-back' : '.undo button');
      await until(async () => { const l = (await now()); return l.hand.length === was.hand.length && l.log.length === was.log.length; }, 'the cards are back, and the plays of the robots gone');
      await pause(900);
      await shot(p, `solo-back-${n}-${flat ? 'plain' : 'real'}`);
      say(await p.page.evaluate(() => !document.querySelector('.take-back, .undo.may')), `${n}-${flat ? 'plain' : 'real'}: back, and not a second time in this round`);
      await p.context.close();
    }
  },
  /** Between two rounds the host changes the teams, and the match goes on with them. */
  async teams() {
    for (const flat of [true, false]) {
      const r = await room({ flat, rounds: 4, view: { width: 568, height: 320 } });
      const b = await r.join('小丁丁');
      await r.begin();
      const was = (await scene(b)).me;
      await play(r.people);
      await pause(flat ? 600 : 4000);
      await shot(r.host, `teams-result-${flat ? 'plain' : 'real'}`);
      say(!(await b.page.evaluate(() => document.body.innerText.includes('换座位'))), 'only the host changes the teams');
      await press(r.host, '换座位');
      await sees(r.host, '依次点两个人');
      await pause(SHOTS ? 800 : 0);
      await shot(r.host, `teams-${flat ? 'plain' : 'real'}`);
      const other = (await scene(b)).seats[was ^ 1].name;
      const told = async (p) => [await p.page.evaluate(() => document.querySelector('.result h2').textContent), await p.page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('guandan.record')).rounds))].join(' ');
      const first = await told(b);
      await press(r.host, '小丁丁', '.teams-of button');
      await press(r.host, other, '.teams-of button');
      await until(async () => (await scene(b)).me === (was ^ 1), 'the guest sits on the other side');
      await pause(300);
      say((await told(b)) === first, `${flat ? 'plain' : 'real'}: the result is still that of who played it, and counts once: ${first}, ${await told(b)}`);
      await press(r.host, '完成');
      await press(r.host, '下一副');
      await press(b, '下一副');
      await until(async () => (await scene(b)).look.round === 2 && !(await over(b)), 'the next round');
      await agrees(r, b);
      say((await scene(b)).me === (was ^ 1), `${flat ? 'plain' : 'real'}: the next round is played in the new teams`);
      await play(r.people);
      await r.close();
    }
  },
  /** On the first page of the game an invitation is pasted, also where the browser does not say what was copied. */
  async paste() {
    for (const flat of [true, false]) {
      const r = await room();
      const refuse = () => Object.defineProperty(navigator, 'clipboard', { value: { readText: () => Promise.reject(new Error('no')), writeText: () => Promise.resolve() } });
      const b = await person('小丁丁', AT, r.brokers, { flat, init: refuse, view: { width: 568, height: 320 } });
      await pause(800);
      await shot(b, `paste-first-${flat ? 'plain' : 'real'}`);
      await press(b, '粘贴邀请链接');
      await b.page.locator('.paste input').fill('你好');
      await press(b, '打开链接');
      await sees(b, '这不是有效的邀请链接');
      await shot(b, `paste-${flat ? 'plain' : 'real'}`);
      await b.page.locator('.paste input').fill(`来打掼蛋，打开链接就能加入。 ${r.link}`);
      await press(b, '打开链接');
      await press(b, '进房间');
      await until(() => scene(b), 'in by a pasted link');
      say(true, `${flat ? 'plain' : 'real'}: who pastes the invitation gets in`);
      await b.context.close();
      if (flat) {
        // where the browser says it, there is nothing to type
        const c = await person('老魏', AT, r.brokers, { init: `Object.defineProperty(navigator, 'clipboard', { value: { readText: () => Promise.resolve(${JSON.stringify(r.link)}) } })` });
        await press(c, '粘贴邀请链接');
        await sees(c, '好友邀请你加入房间');
        say(true, 'and with one tap where the clipboard can be read');
        await c.context.close();
      }
      await r.close();
    }
  },
  /** The question before going online: once between a pasted invitation and the seat, and never again on this device. */
  async asked() {
    const r = await room();
    const refuse = () => Object.defineProperty(navigator, 'clipboard', { value: { readText: () => Promise.reject(new Error('no')), writeText: () => Promise.resolve() } });
    const b = await person('小丁丁', AT, r.brokers, { consent: false, init: refuse, view: { width: 568, height: 320 } });
    // counts how often it comes up, also where a page is loaded anew
    await b.page.exposeFunction('came', () => void (b.asked = (b.asked ?? 0) + 1));
    const count = () => { let on = false; new MutationObserver(() => { const now = !!document.querySelector('.online-notice'); if (now && !on) window.came(); on = now; }).observe(document, { childList: true, subtree: true }); };
    await b.page.addInitScript(count);
    await b.page.evaluate(count);
    const paste = async () => {
      await press(b, '粘贴邀请链接');
      await b.page.locator('.paste input').fill(r.link);
      await press(b, '打开链接');
      await sees(b, '好友邀请你加入房间');
    };
    await paste();
    say(!b.asked, 'pasting asks nothing yet');
    await press(b, '进房间');
    await press(b, '允许直连');
    await until(() => scene(b), 'a seat after one answer');
    await b.page.reload();
    await until(() => scene(b), 'the seat after loading anew');
    await press(b, '离开');
    await until(() => b.page.evaluate(() => !document.querySelector('.room')), 'out of the room');
    await b.page.evaluate(() => { history.replaceState(null, '', location.pathname); dispatchEvent(new Event('hashchange')); });
    await paste();
    await press(b, '进房间');
    await until(() => scene(b), 'the seat by pasting again');
    say(b.asked === 1, `asked once in all: ${b.asked}`);
    await b.context.close();
    // who would rather not go online is back on the first page, and another tab may deal
    const c = await person('老魏', AT, r.brokers, { consent: false });
    await press(c, '好友对战');
    await press(c, '暂不连接');
    await until(() => c.page.evaluate(() => !document.querySelector('.online-notice') && !!document.querySelector('.home')), 'the first page');
    const two = { name: '老魏的另一页', page: await c.context.newPage() };
    await two.page.goto(AT);
    await press(two, '人机对战');
    await until(() => two.page.evaluate(() => !!document.querySelector('.room')), 'another tab deals', 8000);
    say(true, 'who declines keeps no other tab from dealing');
    await c.context.close();
    await r.close();
  },
  /** In the browser of a chat app the host is told to open the page elsewhere; a guest needs no such thing. */
  async chat() {
    const r = await room({ init: () => Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 MicroMessenger/8.0.50' }), view: { width: 568, height: 320 } });
    await sees(r.host, '选择在浏览器中打开');
    await shot(r.host, 'chat');
    const b = await r.join('小丁丁');
    say(!(await b.page.evaluate(() => document.body.innerText.includes('选择在浏览器中打开'))), 'only the host is told');
    await r.close();
  },
  /** Lots for the teams at the seats; and at the table only P passes, not the key that takes back a letter. */
  async lots() {
    const r = await room({ view: { width: 568, height: 320 } });
    for (const name of ['小丁丁', '老魏']) await r.join(name);
    const [b, c] = r.people.slice(1);
    const seats = async (p) => (await scene(p)).seats.map((s) => s.name).join();
    const seen = new Set();
    for (let i = 0; i < 8; i++) {
      await press(r.host, i ? '随机分队' : '随机分队');
      await sees(r.host, '已随机分队');
      if (!i) await shot(r.host, 'lots');
      await until(async () => (await seats(b)) === (await seats(c)), 'both see the same seats');
      seen.add(await seats(b));
      await until(() => r.host.page.evaluate(() => !document.body.innerText.includes('已随机分队')), 'the button is ready again');
    }
    // nothing of the buttons beside it is cut off, at both tables
    for (const flat of [true, false]) {
      await r.host.page.evaluate((flat) => { const p = JSON.parse(localStorage.getItem('guandan.prefs')); localStorage.setItem('guandan.prefs', JSON.stringify({ ...p, flat })); }, flat);
      await r.host.page.reload();
      await ready(r.host.page);
      await until(async () => r.host.page.evaluate(() => [...document.querySelectorAll('.room button')].some((x) => x.textContent === '随机分队')), 'the seats after a change of the table');
      await pause(flat ? 800 : 3000);
      await shot(r.host, `lots-${flat ? 'plain' : 'real'}`);
      const cut = await r.host.page.evaluate(() => [...document.querySelectorAll('.room .pair button, .room header button')].filter((x) => getComputedStyle(x).visibility !== 'hidden').filter((x) => {
        const q = x.getBoundingClientRect(), hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
        return x.scrollWidth > x.clientWidth + 1 || q.left < 0 || q.right > innerWidth - 4 || !(x.contains(hit) || hit?.contains(x));
      }).map((x) => x.ariaLabel ?? x.textContent));
      say(!cut.length, `${flat ? 'plain' : 'real'}: every button at the seats is whole and can be pressed ${cut}`);
      // where there is no room for them they are behind "⋯"
      const folded = await r.host.page.evaluate(() => [...document.querySelectorAll('.room header button')].filter((x) => getComputedStyle(x).visibility === 'hidden').map((x) => x.textContent));
      if (folded.length) {
        await r.host.page.evaluate(() => document.querySelector('.room header button[aria-label="更多选项"]').click());
        await until(() => r.host.page.evaluate((all) => all.every((name) => [...document.querySelectorAll('.sheet button')].some((x) => x.textContent === name)), folded), `behind ⋯ are ${folded}`);
        await shot(r.host, `lots-${flat ? 'plain' : 'real'}-more`);
        await r.host.page.keyboard.press('Escape');
        await until(() => r.host.page.evaluate(() => !document.querySelector('.sheet')), 'the list closes');
      }
    }
    await until(async () => (await scene(b)).seats.every((s) => s.kind !== 'person' || s.here), 'the host is back');
    say(seen.size > 1 && [...seen].every((x) => ['阿庄', '小丁丁', '老魏'].every((n) => x.split(',').filter((y) => y === n).length === 1)), `everybody sits somewhere, once: ${[...seen].slice(0, 3).join(' | ')}`);
    await r.begin();
    const me = async () => (await scene(b)).seats.findIndex((s) => s.name === '阿庄');
    const mayPass = async () => { const { look } = await scene(b); return look?.current === (await me()) && look.last && look.lastPlayer !== look.current; };
    await play(r.people, mayPass);
    if (await mayPass()) {
      await pause(600);
      const n = (await scene(b)).look.log.length;
      await r.host.page.keyboard.press('Backspace');
      await pause(700);
      say((await scene(b)).look.log.length === n, 'Backspace does not pass');
      await r.host.page.keyboard.press('p');
      await until(async () => (await scene(b)).look.log.length > n, 'P passes', 5000);
      say(true, 'P passes');
    } else say(false, 'nobody could pass');
    await r.close();
  },
  /** Whoever opened the room opens its link as well: they are led back, and do not sit down a second time. */
  async ownlink() {
    const r = await room();
    const b = await r.join('小丁丁');
    const people = async () => (await scene(b)).seats.filter((s) => s.kind === 'person').map((s) => s.name).join();
    const page = await r.host.context.newPage();
    await page.goto(r.link);
    await ready(page);
    const own = { ...r.host, name: '阿庄, by the link', page };
    await sees(own, '这是你开的房间', 10_000);
    await shot(own, 'ownlink');
    say(!(await page.evaluate(() => document.body.innerText.includes('进房间'))), 'the link of the own room does not offer a second seat');
    // the room is open in the other tab
    await press(own, '回到房间');
    await press(own, '改在这里继续');
    await until(() => page.evaluate(() => !!document.querySelector('.room .begin')), 'the host is at the seats again');
    await until(async () => (await people()) === '阿庄,小丁丁', 'both sit there once');
    say(true, 'the room goes on in the other tab');
    r.host = r.people[0] = own;
    // in the middle of a match, and nothing else is open
    await press(own, '开始', '.begin');
    await until(async () => (await scene(b)).look, 'the match has begun');
    await play(r.people, async () => (await scene(b)).look?.log.length > 3);
    await page.goto('about:blank');
    await page.goto(r.link);
    await ready(page);
    await press(own, '回到房间');
    await until(() => page.evaluate(() => !!document.querySelector('.hand .card')), 'the match goes on');
    await agrees(r, b);
    say((await people()) === '阿庄,小丁丁', `the match goes on with the same people: ${await people()}`);
    await r.close();
  },
  /** A match with friends and one alone are kept side by side, and friends find theirs by the link that they have. */
  /** The room keeps its link when it is closed, and whoever was removed stays out; another link ends the old one. */
  async lasting() {
    const view = { width: 568, height: 320 }, flat = !process.env.REAL;
    const loud = await browser('chromium', ...BEEP, '--autoplay-policy=user-gesture-required');
    const r = await room({ view, flat });
    const { host, brokers } = r;
    const seats = async (p) => (await scene(p))?.seats.filter((s) => s.kind === 'person').map((s) => s.name).join();
    const again = async (p, link, leaves) => { await press(p, leaves, '.line button'); await pause(500); await p.page.goto('about:blank'); await p.page.goto(link); await ready(p.page); await press(p, '进房间'); };
    const copied = async () => {
      await host.page.waitForSelector('.invitation .code:not(.off)');
      await host.page.evaluate(() => { window.copied = ''; navigator.clipboard.writeText = async (t) => void (window.copied = t); });
      await press(host, '复制', '.copy');
      return until(() => host.page.evaluate(() => window.copied), 'the link');
    };
    try {
      const a = await r.join('小丁', { at: loud }), b = await r.join('小满');
      await sends(host, '小满');
      await sees(b, '暂时不能再次加入', 15_000);
      const hostId = async () => (await scene(a)).seats.find((s) => s.host).id;
      const id = await hostId();
      // closed: everybody is told, and nobody gets in
      await press(host, '关闭房间', '.close-room, .room button');
      await sees(a, '房间已关闭', 15_000);
      await again(a, r.link, '知道了');
      await sees(a, '房主暂时没有响应', 40_000);
      say(!(await scene(a)), 'a closed room lets nobody in');
      // the next time, in a page that knows nothing of before
      await host.page.goto('about:blank');
      await host.page.goto(AT);
      await ready(host.page);
      await press(host, '好友对战');
      say((await copied()) === r.link, 'the room has the same link the next time');
      await until(async () => (await seats(a)) === '阿庄,小丁', 'who waits behind the link is in');
      say((await hostId()) === id, 'who waited behind the link is in by themselves, and whoever muted the host goes on not hearing them');
      await again(b, r.link, '返回首页');
      await sees(b, '暂时不能再次加入', 20_000);
      say(true, 'who was removed stays out of the room opened anew');
      await pause(500);
      await shot(host, 'lasting');
      // another link, while a microphone is open
      const live = () => a.page.evaluate(() => window.calls.flatMap((x) => x.getSenders()).filter((s) => s.track?.readyState === 'live').length);
      await press(a, '打开麦克风');
      await until(async () => (await live()) > 0, 'the microphone is open');
      await press(host, '换新链接', '.renew');
      await pause(500);
      await shot(host, 'lasting-asks');
      await press(host, '换新链接', '.sheet button');
      const old = new URL(r.link).hash;
      await until(() => a.page.evaluate((old) => location.hash.length > 3 && location.hash !== old, old), 'the guest has the new link');
      const link = await copied();
      say(link !== r.link && new URL(link).hash === new URL(a.page.url()).hash, 'the guest who is there goes along to the new link');
      await until(async () => (await seats(a)) === '阿庄,小丁', 'the guest sits there again');
      await until(async () => (await live()) === 0, 'the microphone is closed');
      say(await a.page.evaluate(() => !document.querySelector('.mic.on')), 'an open microphone is closed by it');
      await until(async () => (await hostId()) !== id, 'behind another link the host is somebody new');
      // the steps of before in the history had the old link
      await a.page.evaluate(() => history.back());
      await pause(900);
      await shot(a, 'lasting-back');
      say(new URL(a.page.url()).hash === new URL(link).hash, `going back does not bring the old link: ${await a.page.evaluate(() => document.querySelector('.sheet h2')?.innerText ?? 'no question')}`);
      if (await a.page.evaluate(() => !!document.querySelector('.sheet'))) await press(a, '不离开');
      else await press(a, '进房间');
      await until(async () => (await seats(a)) === '阿庄,小丁', 'the guest is still there');
      await a.page.reload();
      await until(async () => (await seats(a)) === '阿庄,小丁', 'and after loading the page anew');
      const c = await person('小周', r.link, brokers, { view, flat });
      r.people.push(c);
      await press(c, '进房间');
      await sees(c, '请向房主要新链接', 40_000);
      await shot(c, 'lasting-old');
      say(!(await scene(c)), 'the old link leads nowhere');
      await again(c, link, '离开');
      await until(async () => (await seats(c))?.split(',').sort().join() === ['阿庄', '小丁', '小周'].sort().join(), 'by the new link one gets in');
      say(!(await host.page.evaluate(() => document.body.innerText.includes('已移出'))), 'the list of removed people is empty');
      await r.begin().catch(() => {});
      await until(async () => (await scene(a)).look, 'the match begins');
      say(true, 'they play behind the new link');
    } finally { await r.close(); await loud.close(); }
  },
  /** A guest with an older page (`OLD=dir/,dir/`) when the host takes another link, and when the room is closed and opened again. */
  async oldlink() {
    if (!OLD.length) throw new Error('OLD=the folders of older versions');
    for (const [i, dir] of OLD.entries()) {
      const what = dir.split('/').at(-2), old = `${AT}old/${i}/`;
      const r = await room({ view: { width: 568, height: 320 } });
      const { host } = r;
      const text = (p) => p.page.evaluate(() => document.querySelector('.line')?.innerText.replace(/\n+/g, ' / ') ?? '');
      const people = async (p) => (await scene(p))?.seats.filter((s) => s.kind === 'person').map((s) => s.name).join();
      const open = async (b, link) => { await b.page.goto('about:blank'); await pause(300); await b.page.goto(old + new URL(link).hash); await ready(b.page); await press(b, '进房间').catch((e) => { throw new Error(`${what}: ${e.message}`); }); };
      const copied = async () => {
        await host.page.waitForSelector('.invitation .code:not(.off)');
        await host.page.evaluate(() => { window.copied = ''; navigator.clipboard.writeText = async (t) => void (window.copied = t); });
        await press(host, '复制', '.copy');
        return until(() => host.page.evaluate(() => window.copied), 'the link');
      };
      try {
        const b = await r.join('小丁', { page: old });
        await press(host, '换新链接', '.renew');
        await press(host, '换新链接', '.sheet button');
        const told = await until(() => text(b), `${what}: the guest is told something`, 30_000);
        await pause(800);
        await shot(b, `oldlink-${what}`);
        say(/关/.test(told), `${what}: with another link the guest reads: ${told}`);
        const link = await copied();
        await until(async () => !(await host.page.evaluate(() => document.querySelector('.room').innerText.includes('小丁'))), 'the seat is free');
        await b.page.evaluate(() => (window.scenes.length = 0));
        await press(b, '知道了', '.line button').catch(() => press(b, '', '.line button'));
        await pause(500);
        await open(b, r.link);
        await pause(9000);
        say(!(await scene(b)), `${what}: by the old link nobody gets in, and reads: ${await text(b)}`);
        await open(b, link);
        await until(async () => (await people(b)) === '阿庄,小丁', `${what}: by the new link the guest sits again`, 30_000);
        say(true, `${what}: by the new link the guest sits again`);
        await press(host, '关闭房间');
        say(/关/.test(await until(() => text(b), 'closed', 30_000)), `${what}: closing is told as well`);
        await press(host, '邀请好友');
        say((await copied()) === link, `${what}: and the room has the same link afterwards`);
        await press(b, '', '.line button');
        await pause(500);
        await open(b, link);
        await until(async () => (await people(b)) === '阿庄,小丁', `${what}: and lets the older page in`, 30_000);
        await r.begin();
        await agrees(r, b);
        say(true, `${what}: they play`);
      } finally { await r.close(); }
    }
  },
  async slots() {
    const r = await room();
    const b = await r.join('小丁丁');
    await r.begin();
    await play(r.people, async () => (await scene(b)).look.log.length > 4);
    const seat = (await scene(b)).me;
    const { hand, turn } = (await scene(b)).look ? { hand: (await scene(b)).look.hand, turn: (await scene(b)).turn } : {};
    const leave = async () => {
      await press(r.host, '菜单');
      await press(r.host, '保存并离开');
      if (await r.host.page.waitForSelector('.sheet.instead', { timeout: 1500 }).catch(() => null)) await press(r.host, '暂停并离开');
      await until(() => r.host.page.evaluate(() => !!document.querySelector('.home, .front')), 'the first page');
    };
    await leave();
    await sees(r.host, '和小丁丁的牌局');
    await pause(SHOTS ? 900 : 0);
    await shot(r.host, 'slots-one');
    await press(r.host, '人机对战');
    await press(r.host, '开始', '.begin');
    await until(() => r.host.page.evaluate(() => !!document.querySelector('.hand .card')), 'a match alone begins');
    say(!(await r.host.page.evaluate(() => !!document.querySelector('.instead'))), 'a match alone takes the place of none with friends: nobody is asked');
    await play([r.host], async () => r.host.page.evaluate(() => document.querySelectorAll('.hand .card').length < 24));
    await leave();
    await press(r.host, '继续牌局');
    await sees(r.host, '继续哪一场？');
    await pause(SHOTS ? 900 : 0);
    await shot(r.host, 'slots-two');
    const rows = await r.host.page.evaluate(() => [...document.querySelectorAll('.sheet .rows button')].map((x) => x.textContent));
    say(rows.length === 2 && rows[0].startsWith('人机对战') && rows[1].startsWith('和小丁丁的牌局'), `both are there, the last one first: ${rows.join(' | ')}`);
    await press(r.host, '和小丁丁的牌局');
    await until(() => r.host.page.evaluate(() => !!document.querySelector('.hand .card')), 'the match with friends goes on');
    await press(b, '等待房主').catch(() => {});
    await until(async () => (await scene(b))?.me === seat && (await scene(b)).turn >= turn, 'the guest is back');
    await agrees(r, b);
    say((await scene(b)).look.hand.every((c) => hand.includes(c)), 'the guest finds seat and hand by the same link');
    // another match alone asks about the one alone, and only about that
    await leave();
    await press(r.host, '人机对战');
    await press(r.host, '开始', '.begin');
    await sees(r.host, '上次的人机对战会被删除');
    await press(r.host, '开始新牌局');
    await until(() => r.host.page.evaluate(() => !!document.querySelector('.hand .card')), 'another one begins');
    await leave();
    await press(r.host, '继续牌局');
    await sees(r.host, '和小丁丁的牌局');
    say(true, 'and the match with friends is still there');
    await r.close();
  },
  /** The gesture from the edge of a phone: it closes what is open, asks, and leaves, one thing each time. Nobody is kept. */
  async back() {
    const r = await room();
    const b = await r.join('小丁丁');
    await r.begin();
    const back = async (p) => (await p.page.evaluate(() => history.back()), pause(700));
    const has = (p, text) => p.page.evaluate((text) => !!document.querySelector('#stage')?.innerText.includes(text), text);
    const seated = (p) => p.page.evaluate(() => !!document.querySelector('.table .hand, .live .hand'));
    for (const [p, question, stay] of [[b, '离开房间？', '不离开'], [r.host, '离开后牌局会暂停', '不离开，开启托管']]) {
      await press(p, '菜单');
      await p.page.waitForSelector('.sheet');
      await pause(400);
      await back(p);
      say(!(await p.page.evaluate(() => !!document.querySelector('.shade'))) && (await seated(p)), `${p.name}: going back closes the panel`);
      await back(p);
      await shot(p, `back-${p === b ? 'guest' : 'host'}`);
      say((await has(p, question)) && (await seated(p)), `${p.name}: going back asks before leaving`);
      if (p === b) await press(p, stay);
      // whoever goes back at the question means it; the host keeps the match
      else break;
      await pause(300);
      say((await seated(p)) && !(await has(p, question)), `${p.name}: and can stay`);
    }
    await back(r.host);
    await until(() => has(r.host, '人机对战'), 'the host is on the first page');
    say((await kept(r))?.game, 'going back once more leaves, and the match is kept');
    await pause(1500);
    // the page is gone before it can answer
    await r.host.page.evaluate(() => history.back()).catch(() => {});
    await until(() => r.host.page.url() === 'about:blank', 'the host goes back to where they came from', 8000);
    say(true, 'from the first page one step leads out of the game');
    await sees(b, '房主已离开');
    await back(b);
    await until(() => has(b, '进房间'), 'the guest is out');
    say(true, 'when there is nothing to lose nobody is asked');
    await r.close();
  },
  /** One match, two tabs of the host: one of them deals, and friends go on at that one. Also where the other slept meanwhile. */
  async tabs() {
    const r = await room({ rounds: 4 });
    const b = await r.join('小丁丁');
    await r.begin();
    await until(async () => (await kept(r))?.game, 'a match is kept');
    const first = r.host;
    const second = async (page) => {
      page.on('pageerror', (e) => errors.push(`the other tab: ${e.stack ?? e.message}`));
      await ready(page);
      return { ...first, name: '阿庄, the other tab', page };
    };
    const deals = (p) => p.page.evaluate(() => !!document.querySelector('.hand .card'));
    const ask = '牌局正在另一个页面进行';
    const asked = async (p, how) => say(await sees(p, ask, 8000).then(() => true, () => false) && !(await deals(p)) && (await deals(first)), `${how}: the other tab asks, and does not deal`);
    // a tab that was copied takes along what the page remembers
    const [copy] = await Promise.all([first.context.waitForEvent('page'), first.page.evaluate(() => void window.open(location.href))]);
    const two = await second(copy);
    await asked(two, 'a copied tab');
    await pause(SHOTS ? 900 : 0);
    await shot(two, 'tabs-asked');
    await press(two, '取消', '.sheet.instead button').catch(() => {});
    say(!(await deals(two)) && (await deals(first)), 'whoever says no stays where they are');
    await copy.close();
    const typed = await first.context.newPage();
    await typed.goto(AT);
    const three = await second(typed);
    await press(three, '继续牌局');
    await asked(three, 'the address typed again');
    const seat = (await scene(b)).me;
    await press(three, '改在这里继续');
    await until(() => deals(three), 'the other tab has the match');
    await until(async () => !(await deals(first)), 'the first one has stopped');
    await sees(first, ask);
    say(true, 'the match goes over to the other tab, and the first one says where it is');
    r.host = three;
    r.people[0] = three;
    await agrees(r, b);
    say((await scene(b)).me === seat, 'the guest keeps seat and hand');
    await play(r.people, async () => (await scene(b)).look.log.length > 12);
    await agrees(r, b);
    say(true, 'and plays on with the host');
    // a tab that sleeps hears nothing: it learns of it when it wakes up, and must not write over the match
    if (where.browserType().name() === 'chromium') {
      const line = await three.context.newCDPSession(three.page);
      await line.send('Page.setWebLifecycleState', { state: 'frozen' });
      await press(first, '改在这里继续');
      await until(() => deals(first), 'the first tab has it back while the other one sleeps');
      r.host = first;
      r.people[0] = first;
      await agrees(r, b);
      const turns = async () => (await scene(b)).turn;
      const was = await turns();
      await play(r.people, async () => (await turns()) > was + 6);
      await agrees(r, b);
      const now = await turns();
      await line.send('Page.setWebLifecycleState', { state: 'active' });
      await until(async () => !(await deals(three)), 'who wakes up has stopped');
      await pause(2000);
      await agrees(r, b);
      say((await turns()) >= now && (await deals(first)), 'a tab that wakes up later changes nothing');
    }
    // the tab that deals is loaded anew: it goes on by itself, without a question
    await r.host.page.reload();
    await ready(r.host.page);
    await until(() => deals(r.host), 'it goes on after it was loaded anew');
    await agrees(r, b);
    say(!(await r.host.page.evaluate((t) => document.body.innerText.includes(t), ask)), 'and nobody is asked then');
    await r.close();
  },
  /** A room was open once; a match against robots after that is nobody else's business. */
  async once() {
    const r = await room();
    const { page } = r.host;
    await press(r.host, '离开');
    await press(r.host, '人机对战');
    await press(r.host, '开始', '.begin');
    await until(async () => (await kept(r))?.game, 'a match alone');
    await press(r.host, '菜单');
    await press(r.host, '保存并离开');
    await until(() => r.brokers.every((x) => !x.clients.size), 'the brokers are left');
    const said = r.brokers.map((x) => x.log.length).join();
    await press(r.host, '继续牌局');
    await page.waitForSelector('.hand .card');
    await pause(3000);
    await press(r.host, '菜单');
    say((await page.evaluate(() => document.querySelector('.sheet .menu').textContent.includes('邀请好友'))) && r.brokers.every((x) => !x.clients.size) && r.brokers.map((x) => x.log.length).join() === said, 'a match alone goes on without opening the room of another day');
    await press(r.host, '保存并离开');
    await press(r.host, '好友对战');
    await page.waitForSelector('.invitation');
    await pause(500);
    await page.reload();
    await ready(page);
    await page.waitForSelector('.invitation');
    say(!(await page.evaluate(() => document.querySelector('.hand'))) && !!(await kept(r))?.game, 'a room that is loaded anew before the match does not put an old one on its table');
    await r.close();
  },
  /** For earlier versions using the dedicated service, check both roles with just one channel left. */
  async shared() {
    for (const [i, dir] of OLD.entries()) for (const dealer of ['old', 'new']) {
      const what = `${dir.split('/').at(-2)}, the ${dealer} one deals`;
      const old = `${AT}old/${i}/`;
      const r = await room({ direct: false, one: true, ...(dealer === 'old' && { page: old }) });
      try {
        const b = await r.join('小丁', { page: dealer === 'old' ? AT : old });
        await r.begin();
        let n = 0;
        await play(r.people, () => ++n > 20);
        await agrees(r, b);
        await b.page.reload();
        await until(async () => (await scene(b))?.look, 'back');
        await agrees(r, b);
        const at = r.brokers.map((x) => [...x.clients].map((c) => c.who));
        say(!at[0].length && at[1].length === 2, `${what}: both meet on the surviving channel`);
        await play(r.people);
        say(await over(b) && await over(r.host), `${what}: a round to its end`);
      } finally { await r.close(); }
    }
  },
  /** Pages of older builds (OLD=folder,folder) in one room with this one, whichever side deals. Only when asked for. */
  async versions() {
    for (const [i, dir] of OLD.entries()) for (const dealer of ['old', 'new']) {
      const what = `${dir.split('/').at(-2)}, the ${dealer} one deals`;
      const old = `${AT}old/${i}/`;
      let r;
      try {
        r = await room(dealer === 'old' ? { page: old } : {});
        const b = await r.join('小丁', { page: dealer === 'old' ? AT : old });
        const c = await r.join('老魏', { page: old, direct: false });
        await r.begin();
        let n = 0;
        await play(r.people, () => ++n > 30);
        for (const p of [b, c]) await agrees(r, p);
        const typed = (q) => q.page.evaluate(() => (document.querySelector('.talk-button').click(), new Promise((ok) => setTimeout(() => (ok(/输入文字|写一句/.test(document.body.innerText)), document.querySelector('.talk-button').click()), 400))));
        if (await typed(r.host) && await typed(b) && await typed(c)) await writes(r, b);
        else say(true, `${what}: no typed messages in one of them`);
        const seat = (await scene(b)).me;
        await b.page.reload();
        await until(async () => (await scene(b))?.look, 'back');
        await agrees(r, b);
        say((await scene(b)).me === seat, `${what}: the same seat after loading anew`);
        await play(r.people);
        for (const p of r.people) await press(p, '下一副', '.result button');
        await until(async () => (await scene(b)).look?.round === 2, 'the second round');
        say(true, `${what}: a round and the next one`);
        await press(r.host, '菜单');
        await ends(r.host);
        await until(async () => !(await scene(b)).look, 'at the seats');
        await sends(r.host, '小丁');
        await until(() => b.page.evaluate(() => /房主把你移出了房间|房间已关闭|房主请你离座了|房间关了/.test(document.querySelector('.line')?.textContent)), 'told to have been sent away');
        say(true, `${what}: who is sent away is told`);
      } catch (e) {
        say(false, `${what}: ${e.message}`);
        for (const p of r?.people ?? []) await shot(p, `versions-${i}-${dealer}-${p.name}`);
      }
      await r?.close();
    }
  },
  /** Six people, three decks: a round and the next one with tribute, a page loaded anew, somebody who stays away, and a seventh at the door. */
  /** The room is closed, the match is gone on with later, and another room is opened. */
  async again() {
    for (const six of [false, true]) {
      const of = six ? 'six' : 'four';
      const r = await room({ flat: true, init: six ? SIX : undefined, view: { width: +(process.env.WIDTH ?? 844), height: process.env.WIDTH === '568' ? 320 : 390 } });
      const host = r.host;
      const seats = () => host.page.locator('.places .seat').count();
      const names = six ? ['小丁', '老魏', '阿梅', '大刘', '小周'] : ['小丁', '老魏', '阿梅'];
      for (const n of names) await r.join(n);
      await r.begin();
      let n = 0;
      await play(r.people, () => ++n > 20);
      const was = {};
      for (const p of r.people.slice(1)) was[p.name] = (await scene(p)).me;
      await press(host, '菜单');
      await ends(host);
      await press(host, '关闭房间');
      say((await seats()) === (six ? 6 : 4), `${of}: who has closed the room still has as many seats`);
      for (const p of r.people.slice(1)) await p.context.close();
      await press(host, '邀请好友');
      const same = until(async () => (await seats()) === (six ? 6 : 4) && host.page.evaluate(() => !!document.querySelector('.invitation')), 'another room', 10_000);
      say(await same.then(() => true, () => false), `${of}: another room is for as many again`);
      await press(host, '关闭房间');
      await press(host, '离开');
      await press(host, '继续牌局');
      await host.page.waitForSelector(six ? '.player.six' : '.table');
      await host.page.evaluate(() => (window.copied = '', navigator.clipboard.writeText = async (t) => void (window.copied = t)));
      await press(host, '菜单');
      if (six) say(!(await host.page.evaluate(() => /复盘|练牌/.test(document.body.textContent))), 'six: nothing of practice is at the table');
      await press(host, '邀请好友');
      await host.page.waitForSelector('.invitation .code:not(.off)');
      await shot(host, `again-invites-${of}`);
      await press(host, '复制链接');
      const link = await until(() => host.page.evaluate(() => window.copied), 'the new link');
      r.people.length = 1;
      // not in the order in which they sat down before
      for (const name of [...names].reverse()) {
        const p = await person(name, link, r.brokers, { face: 1, flat: true });
        r.people.push(p);
        await press(p, '进房间');
        const sits = await until(async () => (await scene(p))?.look, 'a seat', 15_000).then(() => true, () => false);
        say(sits, `${of}: ${name} sits in the match again`);
        if (!sits) break;
        say((await scene(p)).me === was[name], `${of}: and on the old seat`);
        await agrees(r, p);
      }
      if (r.people.length === names.length + 1 && (await scene(r.people.at(-1)))) {
        // the same room: everybody keeps their seat
        await host.page.reload();
        for (const p of r.people.slice(1)) {
          await until(async () => (await scene(p))?.seats.every((s) => s.kind === 'person' && s.here), `${p.name} sees everybody`);
          say((await scene(p)).me === was[p.name], `${of}: ${p.name} has the seat still when the host has loaded anew`);
          await agrees(r, p);
        }
        n = 0;
        await play(r.people, () => ++n > 20);
      }
      await r.close();
    }
  },
  async six() {
    const r = await room({ flat: process.env.REAL !== '1', init: SIX, view: { width: +(process.env.WIDTH ?? 844), height: process.env.WIDTH === '568' ? 320 : 390 } });
    const names = ['小丁', '老魏', '阿梅', '大刘', '小周'];
    for (const n of names.slice(0, 4)) await r.join(n);
    // the page that deals is told nothing over a line
    const w = r.people[1];
    say((await scene(w)).seats.map((s) => s.kind).sort().join() === 'person,person,person,person,person,robot', 'five sit there, and a robot has the last seat');
    await r.join(names[4]);
    const late = await person('来晚了', r.link, r.brokers, { face: 7 });
    await press(late, '进房间');
    await sees(late, '等');
    for (const p of r.people) await shot(p, `six-room-${p.name}`);
    await r.begin();
    say(true, 'six at the table, and a seventh waits at the door');
    await pause(4000);
    for (const p of r.people.slice(1)) await agrees(r, p);
    const hands = looks(await kept(r)).map((l) => l.hand);
    say(hands.every((h) => h.length === 27) && Object.values(Object.groupBy(hands.flat(), String)).every((x) => x.length === 3), 'three decks are dealt, 27 cards to each');
    for (const p of r.people) await shot(p, `six-table-${p.name}`);
    await until(() => Promise.all(r.people.slice(1).map(open)).then((x) => x.every(Boolean)), 'five direct connections');
    // three sit at the top, and the buttons leave them room also where one can talk
    for (const p of r.people) {
      const over = await until(() => p.page.evaluate(() => {
        const a = document.querySelector('.tools:has(.mic)')?.getBoundingClientRect();
        const all = [...document.querySelectorAll('.six.at2 .portrait, .six.at2 .about')].map((e) => [e.className, e.getBoundingClientRect()]);
        return a && [all.length, ...all.filter(([, b]) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2).map(([c]) => c)];
      }), 'the microphone');
      await shot(p, `six-buttons-${p.name}`);
      say(over.length === 1 && (process.env.REAL === '1' || over[0] === 6), `the buttons of ${p.name} lie over nobody: ${over}`);
    }
    let n = 0;
    await play(r.people, () => ++n > 40);
    const b = r.people[3], seat = (await scene(b)).me;
    await b.page.reload();
    await until(async () => (await scene(b))?.look, 'back');
    await agrees(r, b);
    say((await scene(b)).me === seat, 'the same seat and hand after loading anew');
    // somebody stays away when it is their turn
    const turn = async () => (await scene(w)).look.current;
    const c = r.people[4], gone = (await scene(c)).me;
    const url = c.page.url();
    await c.page.goto('about:blank');
    await until(async () => !(await scene(w)).seats[gone].here, 'the line of one is gone');
    const rest = r.people.filter((p) => p !== c);
    await play(rest, async () => (await turn()) === gone);
    const at = (await scene(w)).turn;
    await until(async () => (await scene(w)).turn > at, 'a robot plays for who is away', 20_000);
    say((await scene(w)).seats[gone].kind === 'person', 'a robot plays for who is away, and the seat stays theirs');
    await shot(r.host, 'six-away-host');
    await c.page.goto(url);
    await until(async () => (await scene(c))?.look, 'back at the table');
    say((await scene(c)).me === gone, 'who was away is at their seat again');
    await agrees(r, c);
    await play(r.people);
    await pause(1500);
    await shot(r.host, 'six-over');
    const practice = () => r.host.page.evaluate(() => /复盘|练牌/.test(document.body.textContent));
    say(!(await practice()), 'nothing of practice is at the end of a round of six');
    await press(r.host, '菜单');
    await sees(r.host, '结束牌局');
    say(!(await practice()), 'and not in the menu then');
    await press(r.host, '关闭');
    await until(() => r.host.page.evaluate(() => !document.querySelector('.shade')), 'the menu is closed');
    const first = (await scene(w)).look;
    say(first.result.order.length === 6 && new Set(await Promise.all(r.people.map(order))).size <= 2, `the round is over for all six, gain ${first.result.gain}`);
    for (const p of r.people) await press(p, '下一副', '.result button');
    await until(async () => (await scene(b)).look?.round === 2, 'the second round');
    const paid = await until(async () => { const l = (await scene(w)).look; return l.tribute.length || l.anti ? l : null; }, 'tribute or none');
    say(true, paid.anti ? 'nobody pays: all big jokers on one side' : `${paid.tribute.length} pay tribute`);
    for (const p of r.people.slice(1)) await agrees(r, p);
    await play(r.people);
    say((await scene(w)).look.result.order.length === 6, 'and the second round is played to its end');
    await secrets(r);
    await late.context.close();
    await r.close();
  },
  /**
   * A short match of as many people as there are seats, six or PLAYERS=4, over the brokers: one page is loaded anew, one
   * line breaks. At every moment what the host keeps, what each page was told and what it shows are held against the rules,
   * which are written down here once more. Only when asked for.
   */
  async whole() {
    const n = Number(process.env.PLAYERS ?? 6);
    const long = Number(process.env.ROUNDS ?? 4), direct = !!process.env.DIRECT;
    const r = await room({ direct, tempo: 0.05, init: `if (location.protocol !== 'about:' && !localStorage.getItem('guandan.setup')) localStorage.setItem('guandan.setup', '${JSON.stringify({ settings: { rules: { people: 4, rounds: long } } })}')` });
    // large and small phones at one table
    for (const [i, name] of ['小丁', '老魏', '大伟', '阿琴', '小满'].slice(0, n - 1).entries()) {
      if (i === 3) {
        // four sit there, and the host makes up their mind, twice
        const four = async (k) => {
          await until(async () => (await Promise.all(r.people.slice(1).map(scene))).every((s) => s?.seats.length === k), `everybody sees ${k} seats`);
          const all = await Promise.all(r.people.slice(1).map(scene));
          const sits = all[0].seats.map((x) => x.name);
          say(new Set(all.map((x) => x.me)).size === 3 && all.every((x, j) => x.seats[x.me].name === r.people[j + 1].name) && all[0].seats.filter((x) => x.kind === 'person' && x.here).length === 4, `${k} seats, the four still sit there: ${sits}`);
          for (const p of r.people) await until(() => p.page.evaluate((k) => document.querySelectorAll('.room .seat').length === k, k), `${p.name} is shown ${k} seats`);
        };
        await press(r.host, '六人');
        await four(6);
        say((await scene(r.people[1])).seats.filter((x) => x.kind === 'robot').length === 2, 'two robots take the two new seats');
        for (const p of r.people) await shot(p, `whole-four-of-six-${p.name}`);
        // one goes to a chair that is taken away again
        const sat = r.people[2];
        await sat.page.locator('.seat:has(.skill) .sitter').last().click();
        await until(async () => (await scene(sat)).me > 3, `${sat.name} sits on one of the two new chairs`);
        await press(r.host, '四人');
        await four(4);
        say(await r.host.page.evaluate(() => [...document.querySelectorAll('.begin')].some((b) => !b.disabled)), 'four can begin a game of four');
        await shot(r.host, 'whole-four-again');
        await press(r.host, '六人');
        await four(6);
      }
      await r.join(name, i % 2 ? {} : { view: { width: 568, height: 320 } });
    }
    const people = async () => (await scene(r.people[1])).seats.filter((s) => s.kind === 'person').length;
    await until(async () => (await people()) === n, `${n} people at the table`);
    const places = await Promise.all(r.people.slice(1).map(async (p) => (await scene(p)).me));
    say(new Set(places).size === n - 1 && (await scene(r.people[1])).seats.length === n, `${n} seats, everybody has one of their own: ${places}`);
    await r.begin();

    const bad = new Set();
    const wrong = (what) => bad.has(what) || (bad.add(what), say(false, what));
    const holds = (ok, what) => ok || wrong(what);
    const sum = (x) => x.reduce((a, b) => a + b, 0);
    const BOMB = [8, 9, 10];
    /** Who plays when, and who is out when, from the plays alone. */
    const follow = (look, at) => {
      const left = Array(n).fill(27);
      const after = (p) => { for (let k = 1; k <= n; k++) if (left[(p + k) % n]) return (p + k) % n; };
      const finished = [];
      let [turn, top] = [look.log[0]?.p, null];
      look.log.forEach(({ p, m }, i) => {
        holds(p === turn, `${at}: play ${i} is by seat ${p}, and it is the turn of ${turn}`);
        const leads = look.leads.includes(i);
        holds(leads === !top, `${at}: play ${i} ${leads ? 'begins a trick too early' : 'should begin a trick'}`);
        if (m.cards.length) {
          if (top && !BOMB.includes(m.kind)) holds(m.kind === top.m.kind && m.cards.length === top.m.cards.length, `${at}: play ${i} is of another kind than what it beats`);
          left[p] -= m.cards.length;
          top = { p, m };
          if (!left[p]) finished.push(p);
          holds(left[p] >= 0, `${at}: seat ${p} plays more than 27 cards`);
        } else holds(!leads && top, `${at}: play ${i} passes without need`);
        turn = after(p);
        // everybody else has passed: whoever was on top leads, or the next partner who still has cards
        const between = (a, b, c) => (b - a + n) % n <= (c - a + n) % n;
        if (top && !m.cards.length && (turn === undefined || turn === top.p || (!left[top.p] && between(p, top.p, turn)))) {
          turn = top.p;
          for (let k = 0; k < n / 2 && !left[turn]; k++) turn = (turn + 2) % n;
          if (!left[turn]) turn = after(top.p);
          top = null;
        }
      });
      const over = look.phase >= 2;
      holds(JSON.stringify(look.finished.slice(0, finished.length)) === JSON.stringify(finished), `${at}: out in the order ${finished}, and told as ${look.finished}`);
      if (!over && look.log.length) holds(look.current === turn, `${at}: seat ${look.current} is to play, and it should be ${turn}`);
      return left;
    };
    const rounds = new Map();
    /** With six: who pays whom after which order, what, and who begins. */
    const paid = (l, at, hands) => {
      const was = rounds.get(l.round - 1)?.result;
      if (!was || n !== 6) return;
      const [o, gifts, backs] = [was.order, l.tribute.filter((g) => !g.back), l.tribute.filter((g) => g.back)];
      const payers = (o[0] % 2 === o[1] % 2 && o[0] % 2 === o[2] % 2) ? o.slice(3) : o.slice(5);
      if (!l.log.length) {
        const big = sum(payers.map((p) => hands[p].filter((c) => c === 53).length)) + gifts.filter((g) => g.card === 53).length;
        holds(l.anti === (big === 3), `${at}: who should pay has ${big} big jokers, and tribute is ${l.anti ? 'refused' : 'paid'}`);
      }
      if (l.anti) holds(!l.tribute.length, `${at}: tribute is refused and paid`);
      else {
        holds(String(gifts.map((g) => g.from).sort()) === String([...payers].sort()), `${at}: ${gifts.map((g) => g.from)} pay after ${o}`);
        holds(String(gifts.map((g) => g.to).sort()) === String(o.slice(0, payers.length).sort()), `${at}: ${gifts.map((g) => g.to)} are paid after ${o}`);
        const worth = (c) => (c > 51 ? c : c >> 2 === l.level ? 51 : c >> 2);
        const by = o.slice(0, payers.length).map((to) => worth(gifts.find((g) => g.to === to).card));
        holds(by.every((w, i) => !i || by[i - 1] >= w), `${at}: the first does not get the greatest card: ${by}`);
        for (const b of backs) holds(gifts.some((g) => g.from === b.to && g.to === b.from) && b.card < 52 && (b.card >> 2) <= 8 && b.card >> 2 !== l.level, `${at}: ${b.card} comes back from ${b.from} to ${b.to}`);
      }
      if (l.phase === 1 && !l.log.length) {
        const begins = l.anti ? o[0] : gifts.find((g) => g.to === o[0]).from;
        holds(l.current === begins, `${at}: seat ${l.current} begins, and it should be ${begins}`);
        holds(l.anti || backs.length === gifts.length, `${at}: ${backs.length} of ${gifts.length} cards came back`);
      }
    };
    /** All hands at one moment. */
    const check = (all) => {
      const [a] = all;
      const at = `round ${a.round}, ${a.log.length} plays`;
      const over = a.phase >= 2;
      const hands = all.map((l, i) => (over ? a.rest[i] : l.hand));
      const cards = [...hands.flat(), ...a.log.flatMap((x) => x.m.cards)];
      holds(cards.length === 27 * n, `${at}: ${cards.length} cards instead of ${27 * n}`);
      const each = Array(54).fill(0);
      for (const c of cards) each[c]++;
      holds(each.every((k) => k === n / 2), `${at}: not every card is there ${n / 2} times: ${each}`);
      const left = follow(a, at);
      paid(a, at, hands);
      // while cards are given one has 26 or 28 for a moment
      if (a.phase === 1 || over) holds(hands.every((h, i) => h.length === left[i]), `${at}: hands of ${hands.map((h) => h.length)}, by the plays ${left}`);
      if (!a.log.length && a.phase === 1) holds(hands.every((h) => h.length === 27), `${at}: ${hands.map((h) => h.length)} cards at the beginning`);
      all.forEach((l, me) => {
        holds(l.me === me, `${at}: the look of seat ${me} is that of ${l.me}`);
        l.left.forEach((k, i) => holds(k === null ? hands[i].length > l.rules[2] && i !== me : k === hands[i].length, `${at}: seat ${me} is told that ${i} has ${k} cards, and it has ${hands[i].length}`));
        if (!l.out || over) return;
        const rank = (c) => (c > 51 ? c - 39 : c >> 2);
        const unseen = Array(15).fill(0);
        hands.forEach((h, i) => i !== me && h.forEach((c) => unseen[rank(c)]++));
        holds(String(l.out) === String(unseen), `${at}: seat ${me} counts ${l.out}, and ${unseen} are in the hands of others`);
      });
      const known = rounds.get(a.round) ?? { states: 0, tribute: [], result: null };
      known.states++;
      known.tribute = a.tribute.map((g) => `${g.from}${g.back ? ' back' : ''} to ${g.to}`);
      known.anti = a.anti;
      if (a.phase < 2) Object.assign(known, { level: a.level, banker: a.banker, fails: a.fails });
      if (a.result) known.result = a.result;
      rounds.set(a.round, known);
    };
    const result = ({ round, result: e, winner, fails }) => {
      holds(e.order.length === n && new Set(e.order).size === n, `round ${round}: the order is ${e.order}`);
      holds(e.team === e.order[0] % 2, `round ${round}: team ${e.team} wins, and seat ${e.order[0]} was first`);
      if (n === 6) {
        const points = [5, 4, 3, 3, 1, 0];
        const more = sum(points.filter((_, i) => e.order[i] % 2 === e.team)) * 2 - 16;
        const known = rounds.get(round);
        if (known?.level !== undefined) {
          const ace = known.level === 12 && known.banker >= 0, b = known.banker;
          const passes = ace && b === e.team && e.order[5] % 2 !== b;
          holds(!!e.passed === passes, `round ${round}: ${e.order}, level ${known.level} of ${b}: ${e.passed ? 'the ace is passed' : 'the ace is not passed'}`);
          if (ace && !passes) {
            known.failed = true;
            const k = known.fails[b] + 1;
            holds(fails[b] === k % 3 && (k < 3 || e.after[b] === 0), `round ${round}: failure ${k} at the ace: ${fails}, levels ${e.after}`);
          }
          if (passes) holds(e.over && winner === b, `round ${round}: the ace is passed by ${b}, and ${winner} wins`);
          else if (!(ace && b === e.team)) holds(e.after[e.team] === Math.min(12, e.before[e.team] + e.gain), `round ${round}: gain ${e.gain}, and levels ${e.before} to ${e.after}`);
        }
        holds(e.passed || e.gain === (more >= 7 ? 3 : more >= 4 ? 2 : more >= 1 ? 1 : 0), `round ${round}: ${e.order} gains ${e.gain}`);
      }
      holds(e.passed || e.reset || e.after[1 - e.team] === e.before[1 - e.team], `round ${round}: who has lost goes up: ${e.before} to ${e.after}`);
      if (e.over) holds(winner === 0 || winner === 1, `round ${round}: over without a winner`);
    };
    /** What a page was told, and what stands on it, at the same moment as what the host keeps. */
    const page = async (p, all) => {
      const s = await p.page.evaluate(() => {
        const s = window.scenes?.at(-1);
        if (!s?.look || !document.querySelector('.player')) return null;
        return { look: s.look, me: s.me, shown: [...document.querySelectorAll('.player')].map((e) => ({ at: Number((/\bs(\d)/.exec(e.className) ?? /\bat(\d)/.exec(e.className))[1]), ours: e.classList.contains('ours'), left: e.querySelector('.left b')?.textContent ?? null, name: e.querySelector('.name').textContent })), names: s.seats.map((x) => x.name || '空座位'), hand: document.querySelectorAll('.hand .card').length, counter: document.querySelector('.counter') && getComputedStyle(document.querySelector('.counter')).visibility,
          covered: (([a, all]) => a && all.some((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5))([document.querySelector('.nth')?.getBoundingClientRect(), [...document.querySelectorAll('.player:not(.at0) .left')].map((e) => e.getBoundingClientRect())]) };
      }).catch(() => null);
      const l = s && all[s.me];
      if (!l || s.look.round !== l.round || s.look.log.length !== l.log.length || s.look.tribute.length !== l.tribute.length || s.look.phase !== l.phase) return 0;
      const at = `${p.name}, round ${l.round}, ${l.log.length} plays`;
      for (const k of ['hand', 'left', 'finished', 'current', 'levels', 'log', 'leads']) holds(JSON.stringify(s.look[k]) === JSON.stringify(l[k]), `${at}: was told ${k} ${JSON.stringify(s.look[k])}, and it is ${JSON.stringify(l[k])}`);
      if (l.phase > 1) return 1;
      holds(!l.log.length || s.counter !== 'hidden', `${p.name}, round ${l.round}: somebody has played, and the counter is not seen`);
      holds(!s.covered, `${p.name}: which round it is lies under the cards of somebody`);
      holds(s.shown.length >= n - 1, `${at}: ${s.shown.length} players are seen`);
      holds(s.hand === l.hand.length, `${at}: ${s.hand} cards are seen in a hand of ${l.hand.length}`);
      for (const q of s.shown) {
        const seat = (s.me + q.at) % n;
        holds(q.name === s.names[seat], `${at}: ${q.name} is seen at place ${q.at}, where ${s.names[seat]} sits`);
        holds(q.ours === (q.at % 2 === 0), `${at}: ${q.name} is shown as ${q.ours ? 'a partner' : 'an opponent'}`);
        if (q.at && l.left[seat]) holds(q.left === String(l.left[seat]), `${at}: ${q.left} cards are shown for ${q.name}, who has ${l.left[seat]}`);
      }
      return 1;
    };
    let [stop, last, agreed, moved] = [false, '', 0, Date.now()];
    const watch = (async () => {
      while (!stop) {
        await pause(30);
        const k = await kept(r).catch(() => null);
        if (!k?.game) continue;
        if (k.game !== last) {
          [last, moved] = [k.game, Date.now()];
          const all = looks(k);
          check(all);
          if (all[0].result) result(all[0]);
        }
        const all = looks(k);
        // drawn a moment after it was told
        for (const p of r.people.slice(1)) agreed += (await kept(r).catch(() => null))?.game === k.game ? await page(p, all) : 0;
        if (Date.now() - moved > 60_000) {
          for (const p of r.people) await shot(p, `whole-stuck-${p.name}`);
          wrong('nothing moves for a minute');
          moved = Date.now();
        }
      }
    })();
    watch.catch((e) => wrong(`the watch: ${e.message}`));
    const now = async () => (await scene(r.people[1]).catch(() => null))?.look ?? null;
    const away = new Set();
    const step = player(r, n);
    const hand = async (p) => {
      while (!stop) {
        if (!away.has(p)) await step(p).catch((e) => /closed|navigat|context|detached|Timeout/i.test(e.message) || Promise.reject(e));
        await pause(60);
      }
    };
    const hands = r.people.map(hand);
    const within = (round) => until(async () => { const l = await now(); return l && l.round >= round && l.phase === 1 && l.log.length > 6; }, `round ${round}`, 15 * 60e3);
    const again = async (p, what, go) => {
      const seat = (await scene(p)).me;
      away.add(p);
      await go();
      await until(async () => (await scene(p).catch(() => null))?.look && !(await p.page.evaluate(() => !!document.querySelector('.line'))), `${p.name} is back`, 40_000);
      holds((await scene(p)).me === seat, `${p.name} sat at ${seat}, and now at ${(await scene(p)).me}`);
      away.delete(p);
      await agrees(r, p).then(() => say(true, `${what}: the same seat and hand`), (e) => wrong(`${what}: ${e.message}`));
    };
    await within(1);
    await shot(r.people[1], 'whole-play');
    const lines = async (what) => direct && (await until(() => Promise.all(r.people.slice(1).map(open)).then((x) => x.every(Boolean)), `${what}: direct connections`, 40_000).then(() => say(true, `${what}: five direct connections`), (e) => wrong(e.message)));
    await lines('from the beginning');
    const five = async (what) => {
      for (const p of r.people.slice(1)) {
        await until(() => p.page.evaluate(() => !document.querySelector('.line') && !!document.querySelector('.table, .live:not(.front)')), `${what}: ${p.name} is at the table`, 40_000).catch((e) => shot(p, `whole-lost-${p.name}`).then(() => wrong(e.message)));
        await agrees(r, p).catch((e) => wrong(`${what}: ${e.message}`));
      }
      say(true, `${what}: everybody is at the table`);
    };
    const at = async () => (await now()).log.length;
    if (n === 6) {
      // the page that deals
      const [seats, was] = [await Promise.all(r.people.slice(1).map(async (p) => (await scene(p)).me)), await at()];
      away.add(r.host);
      await r.host.page.reload();
      await ready(r.host.page);
      await five('the host loads anew');
      say(String(await Promise.all(r.people.slice(1).map(async (p) => (await scene(p)).me))) === String(seats) && ((await at()) >= was || (await now()).round > 1), 'the same seats, and no play is lost');
      await lines('the host has loaded anew');
      away.delete(r.host);
    }
    await within(2);
    await again(r.people[2], 'a page is loaded anew', async () => (await r.people[2].page.reload(), ready(r.people[2].page)));
    await within(3);
    await again(r.people.at(-1), 'a line is lost for 8 s', async () => {
      const gone = r.people.at(-1), { me } = await scene(gone);
      const here = async () => (await scene(r.people[1])).seats[me].here;
      for (const b of r.brokers) b.cut(gone.name, true);
      await pause(8000);
      await until(async () => !(await here()), 'the others see that one is gone', 30_000);
      for (const b of r.brokers) b.cut(gone.name, false);
      // the page itself may not have noticed anything yet
      const began = Date.now();
      await until(here, 'the others see that one is back', 60_000);
      say(true, `back after ${((Date.now() - began) / 1000).toFixed(1)} s`);
    });
    if (n === 6) {
      // one goes for good in the middle of a round, and somebody who comes late takes the chair
      const gone = r.people[3], seat = (await scene(gone)).me;
      await until(async () => (await now())?.phase === 1, 'a round goes on');
      away.add(gone);
      await pause(500);
      await press(gone, '菜单');
      await press(gone, '离开');
      await until(async () => (await scene(r.people[1])).seats[seat].kind === 'robot', 'a robot has the seat');
      say(true, `${gone.name} has left seat ${seat}`);
      await until(async () => (await now())?.log.some((x) => x.p === seat), 'the robot plays', 120_000);
      await shot(r.host, 'whole-robot-host');
      const late = await person('来晚了', r.link, r.brokers, { direct, face: 7 });
      await press(late, '进房间');
      await until(() => scene(late), 'who comes late is in');
      say((await scene(late)).me === seat, 'who comes late takes over from the robot');
      r.people[3] = late;
      await agrees(r, late).then(() => say(true, 'and its hand'), (e) => wrong(`who comes late: ${e.message}`));
      await shot(late, 'whole-late');
      await gone.context.close();
      hands.push(hand(late));
    }
    if (n === 6) {
      // the host goes, and comes back later
      await until(async () => { const l = await now(); return l?.phase === 1 && l.log.length > 6; }, 'a round goes on', 120_000);
      r.people.forEach((p) => away.add(p));
      await pause(1500);
      const [was, seats] = [await now(), await Promise.all(r.people.slice(1).map(async (p) => (await scene(p)).me))];
      await press(r.host, '菜单');
      await press(r.host, '保存并离开');
      await press(r.host, '暂停并离开');
      for (const p of r.people.slice(1)) await sees(p, '房主已离开');
      await shot(r.people[1], 'whole-host-gone');
      for (const p of r.people.slice(1)) await press(p, '等待房主');
      await pause(5000);
      await press(r.host, '继续牌局');
      await five('the host is back');
      const is = await now();
      say(String(await Promise.all(r.people.slice(1).map(async (p) => (await scene(p)).me))) === String(seats) && is.round === was.round && is.log.length === was.log.length, 'the same seats and the same moment when the host is back');
      await lines('the host is back');
      away.clear();
      moved = Date.now();
    }
    await until(async () => (await now())?.result?.over, 'the end of the match', 40 * 60e3);
    await pause(1500);
    stop = true;
    await Promise.all([watch, ...hands]);
    for (const p of r.people) await shot(p, `whole-end-${p.name}`);
    // the host keeps nothing of a match that is over: the last round as it was told
    const end = await Promise.all(r.people.slice(1).map(async (p) => (await scene(p)).look));
    for (const l of end) {
      follow(l, 'the last round');
      result(l);
      const cards = [...l.rest.flat(), ...l.log.flatMap((x) => x.m.cards)];
      holds(cards.length === 27 * n, `the last round: ${cards.length} cards instead of ${27 * n}`);
      holds(l.winner === end[0].winner && String(l.result.after) === String(end[0].result.after), 'not everybody was told the same end');
    }
    rounds.get(end[0].round).result = end[0].result;
    for (const [k, { states, tribute, anti, result: e, failed }] of rounds) console.log(`  round ${k}: ${states} moments, tribute ${anti ? 'refused' : tribute.join(', ') || 'none'}; out ${e?.order}, levels ${e?.before} to ${e?.after}${e?.passed ? ', passes the ace' : failed ? ', fails at the ace' : ''}`);
    say(rounds.size >= 4 && [...rounds.values()].some((x) => x.tribute.length || x.anti), `a match of ${rounds.size} rounds, with tribute`);
    say(!bad.size, `${sum([...rounds.values()].map((x) => x.states))} moments at the host, ${agreed} looks at pages: cards, counts, order and partners are right`);
    await secrets(r);
    await r.close();
  },
  /** Whoever opens a room without a name is asked for it there, and everybody can take another one: at the seats, and in the menu of a match. */
  async names() {
    for (const n of [4, 6]) {
      const view = { width: +(process.env.WIDTH ?? 844), height: +(process.env.HEIGHT ?? 390) };
      const r = await room({ called: '', view, flat: process.env.REAL !== '1', ...(n === 6 && { init: SIX }) });
      const b = await r.join('小丁', { called: '小丁' }), c = await r.join('老魏', { called: '老魏' });
      if (n === 6) for (const x of ['阿梅', '大刘', '小周']) await r.join(x, { called: x });
      const file = (what) => `names-${n}-${view.width}${process.env.REAL === '1' ? '-real' : ''}-${what}`;
      const reads = (p, text, no) => until(async () => { const names = (await scene(p))?.seats.map((x) => x.name) ?? []; return names.includes(text) && !names.includes(no); }, `${p.name} is told of ${text}`);
      await sees(b, '房主');
      await sees(r.host, '输入昵称');
      await pause(900);
      await shot(r.host, file('asked'));
      await press(b, '', '.self-name');
      await b.page.getByRole('textbox', { name: '游戏昵称' }).fill('去 死 吧');
      await b.page.keyboard.press('Enter');
      await sees(b, '请换一个昵称', 5000);
      say(await b.page.locator('.namer .send').isDisabled(), 'a filtered name cannot be submitted');
      await b.page.keyboard.press('Escape');
      await b.page.waitForSelector('.namer', { state: 'detached' });
      await reads(c, '小丁', '去 死 吧');
      const write = async (p, text) => {
        await press(p, '', '.self-name');
        await p.page.waitForSelector('.namer input');
        await p.page.locator('.namer input').fill(text);
        await pause(300);
        await shot(p, file(`writes-${text}`));
        await p.page.keyboard.press('Enter');
        await p.page.waitForSelector('.namer', { state: 'detached' });
      };
      await write(r.host, '阿庄');
      for (const p of r.people.slice(1)) await reads(p, '阿庄', '房主');
      await sees(b, '阿庄');
      say(true, `${n}: the host is asked for a name in the room, and all guests read it`);
      if (process.env.REAL === '1') {
        // in the real place one touches the egg itself
        const [x, y] = await b.page.evaluate(() => { const { head, foot } = JSON.parse(document.querySelector('canvas.world').stage.told).eggs[0]; return [(head[0] + foot[0]) / 2, (head[1] + foot[1]) / 2]; });
        await b.page.touchscreen.tap(x, y);
      } else await press(b, '', '.self-egg .egg');
      await b.page.waitForSelector('.wardrobe');
      await pause(900);
      await shot(b, file('wardrobe'));
      await press(b, '', '.self-tag');
      await b.page.locator('.namer input').fill('丁丁');
      await b.page.keyboard.press('Enter');
      await press(b, '完成');
      await sees(r.host, '丁丁');
      await reads(c, '丁丁', '小丁');
      say(!(await r.host.page.evaluate(() => /丁丁加入了|小丁离开了/.test(document.body.innerText))), `${n}: a guest takes another name at the seats, and nobody seems to have come or gone`);
      await pause(700);
      await shot(r.host, file('seats-host'));
      await shot(c, file('seats-guest'));
      await r.begin();
      await pause(1500);
      const anew = async (p, text) => {
        await p.page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.ariaLabel === '菜单').click());
        await p.page.waitForSelector('.sheet.settings .menu');
        await pause(500);
        await shot(p, file(`menu-${text}`));
        for (const label of ['屏蔽玩家', '离开']) {
          const inView = await p.page.evaluate((label) => {
            const body = document.querySelector('.settings .body').getBoundingClientRect();
            const e = [...document.querySelectorAll('.settings button')].find((x) => x.textContent.includes(label)).getBoundingClientRect();
            return e.top >= body.top && (e.top + e.bottom) / 2 + 8 <= body.bottom;
          }, label);
          say(inView, `${n}: ${label} is in sight in the menu of ${p.name}`);
        }
        await press(p, '个人设置', '.sides-of button');
        await p.page.locator('.sheet.settings .name-field input').fill(text);
        await shot(p, file(`menu-written-${text}`));
        // the panel is closed without leaving the field first
        await p.page.keyboard.press('Escape');
        await p.page.waitForSelector('.sheet.settings', { state: 'detached' });
      };
      await anew(r.host, '庄主');
      for (const p of r.people.slice(1)) await reads(p, '庄主', '阿庄');
      await anew(b, '丁老板');
      await sees(r.host, '丁老板');
      await reads(c, '丁老板', '丁丁');
      await pause(500);
      await shot(c, file('match'));
      say(true, `${n}: both take another name during the match, and all read it`);
      for (const p of r.people.slice(1)) await agrees(r, p);
      let k = 0;
      await play(r.people, () => ++k > 12);
      const seat = (await scene(b)).me;
      await b.page.reload();
      await until(async () => (await scene(b))?.look, 'back');
      say((await scene(b)).me === seat && (await scene(b)).seats[seat].name === '丁老板', `${n}: the seat and the new name are there after loading anew`);
      await r.close();
    }
  },
  /** Pages of other versions at one table with this one: the new name is read by all, whoever deals. */
  async oldnames() {
    for (const [i, dir] of OLD.entries()) for (const dealer of ['old', 'new']) {
      const what = `${dir.split('/').at(-1)}, the ${dealer} one deals`;
      const old = `${AT}old/${i}/`;
      const r = await room(dealer === 'old' ? { page: old } : {});
      const b = await r.join('小丁', { page: dealer === 'old' ? AT : old }), c = await r.join('老魏', { page: old });
      const mine = dealer === 'old' ? b : r.host;
      const takes = async (text) => {
        await press(mine, '', '.self-name');
        await mine.page.locator('.namer input').fill(text);
        await mine.page.keyboard.press('Enter');
      };
      await takes('新名字');
      for (const p of r.people) await sees(p, '新名字');
      await r.begin();
      let n = 0;
      await play(r.people, () => ++n > 15);
      await agrees(r, c);
      await mine.page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.ariaLabel === '菜单').click());
      await press(mine, '个人设置', '.sides-of button');
      await mine.page.locator('.sheet.settings .name-field input').fill('又一个');
      await mine.page.keyboard.press('Escape');
      for (const p of r.people.filter((p) => p !== mine)) await sees(p, '又一个');
      await play(r.people);
      say(!(await mine.page.evaluate(() => document.body.innerText.includes('新名字还没有同步'))), `${what}: everybody reads the new name, at the seats and in the match, and the round goes on to its end`);
      await r.close();
    }
  },
  /** The host gives the seat of somebody who is still there to another friend: to who waits at the door, and to who comes later. */
  async replace() {
    for (const n of (process.env.PEOPLE ?? '6,4').split(',').map(Number)) {
      const view = { width: +(process.env.WIDTH ?? 844), height: +(process.env.HEIGHT ?? 390) };
      const r = await room({ view, flat: process.env.REAL !== '1', ...(n === 6 && { init: SIX }) });
      for (const x of ['小丁', '老魏', '阿梅', '大刘', '小周'].slice(0, n - 1)) await r.join(x);
      const file = (what) => `replace-${n}-${view.width}${process.env.REAL === '1' ? '-real' : ''}-${what}`;
      const w = r.people[1], b = r.people[2], c = r.people[3];
      await r.begin();
      const late = await person('新来的', r.link, r.brokers, { face: 6, view, flat: process.env.REAL !== '1' });
      await press(late, '进房间');
      await sees(late, '正在观看');
      const turnOf = async (p) => { const s = await scene(w), me = (await scene(p)).me; return s.look.phase < 2 && s.look.current === me; };
      const ask = async (name) => {
        await r.host.page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.ariaLabel === '菜单').click());
        if (name === '老魏') {
          await pause(600);
          await shot(r.host, file('menu'));
          const rows = await r.host.page.evaluate(() => [...document.querySelectorAll('.menu .go .label')].map((x) => x.firstChild.textContent));
          say(rows[0] === '换人' && rows[1] === '邀请好友', `${n}: in the menu one finds 换人 and right below the link of the room`);
        }
        await press(r.host, '换人', '.go');
        await r.host.page.waitForSelector('.sheet.replace .whom');
        await pause(400);
        await shot(r.host, file(`list-${name}`));
        await press(r.host, name, '.whom');
        await pause(400);
      };
      // it is just their turn
      await play(r.people.filter((p) => p !== b), () => turnOf(b));
      const seat = (await scene(b)).me, hand = (await scene(b)).look.hand;
      await ask('老魏');
      await sees(r.host, '他的手牌由下一位好友接着打');
      await shot(r.host, file('asked'));
      await press(r.host, '移出房间', '.sheet.replace button');
      await until(async () => (await scene(late))?.look, 'the one at the door sits down');
      await sees(r.host, '新来的已入座', 4000);
      await shot(r.host, file('came'));
      await sees(b, '暂时不能再次加入');
      await shot(b, file('asked-to-leave'));
      const l = await scene(late);
      say(l.me === seat && same(l.look.hand, hand), `${n}: who waits at the door has the seat and the cards at once, in the middle of a turn`);
      await press(r.host, '回到牌桌');
      // the link does not lead them back
      await press(b, '返回首页');
      await b.page.goto('about:blank');
      await b.page.goto(r.link);
      await ready(b.page);
      await press(b, '进房间');
      await sees(b, '房主把你移出了房间');
      r.people.splice(2, 1, late);
      let k = 0;
      await play(r.people, () => ++k > 15);
      await play(r.people.filter((p) => p !== c), () => turnOf(c));
      await b.context.close();
      await pause(1500);
      // nobody is at the door now
      const then = (await scene(c)).me, cards = (await scene(c)).look.hand;
      await ask('阿梅');
      await press(r.host, '移出房间', '.sheet.replace button');
      await sees(r.host, '座位已空出');
      await shot(r.host, file('free'));
      await r.host.page.evaluate(() => (window.copied = ''));
      await press(r.host, '复制链接', '.sheet.replace button');
      say((await until(() => r.host.page.evaluate(() => window.copied), 'the link')) === r.link, `${n}: the link is there to copy`);
      // the same person by the same link
      await press(c, '返回首页');
      await c.page.goto('about:blank');
      await c.page.goto(r.link);
      await ready(c.page);
      await press(c, '进房间');
      await sees(c, '房主把你移出了房间');
      await pause(400);
      const s = await scene(w);
      say(s.seats[then].kind === 'robot', `${n}: a robot plays until somebody comes, and who was asked to leave does not get the seat`);
      const next = await person('后来的', r.link, r.brokers, { face: 5, view, flat: process.env.REAL !== '1' });
      await press(next, '进房间');
      await until(async () => (await scene(next))?.look, 'the next one is in');
      const x = await scene(next);
      say(x.me === then && x.look.hand.every((card) => cards.includes(card)), `${n}: who opens the link next has that seat and its cards`);
      await sees(r.host, '后来的已入座');
      await press(r.host, '回到牌桌');
      r.people.splice(3, 1, next);
      for (const p of r.people.slice(1)) await agrees(r, p);
      await play(r.people);
      say(true, `${n}: and the round is played to its end`);
      await c.context.close();
      await secrets(r);
      await r.close();
    }
  },
  /** Who was removed, and who is muted: with the same link, a new page, another seat, another name, and after the host has loaded anew. */
  // the host gives the room to a friend, whose page then deals under the same link
  async handover() {
    for (const n of (process.env.PEOPLE ?? '4,6').split(',').map(Number)) {
      const view = { width: +(process.env.WIDTH ?? 568), height: +(process.env.HEIGHT ?? 320) };
      const r = await room({ view, flat: process.env.REAL !== '1', ...(n === 6 && { init: SIX }) });
      for (const x of ['小丁', '老魏', '阿梅', '大刘', '小周'].slice(0, n === 4 ? 2 : 3)) await r.join(x);
      const [host, b, c] = r.people;
      const file = (what) => `handover-${n}-${view.width}${process.env.REAL === '1' ? '-real' : ''}-${what}`;
      const menu = async (p) => {
        await press(p, '菜单');
        await press(p, '移交房间');
      };
      const boss = async (p) => (await scene(p))?.seats.find((x) => x.host)?.name;
      const chairs = async (p) => (await scene(p)).seats.map((x) => x.name.replace(/（.*/, ''));
      const ready = () => Promise.all(r.people.map((p) => until(() => p.page.evaluate(() => {
        const b = [...document.querySelectorAll('.result button, button')].find((x) => /^(下一副|再来一场)/.test(x.textContent));
        b?.click();
        return !!b;
      }), `${p.name} is ready`)));
      // the page that deals is told nothing over a line
      const dealt = (round) => until(async () => (await Promise.all(r.people.filter((p) => p !== b).map((p) => scene(p)))).every((s) => s?.look?.round === round && !s.look.result), `round ${round} for everybody`, 30_000);
      // what the friend's page is told is kept, to look through it
      await b.page.evaluate(() => {
        window.given = [];
        const { parse } = JSON;
        JSON.parse = (t, f) => {
          const o = parse(t, f);
          if (o?.at === 'handover') {
            window.given.push(t);
            if (o.step === 'go' && window.dies) location.href = 'about:blank';
          }
          return o;
        };
      });
      const moves = async (from, to, when) => {
        await menu(from);
        await sees(from, '你留在自己的座位上');
        await pause(700), await shot(from, file('choose'));
        await press(from, to.name, '.whom');
        await sees(to, '请你接管房间');
        await pause(700), await shot(to, file('asked'));
        await sees(from, `等待${to.name}同意`);
        await press(to, '接管房间', '.sheet .button');
        await until(async () => (await Promise.all(r.people.filter((p) => p !== to).map(boss))).every((x) => x === to.name), `${when}: everybody sees the new host`, 40_000).catch(async (e) => { for (const p of r.people) await shot(p, file(`lost-${p.name}`)); throw e; });
        say(true, `${n}: ${when}, ${to.name} is the host for everybody`);
      };
      // the friend has a link of their own from another evening
      const own = await b.page.evaluate(async () => {
        const k = await crypto.subtle.exportKey('jwk', (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])).privateKey);
        localStorage.setItem('guandan.room', JSON.stringify(k));
        return k.d;
      });
      const keys = () => b.page.evaluate(() => [JSON.parse(localStorage.getItem('guandan.room') ?? 'null')?.d, JSON.parse(localStorage.getItem('guandan.borrowed') ?? 'null')?.room.d]);
      // ---- at the seats ----
      const sits = await chairs(c);
      await press(host, '设置');
      await press(host, '移交房间');
      await press(host, '小丁', '.whom');
      await sees(b, '请你接管房间');
      await press(b, '不接管');
      await sees(host, '没有同意接管');
      await pause(700), await shot(host, file('refused'));
      await press(host, '知道了');
      // ---- in a match ----
      // the robots are not all alike, and go along as they are
      await press(host, '', '.seat .skill');
      await press(host, '入门', '.skills button');
      await press(host, '关闭');
      const robots = async (p) => JSON.stringify((await scene(p)).seats.map((x) => x.kind === 'robot' && [x.level, x.name]));
      await until(async () => (await robots(c)).includes('[1,'), 'a robot of the first level');
      const played = await robots(c);
      await r.begin();
      await menu(host);
      await sees(host, '打完这一副才能移交');
      say(await host.page.evaluate(() => !document.querySelector('.whom')), `${n}: while a round is played nobody can be chosen`);
      await press(host, '关闭');
      await play(r.people);
      const was = await scene(c);
      const began = Date.now();
      await moves(host, b, 'between two rounds');
      say(Date.now() - began < 20_000, `${n}: it took ${Date.now() - began} ms`);
      const now = await scene(c);
      say(now.seats.every((s, i) => s.kind === was.seats[i].kind && (s.kind !== 'person' || s.name === was.seats[i].name)) && now.me === was.me, `${n}: everybody is on the old seat (${sits.length})`);
      say(await robots(c) === played && played.match(/\[\d/g).length === n - r.people.length, `${n}: the robots play on as well as before ${played}`);
      say(JSON.stringify(now.look.levels) === JSON.stringify(was.look.levels) && JSON.stringify(now.rounds) === JSON.stringify(was.rounds), `${n}: levels and rounds are as they were`);
      say(now.seats.filter((s) => s.kind === 'person').every((s) => s.id === was.seats.find((x) => x.name === s.name).id), `${n}: everybody is known by the same mark`);
      const secret = await host.page.evaluate(() => JSON.parse(localStorage.getItem('guandan.key')));
      const given = await b.page.evaluate(() => window.given);
      say(given.length >= 3 && !given.some((t) => t.includes(secret)), `${n}: the key of the first device is not in what was sent (${Math.max(...given.map((t) => t.length))} letters)`);
say(await host.page.evaluate(() => !JSON.parse(localStorage.getItem('guandan.table') ?? 'null')?.room), `${n}: no match of the first device leads back into the room meanwhile`);
      await until(() => host.page.evaluate(() => !localStorage.getItem('guandan.handed')), 'nothing is kept to take it back');
      const lent = await host.page.evaluate(() => JSON.parse(localStorage.getItem('guandan.room')).d);
      say((await keys())[0] === own && (await keys())[1] === lent, `${n}: the friend's own link is untouched, the other is only borrowed`);
      await pause(700), await shot(host, file('guest'));
      await ready();
      await dealt(2);
      say(true, `${n}: the next round is dealt`);
      await host.page.reload();
      await until(async () => (await scene(host))?.look?.hand.length, 'the first host is back in the match');
      say((await scene(host)).host === false, `${n}: who was the host and loads anew is a guest`);
      await b.page.reload();
      await until(async () => (await scene(c))?.look?.round === 2 && (await boss(c)) === '小丁' && (await c.page.evaluate(() => !document.querySelector('.line'))), 'the new host is back');
      if (n === 4) {
        const late = await r.join('阿梅');
        say((await until(() => scene(late), 'in'))?.me !== null, `${n}: another friend comes in by the same link`);
      }
      await play(r.people);
      // ---- back again ----
      await b.page.evaluate(() => (window.given = []));
      await moves(b, host, 'and back');
      // what it would take to have it back is dropped as soon as the other one has answered
      await pause(1000);
      const rest = await b.page.evaluate((d) => Object.keys(localStorage).filter((k) => localStorage[k].includes(d)), lent);
      say((await keys())[0] === own && !rest.length, `${n}: nothing of the room is left with the friend ${rest.join(' ')}`);
      await ready();
      await until(async () => (await scene(c)).look.round === 3, 'the third round');
      await play(r.people);
      // ---- it comes to nothing ----
      await c.page.evaluate(() => {
        const { parse } = JSON;
        JSON.parse = (t, f) => {
          const o = parse(t, f);
          if (o?.at === 'handover' && o.step === 'go') throw (location.href = 'about:blank', new Error('gone'));
          return o;
        };
      });
      const levels = (await scene(b)).look.levels;
      await menu(host);
      await press(host, '老魏', '.whom');
      await press(c, '接管房间', '.sheet .button');
      await sees(host, '正在移交房间', 20_000);
      await pause(700), await shot(host, file('passing'));
      await sees(host, '没有接管成功', 45_000);
      await until(async () => (await boss(b)) === '阿庄' && (await b.page.evaluate(() => !document.querySelector('.line'))), 'the others are back with the first host');
      say(JSON.stringify((await scene(b)).look.levels) === JSON.stringify(levels), `${n}: when the friend's page goes, the room comes back as it was`);
      await c.page.goto('about:blank');
      await c.page.goto(r.link);
      await until(() => c.page.evaluate(() => !!document.querySelector('.home, .front, .live, .table')), 'the page is there');
      if (await c.page.evaluate(() => [...document.querySelectorAll('button')].some((x) => x.textContent === '进房间'))) await press(c, '进房间');
      await until(async () => (await scene(c))?.seats.some((x) => x.host && x.name === '阿庄'), 'and the friend too');
      say((await scene(c)).me === was.me, `${n}: the friend has the old seat`);
      await r.close();
    }
  },
  /** Every panel of handing a room over, in English, on the smallest screen: nothing is cut off. */
  async lentwords() {
    const r = await room({ view: { width: 568, height: 320 } });
    const b = await r.join('Alexander'), c = await r.join('老魏');
    const { host } = r;
    for (const p of [b, host]) {
      await p.page.evaluate(() => localStorage.setItem('guandan.prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('guandan.prefs')), lang: 'en' })));
      await p.page.reload();
      // the host's own page is not told over a line
      await until(async () => (await p.page.evaluate(() => document.querySelector('.room header button')?.ariaLabel === 'Leave')) && (await scene(c))?.seats.filter((x) => x.kind === 'person' && x.here).length === 3 && (await c.page.evaluate(() => !document.querySelector('.line'))), `${p.name} is back`, 40_000);
    }
    const panel = async (p, title) => {
      await until(() => p.page.evaluate((title) => document.querySelector('.sheet h2')?.textContent === title, title), title, 40_000);
      await pause(700);
      await shot(p, `lent-en-${p === host ? 'host' : 'friend'}-${title.toLowerCase().replace(/[^a-z]+/g, '-')}`);
      const bad = await p.page.evaluate(() => {
        const s = document.querySelector('.sheet'), a = s.getBoundingClientRect();
        if (a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight) return 'the panel';
        // what does not fit can be scrolled to; nothing is wider than it may be
        return [s, ...s.querySelectorAll('h2, p, button, .label, small')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.textContent.slice(0, 40)).join(' | ');
      });
      say(!bad, `${title} ${bad}`);
    };
    const gives = async (p) => {
      await press(p, 'Settings');
      await press(p, 'Hand over the room');
    };
    await gives(host);
    await panel(host, 'Hand over the room');
    await press(host, 'Alexander', '.whom');
    await panel(host, 'Waiting for Alexander to agree');
    await panel(b, '阿庄 asks you to take over the room');
    await press(b, 'No, thanks', '.sheet .button');
    await panel(host, 'The room was not handed over');
    await press(host, 'Choose another friend');
    await press(host, 'Alexander', '.whom');
    await press(b, 'Take over the room', '.sheet .button');
    await until(async () => (await scene(c))?.seats.find((x) => x.host)?.name === 'Alexander' && (await host.page.evaluate(() => !document.querySelector('.line'))), 'the friend has the room', 40_000);
    await gives(b);
    await panel(b, 'Hand over the room');
    await press(b, 'Close', '.sheet button');
    await press(b, 'Leave', '.room header button');
    await pause(700);
    await shot(b, 'lent-en-friend-leaving');
    say(await b.page.evaluate(() => document.querySelector('.sheet')?.textContent.includes('Close the room and leave')), 'the friend is told that leaving closes the room');
    await host.page.goto(AT);
    await ready(host.page);
    await press(host, 'Play with friends');
    await panel(host, 'Alexander still has the room');
    await r.close();
  },
  // the room is only lent: whoever it belongs to has it again when nobody deals there, and the friend's page gives way
  async lent() {
    const r = await room({ view: { width: 568, height: 320 } });
    const b = await r.join('小丁'), c = await r.join('老魏');
    const { host } = r;
    const boss = async (p) => (await scene(p))?.seats.find((x) => x.host)?.name;
    const under = (name) => until(async () => (await boss(c)) === name && (await c.page.evaluate(() => !document.querySelector('.line'))), `老魏 is in the room of ${name}`, 40_000);
    const gives = async () => {
      await press(host, '设置');
      await press(host, '移交房间');
      await press(host, '小丁', '.whom');
      await press(b, '接管房间', '.sheet .button');
      await until(async () => (await boss(c)) === '小丁' && (await boss(host)) === '小丁' && (await host.page.evaluate(() => !document.querySelector('.line'))), 'the friend has the room', 40_000);
    };
    const copied = async (p) => {
      await p.page.evaluate(() => ((window.copied = ''), (navigator.clipboard.writeText = async (t) => void (window.copied = t))));
      await press(p, '复制链接');
      return until(() => p.page.evaluate(() => window.copied), 'the link');
    };
    const goes = async () => {
      await press(host, '离开', '.room header button');
      await pause(700);
      if (await host.page.evaluate(() => !!document.querySelector('.sheet'))) await press(host, '离开', '.sheet .button');
      await host.page.waitForSelector('.home, .front');
      await host.page.goto(AT);
      await ready(host.page);
    };
    const d = await host.page.evaluate(() => JSON.parse(localStorage.getItem('guandan.room')).d);
    const holds = () => b.page.evaluate((d) => JSON.stringify(localStorage).includes(d), d);
    await gives();
    say((await copied(b)) === r.link && !(await b.page.evaluate(() => !!document.querySelector('.renew'))), 'the friend invites by the same link, and cannot change it');
    // ---- the friend is there ----
    await goes();
    await press(host, '好友对战');
    await sees(host, '房间还在小丁那里', 30_000);
    await pause(700);
    await shot(host, 'lent-there');
    await press(host, '加入房间');
    await until(async () => (await boss(host)) === '小丁', 'in the own room as a guest', 30_000);
    say(true, 'whoever lent the room is told that the friend has it, and joins');
    // WebKit can check normal key removal, but only Chromium can pause a page with CDP.
    if (where.browserType().name() !== 'chromium') {
      try {
        say(await holds(), 'the friend has the borrowed key while hosting');
        await press(b, '关闭房间');
        await sees(c, '房间已关闭');
        say(!(await holds()), 'closing the borrowed room clears its key');
      } finally { await r.close(); }
      return;
    }
    // ---- the friend's phone sleeps ----
    const cdp = await b.context.newCDPSession(b.page);
    await cdp.send('Debugger.enable');
    await cdp.send('Debugger.pause');
    await goes();
    await press(host, '好友对战');
    await host.page.waitForSelector('.invitation .code:not(.off)', { timeout: 60_000 }).catch(async (e) => { await shot(host, 'lent-lost'); throw e; });
    say((await copied(host)) === r.link, 'nobody answers: the own link opens the room again');
    await under('阿庄');
    await cdp.send('Debugger.disable');
    await until(async () => (await boss(b)) === '阿庄', 'the friend is a guest now', 30_000);
    say(!(await holds()), 'the page that wakes up gives way, joins, and keeps no key');
    await pause(3000);
    say((await boss(c)) === '阿庄' && (await scene(c)).seats.filter((x) => x.kind === 'person' && x.here).length === 3, 'all three are in one room');
    // ---- the friend closes it ----
    await gives();
    say(await holds(), 'the friend has the key once more');
    await press(b, '关闭房间');
    await sees(c, '房间已关闭');
    say(!(await holds()), 'the friend closes the room, and keeps no key of it');
    await press(b, '邀请好友');
    await b.page.waitForSelector('.invitation .code:not(.off)');
    say((await copied(b)) !== r.link, 'a room that the friend opens then has another link');
    await sees(host, '房间已关闭');
    await press(host, '知道了');
    await host.page.goto(AT);
    await ready(host.page);
    const began = Date.now();
    await press(host, '好友对战');
    await host.page.waitForSelector('.invitation .code:not(.off)');
    say((await copied(host)) === r.link && Date.now() - began < 6000, `the link is its owner's again at once (${Date.now() - began} ms)`);
    await r.close();
  },
  // more than one page of a browser while the room goes to a friend, and more than one friend, one after the other
  async lentpages() {
    const boss = async (p) => (await scene(p))?.seats.find((x) => x.host)?.name;
    const under = (p, name) => until(async () => (await boss(p)) === name && (await p.page.evaluate(() => !document.querySelector('.line'))), `${p.name} is in the room of ${name}`, 60_000);
    const gives = async (from, to, where = '菜单') => {
      await press(from, where);
      await press(from, '移交房间');
      await press(from, to.name, '.whom');
      await press(to, '接管房间', '.sheet .button');
    };
    const another = async (p, url = AT) => {
      const page = await p.context.newPage();
      page.on('pageerror', (e) => errors.push(`${p.name}, the other tab: ${e.stack ?? e.message}`));
      await page.goto(url);
      await ready(page);
      return { ...p, page };
    };
    const cards = (p) => until(() => p.page.evaluate(() => !!document.querySelector('.hand .card')), `${p.name} has cards`, 30_000);
    const held = (p) => p.page.evaluate(() => ['table', 'other'].map((k) => JSON.parse(localStorage.getItem(`guandan.${k}`) ?? 'null')).map((m) => m && { friends: !!m.friends, room: !!m.room }));
    const o = { view: { width: 568, height: 320 } };
    {
      // ---- the friend's page goes, and the other page of the host has begun a match alone ----
      const r = await room(o);
      const b = await r.join('小丁');
      const { host } = r;
      await r.begin();
      await play(r.people);
      await b.page.evaluate(() => {
        const { parse } = JSON;
        JSON.parse = (t, f) => {
          const x = parse(t, f);
          if (x?.at === 'handover' && x.step === 'go') throw (location.href = 'about:blank', new Error('gone'));
          return x;
        };
      });
      const two = await another(host);
      await gives(host, b);
      await sees(host, '正在移交房间', 20_000);
      await press(two, '人机对战');
      await press(two, '开始', '.begin');
      await cards(two);
      await sees(host, '牌局正在另一个页面进行', 60_000);
      await play([two], async () => two.page.evaluate(() => document.querySelectorAll('.hand .card').length < 25));
      const both = await held(host);
      say(both.some((m) => m?.friends && m.room) && both.some((m) => m && !m.friends), `the match that comes back is kept beside the one alone: ${JSON.stringify(both)}`);
      await two.page.close();
      await press(host, '取消', '.sheet button').catch(() => {});
      await host.page.reload();
      await ready(host.page);
      await pause(700), await shot(host, 'lentpages-back');
      await press(host, '回到房间');
      await until(() => host.page.evaluate(() => document.body.innerText.includes('下一副')), 'the match is as it was', 30_000);
      const again = await another(b, r.link);
      await press(again, '进房间').catch(() => {});
      await until(async () => (await scene(again))?.look?.round === 1 && (await boss(again)) === '阿庄', 'the friend is back in it', 60_000);
      say(true, 'and it goes on behind the same link');
      await r.close();
    }
    {
      // ---- the friend goes on in another page, which was open before, and then in a new one ----
      const r = await room(o);
      const b = await r.join('小丁', { rounds: 8 });
      const { host } = r;
      await r.begin();
      await play(r.people);
      const two = await another(b);
      await b.page.bringToFront();
      await gives(host, b);
      await under(host, '小丁');
      const { levels } = (await scene(host)).look;
      await press(two, '人机对战');
      await press(two, '改在这里继续');
      // the line of the host to the first page breaks
      await pause(5000);
      await under(host, '小丁');
      const same = async () => JSON.stringify((await scene(host))?.look?.levels) === JSON.stringify(levels);
      await until(same, 'the same match');
      say(true, 'the other page of the friend goes on in the room that was lent');
      const mine = () => two.page.evaluate(() => JSON.parse(localStorage.getItem('guandan.setup') ?? 'null')?.settings.rules.rounds);
      say((await mine()) === 8, `the rules of the friend are not one's own for the next time: ${await mine()}`);
      await two.page.close();
      await b.page.close();
      await sees(host, '房主', 40_000);
      const three = await another(b, r.link);
      await until(() => three.page.evaluate(() => [...document.querySelectorAll('button')].some((x) => /回到|继续|进房间/.test(x.textContent))), 'the first page');
      await pause(700), await shot(three, 'lentpages-own');
      await three.page.goto('about:blank');
      await three.page.goto(AT);
      await ready(three.page);
      await press(three, '继续牌局');
      await until(async () => (await boss(host)) === '小丁' && (await host.page.evaluate(() => !document.querySelector('.line'))) && (await same()), 'the host is back in the match', 60_000);
      say(true, 'a page that was closed by mistake is opened again, and the match goes on in the same room');
      await r.close();
    }
    if (process.env.BROWSER === 'webkit') return console.log('  --  the rest needs Chromium');
    {
      // ---- the first friend sleeps, the host has the room again and gives it to somebody else ----
      const r = await room(o);
      const b = await r.join('小丁'), c = await r.join('老魏');
      const { host } = r;
      await gives(host, b, '设置');
      await under(c, '小丁');
      await under(host, '小丁');
      const cdp = await b.context.newCDPSession(b.page);
      await cdp.send('Debugger.enable');
      await cdp.send('Debugger.pause');
      // the lines of a phone that sleeps are dead: what is said meanwhile does not wait for it
      for (const x of r.brokers) x.cut('小丁', true);
      await host.page.goto('about:blank');
      await host.page.goto(AT);
      await ready(host.page);
      await press(host, '好友对战');
      await under(c, '阿庄');
      await gives(host, c, '设置');
      await under(host, '老魏');
      for (const x of r.brokers) x.cut('小丁', false);
      await cdp.send('Debugger.disable');
      await until(async () => (await boss(b)) === '老魏', 'the first friend is a guest of the second one', 60_000);
      await pause(3000);
      say((await boss(host)) === '老魏' && (await scene(host)).seats.filter((x) => x.kind === 'person' && x.here).length === 3, 'a friend who wakes up after the room has gone on to another one gives way: all three are in one room');
      const d = await host.page.evaluate(() => JSON.parse(localStorage.getItem('guandan.room')).d);
      say(!(await b.page.evaluate((d) => JSON.stringify(localStorage).includes(d), d)), 'and keeps no key');
      await r.close();
    }
  },
  // guests of older versions stay in the room while it goes to a friend: OLD=an older build/,another/
  async passed() {
    for (const i of OLD.keys()) {
      const r = await room({ view: { width: 568, height: 320 } });
      const b = await r.join('小丁'), c = await r.join('老魏', { page: `${AT}old/${i}/` });
      const before = (await scene(c)).me;
      await press(r.host, '设置');
      await press(r.host, '移交房间');
      await pause(700);
      await shot(r.host, `passed-${i}`);
      say(await r.host.page.evaluate(() => [...document.querySelectorAll('.whom')].map((x) => `${x.textContent} ${x.disabled}`).join()).then((x) => /老魏对方的版本不支持 true/.test(x) && /小丁移交 false/.test(x)), `old ${i}: only the page of this version can be chosen`);
      await press(r.host, '小丁', '.whom');
      await press(b, '接管房间', '.sheet .button');
      await until(async () => (await scene(c))?.seats.find((x) => x.host)?.name === '小丁', 'the older page is with the new host', 40_000);
      say((await scene(c)).me === before, `old ${i}: the older page has its seat with the new host`);
      await until(async () => (await scene(r.host))?.seats.find((x) => x.host)?.name === '小丁', 'the first host is back');
      await press(b, '开始', '.begin');
      await until(async () => (await scene(c)).look?.hand.length, 'the cards');
      await play(r.people);
      say(true, `old ${i}: a round is played to its end`);
      await r.close();
    }
  },
  async removed() {
    const loud = await browser('chromium', ...BEEP, '--autoplay-policy=user-gesture-required');
    for (const n of (process.env.PEOPLE ?? '4,6').split(',').map(Number)) {
      const view = { width: +(process.env.WIDTH ?? 844), height: +(process.env.HEIGHT ?? 390) };
      const r = await room({ at: loud, view, flat: process.env.REAL !== '1', ...(n === 6 && { init: SIX }) });
      for (const x of ['小丁', '老魏', '阿梅', '大刘', '小周'].slice(0, n - 1)) await r.join(x);
      const [host, b, c] = r.people;
      const file = (what) => `removed-${n}-${view.width}${process.env.REAL === '1' ? '-real' : ''}-${what}`;
      const again = async (p, page = p.page) => {
        await page.goto('about:blank');
        await page.goto(r.link);
        await ready(page);
        // a tab that was in the room goes back by itself
        if (!(await page.evaluate(() => sessionStorage.length))) await press({ ...p, page }, '进房间');
        return { ...p, page };
      };
      const types = async (p, text) => {
        // nobody says two things within a second
        await pause(1100);
        await p.page.evaluate(() => document.querySelector('.talk-button').click());
        await press(p, '输入文字');
        await p.page.locator('.writer input').fill(text);
        await p.page.keyboard.press('Enter');
      };
      const reads = (p, text) => p.page.evaluate((text) => document.body.innerText.includes(text), text);
      // ---- muted ----
      await Promise.all([b, c].map((p) => until(() => open(p), 'directly')));
      await r.begin();
      const ear = (p, who) => p.page.evaluate((who) => document.querySelector(`.ear[aria-label*="${who}"]`)?.className ?? null, who);
      await press(b, '打开麦克风');
      await until(async () => (await ear(c, '小丁')) !== null, 'an open microphone is seen');
      await press(c, '静音：小丁');
      await types(b, '第一句');
      await until(() => reads(c, '第一句'), 'the first words');
      await c.page.evaluate(() => document.querySelector('.talk-button').click());
      await press(c, '聊天记录');
      await press(c, '小丁', '.silence button');
      await c.page.keyboard.press('Escape');
      const quiet = async (p, when, text) => {
        await until(async () => (await ear(p, '小丁')) !== null, `${when}: the microphone is open`);
        await types(b, text);
        await until(() => reads(host, text), `${when}: the host reads it`).catch(async (e) => { for (const p of [host, b, c]) await shot(p, file(`lost-${p.name}`)); throw e; });
        await pause(300);
        const sound = await p.page.evaluate(() => window.voices.filter((a) => a.srcObject?.active && !a.muted).length);
        say(/off/.test(await ear(p, '小丁')) && !sound && !(await reads(p, text)), `${n}: ${when}, who is muted is neither heard nor read`);
      };
      await quiet(c, 'in the match', '第二句');
      await b.page.reload();
      await until(async () => (await scene(b))?.look, 'back');
      await until(() => open(b), 'directly again');
      await press(b, '打开麦克风');
      await quiet(c, 'after they have loaded anew', '第三句');
      // the link is opened from the chat once more, in a new tab, and the old tab is gone
      const tab = await c.context.newPage();
      const old = c.page;
      await again(c, tab);
      c.page = tab;
      await old.close();
      await until(async () => (await scene(c))?.look, 'in the new tab');
      await until(() => open(c), 'directly again');
      await quiet(c, 'in a new tab of the listener', '第四句');
      await host.page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.ariaLabel === '菜单').click());
      await ends(host);
      await host.page.waitForSelector('.begin');
      const at = (await scene(b)).me;
      const seat = (p, name) => p.page.evaluate((name) => [...document.querySelectorAll('.seat')].find((x) => x.textContent.includes(name)).querySelector('.sitter').click(), name);
      await seat(host, '小丁');
      await seat(host, '阿梅');
      await until(async () => (await scene(b)).me !== at, 'another seat');
      await r.begin();
      await quiet(c, 'on another seat', '第五句');
      await host.page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.ariaLabel === '菜单').click());
      await ends(host);
      await host.page.waitForSelector('.begin');
      // ---- removed ----
      const was = (await scene(b)).me;
      await sends(host, '小丁');
      const refused = async (p, when) => {
        await sees(p, '房主把你移出了房间', 20_000);
        await pause(1500);
        const s = await scene(c);
        say(!s.seats.some((x) => x.name.startsWith('小丁') || x.name === '换了名字'), `${n}: ${when}, who was removed is not in the room`);
      };
      await refused(b, 'at once');
      say(await b.page.evaluate(() => !document.querySelector('.mic.on') && window.calls.flatMap((x) => x.getSenders()).every((s) => s.track?.readyState !== 'live')), `${n}: and their microphone is closed`);
      await shot(b, file('told'));
      await shot(host, file('room'));
      const kinds = (await scene(c)).seats.map((x) => x.kind);
      say(kinds[was] === 'robot', `${n}: the seat is ${kinds[was]}`);
      await b.page.reload();
      await ready(b.page);
      if (await b.page.evaluate(() => [...document.querySelectorAll('button')].some((x) => x.textContent === '进房间'))) await press(b, '进房间');
      await refused(b, 'after loading anew');
      await b.page.evaluate(() => localStorage.setItem('guandan.prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('guandan.prefs')), name: '换了名字' })));
      const second = await b.context.newPage();
      await b.page.close();
      await again(b, second);
      b.page = second;
      await refused(b, 'in a new tab and by another name');
      await host.page.reload();
      await ready(host.page);
      await until(() => host.page.evaluate(() => !!document.querySelector('.begin')), 'the host is back');
      await until(() => c.page.evaluate(() => !document.querySelector('.line')), 'the others as well', 60_000);
      await again(b);
      await refused(b, 'after the host has loaded anew');
      // somebody else comes by the same link
      const friend = await person('新朋友', r.link, r.brokers, { face: 6, view, at: loud });
      await press(friend, '进房间');
      await until(() => scene(friend), 'a friend is in');
      say(true, `${n}: another friend comes in by the same link`);
      await press(friend, '离开');
      await until(async () => !(await scene(c)).seats.some((x) => x.name === '新朋友'), 'the friend has gone');
      await press(host, '已移出 1 人', '.dismiss');
      await host.page.waitForSelector('.sheet.replace .out');
      await pause(500);
      await shot(host, file('list'));
      await press(host, '允许加入');
      await until(() => host.page.evaluate(() => !document.querySelector('.sheet.replace .out')), 'nobody is removed any more');
      await host.page.keyboard.press('Escape');
      await again(b);
      await until(async () => (await scene(c)).seats.some((x) => x.name === '换了名字'), 'in again');
      say((await scene(b)).me === was && !(await host.page.evaluate(() => [...document.querySelectorAll('.dismiss')].some((x) => x.textContent.includes('已移出')))), `${n}: once the host allows it they are in again by the same link, on their seat`);
      await friend.context.close();
      await secrets(r);
      await r.close();
    }
    await loud.close();
  },
  /** Intercept the external link without submitting any data to the support service. */
  async report() {
    for (const lang of ['zh', 'en']) for (const [width, height] of [[568, 320], [390, 844]]) {
      const r = await room({ view: { width, height } });
      const b = await r.join('小丁');
      await b.page.evaluate((lang) => localStorage.setItem('guandan.prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('guandan.prefs')), lang })), lang);
      await b.page.reload();
      await until(() => scene(b), 'back');
      const name = lang === 'zh' ? '举报玩家' : 'Report a player';
      const seen = async (what) => {
        await until(() => b.page.evaluate((name) => document.querySelector('.sheet h2')?.textContent === name, name), what);
        await pause(500);
        await shot(b, `report-${what}-${lang}-${width}`);
        const out = await b.page.evaluate(() => { const s = document.querySelector('.sheet').getBoundingClientRect(); return s.left < 0 || s.right > innerWidth || s.top < 0 || s.bottom > innerHeight; });
        say(!out && (await b.page.evaluate((url) => document.querySelector('.sheet').textContent.includes(url), supportOrigin + '/')), `${lang} ${width}: from ${what}`);
        await checkContact(b, b.page.locator('.sheet .button.main'), lang === 'zh' ? '/#conduct' : '/en/#conduct');
        await b.page.keyboard.press('Escape');
      };
      await b.page.evaluate(() => [...document.querySelectorAll('button')].find((x) => ['设置', 'Settings'].includes(x.ariaLabel)).click());
      await press(b, name, '.go');
      await seen('room');
      await r.begin();
      await b.page.evaluate(() => document.querySelector('.talk-button').click());
      await press(b, lang === 'zh' ? '聊天记录' : 'Chat history', '.lately');
      await pause(400);
      await shot(b, `report-list-${lang}-${width}`);
      await press(b, name, '.silence button');
      await seen('messages');
      await r.close();
    }
  },
  /** Six with microphones: everybody hears the five others, each on a line of their own. */
  async voices() {
    const loud = await browser('chromium', ...BEEP, '--autoplay-policy=user-gesture-required');
    const r = await room({ at: loud, init: SIX });
    for (const n of ['小丁', '老魏', '阿梅', '大刘', '小周']) await r.join(n);
    await until(() => Promise.all(r.people.slice(1).map(open)).then((x) => x.every(Boolean)), 'five direct connections');
    await r.begin();
    for (const p of r.people) await press(p, '打开麦克风');
    for (const p of r.people) await until(() => p.page.evaluate(() => document.querySelectorAll('.ear').length === 5), `${p.name} sees five open microphones`);
    for (const p of r.people) {
      const heard = () => p.page.evaluate(() => {
        window.ears ??= new Set();
        for (const e of document.querySelectorAll('.ear.loud')) window.ears.add(e.ariaLabel);
        return window.ears.size;
      });
      await until(async () => (await heard()) === 5, `${p.name} hears all five`);
    }
    say(true, 'all six speak, and everybody hears the five others');
    await shot(r.host, 'six-voices');
    await r.close();
    await loud.close();
  },
  /** Six, and four of them speak: whoever deals has no microphone open and still passes the voices on. One speaker loads anew, one falls silent, one goes. */
  async four() {
    const loud = await browser('chromium', ...BEEP, '--autoplay-policy=user-gesture-required');
    const r = await room({ at: loud, init: SIX });
    for (const n of ['小丁', '老魏', '阿梅', '大刘', '小周']) await r.join(n);
    await until(() => Promise.all(r.people.slice(1).map(open)).then((x) => x.every(Boolean)), 'five direct connections');
    await r.begin();
    const ears = (p) => p.page.evaluate(() => [...document.querySelectorAll('.ear')].map((e) => [e.closest('.player').querySelector('.name').textContent, e.classList.contains('loud')]));
    /** Everybody sees and hears exactly the others who speak. */
    const hears = async (speakers, what) => {
      for (const p of r.people) {
        const want = String(speakers.filter((q) => q !== p).map((q) => q.name).sort());
        let all = [], heard = new Set();
        await until(async () => {
          all = await ears(p);
          for (const [name, on] of all) if (on) heard.add(name);
          return String(all.map((e) => e[0]).sort()) === want && String([...heard].sort()) === want;
        }, what, 30_000).catch(() => say(false, `${what}: ${p.name} should hear ${want}, sees ${all.map((e) => e[0])}, has heard ${[...heard]}`));
      }
      say(true, `${what}: ${speakers.map((p) => p.name)} speak, and everybody has been looked at`);
    };
    const [host, a, b, c, d, e] = r.people;
    for (const p of [a, b, c, d]) await press(p, '打开麦克风');
    await hears([a, b, c, d], 'four microphones');
    await shot(host, 'four-host');
    await shot(e, 'four-silent');
    await press(b, '关闭麦克风');
    await hears([a, c, d], 'one is silent');
    await press(b, '打开麦克风');
    await hears([a, b, c, d], 'and speaks again');
    await c.page.reload();
    await until(async () => (await scene(c).catch(() => null))?.look, 'back');
    // after loading anew a microphone is only open when it is asked for
    if (await c.page.evaluate(() => [...document.querySelectorAll('button')].some((x) => x.ariaLabel?.includes('打开麦克风')))) await press(c, '打开麦克风');
    await hears([a, b, c, d], 'one has loaded anew');
    await host.page.reload();
    await until(() => Promise.all(r.people.slice(1).map(open)).then((x) => x.every(Boolean)), 'five direct connections again');
    // a page that has just been loaded makes no sound before it is touched
    await host.page.mouse.click(422, 130);
    await hears([a, b, c, d], 'the host has loaded anew');
    await d.context.close();
    await until(async () => (await scene(a)).seats.some((x) => x.kind === 'person' && !x.here), 'one is gone');
    r.people.splice(4, 1);
    await hears([a, b, c], 'one has gone');
    await r.close();
    await loud.close();
  },
  /** A page of an older version opens the link of a room of six: it takes its seat, or reads that the versions do not match, and is not stuck. */
  async older() {
    for (const [i, dir] of OLD.entries()) {
      const r = await room({ init: SIX });
      const b = await person('小丁', `${AT}old/${i}/${r.link.slice(r.link.indexOf('#'))}`, r.brokers, { face: 1 });
      await press(b, '进房间');
      // one that knows six already has a seat like everybody else; the others are told, in the words of then or of now
      const six = readdirSync(join(dir, 'assets')).some((f) => f.endsWith('.js') && readFileSync(join(dir, 'assets', f), 'utf8').includes('六人三副牌'));
      if (six) await until(() => b.page.evaluate(() => document.querySelectorAll('.places .seat').length === 6), 'an older page that knows six has a seat among them', 30_000);
      else await until(() => b.page.evaluate(() => /版本不一致|版本对不上/.test(document.body.innerText)), 'an older page says that the versions do not match', 30_000);
      say(true, `${basename(dir)}: a page of before ${six ? 'sits at' : 'is told, at'} a table of six${six ? '' : ', that the versions do not match'}`);
      await b.context.close();
      await r.close();
    }
  },
  /** The host comes back on a version whose table the page of a guest cannot read: it is said, and a page that is old gets the new version by itself. */
  async strange() {
    const r = await room();
    const b = await r.join('小丁');
    await r.begin();
    let n = 0;
    await play(r.people, () => ++n > 8);
    const seat = (await scene(b)).me;
    await r.host.context.addInitScript(() => {
      const { stringify } = JSON;
      window.strange = !sessionStorage.getItem('plain');
      JSON.stringify = (x, ...a) => stringify(x?.at === 'scene' && window.strange ? { ...x, scene: { ...x.scene, settings: { ...x.scene.settings, recall: 'some' } } } : x, ...a);
    });
    await r.host.page.reload();
    await sees(b, '版本不一致', 30_000);
    await pause(3000);
    await shot(b, 'strange');
    await shot(r.host, 'strange-host');
    say(await b.page.evaluate(() => document.body.innerText.includes('版本不一致')), 'the guest reads that the versions do not match');
    await press(b, '知道了');
    await b.page.goto('about:blank');
    await b.page.goto(r.link);
    await ready(b.page);
    await press(b, '进房间');
    await sees(b, '版本不一致', 30_000);
    say(true, 'and again on the way in');
    await press(b, '知道了');
    // now it is the page of the guest that is old
    await b.page.route(/sw\.js/, async (q) => {
      await r.host.page.evaluate(() => (sessionStorage.setItem('plain', '1'), (window.strange = false)));
      await q.fulfill({ contentType: 'text/javascript', body: 'const FILES=[];' });
    });
    await b.page.goto('about:blank');
    await b.page.goto(r.link);
    await ready(b.page);
    await press(b, '进房间');
    await until(async () => (await scene(b).catch(() => null))?.look && !(await b.page.evaluate(() => !!document.querySelector('.line'))), 'in on the new version', 40_000);
    await agrees(r, b);
    say((await scene(b)).me === seat, 'an old page gets the new version by itself, and the guest has their seat');
    await play(r.people);
    await r.close();
  },
  /**
   * An evening of friends, MINUTES long (12): four pages play match after match, while phones are locked, lines change,
   * pages are loaded anew, opened twice, sent away. At every moment: the seat and hand that are theirs, no round lost,
   * nobody stuck. One of them has a bad line (BAD: ms there and back, and how many of 100 packets get lost), in Chromium
   * also directly, and now and then somebody looks at another page. Only when asked for.
   */
  async evening() {
    // matches of four rounds, so that several come to their end
    const r = await room({ flat: process.env.REAL !== '1', rounds: 4 });
    const began = Date.now();
    const minute = () => ((Date.now() - began) / 60e3).toFixed(1);
    const log = (what) => console.log(`  ${minute()} ${what}`);
    const names = ['小丁', '老魏', '大伟'];
    const line = process.env.BAD?.split(',').map(Number);
    const far = where.browserType().name() === 'chromium' ? '小丁' : '大伟';
    for (const n of names) await r.join(n, { ...(n === '大伟' && { direct: false }), ...(line && n === far && { weather: new Weather(...line) }) });
    await r.begin();
    let [match, last, moved, rounds, stop] = [0, null, Date.now(), 0, false];
    /** Seats whose hands each of them has seen, by match and round. */
    const seen = {};
    /** Results of matches, as each of them was told. */
    const ends = {};
    const asleep = new Set();
    const quiet = (e) => /closed|navigat|context|crash|detached|Timeout/i.test(e.message) || Promise.reject(e);
    const bad = new Set();
    const wrong = (what) => bad.has(what) || (bad.add(what), say(false, `${minute()} ${what}`));
    const watch = (async () => {
      while (!stop) {
        await pause(400);
        // after the last round nothing is kept, and the others may still be asleep
        if (asleep.size) moved = Math.max(moved, Date.now() - 45_000);
        if (!asleep.has(r.host)) await r.host.page.evaluate(() => JSON.parse(localStorage.getItem('guandan.table'))?.game ?? null).then((game) => {
          const l = game && looks({ game, chairs: [0] })[0];
          const now = l && { round: l.round, n: l.log.length, phase: l.phase };
          if (!now || (last && now.round === last.round && now.n === last.n && now.phase === last.phase)) return;
          if (last && now.round < last.round && now.round !== 1) wrong(`round ${last.round} is followed by ${now.round}`);
          if (last && now.round === last.round && now.n < last.n) wrong(`${last.n - now.n} plays of round ${now.round} are lost`);
          if (last && now.round > last.round + 1) wrong(`round ${now.round} after ${last.round}`);
          if (last && now.round < last.round) match++;
          if (last && now.round !== last.round) rounds++;
          [last, moved] = [now, Date.now()];
        }).catch(quiet);
        for (const p of r.people) if (!asleep.has(p)) await p.page.evaluate(() => {
          // between two pages there is none
          if (!window.scenes) return [];
          const all = window.scenes.filter((s) => s.look && s.me !== null).map((s) => [s.look.round, s.me, s.look.me, s.look.phase, s.look.hand.length, s.look.result?.over ? `${s.look.winner} ${s.look.round} ${s.look.result.after}` : '']);
          window.scenes.splice(0, window.scenes.length - 1);
          return all;
        }).then((all) => {
          for (const [round, me, of, phase, cards, end] of all) {
            if (end && ends[p.name]?.at(-1)?.[1] !== end) (ends[p.name] ??= []).push([match, end]);
            if (me !== of) wrong(`${p.name} sits at ${me} and sees the hand of ${of}`);
            if (phase > 1 || !cards) continue;
            const key = `${p.name} ${match}.${round}`;
            (seen[key] ??= new Set()).add(me);
            // the count of matches may be a moment late at the end of one
            if (seen[key].size > 1 && round > 1) wrong(`${key} saw the hands of ${[...seen[key]]}`);
          }
        }).catch(quiet);
        if (Date.now() - moved > 75_000 && !asleep.has(r.host)) {
          for (const p of r.people) await p.page.screenshot({ path: join(SHOTS ?? '/tmp', `evening-stuck-${p.name}.png`) }).catch(() => {});
          wrong('nothing moves for 75 s');
          moved = Date.now();
        }
      }
    })();
    const hands = r.people.map((p) => (async () => {
      while (!stop) {
        if (!asleep.has(p)) await act(p.page, { next: 'again' }).catch(quiet);
        await pause(150);
      }
    })());
    /** A phone is locked: the page stands still and its lines are cut. */
    const lock = async (p, ms) => {
      asleep.add(p);
      for (const b of r.brokers) b.cut(p.name, true);
      // nothing in the page runs while it waits for this answer
      await p.page.evaluate((ms) => {
        if (/apple/i.test(navigator.vendor)) window.calls.forEach((c) => c.close());
        for (const end = Date.now() + ms; Date.now() < end; ) {
          const x = new XMLHttpRequest();
          x.open('GET', `/sleep?${Math.min(5000, end - Date.now())}`, false);
          try { x.send(); } catch {}
        }
      }, ms);
      for (const b of r.brokers) b.cut(p.name, false);
      await p.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))).catch(quiet);
      asleep.delete(p);
    };
    /** Another tab: the page goes on, but nobody sees it. */
    const turns = (p, hidden) => p.page.evaluate((hidden) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
    /** Whether everybody else is told that this one is away. */
    const told = (p, away, what) => until(async () => {
      // what the host sees does not go over any line
      const at = p === r.host ? (await scene(b)).seats.findIndex((x) => x.host) : (await scene(p))?.me;
      for (const q of r.people) if (q !== p && q !== r.host && (!(await scene(q)) || (await scene(q)).seats[at]?.away !== away)) return false;
      return true;
    }, `${what}: ${p.name} is ${away ? 'away' : 'back'} for the others`, 30_000);
    const looksAway = async (p, what, meanwhile) => {
      asleep.add(p);
      // a card that is being played says that somebody is there
      await pause(800);
      try {
        await turns(p, true);
        await told(p, true, what);
        await meanwhile();
        await told(p, true, `${what}, still`);
      } finally {
        await turns(p, false);
        asleep.delete(p);
      }
      await told(p, false, what);
    };
    const back = async (p, what, ms = 40_000) => {
      const at = Date.now();
      try {
        await until(async () => p.page.evaluate(() => !document.querySelector('.line') && !!document.querySelector('.table, .live:not(.front)')).catch(() => false), what, ms);
        // the host's own scene does not go over any line
        if (p !== r.host) await agrees(r, p);
        log(`${what}: ${p.name} plays on after ${((Date.now() - at) / 1000).toFixed(1)} s`);
      } catch (e) {
        wrong(`${what}: ${e.message}`);
        await p.page.screenshot({ path: join(SHOTS ?? '/tmp', `evening-${what.replaceAll(' ', '-')}.png`) }).catch(() => {});
      }
    };
    const [b, c, d] = r.people.slice(1);
    const all = async (what) => { for (const p of r.people) await back(p, what); };
    const seat = async (p) => (await scene(p)).me;
    const rejoin = async (p, link = r.link) => { await p.page.goto('about:blank'); await p.page.goto(link); await ready(p.page); await press(p, '进房间'); };
    const things = {
      'a phone locked for 20 s': async (w) => (await lock(b, 20_000), back(b, w)),
      'a phone locked for two minutes': async (w) => (await lock(c, 120_000), back(c, w)),
      'two phones locked at once': async (w) => (await Promise.all([lock(b, 45_000), lock(d, 30_000)]), await back(b, w), back(d, w)),
      'the host in the background for 10 s': async (w) => (await lock(r.host, 10_000), all(w)),
      'the host in the background for a minute': async (w) => (await lock(r.host, 60_000), all(w)),
      'direct is over, the brokers carry it': async (w) => { await r.host.page.evaluate(() => window.calls.forEach((x) => x.close())); await pause(8000); return all(w); },
      'the host loads anew': async (w) => { asleep.add(r.host); await r.host.page.reload(); await ready(r.host.page); asleep.delete(r.host); return all(w); },
      'a guest loads anew': async (w) => (await c.page.reload(), back(c, w)),
      'leaves, the host loads anew, comes back': async (w) => {
        const was = await seat(b);
        asleep.add(b);
        await press(b, '菜单'); await press(b, '离开');
        await pause(1500);
        asleep.add(r.host); await r.host.page.reload(); await ready(r.host.page); asleep.delete(r.host);
        await rejoin(b); await until(async () => (await scene(b))?.look, 'in again'); asleep.delete(b);
        if (await seat(b) !== was) wrong(`${w}: seat ${was} became ${await seat(b)}`);
        return all(w);
      },
      'two tabs of one guest': async (w) => {
        const was = await seat(c);
        const second = await c.context.newPage();
        await second.goto(r.link); await ready(second);
        const p = { ...c, page: second };
        await press(p, '进房间');
        await until(async () => (await scene(p))?.look, 'the second tab plays');
        if (await seat(p) !== was) wrong(`${w}: seat ${was} became ${await seat(p)}`);
        await sees(c, '已在其他页面打开', 15_000);
        await pause(6000);
        if (!(await second.evaluate(() => !document.querySelector('.line')))) wrong(`${w}: the two tabs throw each other out`);
        await second.close();
        await press(c, '知道了');
        await rejoin(c);
        return back(c, w);
      },
      'looks away for a while': async (w) => { for (const p of [b, r.host, d]) await looksAway(p, w, () => pause(7000)); return all(w); },
      'looks away, and the line breaks': async (w) => {
        await looksAway(b, w, async () => {
          for (const x of r.brokers) x.cut(b.name, true);
          await b.page.evaluate(() => window.calls.forEach((x) => x.close()));
          await pause(6000);
          for (const x of r.brokers) x.cut(b.name, false);
          await until(() => b.page.evaluate(() => !document.querySelector('.line')), 'the line is back', 40_000);
        });
        return all(w);
      },
      'looks away, and the host loads anew': async (w) => {
        await looksAway(d, w, async () => {
          asleep.add(r.host); await r.host.page.reload(); await ready(r.host.page); asleep.delete(r.host);
          await until(() => d.page.evaluate(() => !document.querySelector('.line')), 'the line is back', 40_000);
        });
        return all(w);
      },
      'looks away, and is knocked for': async (w) => {
        await looksAway(c, w, async () => {
          const knock = () => r.host.page.evaluate(() => { const b = [...document.querySelectorAll('.waits button')][0]; b?.click(); return !!b; });
          const t = Date.now();
          // it may be the end of the round before it is their turn
          if (!(await until(knock, 'knocks', 50_000).catch(() => false))) return log(`${w}: it was not their turn`);
          await until(() => r.host.page.evaluate(() => !document.querySelector('.waits button')), 'the knock counts', 5000);
          log(`${w}: after ${((Date.now() - t) / 1000).toFixed(1)} s`);
        });
        return all(w);
      },
      'a fifth person': async (w) => {
        const e = await person('老五', r.link, r.brokers);
        await press(e, '进房间');
        await sees(e, '正在观看', 20_000);
        await e.context.close();
        return all(w);
      },
      'a broker dies and comes back': async (w) => { const x = r.brokers[Math.floor(Math.random() * r.brokers.length)]; x.die(); await pause(20_000); x.on = true; return all(w); },
      'one is sent away at the seats and comes back': async (w) => {
        asleep.add(r.host); asleep.add(b);
        const was = await seat(b);
        await press(r.host, '菜单'); await ends(r.host);
        await r.host.page.waitForSelector('.begin');
        last = null;
        await until(async () => !(await scene(b)).look, 'at the seats');
        await sends(r.host, b.name);
        await sees(b, '房主把你移出了房间', 15_000);
        await press(b, '返回首页');
        await press(r.host, '已移出', '.dismiss');
        await press(r.host, '允许加入');
        await r.host.page.keyboard.press('Escape');
        await rejoin(b);
        await until(() => scene(b), 'in again');
        if (await seat(b) !== was) wrong(`${w}: seat ${was} became ${await seat(b)}`);
        match++;
        await press(r.host, '开始', '.begin');
        asleep.delete(r.host); asleep.delete(b);
        return all(w);
      },
    };
    const end = began + Number(process.env.MINUTES ?? 12) * 60e3;
    for (let k = 0; Date.now() < end; k++) for (const [what, run] of Object.entries(things)) {
      if (Date.now() > end || (process.env.THING && !what.includes(process.env.THING))) continue;
      // it ends the match: not each time, or none would be played to its end
      if (what.startsWith('one is sent away') && k % 2 === 0 && !process.env.THING) continue;
      try { await run(what); } catch (e) { wrong(`${what}: ${e.message.split('\n')[0]}`); for (const p of r.people) await p.page.screenshot({ path: join(SHOTS ?? '/tmp', `evening-${k}-${p.name}.png`) }).catch(() => {}); asleep.clear(); }
      await pause(4000);
    }
    const before = moved;
    await until(() => moved !== before, 'it goes on to the end', 60_000).catch((e) => wrong(e.message));
    stop = true;
    await Promise.all([watch, ...hands]);
    for (const [who, all] of Object.entries(ends)) log(`${who} saw these matches end (match, winner, rounds, levels): ${all.map((x) => x.join(' ')).join(' | ')}`);
    // one who was asleep has missed some
    const whole = Math.max(0, ...Object.values(ends).map((x) => x.length));
    say(rounds > 3 && whole > 0, `${rounds} rounds in ${minute()} minutes, at least ${whole} matches to their end`);
    await secrets(r);
    await r.close();
  },
  /** The smallest screen with every button there is, both tables, both languages: nothing lies over anything else. */
  async small() {
    const loud = await browser('chromium', ...BEEP);
    const view = { width: 568, height: 320 };
    for (const flat of [true, false]) {
      const r = await room({ at: loud, flat, view });
      const b = await r.join('一二三四五六七八', { at: loud });
      await until(() => open(b), 'directly');
      await press(b, '避免回声');
      await press(b, '所有人都坐在一起', '.answers button');
      await until(() => b.page.evaluate(() => !!document.querySelector('.mic.quiet')), 'silent');
      await pause(400);
      await shot(b, `small-${flat ? 'plain' : 'real'}-sheet`);
      await b.page.touchscreen.tap(4, 316);
      await pause(900);
      await shot(b, `small-${flat ? 'plain' : 'real'}-room-guest`);
      await shot(r.host, `small-${flat ? 'plain' : 'real'}-room-host`);
      await b.page.evaluate(() => document.querySelector('.close-room, .same-room').click());
      await press(b, '没有人坐在一起', '.answers button');
      await until(() => b.page.evaluate(() => !document.querySelector('.mic.quiet')), 'apart');
      await b.page.reload();
      await ready(b.page);
      await until(() => open(b), 'directly');
      await r.begin();
      for (const lang of ['zh', 'en']) {
        for (const p of r.people) {
          await p.page.evaluate((lang) => localStorage.setItem('guandan.prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('guandan.prefs')), lang, counter: true })), lang);
          await p.page.reload();
          await ready(p.page);
          await p.page.waitForSelector('.tools .mic', { timeout: 30000 });
        }
        await until(async () => (await open(b)) && (await open(r.host)), 'directly again');
        // connected is not yet open: whoever presses in between is told that there is no way yet, and presses again
        for (const p of r.people) await until(() => p.page.evaluate(() => {
          const mic = document.querySelector('.mic');
          if (mic.matches('.off')) mic.querySelector('button').click();
          return mic.matches('.on');
        }), `the microphone of ${p.name}`);
        await Promise.all(r.people.map((p) => until(() => p.page.evaluate(() => !!document.querySelector('.ear.loud')), `${p.name} hears the other`)));
        for (const p of r.people) {
          const bad = await p.page.evaluate(() => {
            // the longest name there can be, on every seat
            for (const n of document.querySelectorAll('.who .tag b, .about .name')) n.textContent = '一二三四五六七八';
            const all = ['.tools', '.scores, .levels', '.counter', '.tag, .about', '.sorting'].flatMap((q) => [...document.querySelectorAll(q)].map((e) => [q, e.getBoundingClientRect(), e]));
            const out = all.filter(([, r]) => r.width && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)).map(([q]) => `${q} out of the page`);
            all.forEach(([q, a, e], i) => all.slice(i + 1).forEach(([p, b, f]) => {
              const [w, h] = [Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)];
              if (w > 2 && h > 2 && !e.contains(f) && !f.contains(e)) out.push(`${q} and ${p} ${Math.round(w)}x${Math.round(h)}`);
            }));
            return out;
          });
          const name = `${flat ? 'plain' : 'real'} ${lang} ${p === b ? 'guest' : 'host'}`;
          await shot(p, `small-${name.replaceAll(' ', '-')}`);
          say(!bad.length, `568 x 320, ${name} ${bad.join('; ')}`);
        }
      }
      await r.close();
    }
    await loud.close();
  },
  /** Somebody in an egg of their own, where nothing may be looked up: they type, load anew, and are away for a while. */
  async guest() {
    for (const [flat, direct, width, height] of [[false, true, 568, 320], [true, false, 568, 320], [false, false, 390, 844]]) {
      const view = { width, height }, look = 's9h11b9g1';
      const r = await room({ flat, direct, view, recall: 'none' });
      const b = await r.join('小丁', { look });
      const what = `${width}x${height}${flat ? ' plain' : ''}${direct ? '' : ', relayed'}`;
      await r.begin();
      const seat = (await scene(b)).me;
      const dressed = (p) => until(() => p.page.evaluate(([seat, look, seen]) => {
        const s = window.scenes.at(-1);
        const stage = document.querySelector('canvas.world')?.stage;
        return stage ? stage.eggs.some((e) => e.look === seen && e.shell) : !s || s.seats[seat].look === look;
      }, [seat, look, lookOf({ face: 1, look })]), `${p.name} sees the look`);
      const blind = async (p) => {
        const s = await scene(p);
        return !s?.look?.result && s?.look && (s.look.leads.length > 1 || s.look.out || s.look.rest);
      };
      const write = async (p, text) => {
        const spot = await until(() => p.page.evaluate(() => {
          const b = document.querySelector('.talk-button');
          const q = b?.getBoundingClientRect();
          return q?.width && b.contains(document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2)) && [q.left + q.width / 2, q.top + q.height / 2];
        }), 'the button for talking');
        await p.page.touchscreen.tap(...spot);
        await press(p, '输入文字');
        await p.page.waitForSelector('.writer input:focus');
        await p.page.keyboard.type(text);
        await p.page.keyboard.press('Enter');
      };
      const hears = (p, text) => until(() => p.page.evaluate((text) => [...document.querySelectorAll('.says.typed, .bubble.typed')].some((x) => x.textContent === text), text), `${p.name} reads ${text}`);
      await dressed(r.host);
      await write(b, '来了 1 2 3');
      await hears(r.host, '来了 1 2 3');
      await write(r.host, '好 h p');
      await hears(b, '好 h p');
      say(true, `${what}: in a look of their own, and both type`);
      await play(r.people, async () => (await scene(b)).look.gone > 8);
      say(!(await blind(b)) && !(await b.page.evaluate(() => document.querySelector('.counter, [aria-label="回看出牌"], [aria-label="记牌器"]'))), 'nothing can be looked up');
      await b.page.reload();
      await until(async () => (await scene(b))?.look, 'back');
      await agrees(r, b);
      await dressed(b);
      await dressed(r.host);
      await write(b, '我又来了');
      await hears(r.host, '我又来了');
      say((await scene(b)).me === seat && !(await blind(b)), 'after loading anew: the same seat, hand and look, still nothing to look up, and they type again');
      await b.page.goto('about:blank');
      await until(() => r.host.page.evaluate(() => document.body.innerText.includes('掉线了')), 'the host sees that they are away');
      await shot(r.host, `away-${width}${flat ? '-plain' : ''}`);
      await write(r.host, '人呢');
      await play([r.host], async () => (await kept(r))?.game && looks(await kept(r))[0].log.length > 40);
      await b.page.goto(r.link);
      await ready(b.page);
      if (!(await scene(b))) await press(b, '进房间').catch(() => {});
      await until(async () => (await scene(b))?.look, 'back again');
      await agrees(r, b).catch((e) => say(false, e.message));
      await until(() => r.host.page.evaluate(() => !document.body.innerText.includes('掉线了')), 'the host sees that they are back');
      say((await scene(b)).me === seat, 'after a while away they have their seat and hand again');
      await play(r.people);
      await until(async () => (await over(b)) && (await over(r.host)), 'the end for both');
      say(true, 'and the round comes to its end');
      await secrets(r);
      await r.close();
    }
  },
  /** Bad networks, measured: how long until somebody is in, and until a move has arrived. */
  async weather() {
    const some = process.env.CASES?.split(',');
    const sum = (x) => {
      const a = [...x].sort((p, q) => p - q);
      return a.length ? `${a[a.length >> 1]} / ${a[Math.floor(a.length * 0.9)]} / ${a.at(-1)}` : '-';
    };
    /** From one page to the other: middle, nine of ten, worst. */
    const post = async (r, b) => {
      const [h, g] = [await r.host.page.evaluate(() => window.post), await b.page.evaluate(() => window.post)];
      const way = (from, a, to, z) => from.filter((p) => p[0] === a).flatMap(([, turn, t]) => to.filter((q) => q[0] === z && q[1] === turn).map((q) => q[2] - t));
      return { down: way(h, 'told', g, 'came'), up: way(g, 'asks', h, 'asked') };
    };
    const reads = (p) => p.page.evaluate(() => document.querySelector('.line, .slow')?.innerText.replaceAll('\n', ' ') ?? '');
    const moves = (r, n) => play(r.people, async () => (await scene(r.people[1])).look.log.length >= n);
    const go = async (name, { guest = [0, 0], host, direct = true, before = () => {}, then } = {}) => {
      if (some && !some.includes(name.split(' ')[0])) return;
      const r = await room({ tempo: 0.6, direct, ...(host && { weather: new Weather(...host) }) });
      await before(r);
      const began = Date.now();
      const b = await r.join('小丁', { weather: new Weather(...guest) });
      const met = direct ? await until(() => open(b), 'directly', 40_000).then(() => Date.now() - began, () => null) : null;
      await r.begin();
      await until(async () => (await scene(b))?.look, 'the table');
      await moves(r, 30);
      await pause(3000);
      const { down, up } = await post(r, b);
      say(true, `${name}: in ${b.took} ms, direct ${met ?? '-'} ms, to the guest ${sum(down)} (${down.length}), to the table ${sum(up)} (${up.length})`);
      await then?.(r, b);
      await r.close();
    };
    /** After something has happened: until the guest gets a scene again, until it is direct again, what they read. */
    const back = async (r, b, what, direct = true) => {
      const t = Date.now();
      await b.page.evaluate(() => (window.heard = window.scenes.length));
      const calls = await b.page.evaluate(() => window.calls.length);
      let [came, met, read] = [null, null, []];
      const playing = play(r.people, () => came !== null && (met !== null || !direct) || Date.now() - t > 90_000).catch(() => {});
      while (Date.now() - t < 90_000 && (came === null || (direct && met === null))) {
        came ??= (await b.page.evaluate(() => window.scenes.length > window.heard)) ? Date.now() - t : null;
        met ??= (await b.page.evaluate((n) => window.calls.slice(n).some((c) => c.connectionState === 'connected'), calls)) ? Date.now() - t : null;
        const line = await reads(b);
        if (line !== (read.at(-1)?.[1] ?? '')) read.push([Date.now() - t, line]);
        await pause(50);
      }
      await playing;
      say(came !== null, `${what}: news after ${came} ms, direct after ${met} ms; the guest reads ${JSON.stringify(read)}`);
    };
    await go('calm');
    await go('a 300 ms, 5 %', { guest: [300, 5] });
    await go('b 800 ms, 5 %', { guest: [800, 5] });
    await go('c 800 ms, 20 %', { guest: [800, 20] });
    await go('d 800 ms, 20 %, relayed', { guest: [800, 20], direct: false });
    for (const direct of [true, false]) await go(`e no network for 30 s${direct ? '' : ', relayed'}`, { guest: [60, 0], direct, async then(r, b) {
      b.weather.out = true;
      await b.feel();
      const playing = play([r.host], () => !b.weather.out).catch(() => {});
      const read = [];
      for (const t = Date.now(); Date.now() - t < 30_000; await pause(100)) {
        const line = await reads(b);
        if (line !== (read.at(-1)?.[1] ?? '')) read.push([Date.now() - t, line]);
      }
      say(true, `  meanwhile the guest reads ${JSON.stringify(read)}`);
      b.weather.out = false;
      await b.feel();
      await playing;
      await back(r, b, '  the network is back', false);
    } });
    for (const direct of [true, false]) await go(`f another network${direct ? '' : ', relayed'}`, { guest: [60, 0], direct, async then(r, b) {
      for (const x of r.brokers) for (const c of x.clients) if (c.weather === b.weather) c.lost = true;
      if (direct) {
        // the old way is dead until somebody looks for a new one
        await b.page.exposeFunction('calling', () => b.feel());
        await b.feel(100);
      }
      await back(r, b, '  nobody said that the old one is gone', direct);
    } });
    await go('g one route refuses', { before: (r) => r.brokers.slice(0, 1).forEach((x) => x.die()) });
    await go('h one route says nothing', { before: (r) => r.brokers.slice(0, 1).forEach((x) => (x.silent = 'mute')) });
    await go('i one route passes nothing on', { direct: false, before: (r) => r.brokers.slice(0, 1).forEach((x) => (x.silent = 'deaf')) });
    await go('j the broker in use falls silent', { direct: false, async then(r, b) {
      const n = r.brokers.map((x) => x.log.length);
      r.brokers[n.indexOf(Math.max(...n))].silent = 'mute';
      const was = (await post(r, b)).down.length;
      await play(r.people, async () => (await scene(b)).look.log.length >= 60);
      await pause(3000);
      const { down } = await post(r, b);
      say(true, `  to the guest after that ${sum(down.slice(was))} (${down.length - was})`);
    } });
    // each time the table says that it is there again, and the guests see whether their line still holds
    await go('k a line of the host comes and goes', { guest: [800, 20], direct: false, async then(r, b) {
      await b.page.evaluate(() => setInterval(() => {
        const lost = !!document.querySelector('.line');
        if (lost && !window.was) window.breaks = (window.breaks ?? 0) + 1;
        window.was = lost;
      }, 50));
      // nobody plays meanwhile: then only the answer to that question can come
      for (let i = 0; i < 12; i++) {
        r.brokers[i % 2].cut(r.host.name, true);
        await pause(300);
        r.brokers[i % 2].cut(r.host.name, false);
        await pause(5700);
      }
      const n = await b.page.evaluate(() => window.breaks ?? 0);
      say(n < 2, `  the line of the guest was given up ${n} times in 12`);
    } });
  },
  /** The real place, for looking at it. */
  async solid() {
    const loud = await browser('chromium', ...BEEP);
    for (const [width, height] of [[568, 320], [844, 390], [1180, 820]]) {
      const r = await room({ flat: false, view: { width, height } });
      const p = await person('小丁', r.link, r.brokers, { at: loud, flat: false, view: { width, height }, face: 3 });
      await pause(1500);
      await shot(r.host, `host-${width}`);
      await shot(p, `guest-${width}`);
      await press(p, '进房间');
      await until(() => scene(p), 'in');
      await pause(1500);
      await until(() => open(p), 'directly');
      await press(p, '打开麦克风');
      await until(() => r.host.page.evaluate(() => !!document.querySelector('.ear.loud')), 'heard');
      await shot(r.host, `host2-${width}`);
      await shot(p, `guest2-${width}`);
      r.people.push(p);
      await r.begin();
      await pause(6000);
      await shot(r.host, `host3-${width}`);
      await shot(p, `guest3-${width}`);
      r.people.pop();
      await p.context.close();
      await r.close();
    }
    await loud.close();
    say(true, 'pictures taken');
  },
};
for (const [name, run] of Object.entries(T)) {
  if (only.length ? !only.includes(name) : ['solid', 'live', 'dedicated', 'evening', 'versions', 'older', 'weather', 'whole', 'report'].includes(name)) continue;
  console.log(name);
  const began = Date.now();
  const r = await run();
  if (r) {
    await secrets(r);
    await r.close();
  }
  console.log(`  ${Math.round((Date.now() - began) / 1000)} s`);
}
await where.close();
server.close();
done('rooms on the web');
