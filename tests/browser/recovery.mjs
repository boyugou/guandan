// Restoring rooms and records across refreshes, mixed local/web rooms, faults and older builds.
//   node tests/browser/recovery.mjs --candidate dist [--original oldDist] [--intermediate midDist] [--browser chromium] [A01 A03 …]
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { hostScript, start } from '../../scripts/relay.mjs';
import { Broker, detour } from './broker.mjs';
import { act, browser as makeBrowser, errors, ready } from './player.mjs';

const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const candidate = resolve(opt('candidate', 'dist'));
const original = opt('original') ? resolve(opt('original')) : null;
const intermediate = opt('intermediate') ? resolve(opt('intermediate')) : null;
const browserName = opt('browser', 'chromium');
const only = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--')) && !/^(chromium|webkit|firefox)$/.test(a));
const failures = [];
const say = (ok, what) => {
  console.log(`  ${ok ? 'ok  ' : 'BAD '}${what}`);
  if (!ok) failures.push(what);
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, name, ms = 60_000) {
  for (const end = Date.now() + ms; Date.now() < end; await pause(50)) {
    const got = await what().catch(() => null);
    if (got) return got;
  }
  throw new Error(`never: ${name}`);
}
const okDir = (p) => !!p && existsSync(join(p, 'index.html'));
if (!okDir(candidate)) {
  console.error(`candidate build not found: ${candidate}`);
  process.exit(1);
}
for (const [name, dir] of [['original', original], ['intermediate', intermediate]]) {
  if (dir && !okDir(dir)) {
    console.error(`${name} build not found: ${dir}`);
    process.exit(1);
  }
}

const SIX = () => {
  if (location.protocol === 'about:') return;
  if (!localStorage.getItem('guandan.setup')) localStorage.setItem('guandan.setup', JSON.stringify({ settings: { rules: { people: 6 } } }));
};
async function brokers4() {
  return Promise.all([0, 1, 2, 3].map(() => new Broker().start()));
}
async function person(b, name, url, brokers, { scripts = [], flat = true, init, face = 0, view = { width: 844, height: 390 } } = {}) {
  const context = await b.newContext({ viewport: view, locale: 'zh-CN', hasTouch: true });
  await context.addInitScript(detour({ urls: brokers.map((x) => `${x.url}?${encodeURIComponent(name)}`), direct: false }));
  for (const s of scripts) await context.addInitScript(s);
  await context.addInitScript((prefs) => {
    if (location.protocol === 'about:') return;
    if (!localStorage.getItem('guandan.prefs')) localStorage.setItem('guandan.prefs', JSON.stringify(prefs));
    window.scenes = [];
    const parse = JSON.parse;
    JSON.parse = (t, r) => {
      const o = parse(t, r);
      if (o?.at === 'scene') window.scenes.push(o.scene);
      return o;
    };
  }, { name, face, flat, tempo: 0.05, sound: 0, voice: 0 });
  if (init) for (const s of Array.isArray(init) ? init : [init]) await context.addInitScript(s);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.stack ?? e.message}`));
  page.on('console', (m) => m.type() === 'error' && !/WebSocket|ERR_|network connection|RTCDataChannel/i.test(m.text()) && errors.push(`${name}: ${m.text()}`));
  await page.goto(url);
  await ready(page);
  return { name, page, context };
}
const ALTS = {
  好友对战: ['开房间'], 邀请好友: ['请朋友进来', '房间开着，请人来', '开房间'], 开始: ['开打'], 继续牌局: ['接着上回打'],
  保存并离开: ['离开，下回接着打'], 暂停并离开: ['先停下，离开'], 等待房主: ['在这儿等他'], 人机对战: ['和机器人打'],
  通过互联网邀请好友: ['朋友在别处？开个网上的链接'], 关闭房间: ['关掉房间'], 删除: ['移出房间'],
  关闭房间并离开: ['离开，关掉房间'],
};
const press = async (p, text, q = 'button') => until(() => p.page.evaluate(([q, text, alts]) => {
  const want = [text, ...(alts[text] ?? [])];
  for (const w of want) {
    const all = [...document.querySelectorAll(q)].filter((b) => !b.disabled && (b.textContent.includes(w) || b.ariaLabel?.includes(w)) && !(b.closest('.unseen') && !b.closest('.front')));
    all.sort((a, b) => (b.textContent === w || b.ariaLabel === w) - (a.textContent === w || a.ariaLabel === w));
    if (all[0]) return all[0].click(), true;
  }
  return false;
}, [q, text, ALTS]), `${p.name} presses ${text}`);
const sees = (p, text, ms = 20_000) => until(() => p.page.evaluate((t) => document.body.innerText.includes(t), text), `${p.name} sees ${text}`, ms);
const scene = (p) => p.page.evaluate(() => window.scenes.at(-1));
const scenesCount = (p) => p.page.evaluate(() => window.scenes.length);
const kept = (p) => p.page.evaluate(() => JSON.parse(localStorage.getItem('guandan.table')));
const sortedHand = (s) => [...(s?.look?.hand ?? [])].sort((a, b) => a - b).join();
async function copyLink(p) {
  await p.page.evaluate(() => (window.copied = '', navigator.clipboard.writeText = async (t) => void (window.copied = t)));
  await press(p, '复制链接');
  return until(() => p.page.evaluate(() => window.copied), 'a copied link');
}

async function mixedRoom(b, { init } = {}) {
  const brokers = await brokers4();
  const relay = await start({ port: 0, root: candidate, links: ['http://192.168.1.20:8899/'] });
  const base = `http://127.0.0.1:${relay.port}/`;
  const host = await person(b, '阿庄', base, brokers, { scripts: [hostScript(relay.port)], init });
  await press(host, '好友对战');
  await host.page.waitForSelector('.invitation');
  // the web invitation is the second tab in the room sheet
  await host.page.evaluate(() => {
    const tab = [...document.querySelectorAll('.invitation .ways-in button')].find((x) => x.textContent.includes('互联网'));
    tab?.click();
  });
  await press(host, '通过互联网邀请好友');
  await host.page.waitForSelector('.invitation .code:not(.off)', { timeout: 30_000 });
  const webLink = await copyLink(host);
  const hash = webLink.slice(webLink.indexOf('#'));
  const people = [host];
  const room = {
    brokers, relay, base, host, people, webLink, hash,
    async joinWeb(name, more = {}) {
      const p = await person(b, name, base + hash, brokers, { face: people.length, ...more });
      await press(p, '进房间');
      await until(() => scene(p), `${name} is in by the web link`);
      people.push(p);
      return p;
    },
    async joinLan(name, more = {}) {
      const p = await person(b, name, base + '#join', brokers, { face: people.length, ...more });
      await press(p, '进房间');
      await until(() => scene(p), `${name} is in by the local link`);
      people.push(p);
      return p;
    },
    async begin() {
      await press(host, '开始', '.begin');
      for (const p of people) await p.page.waitForSelector('.table, .live:not(.front)', { timeout: 30_000 });
      for (const p of people.slice(1)) await until(async () => !!(await scene(p))?.look, `${p.name} sees the dealt hand`);
    },
    async close() {
      for (const p of people) await p.context.close().catch(() => {});
      for (const x of brokers) await x.close().catch(() => {});
      await relay.close().catch(() => {});
    },
  };
  return room;
}

