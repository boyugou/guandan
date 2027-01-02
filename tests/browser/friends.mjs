// An evening with friends on one page load: a room on the web, three guests or five, round after round. Does the page of the one who
// deals, or that of a guest who just plays, get slower or larger? One guest loads anew every few rounds, one looks away again
// and again, there is talk. The brokers are in this process and nothing leaves the computer.
//   node tests/browser/friends.mjs [the folder of a build]   BROWSER=webkit ROUNDS=40 EVERY=5 RELOAD=5 MIC=1
//   QUIET=1: no sound, to tell its memory from the rest
//   PEOPLE=6: three decks, and five guests
//   MIC: all microphones are open; only Chromium has one that beeps, so with WebKit the guests are in Chromium and the host passes their voices on
//   BREAK=2: every so many rounds the lines of the guest who just plays break, the direct one and those to the brokers
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { Broker, detour } from './broker.mjs';
import { census, count } from './counts.mjs';
import { act, browser, errors, ready } from './player.mjs';

const root = process.argv[2] ?? 'dist';
const engine = process.env.BROWSER ?? 'chromium';
const [rounds, every, reload, breaks] = [['ROUNDS', 40], ['EVERY', 5], ['RELOAD', 5], ['BREAK', 0]].map(([k, n]) => Number(process.env[k] ?? n));
const mic = !!process.env.MIC;
const seats = Number(process.env.PEOPLE ?? 4);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = createServer((q, a) => {
  const path = decodeURIComponent(q.url.split('?')[0]);
  const file = join(root, path === '/' ? 'index.html' : path);
  if (!existsSync(file) || !statSync(file).isFile()) return a.writeHead(404).end();
  a.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const AT = `http://127.0.0.1:${server.address().port}/`;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, name, ms = 60_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await pause(80)) {
    const got = await what();
    if (got) return got;
  }
  throw new Error(`never: ${name}`);
};
const WEB = /ms-playwright\/(webkit.*WebContent|chromium.*--type=renderer)/;
const pids = () => execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').filter((l) => WEB.test(l)).map((l) => /^\s*(\d+)/.exec(l)[1]);
/** MB that a process takes, its threads, sound and connections with it. */
const footprint = (p) => {
  try {
    const [, n, unit] = /Footprint: ([\d.]+) (KB|MB|GB)/.exec(execFileSync('footprint', ['-p', p], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
    return n * { KB: 1 / 1024, MB: 1, GB: 1024 }[unit];
  } catch { return 0; }
};

const BEEP = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'];
const b = await browser(engine, ...(mic && engine === 'chromium' ? BEEP : []));
const theirs = mic && engine !== 'chromium' ? await browser('chromium', ...BEEP) : b;
const brokers = await Promise.all([0, 1, 2, 3].map(() => new Broker().start()));
// what goes through them is counted and not kept
let through = 0;
for (const x of brokers) x.log = { push: ([, body]) => (through += body.length) };

const people = [];
async function person(name, url) {
  const before = new Set(pids());
  const where = people.length ? theirs : b;
  const context = await where.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, locale: 'zh-CN', hasTouch: true });
  await context.addInitScript(count);
  await context.addInitScript(detour({ urls: brokers.map((x) => `${x.url}?${encodeURIComponent(name)}`) }));
  await context.addInitScript((prefs) => location.protocol === 'about:' || localStorage.getItem('guandan.prefs') || localStorage.setItem('guandan.prefs', JSON.stringify(prefs)), { name, face: people.length, tempo: 0.02, ...(process.env.QUIET ? { sound: 0, music: 0, voice: 0 } : { sound: 0.8, music: 0.5, voice: 2 }), place: 'yard', counter: true });
  if (seats === 6) await context.addInitScript(() => location.protocol === 'about:' || localStorage.getItem('guandan.setup') || localStorage.setItem('guandan.setup', JSON.stringify({ settings: { rules: { people: 6 } } })));
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.stack ?? e.message}`));
  page.on('console', (m) => m.type() === 'error' && !/WebSocket|ERR_|network connection|RTCDataChannel/i.test(m.text()) && errors.push(`${name}: ${m.text()}`));
  await page.goto(url);
  await ready(page);
  const p = { name, page, context, asleep: false, rows: [], pids: pids().filter((x) => !before.has(x)) };
  if (where.browserType().name() === 'chromium') await (p.cdp = await context.newCDPSession(page)).send('Performance.enable');
  people.push(p);
  return p;
}
/** What is pressed here is pressed in the other tests as a finger does. */
const press = (p, text, q = 'button') => until(() => p.page.evaluate(([q, text]) => {
  const x = [...document.querySelectorAll(q)].filter((x) => !x.disabled && (x.textContent.includes(text) || x.ariaLabel?.includes(text))).sort((a, b) => (b.textContent === text || b.ariaLabel === text) - (a.textContent === text || a.ariaLabel === text))[0];
  x?.click();
  return !!x;
}, [q, text]), `${p.name} presses ${text}`);
const over = (p) => p.page.evaluate(() => !!document.querySelector('.result, .sheet.over, .finale.match'));
const direct = (p) => p.page.evaluate(() => window.calls.some((c) => c.connectionState === 'connected'));
const quiet = (e) => /closed|navigat|context|detached|Timeout/i.test(e.message) || Promise.reject(e);

const host = await person('阿庄', AT);
await press(host, '好友对战');
await host.page.waitForSelector('.invitation .code:not(.off)');
await host.page.evaluate(() => (navigator.clipboard.writeText = async (t) => void (window.copied = t)));
await press(host, '复制链接');
const link = await until(() => host.page.evaluate(() => window.copied), 'the link');
for (const name of ['小丁', '老魏', '大伟', '阿梅', '小周'].slice(0, seats - 1)) {
  const p = await person(name, link);
  await press(p, '进房间');
  await p.page.waitForSelector('.seat, .sitter', { timeout: 30_000 });
  await until(() => direct(p), `${name} is connected directly`);
}
const [, steady, anew, away] = people;
await press(host, '开始', '.begin');
for (const p of people) await p.page.waitForSelector('.live:not(.front)');
const opens = (p) => press(p, '打开麦克风');
if (mic) for (const p of people) if (p !== host || engine === 'chromium') await opens(p);

const did = { reloads: 0, breaks: 0, aways: 0, words: 0, phrases: 0, panels: 0, missed: 0 };
const begun = Date.now();
const f = (n, d = 0) => (Number.isFinite(n) ? n.toFixed(d) : '-');
async function measure(round) {
  for (const p of [host, steady]) {
    for (let i = 0; i < 3; i++) {
      await (p.cdp ? p.cdp.send('HeapProfiler.collectGarbage') : p.page.requestGC());
      await pause(400);
    }
    const m = p.cdp ? Object.fromEntries((await p.cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value])) : {};
    const c = await p.page.evaluate(census);
    const was = p.rows.at(-1);
    const since = round - (was?.round ?? 0);
    const x = { round, heap: m.JSHeapUsedSize / 1e6, size: Math.max(0, ...p.pids.map(footprint)), detached: m.Nodes - c.attached, listeners: m.JSEventListeners, ...c, perRound: (c.direct - (was?.direct ?? 0)) / since / 1000, relayed: (c.relay - (was?.relay ?? 0)) / since / 1000 };
    p.rows.push(x);
    console.log(`| ${[p === host ? 'host' : 'guest', round, f((Date.now() - begun) / 60e3, 1), f(x.heap, 1), f(x.size), f(x.detached), x.lasting, f(x.listeners), x.beats, x.timers, `${x.open}/${x.calls}`, `${x.channelsOpen}/${x.channels}`, x.sounds, x.contexts, x.nodes, `${f(x.pcm)}/${x.unpacked}`, f(x.engine, 1), `${x.geometries}/${x.textures}/${x.programs}`, `${x.match}+${x.seats}`, f(x.perRound, 1), f(x.relayed, 1), f(x.voice / 1000), f(x.gap, 1), f(x.slowest, 1)].join(' | ')} |`);
  }
}
/** Something typed, or a phrase, by one after the other. */
async function talk(p, n) {
  await p.page.evaluate(() => document.querySelector('.talk-button').click());
  if (n % 2) {
    await p.page.locator('.talk .phrases button').nth(n % 5).click({ timeout: 5000 });
    return did.phrases++;
  }
  await press(p, '输入文字');
  await p.page.locator('.writer input').fill(`第 ${n} 句`);
  await p.page.keyboard.press('Enter');
  did.words++;
  await p.page.keyboard.press('Escape');
}
const turns = (p, hidden) => p.page.evaluate((hidden) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);
const things = async (round) => {
  await pause(1500);
  // a card that is played would close the panel again
  const speaks = people[round % seats];
  speaks.asleep = true;
  await pause(400);
  await talk(speaks, round);
  speaks.asleep = false;
  if (round % 3 === 0) {
    const p = round % 2 ? host : steady;
    p.asleep = true;
    await press(p, '菜单');
    await pause(400);
    await p.page.keyboard.press('Escape');
    await pause(400);
    p.asleep = false;
    did.panels++;
  }
  if (round % 2 === 0) {
    away.asleep = true;
    await turns(away, true);
    await pause(5000);
    await turns(away, false);
    away.asleep = false;
    did.aways++;
  }
  if (breaks && round % breaks === 0) {
    for (const x of brokers) x.cut(steady.name, true);
    await steady.page.evaluate(() => window.calls.forEach((c) => c.close()));
    await pause(3000);
    for (const x of brokers) x.cut(steady.name, false);
    await until(() => direct(steady), 'directly after a break', 60_000);
    did.breaks++;
  }
  if (round % reload === 0) {
    anew.asleep = true;
    await anew.page.reload();
    await ready(anew.page);
    await anew.page.waitForSelector('.live:not(.front)', { timeout: 40_000 });
    anew.asleep = false;
    did.reloads++;
    await until(() => direct(anew), 'directly again', 40_000);
    if (mic) await opens(anew);
  }
};

console.log(`${engine}, ${seats} people, the real table, ${mic ? 'all microphones open' : 'no microphones'}, one loads anew every ${reload} rounds\n| whose page | round | min | JS heap MB | process MB | nodes off the page | on window | listeners | intervals | timeouts | connections open/alive | channels open/alive | sound elements | audio contexts | audio nodes | MB of sound/files unpacked | engine MB | geometries/textures/programs | match + seats, characters | KB said directly a round | KB over brokers a round | KB of voice in all | ms between pictures | slowest 5% |\n|${'---|'.repeat(24)}`);
for (let round = 1; round <= rounds; round++) {
  const beside = things(round).catch((e) => { did.missed++; for (const p of people) p.asleep = false; console.log(`missed in round ${round}: ${e.message.split('\n')[0]}`); });
  let moved = Date.now();
  await Promise.all(people.map(async (p) => {
    while (!(await over(p).catch(() => false))) {
      const what = p.asleep ? null : await act(p.page, { next: false }).catch(quiet);
      if (what && what !== true) moved = Date.now();
      if (Date.now() - moved > 120_000) {
        if (process.env.SHOTS) for (const q of people) await q.page.screenshot({ path: join(process.env.SHOTS, `friends-stuck-${q.name}.png`) }).catch(() => {});
        throw new Error(`round ${round} does not end`);
      }
      await pause(what ? 20 : 60);
    }
  }));
  await beside;
  if (round === 1 || round % every === 0) await measure(round);
  if (round === rounds) break;
  // everybody is ready for the next one
  const end = Date.now() + 60_000;
  await Promise.all(people.map(async (p) => {
    while (await over(p).catch(() => true)) {
      if (Date.now() > end) throw new Error(`${p.name} does not get to round ${round + 1}`);
      await act(p.page, { next: 'again' }).catch(quiet);
      await pause(150);
    }
  }));
}
did.bombs = host.rows.at(-1).bombs;
console.log(JSON.stringify(did), `${Math.round(through / 1000)} KB through the brokers`);

/** A single number goes up and down; what stays behind raises the lowest. The host has a connection to each guest. */
const LIMITS = { heap: 1.5, size: 60, detached: 80, lasting: 1, beats: 0, timers: 8, calls: 1, channels: 1, sounds: 1, contexts: 0, engine: 0.5, geometries: 4, textures: 4, programs: 3, seats: 300, gap: 4 };
for (const [whose, p, lines] of [['host', host, seats - 1], ['guest', steady, 1]]) {
  const late = p.rows.filter((x) => x.round >= Math.min(15, rounds / 3));
  const half = late.length >> 1;
  const least = (list, k) => Math.min(...list.map((x) => x[k]));
  if (half) for (const [k, much] of Object.entries(LIMITS)) {
    const [from, to] = [least(late.slice(0, half), k), least(late.slice(half), k)];
    if (to - from > much) errors.push(`${whose}: ${k} has grown from ${from} to ${to}`);
  }
  if (p.rows.at(-1).open !== lines) errors.push(`${whose}: ${p.rows.at(-1).open} connections are open, not ${lines}`);
  console.log(`${whose}, on what never goes: ${p.rows.at(-1).kinds}`);
}
if (did.missed) errors.push(`${did.missed} things did not happen`);
if (errors.length) console.error(errors.slice(0, 10).join('\n'));
else console.log('ok  an evening with friends on one page load');
await b.close();
if (theirs !== b) await theirs.close();
for (const x of brokers) await x.close();
process.exit(errors.length ? 1 : 0);
