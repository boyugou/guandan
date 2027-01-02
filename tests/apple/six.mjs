// A room of six opened by the app, over its own server; five browsers on this computer join. A round and the beginning of
// the next, lines that end, somebody who stays away, and the app itself quit in the middle and opened again.
//   node tests/apple/app.mjs mac && node tests/apple/six.mjs [the folder of the same build]      SHOTS=folder keeps pictures
// The guests come by 127.0.0.1. WIFI=1 takes the address that the app shows: the firewall of macOS lets nobody in there
// before the owner of the Mac has allowed an app that is not signed.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { slot } from '../../scripts/slots.mjs';
import { act, browser } from '../browser/player.mjs';
import { faults, file, fresh, launch, page as app, pause, quit, until } from './app.mjs';

const root = process.argv[2] ?? join(import.meta.dirname, '../../dist');
const bad = [];
const say = (ok, what) => (console.log(`${ok ? '  ok  ' : '  BAD '}${what}`), ok || bad.push(what));
const wasm = readFileSync(join(root, 'assets', readdirSync(join(root, 'assets')).find((f) => /^rules.*\.wasm$/.test(f))));
const { exports: x } = (await WebAssembly.instantiate(wasm, { env: { now: () => performance.now() } })).instance;
/** What each of the six sees of a kept match. */
function looks(saved) {
  const bytes = Buffer.from(saved.game, 'base64'), to = x.gd_room(bytes.length);
  new Uint8Array(x.memory.buffer, to, bytes.length).set(bytes);
  const id = x.gd_load();
  const all = [0, 1, 2, 3, 4, 5].map((s) => {
    const n = x.gd_look(id, s), at = x.gd_answer();
    return JSON.parse(Buffer.from(x.memory.buffer, at, n).toString());
  });
  x.gd_close(id);
  return all;
}

// a place for the browsers first, then the one for the app
const [chromium, webkit] = [await browser('chromium'), await browser('webkit')];
await slot('graphics');
const host = { name: '阿庄', page: app };
await launch();
await fresh();

const press = (p, text, q = 'button') => until(() => p.page.evaluate(([q, text]) => {
  const b = [...document.querySelectorAll(q)].filter((x) => !x.disabled && (x.textContent.includes(text) || x.ariaLabel?.includes(text))).sort((a, b) => (b.textContent === text) - (a.textContent === text))[0];
  return b ? (b.click(), true) : false;
}, [q, text]), `${p.name} presses ${text}`);
const read = (p) => p.page.evaluate(() => document.body.innerText);
const sees = (p, text) => until(async () => (await read(p)).includes(text), `${p.name} sees ${text}`);
const shot = (p, name) => process.env.SHOTS && p.page.screenshot({ path: join(process.env.SHOTS, `app-six-${name}.png`) });

await press(host, '好友对战');
await app.waitForSelector('.invitation');
await press(host, '六人');
await until(() => app.evaluate(() => document.querySelectorAll('.skill').length === 5), 'five robots on the empty seats');
const shown = await until(async () => /(192\.168|10|172)\.[\d.]+:\d+/.exec(await read(host))?.[0], 'the address');
const url = `http://${process.env.WIFI ? shown : shown.replace(/^[\d.]+/, '127.0.0.1')}/#join`;
/** Who was sent what, from now on. */
const watch = () => app.evaluate(() => {
  const { send } = guandanLan;
  window.out = [];
  guandanLan.send = (g, t) => (window.out.push([g, t]), send(g, t));
});
await watch();