async function pauseHost(host, guests) {
  await press(host, '菜单');
  await press(host, '保存并离开');
  await press(host, '暂停并离开');
  for (const p of guests) {
    await until(() => p.page.evaluate(() => /房主先走了|房主已离开/.test(document.body.innerText)), `${p.name} sees the host has gone`);
    await press(p, '等待房主');
  }
}
async function resumeMixed(host, guests) {
  const before = await Promise.all(guests.map(async (p) => ({ p, n: await scenesCount(p), scene: await scene(p) })));
  await press(host, '继续牌局');
  await host.page.waitForSelector('.table, .live:not(.front)', { timeout: 30_000 });
  await press(host, '菜单');
  await press(host, '邀请好友');
  await host.page.waitForSelector('.invitation', { timeout: 30_000 });
  await host.page.evaluate(() => {
    const tab = [...document.querySelectorAll('.invitation .ways-in button')].find((x) => x.textContent.includes('互联网'));
    tab?.click();
  });
  await host.page.waitForSelector('.invitation .code:not(.off)', { timeout: 30_000 });
  for (const { p, n, scene: old } of before) {
    await until(async () => {
      if ((await scenesCount(p)) <= n) return false;
      const now = await scene(p);
      return !!now?.look && now.me === old.me;
    }, `${p.name} is back at seat ${old.me}`, 60_000);
    const now = await scene(p);
    say(sortedHand(now) === sortedHand(old), `${p.name} keeps the same hand after returning`);
  }
  await host.page.keyboard.press('Escape');
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
/** One address serving whichever build is put in `root`, so a reload keeps storage, origin, host, port and path. */
async function switchServer(root) {
  let now = root;
  const server = createServer((q, a) => {
    const path = decodeURIComponent(q.url.split('?')[0]);
    const file = join(now, path === '/' ? 'index.html' : path.replace(/^\/+/, ''));
    if (!existsSync(file) || !statSync(file).isFile()) return a.writeHead(404).end();
    a.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' }).end(readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return {
    url: `http://127.0.0.1:${server.address().port}/`,
    set(next) { now = next; },
    close: () => new Promise((ok) => server.close(ok)),
  };
}
async function webRoomOn(b, serverUrl, brokers, { init, face = 0 } = {}) {
  const host = await person(b, '阿庄', serverUrl, brokers, { init, face });
  await press(host, '好友对战');
  await host.page.waitForSelector('.invitation .code:not(.off)', { timeout: 30_000 });
  const webLink = await copyLink(host);
  const people = [host];
  return {
    host, people, webLink,
    async join(name, more = {}) {
      const p = await person(b, name, webLink, brokers, { face: people.length, ...more });
      await press(p, '进房间');
      await until(() => scene(p), `${name} is in`);
      people.push(p);
      return p;
    },
    async begin() {
      await press(host, '开始', '.begin');
      for (const p of people) await p.page.waitForSelector('.table, .live:not(.front)', { timeout: 30_000 });
      for (const p of people.slice(1)) await until(async () => !!(await scene(p))?.look, `${p.name} sees the dealt hand`);
    },
    async close() {
      for (const p of people) await p.context.close().catch(() => {});
      for (const x of brokers) await x.close().catch(() => {});
    },
  };
}

const T = {
  /** B01: an original six-person paused match is resumed by the candidate under the same link. */
  async B01(b) {
    console.log('B01 original six-person paused match, host upgraded to the candidate');
    if (!original) throw new Error('--original build is needed for B01');
    const brokers = await brokers4();
    const server = await switchServer(original);
    const r = await webRoomOn(b, server.url, brokers, { init: SIX });
    try {
      const names = ['小丁', '老魏', '阿梅', '大刘', '小周'];
      const guests = [];
      for (const n of names) guests.push(await r.join(n));
      await r.begin();
      const old = await Promise.all(guests.map(async (p) => ({ p, scene: await scene(p), n: await scenesCount(p) })));
      await pauseHost(r.host, guests);
      // the same address now serves the candidate; only the host's build changes
      server.set(candidate);
      await r.host.page.reload();
      await ready(r.host.page);
      await press(r.host, '继续牌局');
      await r.host.page.waitForSelector('.table, .live:not(.front)', { timeout: 30_000 });
      const mark = r.webLink.split('#r=')[1];
      const saved = await kept(r.host);
      say(saved?.room?.mark === mark && saved?.rev === 2 && ['unconfirmed', 'valid'].includes(saved?.roomState), 'the old room is kept as a candidate until an original guest confirms it');
      // the original guests reconnect to the same link; the first one confirms the room
      for (const { p, scene: before, n } of old) {
        await until(async () => (await scenesCount(p)) > n && !!(await scene(p))?.look, `${p.name} is back after the upgrade`, 60_000);
        const now = await scene(p);
        say(now.me === before.me, `${p.name} is back on the same seat (${before.me})`);
        say(now.look.round === before.look.round && now.look.log.length === before.look.log.length, `${p.name} sees the match where it was left`);
        say(sortedHand(now) === sortedHand(before), `${p.name} has the same hand after the upgrade`);
      }
      const confirmed = await kept(r.host);
      say(confirmed?.room?.mark === mark && confirmed?.roomState === 'valid', 'an original guest confirmed the old room and its binding became valid');
      say(confirmed?.chairs.some((c) => c.person && !c.person.host && c.person.source === 'web'), 'the confirmed room marked its guests as web');
      // another refresh of the candidate still finds the same room without waiting again
      const counts = await Promise.all(guests.map(scenesCount));
      await r.host.page.reload();
      await ready(r.host.page);
      await r.host.page.waitForSelector('.table, .live:not(.front)', { timeout: 30_000 });
      await pause(800);
      say((await kept(r.host))?.room?.mark === mark, 'a second refresh keeps the same room mark');
      await until(async () => (await scenesCount(guests[0])) > counts[0] && !!(await scene(guests[0]))?.look, 'the guest is connected again after the second refresh', 30_000);
      say(true, 'the old link stays usable after the candidate has taken over');
    } finally {
      await r.close();
      await server.close();
    }
  },

  /** B02: the host loads the candidate in the middle of a match; the guest keeps the original build. */
  async B02(b) {
    console.log('B02 host refreshes into the candidate while the guest stays on the original build');
    if (!original) throw new Error('--original build is needed for B02');
    const brokers = await brokers4();
    const server = await switchServer(original);
    const r = await webRoomOn(b, server.url, brokers);
    try {
      const guest = await r.join('小丁');
      await r.begin();
      const seat = (await scene(guest)).me;
      const n = await scenesCount(guest);
      const started = (await scene(guest)).look.log.length;
      server.set(candidate);
      await r.host.page.reload();
      await ready(r.host.page);
      await r.host.page.waitForSelector('.table, .live:not(.front)', { timeout: 30_000 });
      await until(async () => (await scenesCount(guest)) > n && !!(await scene(guest))?.look, 'the old guest is back with the upgraded host', 60_000);
      say((await scene(guest)).me === seat, 'the old guest keeps the same seat under the same link');
      const hostSaved = await until(async () => {
        const s = await kept(r.host);
        return s?.rev === 2 && s?.roomState === 'valid' ? s : null;
      }, 'the host confirms the old room binding', 40_000).catch(() => null);
      say(!!hostSaved, 'the upgraded host confirms the old room binding');
      // both sides complete at least one legal operation in the shared match
      let changed = false;
      for (let end = Date.now() + 30_000; Date.now() < end && !changed;) {
        await act(r.host.page).catch(() => null);
        await act(guest.page).catch(() => null);
        const look = (await scene(guest))?.look;
        if (look && look.log.length >= started + 2) changed = true;
        else await pause(40);
      }
      say(changed, 'the candidate host and the original guest both make legal moves');
      say((await scene(guest)).me === seat, 'the old guest is still on the same seat after playing');
    } finally {
      await r.close();
      await server.close();
    }
  },

  /** B03: an old temporary room replaced the global key and snapshot; resuming A must not bind B or send A scenes to B. */
  async B03(b) {
    console.log('B03 an old temporary room overwrote global room data before the upgrade');
    if (!original) throw new Error('--original build is needed for B03');
    const brokers = await brokers4();
    const server = await switchServer(original);
    const r = await webRoomOn(b, server.url, brokers);
    try {
      const guest = await r.join('小丁');
      await r.begin();
      await pauseHost(r.host, [guest]);
      const oldGame = await r.host.page.evaluate(() => JSON.parse(localStorage.getItem('guandan.table')).game);
      // open a temporary room B in the old build, let one guest enter its lobby, then leave without dealing
      await press(r.host, '好友对战');
      await r.host.page.waitForSelector('.invitation .code:not(.off)', { timeout: 30_000 });
      const bLink = await copyLink(r.host);
      const bGuest = await person(b, '临时房客人', bLink, brokers, { face: 3 });
      await press(bGuest, '进房间');
      await until(() => scene(bGuest), 'the temporary room guest is in the lobby');
      await r.host.page.keyboard.press('Escape');
      await press(r.host, '离开');
      if (await r.host.page.$('.sheet')) await press(r.host, '关闭房间并离开');
      await r.host.page.waitForSelector('.home .ways, .front');
      // upgrade the host
      server.set(candidate);
      await r.host.page.reload();
      await ready(r.host.page);
      await press(r.host, '继续牌局');
      await r.host.page.waitForSelector('.table, .live:not(.front)', { timeout: 30_000 });
      const saved = await kept(r.host);
      say(saved?.game === oldGame, 'the old match A is kept exactly');
      say(saved?.roomLost === 'conflict' && !saved?.room, 'the conflict between A and the temporary snapshot is not bound to either room');
      await sees(r.host, '原链接没能找回来', 10_000);
      say(!(await bGuest.page.evaluate(() => window.scenes.some((s) => !!s?.look))), 'the guest of the temporary room B never receives a scene of match A');
      await bGuest.context.close();
      // inviting again creates a new room and a new guest can sit
      await press(r.host, '菜单');
      await press(r.host, '邀请好友');
      await r.host.page.waitForSelector('.invitation .code:not(.off)', { timeout: 30_000 });
      const fresh = await copyLink(r.host);
      say(fresh !== bLink && fresh !== r.webLink, 'a new invitation uses a new link, not the temporary B link');
      const friend = await person(b, '新朋友', fresh, brokers, { face: 4 });
      await press(friend, '进房间');
      await until(() => scene(friend), 'a new friend comes in by the new link', 30_000);
      say(!!(await scene(friend))?.look, 'the new link lets a friend sit in the kept match');
      await friend.context.close();
    } finally {
      await r.close();
      await server.close();
    }
  },

  /** B04: missing or damaged old room data, and an old room with no guest to confirm it. */
  async B04(b) {
    console.log('B04 missing or damaged old room information, and no guest to confirm');
    if (!original) throw new Error('--original build is needed for B04');
    for (const variant of ['missing', 'corrupt', 'noconfirm']) {
      const brokers = await brokers4();
      const server = await switchServer(original);
      const host = await person(b, '阿庄', server.url, brokers, {});
      try {
        await press(host, '好友对战');
        await host.page.waitForSelector('.invitation .code:not(.off)', { timeout: 30_000 });
        const oldLink = await copyLink(host);
        await press(host, '开始', '.begin');
        await host.page.waitForSelector('.table, .live:not(.front)', { timeout: 30_000 });
        await pause(300);
        await press(host, '菜单');
        await press(host, '保存并离开');
        if (await host.page.$('.sheet')) await press(host, '暂停并离开');
        await host.page.waitForSelector('.home .ways, .front');
        const oldGame = await host.page.evaluate(() => JSON.parse(localStorage.getItem('guandan.table')).game);
        if (variant === 'missing') await host.page.evaluate(() => localStorage.removeItem('guandan.room'));
        if (variant === 'corrupt') await host.page.evaluate(() => localStorage.setItem('guandan.room', '{broken'));
        server.set(candidate);
        await host.page.reload();
        await ready(host.page);
        await press(host, '继续牌局');
        await host.page.waitForSelector('.table, .live:not(.front)', { timeout: 30_000 });
        const saved = await kept(host);
        say(saved?.game === oldGame, `${variant}: the readable match is kept`);
        if (variant === 'noconfirm') {
          say(saved?.roomState === 'unconfirmed' && saved?.room?.mark === oldLink.split('#r=')[1], 'noconfirm: the old room opens only as a candidate');
          const stranger = await person(b, '路过的人', oldLink, brokers, { face: 5 });
          await press(stranger, '进房间');
          await pause(3500);
          say(!(await scene(stranger)), 'noconfirm: a stranger learns nothing through the unconfirmed old link');
          await stranger.context.close();
        } else {
          say(saved?.roomLost === variant && !saved?.room, `${variant}: the match is kept, and the lost old link is reported instead of reused`);
          await sees(host, '原链接没能找回来');
          await press(host, '菜单');
          await press(host, '邀请好友');
          await host.page.waitForSelector('.invitation .code:not(.off)', { timeout: 30_000 });
          const fresh = await copyLink(host);
          say(!fresh.includes(oldLink.split('#r=')[1]), `${variant}: inviting again gives a new link`);
          const friend = await person(b, '新朋友', fresh, brokers, { face: 6 });
          await press(friend, '进房间');
          await until(() => scene(friend), `${variant}: a new friend can come in`, 30_000);
          say(!!(await scene(friend))?.look, `${variant}: the new link lets a friend sit in the kept match`);
          await friend.context.close();
        }
      } finally {
        await host.context.close().catch(() => {});
        for (const x of brokers) await x.close().catch(() => {});
        await server.close();
      }
    }
  },

  /** E01: an original recorded round is not counted again after upgrading and resuming the result twice. */
  async E01(b) {
    console.log('E01 original recorded round upgraded and resumed twice');
    if (!original) throw new Error('--original build is needed for E01');
    const brokers = await brokers4();
    const server = await switchServer(original);
    const host = await person(b, '阿庄', server.url, brokers, {});
    try {
      await press(host, '人机对战');
      if (await host.page.$('.begin')) await press(host, '开始', '.begin');
      await host.page.waitForSelector('.hand .card', { timeout: 30_000 });
      for (const end = Date.now() + 90_000; Date.now() < end; await pause(30)) {
        if (await host.page.$('.result')) break;
        await act(host.page).catch(() => null);
      }
      await host.page.waitForSelector('.result', { timeout: 5_000 });
      const before = await host.page.evaluate(() => JSON.parse(localStorage.getItem('guandan.record')));
      say(before?.v === 1 && before.rounds[0] >= 1 && before.matches[0] === 0, 'the original build has recorded one round of the solo match');
      server.set(candidate);
      for (let pass = 1; pass <= 2; pass++) {
        await host.page.reload();
        await ready(host.page);
        await host.page.waitForSelector('.home .ways, .front, .table, .live:not(.front)', { timeout: 30_000 });
        if (await host.page.$('.home .ways')) await press(host, '继续牌局');
        await host.page.waitForSelector('.table, .live:not(.front)', { timeout: 30_000 });
        await host.page.waitForSelector('.result', { timeout: 15_000 });
        await pause(700);
        const after = await host.page.evaluate(() => JSON.parse(localStorage.getItem('guandan.record')));
        say(after.rounds[0] === before.rounds[0] && after.matches[0] === before.matches[0] && JSON.stringify(after.places) === JSON.stringify(before.places),
          `pass ${pass}: rounds, matches and places are unchanged (${after.rounds[0]} rounds)`);
        say(after.since === before.since && after.people.length === before.people.length && JSON.stringify(after.robots) === JSON.stringify(before.robots),
          `pass ${pass}: start time, friends and robot tallies are unchanged`);
      }
    } finally {
      await host.context.close().catch(() => {});
      for (const x of brokers) await x.close().catch(() => {});
      await server.close();
    }
  },

  /** B06: when saving migration fails, the old match stays readable and the retry uses the same match mark. */
  async B06(b) {
    console.log('B06 interrupted migration write and retry');
    if (!original) throw new Error('--original build is needed for B06');
    const brokers = await brokers4();
    const server = await switchServer(original);
    const host = await person(b, '阿庄', server.url, brokers, {});
    try {
      await press(host, '好友对战');
      await host.page.waitForSelector('.invitation .code:not(.off)', { timeout: 30_000 });
      const oldLink = await copyLink(host);
      const guest = await person(b, '小丁', oldLink, brokers, { face: 2 });
      await press(guest, '进房间');
      await until(() => scene(guest), 'the guest is in');
      await press(host, '开始', '.begin');
      for (const p of [host, guest]) await p.page.waitForSelector('.table, .live:not(.front)', { timeout: 30_000 });
      await until(async () => !!(await scene(guest))?.look, 'the guest sees the hand');
      await pauseHost(host, [guest]);
      const old = await host.page.evaluate(() => ({ game: JSON.parse(localStorage.getItem('guandan.table')).game, seats: localStorage.getItem('guandan.seats'), room: localStorage.getItem('guandan.room') }));
      say(!!old.game, 'the original match is put away before the migration');
      // every candidate save of table/seats fails while the flag is set, as with a full storage quota
      await host.context.addInitScript(() => {
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if ((key === 'guandan.table' || key === 'guandan.seats') && sessionStorage.getItem('failSave') === '1') throw new DOMException('full', 'QuotaExceededError');
          return set.call(this, key, value);
        };
      });
      await host.page.evaluate(() => sessionStorage.setItem('failSave', '1'));
      server.set(candidate);
      await host.page.reload();
      await ready(host.page);
      await press(host, '继续牌局');
      await host.page.waitForSelector('.table, .live:not(.front)', { timeout: 30_000 });
      await sees(host, '这一局还没存上。');
      const during = await host.page.evaluate(() => ({ table: localStorage.getItem('guandan.table'), seats: localStorage.getItem('guandan.seats'), room: localStorage.getItem('guandan.room') }));
      say(during.table === JSON.stringify(JSON.parse(during.table)) && JSON.parse(during.table).v === 1 && !JSON.parse(during.table).rev, 'failed writes leave the old readable table untouched');
      say(JSON.parse(during.table).game === old.game && during.room === old.room, 'the old match and candidate room stay readable during the failed migration');
      // clear the fault and restart: migration runs again from the same old input
      await host.page.evaluate(() => sessionStorage.removeItem('failSave'));
      await host.page.reload();
      await ready(host.page);
      await host.page.waitForSelector('.table, .live:not(.front), .home .ways, .front, .room', { timeout: 30_000 });
      if (await host.page.$('.home .ways')) await press(host, '继续牌局');
      await host.page.waitForSelector('.table, .live:not(.front)', { timeout: 30_000 });
      const first = await until(async () => { const s = await kept(host); return s?.rev === 2 && s?.match ? s : null; }, 'the retry saves the migrated table');
      let h = 2166136261;
      for (let i = 0; i < old.game.length; i++) h = Math.imul(h ^ old.game.charCodeAt(i), 16777619) >>> 0;
      say(first.match === `old-${h.toString(16).padStart(8, '0')}`, 'the old match receives the same stable mark on retry');
      say(first.game === old.game && first.chairs.filter((c) => c.person).length === JSON.parse(during.table).chairs.filter((c) => c.person).length, 'the retried migration keeps the same cards and number of people');
      await host.page.reload();
      await ready(host.page);
      await host.page.waitForSelector('.table, .live:not(.front), .home .ways, .front, .room', { timeout: 30_000 });
      if (await host.page.$('.home .ways')) await press(host, '继续牌局');
      await host.page.waitForSelector('.table, .live:not(.front)', { timeout: 30_000 });
      const second = await kept(host);
      say(second.match === first.match && second.room?.mark === first.room?.mark, 'a further restart keeps the same match mark and room');
    } finally {
      await host.context.close().catch(() => {});
      for (const x of brokers) await x.close().catch(() => {});
      await server.close();
    }
  },

  /** B05: a first-fix save with room and match inside the table wins over the global temporary room. */
  async B05(b) {
    console.log('B05 intermediate save binding is preferred over another global room');
    const brokers = await brokers4();
    const server = await switchServer(candidate);
    const r = await webRoomOn(b, server.url, brokers);
    try {
      const guest = await r.join('小丁');
      await r.begin();
      const old = { guest, scene: await scene(guest), n: await scenesCount(guest) };
      const mark = r.webLink.split('#r=')[1];
      await pauseHost(r.host, [guest]);
      // turn the table and seats into the first-fix shape (v1 + room + match, no new local revision fields or sources)
      await r.host.page.evaluate(() => {
        const strip = (x) => {
          delete x.rev; delete x.tableId; delete x.roomMode; delete x.roomState; delete x.roomLost; delete x.roomMark;
          for (const c of x.chairs ?? []) if (c.person) { delete c.person.source; delete c.person.via; }
        };
        for (const key of ['guandan.table', 'guandan.seats']) {
          const x = JSON.parse(localStorage.getItem(key));
          if (x) strip(x);
          localStorage.setItem(key, JSON.stringify(x));
        }
      });
      const seed = await r.host.page.evaluate(() => JSON.parse(localStorage.getItem('guandan.table')));
      say(seed.room?.mark === mark && seed.match && seed.rev === undefined, 'the saved match carries an in-table room and match like the first fix');
      // open temporary room B without dealing and leave again; global room and seats snapshot now describe B
      await press(r.host, '好友对战');
      await r.host.page.waitForSelector('.invitation .code:not(.off)', { timeout: 30_000 });
      const bLink = await copyLink(r.host);
      await r.host.page.keyboard.press('Escape');
      await press(r.host, '离开');
      await r.host.page.waitForSelector('.home .ways, .front');
      // upgrade and resume A
      await r.host.page.reload();
      await ready(r.host.page);
      await press(r.host, '继续牌局');
      await r.host.page.waitForSelector('.table, .live:not(.front)', { timeout: 30_000 });
      const saved = await kept(r.host);
      say(saved?.room?.mark === mark && saved?.match === seed.match, 'the match A keeps its own room mark and match, not the temporary B link');
      await until(async () => (await scenesCount(guest)) > old.n && !!(await scene(guest))?.look, 'the original guest comes back under the old A link', 60_000);
      const now = await scene(guest);
      say(now.me === old.scene.me && sortedHand(now) === sortedHand(old.scene), 'the original guest finds the same seat and hand');
      say(!bLink.includes(mark), 'the temporary link was a different room');
    } finally {
      await r.close();
      await server.close();
    }
  },

  /** A01: four at a mixed room, three web guests, both entrances reopened after a pause. */
  async A01(b) {
    console.log('A01 four-person mixed room');
    const r = await mixedRoom(b);
    try {
      const [w1, w2, w3] = [await r.joinWeb('网上甲'), await r.joinWeb('网上乙'), await r.joinWeb('网上丙')];
      await r.begin();
      const old = await Promise.all([w1, w2, w3].map(async (p) => ({ p, scene: await scene(p) })));
      const mark = r.webLink.split('#r=')[1];
      say(!!mark && (await kept(r.host))?.roomMode === 'mixed', 'the mixed room keeps its web mark beside the local room');
      await pauseHost(r.host, [w1, w2, w3]);
      await resumeMixed(r.host, [w1, w2, w3]);
      const saved = await kept(r.host);
      say(saved?.room?.mark === mark && saved?.roomState === 'valid', 'the restored web link is the same mark, not a new room');
      for (const { p, scene: before } of old) {
        const now = await scene(p);
        say(now.me === before.me, `${p.name} is back on seat ${before.me}`);
        const seats = now.seats.filter((x) => x.kind === 'person');
        say(seats.length === 4, `${p.name} sees four people at the table (not full)`);
      }
      say((await kept(r.host)).chairs.filter((c) => c.person).every((c) => ['host', 'web', 'lan'].includes(c.person.source)), 'the host kept where each seat came from');
    } finally {
      await r.close();
    }
  },

  /** A06: two quick taps during a delayed opening make one room, and leaving cancels the late callback. */
  async A06(b) {
    console.log('A06 repeated opening taps and a late callback after leaving');
    const brokers = await brokers4();
    const server = await switchServer(candidate);
    const host = await person(b, '阿庄', server.url, brokers, {
      init: () => {
        const original = SubtleCrypto.prototype.exportKey;
        SubtleCrypto.prototype.exportKey = function (...args) {
          return new Promise((ok, no) => setTimeout(() => original.apply(this, args).then(ok, no), 500));
        };
      },
    });
    const connections = () => brokers.reduce((n, x) => n + x.clients.size, 0);
    try {
      await host.page.evaluate(() => {
        const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('好友对战'));
        b.click();
        b.click();
      });
      await host.page.waitForSelector('.invitation .code:not(.off)', { timeout: 30_000 });
      await pause(600);
      say(connections() === 4, `two quick taps make one web entrance (${connections()} broker connections)`);
      const mark = await host.page.evaluate(() => JSON.parse(localStorage.getItem('guandan.seats'))?.room?.mark);
      say(!!mark, 'the opened room has one saved mark');
      // leave while the next opening is still on its way to the brokers
      await press(host, '关闭房间');
      await press(host, '离开');
      await host.page.waitForSelector('.home .ways, .front');
      await press(host, '好友对战');
      await press(host, '离开');
      await host.page.waitForSelector('.home .ways, .front');
      // start another table while the old opening may still be finishing
      await press(host, '人机对战');
      if (await host.page.$('.begin')) await press(host, '开始', '.begin');
      await host.page.waitForSelector('.hand .card', { timeout: 30_000 });
      await pause(5000);
      say(connections() === 0, `no broker connection is left after leaving the delayed opening (${connections()})`);
      const saved = await host.page.evaluate(() => JSON.parse(localStorage.getItem('guandan.table')));
      say(!!saved?.game && !saved?.room, 'the late opening does not write itself into a new table');
    } finally {
      await host.context.close().catch(() => {});
      for (const x of brokers) await x.close().catch(() => {});
      await server.close();
    }
  },

  /** A05: brokers are down while a mixed room is resumed; the local guest is back, the web link is not replaced and returns later. */
  async A05(b) {
    console.log('A05 web entrance temporarily unavailable while the local room stays');
    const r = await mixedRoom(b);
    try {
      const lan1 = await r.joinLan('局域网甲');
      const web1 = await r.joinWeb('网上甲');
      const web2 = await r.joinWeb('网上乙');
      await r.begin();
      const old = await Promise.all([lan1, web1, web2].map(async (p) => ({ p, scene: await scene(p), n: await scenesCount(p) })));
      const mark = r.webLink.split('#r=')[1];
      await pauseHost(r.host, [lan1, web1, web2]);
      for (const x of r.brokers) x.die();
      await press(r.host, '继续牌局');
      await r.host.page.waitForSelector('.table, .live:not(.front)', { timeout: 30_000 });
      const lanBefore = old[0].n;
      await press(r.host, '菜单');
      await press(r.host, '邀请好友');
      await r.host.page.waitForSelector('.invitation', { timeout: 30_000 });
      await until(async () => (await scenesCount(lan1)) > lanBefore && !!(await scene(lan1))?.look, 'the local guest returns without any broker', 40_000);
      say((await kept(r.host))?.room?.mark === mark && (await kept(r.host))?.roomState === 'valid', 'the unchanged web mark is kept while the network is down');
      // retry by asking again: no second web entrance is created
      await r.host.page.keyboard.press('Escape');
      await press(r.host, '菜单');
      await press(r.host, '邀请好友');
      await r.host.page.waitForSelector('.invitation', { timeout: 30_000 });
      await r.host.page.keyboard.press('Escape');
      say((await kept(r.host))?.room?.mark === mark, 'asking again does not replace the saved web entrance');
      // the brokers come back; the waiting web guests reconnect to the same link and seats
      for (const x of r.brokers) x.on = true;
      for (const { p, scene: before, n } of old.slice(1)) {
        await until(async () => (await scenesCount(p)) > n && !!(await scene(p))?.look && (await scene(p)).me === before.me, `${p.name} reconnects after the brokers return`, 60_000);
        say(true, `${p.name} is back under the same web link after the network returns`);
      }
      say((await kept(r.host))?.room?.mark === mark, 'the web mark is still the same after reconnecting');
    } finally {
      await r.close();
    }
  },

  /** A04: a damaged web recovery key in a mixed room; the local room keeps seats, and only a new web link replaces the old one. */
  async A04(b) {
    console.log('A04 damaged web recovery in a mixed room');
    const r = await mixedRoom(b, { init: SIX });
    try {
      const lan1 = await r.joinLan('局域网甲');
      const lan2 = await r.joinLan('局域网乙');
      const web1 = await r.joinWeb('网上甲');
      const web2 = await r.joinWeb('网上乙');
      const web3 = await r.joinWeb('网上丙');
      const oldGuests = [lan1, lan2, web1, web2, web3];
      await r.begin();
      const oldSeat = (await scene(lan1)).me;
      await pauseHost(r.host, oldGuests);
      // the second local guest stays away; only one local guest will come back
      await lan2.page.goto('about:blank');
      // in the test copy the saved web recovery key is damaged
      await r.host.page.evaluate(() => {
        const t = JSON.parse(localStorage.getItem('guandan.table'));
        t.room.key.kty = 'BROKEN';
        localStorage.setItem('guandan.table', JSON.stringify(t));
      });
      await r.host.page.reload();
      await ready(r.host.page);
      await press(r.host, '继续牌局');
      await r.host.page.waitForSelector('.table, .live:not(.front)', { timeout: 30_000 });
      const lanBefore = await scenesCount(lan1);
      await press(r.host, '菜单');
      await press(r.host, '邀请好友');
      // the local entrance opens; the old web key cannot be restored
      await sees(r.host, '上次的牌还在', 30_000);
      await sees(r.host, '原链接没能找回来');
      await until(async () => (await scenesCount(lan1)) > lanBefore && (await scene(lan1))?.look?.me === oldSeat, 'the local guest returns', 40_000);
      say(true, 'one local guest is back, and the host is told that the old web link could not be restored');
      say((await kept(r.host))?.room?.mark === r.webLink.split('#r=')[1], 'the damaged web room mark is still known for releasing its old seats');
      // explicitly replace the web link
      await press(r.host, '再请朋友');
      const saved = await kept(r.host);
      say(saved?.room?.mark && saved.room.mark !== r.webLink.split('#r=')[1] && saved.roomState === 'valid', 'a new web link and mark are created after choosing to invite again', 30_000);
      // open the new link for three web guests
      await r.host.page.evaluate(() => {
        const tab = [...document.querySelectorAll('.invitation .ways-in button')].find((x) => x.textContent.includes('互联网'));
        tab?.click();
      });
      await r.host.page.waitForSelector('.invitation .code:not(.off)', { timeout: 30_000 });
      const freshLink = await copyLink(r.host);
      say(freshLink !== r.webLink, 'the invitation shows the new link, not the damaged one');
      const hash = freshLink.slice(freshLink.indexOf('#'));
      const fresh = [];
      for (const name of ['新网上甲', '新网上乙', '新网上丙']) {
        const p = await person(b, name, r.base + hash, r.brokers, { face: fresh.length + 4 });
        await press(p, '进房间');
        await until(() => scene(p), `${name} comes in by the new link`, 30_000);
        fresh.push(p);
        r.people.push(p);
      }
      say(fresh.every((p) => true), 'three new web guests can sit through the new link');
      const now = await kept(r.host);
      const people = now.chairs.flatMap((c) => (c.person ? [c.person] : []));
      say(people.some((x) => x.name === '局域网甲' && x.source === 'lan') && people.some((x) => x.name === '局域网乙' && x.source === 'lan'), 'both local seats are kept (one online, one away)');
      say(['网上甲', '网上乙', '网上丙'].every((n) => !people.some((x) => x.name === n)), 'the old web seats were released for the new invitation');
      say(people.filter((x) => x.name.startsWith('新网上')).length === 3, 'the three new web guests have seats');
      // the old link leads nowhere
      const oldTry = await person(b, '旧链接', r.webLink, r.brokers, { face: 7 });
      await press(oldTry, '进房间');
      await pause(3000);
      say(!(await scene(oldTry)), 'the old web link no longer gets into the room');
      await oldTry.context.close();
      // the local guest was not dropped while only the web entrance was replaced
      await r.host.page.keyboard.press('Escape');
      const still = await scene(lan1).catch(() => null);
      say(!!still?.look && still.me === oldSeat, 'the online local guest stayed at the table through the web replacement');
    } finally {
      await r.close();
    }
  },

  /** A03: six with two local and three web guests, seats swapped, sources follow the people through a pause. */
  async A03(b) {
    console.log('A03 local and web guests together');
    const r = await mixedRoom(b, { init: SIX });
    try {
      const lan1 = await r.joinLan('局域网甲');
      const lan2 = await r.joinLan('局域网乙');
      const web1 = await r.joinWeb('网上甲');
      const web2 = await r.joinWeb('网上乙');
      const web3 = await r.joinWeb('网上丙');
      const guests = [lan1, lan2, web1, web2, web3];
      await until(() => r.host.page.evaluate(() => document.querySelectorAll('.room .seat').length === 6), 'six seats in the room');
      // swap the seats of one local and one web guest by clicking them on the host's seat chart
      const oldMe = { lan1: (await scene(lan1)).me, web1: (await scene(web1)).me };
      const aName = '局域网甲', bName = '网上甲';
      await r.host.page.evaluate((name) => {
        const el = [...document.querySelectorAll('.places .seat .sitter')].find((x) => x.textContent.includes(name));
        el.click();
      }, aName);
      await r.host.page.evaluate((name) => {
        const el = [...document.querySelectorAll('.places .seat .sitter')].find((x) => x.textContent.includes(name));
        el.click();
      }, bName);
      await until(async () => (await scene(lan1)).me === oldMe.web1 && (await scene(web1)).me === oldMe.lan1, 'the two swapped seats');
      await r.begin();
      const old = await Promise.all(guests.map(async (p) => ({ p, scene: await scene(p) })));
      const sources = Object.fromEntries((await kept(r.host)).chairs.flatMap((c) => (c.person && !c.person.host ? [[c.person.name, c.person.source]] : [])));
      say(sources['局域网甲'] === 'lan' && sources['局域网乙'] === 'lan', 'local guests are marked as local');
      say(sources['网上甲'] === 'web' && sources['网上乙'] === 'web' && sources['网上丙'] === 'web', 'web guests are marked as web');
      await pauseHost(r.host, guests);
      await resumeMixed(r.host, guests);
      for (const { p, scene: before } of old) {
        const now = await scene(p);
        say(now.me === before.me, `${p.name} came back to the seat after the swap (${before.me})`);
      }
      const after = Object.fromEntries((await kept(r.host)).chairs.flatMap((c) => (c.person ? [[c.person.name, c.person.source]] : [])));
      say(after['局域网甲'] === 'lan' && after['网上甲'] === 'web', 'the source follows each person to the new seat');
    } finally {
      await r.close();
    }
  },
};

