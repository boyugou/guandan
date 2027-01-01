// Rooms that a plain web page opens, in real browsers: in by the link, whole rounds, pages loaded anew, brokers that die,
// no direct connection, strangers, and whether anything that leaves a page can be read by somebody it was not meant for.
//   node tests/browser/web.mjs [the folder of a build] [direct relay …]        BROWSER=webkit for the other engine
import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { act, browser, done, errors, ready } from './player.mjs';
import { Broker, detour } from './broker.mjs';

const [root = 'dist', ...only] = process.argv.slice(2);
const SHOTS = process.env.SHOTS;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer((q, a) => {
  const path = decodeURIComponent(q.url.split('?')[0]);
  const file = join(root, path === '/' ? 'index.html' : path);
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
  const all = [0, 1, 2, 3].map((s) => JSON.parse(Buffer.from(x.memory.buffer, ...((n) => [x.gd_answer(), n])(x.gd_look(id, s))).toString()));
  x.gd_close(id);
  return all;
}

async function person(name, url, brokers, { live = false, direct = true, flat = true, face = 0, view = { width: 844, height: 390 } } = {}) {
  const context = await where.newContext({ viewport: view, deviceScaleFactor: 1, locale: 'zh-CN' });
  await context.addInitScript(detour({ urls: live ? null : brokers.map((b) => b.url), direct }));
  await context.addInitScript((prefs) => {
    if (location.protocol === 'about:') return;
    if (!localStorage.getItem('guandan.prefs')) localStorage.setItem('guandan.prefs', JSON.stringify(prefs));
    // what each scene says that this page is told
    window.scenes = [];
    const parse = JSON.parse;
    JSON.parse = (t, r) => {
      const o = parse(t, r);
      if (o?.at === 'scene') window.scenes.push(o.scene);
      return o;
    };
  }, { name, face, flat, tempo: 0.05, sound: 0, voice: 0 });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.stack ?? e.message}`));
  page.on('console', (m) => m.type() === 'error' && !/WebSocket|ERR_|network connection/i.test(m.text()) && errors.push(`${name}: ${m.text()}`));
  await page.goto(url);
  await ready(page);
  return { name, page, context };
}
const press = (p, text, q = 'button') => until(() => p.page.evaluate(([q, text]) => {
  const b = [...document.querySelectorAll(q)].find((x) => !x.disabled && (x.textContent.includes(text) || x.ariaLabel?.includes(text)));
  return b ? (b.click(), true) : false;
}, [q, text]), `${p.name} presses ${text}`);
const sees = (p, text, ms) => until(() => p.page.evaluate((text) => document.body.innerText.includes(text), text), `${p.name} sees ${text}`, ms);
const scene = (p) => p.page.evaluate(() => window.scenes.at(-1));
const over = (p) => p.page.evaluate(() => !!document.querySelector('.result'));
const kept = (r) => r.host.page.evaluate(() => JSON.parse(localStorage.getItem('guandan.table')));
const shot = async (p, name) => SHOTS && p.page.screenshot({ path: join(SHOTS, `${name}.png`) });
const open = (p) => p.page.evaluate(() => window.calls.some((c) => c.connectionState === 'connected'));

async function room(o = {}) {
  const brokers = await Promise.all([0, 1, 2, 3].map(() => new Broker().start()));
  const host = await person('阿庄', AT, brokers, o);
  await press(host, '开房间');
  await host.page.waitForSelector('.invitation .code:not(.off)');
  await host.page.evaluate(() => (navigator.clipboard.writeText = async (t) => void (window.copied = t)));
  await press(host, '复制链接');
  const link = await until(() => host.page.evaluate(() => window.copied), 'the link');
  const people = [host];
  return {
    brokers, host, people, link,
    async join(name, more) {
      const p = await person(name, link, brokers, { ...o, face: people.length, ...more });
      const began = Date.now();
      await press(p, '进房间');
      await until(() => scene(p), `${name} is in`);
      p.took = Date.now() - began;
      people.push(p);
      return p;
    },
    begin: async () => {
      await press(host, '开打', '.begin');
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
      const what = await act(p.page);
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
async function writes(r, p) {
  const words = `听得见吗，<i>${p.name}</i>`;
  await p.page.evaluate(() => document.querySelector('.talk-button').click());
  await press(p, '写一句');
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

const T = {
  async direct() {
    const r = await room();
    say(/#r=[\w-]{22}$/.test(r.link), 'one short link');
    await shot(r.host, 'room-host');
    const b = await r.join('小丁');
    say(true, `in by the link in ${b.took} ms`);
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
      await b.page.reload();
      await until(() => scene(b), 'back after loading anew');
      await agrees(r, b);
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
      for (const x of r.brokers.slice(0, 3)) {
        await pause(2500);
        x.die();
        n++;
      }
    })();
    await play(r.people, () => n === 3);
    await killing;
    await play(r.people);
    say(await over(b), 'three of four brokers die one after the other, and the round goes on');
    for (const x of r.brokers) x.die();
    await sees(b, '线断了');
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
    await sees(c, '房主还没应声', 20_000);
    await shot(c, 'nobody');
    say(true, 'a guest is told that the host does not answer');
    for (const x of q.brokers) x.die();
    await sees(c, '还没连上网', 20_000);
    say(true, 'and that there is no network');
    await c.context.close();
    for (const x of q.brokers) await x.close();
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
    await press(r.host, '关掉房间');
    await sees(c, '房间关了', 10_000);
    say(true, 'when the room closes the guests are told');
    r.people.splice(1, 1);
    await b.context.close();
    return r;
  },
  /** Over the public brokers and the STUN servers themselves: it needs the internet, and bothers them, so only when asked for. */
  async live() {
    for (const direct of [true, false]) {
      const r = await room({ direct, live: true });
      const b = await r.join('小丁');
      say(true, `the public brokers: in after ${b.took} ms`);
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
  /** The real place, for looking at it. */
  async solid() {
    for (const [width, height] of [[568, 320], [844, 390], [1180, 820]]) {
      const r = await room({ flat: false, view: { width, height } });
      const p = await person('小丁', r.link, r.brokers, { flat: false, view: { width, height }, face: 3 });
      await pause(1500);
      await shot(r.host, `host-${width}`);
      await shot(p, `guest-${width}`);
      await press(p, '进房间');
      await until(() => scene(p), 'in');
      await pause(1500);
      await shot(r.host, `host2-${width}`);
      await shot(p, `guest2-${width}`);
      await p.context.close();
      await r.close();
    }
    say(true, 'pictures taken');
  },
};
for (const [name, run] of Object.entries(T)) {
  if (only.length ? !only.includes(name) : ['solid', 'live'].includes(name)) continue;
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