const wrong = new Set();
const people = [host];
async function person(name, face, where, { flat = true, width = 844, height = 390 } = {}) {
  const context = await where.newContext({ viewport: { width, height }, deviceScaleFactor: 1, locale: 'zh-CN' });
  await context.addInitScript((prefs) => location.protocol !== 'about:' && !localStorage.getItem('guandan.prefs') && localStorage.setItem('guandan.prefs', JSON.stringify(prefs)), { name, face, flat, tempo: 0.05, sound: 0, voice: 0 });
  const p = { name, page: await context.newPage(), lines: [] };
  p.page.on('pageerror', (e) => wrong.add(`${name}: ${e.stack}`));
  // the app has no pictures in the size for phones, which are asked for first over loopback: src/scene/sized.ts
  p.page.on('response', (r) => r.status() >= 400 && !/-phone-[\w-]{8}\.\w+$/.test(r.url()) && wrong.add(`${name}: ${r.status()} ${new URL(r.url()).pathname}`));
  p.page.on('websocket', (ws) => {
    const line = [];
    p.lines.push(line);
    ws.on('framereceived', (f) => line.push(JSON.parse(String(f.payload))));
  });
  await p.page.goto(url);
  await press(p, '进房间', '.guest button');
  return p;
}
const scene = (p) => p.lines.at(-1)?.findLast((t) => t.at === 'scene')?.scene;
const kept = () => app.evaluate(() => JSON.parse(localStorage.getItem('guandan.table')));
const sorted = (a) => [...a].sort((m, n) => m - n).join();
/** The hand of a guest is the one that the app has dealt them. */
const agrees = (p) => until(async () => {
  const [k, s] = [await kept(), scene(p)];
  return s?.look && k?.game && sorted(s.look.hand) === sorted(looks(k)[s.me].hand);
}, `${p.name} has the hand that is theirs`);
const over = (p) => p.page.evaluate(() => !!document.querySelector('.result'));
async function play(who, stop = () => false) {
  const end = Date.now() + 8 * 60e3;
  let halt = false;
  await Promise.all(who.map(async (p) => {
    while (!halt && !(await over(p))) {
      if (Date.now() > end) throw new Error(`${p.name}: the round does not end`);
      const did = await act(p.page, { next: false });
      if (await stop()) halt = true;
      await pause(did ? 20 : 60);
    }
  }));
}
const some = (n) => () => --n < 0;
try {
  for (const [name, face, where, o] of [['小丁', 1, chromium], ['老魏', 2, webkit, { flat: false }], ['阿梅', 3, chromium, { width: 568, height: 320 }], ['大刘', 4, webkit], ['小周', 5, chromium, { width: 390, height: 844 }]]) {
    if (people.length === 5) say((await app.evaluate(() => document.querySelectorAll('.skill').length)) === 1, 'five, and a robot on the empty seat');
    const p = await person(name, face, where, o);
    await until(() => scene(p), `${name} is in`);
    people.push(p);
  }
  const late = await person('来晚了', 7, chromium);
  await sees(late, '等');
  await pause(1500);
  await shot(host, 'room');
  await app.evaluate(() => document.querySelector('.begin').click());
  for (const p of people) await p.page.waitForSelector('.table, .live:not(.front)');
  for (const p of people.slice(1)) await agrees(p);
  say(true, 'six at the table, each with the hand that the app dealt them, and a seventh waits');
  await pause(4000);
  await shot(host, 'table');
  await play(people, some(60));

  const [, b, w, d, c] = people;
  const seat = scene(b).me, lines = b.lines.length, cut = Date.now();
  await app.evaluate((s) => guandanLan.drop(window.out.findLast(([, t]) => JSON.parse(t).scene?.me === s)[0]), seat);
  await until(() => b.lines.length > lines && scene(b)?.look, 'a new line');
  await agrees(b);
  say(scene(b).me === seat, `a line that ends comes back by itself, to the same seat and hand, after ${Date.now() - cut} ms`);

  const its = scene(c).me;
  await c.page.reload();
  await press(c, '进房间', '.guest button');
  await until(() => scene(c)?.look, 'back');
  await agrees(c);
  say(scene(c).me === its, 'a page that is loaded anew: the same seat and hand');

  const gone = scene(d).me;
  await d.page.goto('about:blank');
  await until(() => !scene(w).seats[gone].here, 'the others read that one is gone');
  await play(people.filter((p) => p !== d), () => scene(w).look.current === gone);
  const { turn } = scene(w), since = Date.now();
  await shot(host, 'waits');
  await until(() => scene(w).turn > turn, 'a robot plays for who is away');
  say(scene(w).seats[gone].kind === 'person', `a robot plays for who is away after ${Date.now() - since} ms, and the seat stays theirs`);
  await d.page.goto(url);
  await press(d, '进房间', '.guest button');
  await until(() => scene(d)?.look, 'back');
  await agrees(d);
  say(scene(d).me === gone, 'they come back to their seat and hand');

  await play(people, some(20));
  await pause(800);
  const { game } = await kept();
  await quit();
  say(JSON.parse(file()['guandan.table']).game === game, 'the app has written down the match as it stood');
  await sees(b, '连接已断开');
  await pause(4000);
  const took = await launch();
  await press(host, '继续');
  await pause(300);
  await watch();
  const back = Date.now();
  for (const p of people.slice(1)) {
    await until(() => p.page.evaluate(() => !document.querySelector('.line')), `${p.name} has a line again`);
    await agrees(p);
  }
  say(true, `opened again after ${took} ms, the match goes on, and all five come back by themselves within ${Date.now() - back} ms`);
  await play(people);
  await pause(3000);
  await shot(host, 'over');
  const { result } = scene(w).look;
  say(result.order.length === 6, `the round is over for all six, gain ${result.gain}`);
  for (const p of people) await press(p, '下一副', '.result button');
  await until(() => scene(w).look?.round === 2, 'the second round');
  await play(people, () => scene(w).look.phase === 1 && scene(w).look.log.length > 12);
  for (const p of people.slice(1)) await agrees(p);
  say(true, 'tribute, and on in the second round');
  const all = [...people.slice(1), late].map((p) => p.lines.flat().filter((t) => t.scene?.look));
  say(all.slice(0, 5).every((l) => l.every(({ scene: s }) => s.look.me === s.me && (s.look.phase > 1 || !s.look.rest))) && all[5].every(({ scene: s }) => !s.look.hand?.length), 'nobody was told of another hand');
} catch (e) {
  say(false, e.stack);
  await shot(host, 'stuck');
}
const app_ = await faults().catch((e) => [e.message]);
say(!app_.length && !wrong.size, `no errors, and no file was missing ${[...app_, ...wrong].join('\n')}`);
await quit();
await chromium.close();
await webkit.close();
process.exit(bad.length ? 1 : 0);