const b = await makeBrowser(browserName);
let ran = 0;
const results = new Map();
const names = only.length ? only : Object.keys(T);
for (const name of names) {
  if (!(name in T)) {
    say(false, `unknown recovery case: ${name}`);
    results.set(name, 'failed');
    continue;
  }
  ran++;
  const before = failures.length;
  let crashed = false;
  try {
    await T[name](b);
  } catch (e) {
    crashed = true;
    say(false, `${name}: ${e.message}`);
    console.log(e.stack);
  }
  const status = !crashed && failures.length === before ? 'passed' : 'failed';
  results.set(name, status);
  console.log(`  ${name}: ${status}`);
}
await b.close().catch(() => {});
if (errors.length && !failures.length) failures.push(...errors.slice(0, 5));
const passed = [...results.values()].filter((x) => x === 'passed').length;
const failed = [...results.values()].filter((x) => x === 'failed').length;
console.log(`recovery: ${ran} cases, ${passed} passed, ${failed} failed, 0 skipped`);
if (!ran) {
  console.error('no recovery cases were selected');
  process.exit(1);
}
if (errors.length) console.error(errors.slice(0, 5).join('\n'));
if (failures.length) {
  console.error(failures.slice(0, 10).join('\n'));
  process.exit(1);
}
console.log('ok  recovery');
