// Pictures and films of the running game, for the website and the App Store. They are made from dist/ with fixed
// positions, so the same command gives them anew when the art has changed:
//
//   npm run pictures                    site/pictures and release/store for the App Store
//   npm run pictures -- readme          the question and answer in docs/pictures
//   npm run pictures -- site            only what the website needs; or: store
//   npm run pictures -- site hero,bomb  only some of them
//   … --lang en                         the game in English, into site/pictures/en and release/store/en
//
// Time does not run by itself here: the page gets a clock that is pushed on picture by picture. So every picture is
// complete, however long it takes to draw, and a slow machine makes the same film as a fast one.
import { slot } from './slots.mjs';
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import playwright from 'playwright-core';
import { runnerImport } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = resolve(process.env.DIST ?? join(root, 'dist'));
const at = process.argv.indexOf('--lang');
const LANG = at > 0 ? process.argv.splice(at, 2)[1] : '';
const SITE = join(root, 'site/pictures', LANG);
const STORE = join(root, 'release/store', LANG);
const [only, names] = process.argv.slice(2);
const wanted = (kind, name) => (!only || only === kind) && (!names || names.split(',').includes(name));
const temp = mkdtempSync(join(tmpdir(), 'guandan-'));

// ---- positions ----

const { module: E } = await runnerImport(join(root, 'src/engine/engine.ts'));
const engine = await E.Engine.start(readFileSync(join(root, 'src/engine/rules.wasm')));
const words = LANG ? (await runnerImport(join(root, `src/lang/${LANG}.ts`))).module[LANG] : {};
/** What stands on the page for this Chinese text. */
const say = (text) => words[text] ?? text;
/** The people in the pictures. */
const PEOPLE = LANG ? [say('老秦'), 'Ben', 'Lily'] : ['老秦', '阿明', '小雨'];
const KEY = 'pictures-of-the-game';
const bomb = (m) => [E.Kind.Bomb, E.Kind.StraightFlush, E.Kind.JokerBomb].includes(m.kind);

/** Lets the hand-written player play deal after deal and keeps the position that is worth most. */
function find(worth, { deals = 1500, rules = E.RULES, start } = {}) {
  let best = null;
  for (let seed = 1; seed <= deals; seed++) {
    const game = engine.open(rules, [seed, 77], start);
    for (let n = 0; n < 200 && game.look(0).phase === E.Phase.Play; n++) {
      const look = game.look(0);
      if (look.current === 0) {
        const found = worth(look, game);
        if (found && found.value > (best?.value ?? 0)) best = { ...found, game: Buffer.from(game.save()).toString('base64') };
      }
      const m = game.think(1, 0, seed + n);
      if (!game.play(look.current, m)) throw new Error('the player played what is not allowed');
    }
    game.close();
  }
  if (!best) throw new Error('no such position');
  return best;
}
/** What lies on the table in this trick. */
const trick = (look) => look.log.slice(look.leads.at(-1) ?? 0).filter((x) => x.m.cards.length);

/** A large bomb of one's own onto what the other side has just played, with much on the table. */
const POSITION_BOMB = () => find((look, game) => {
  if (!look.last || look.lastPlayer % 2 === 0 || bomb(look.last) || look.finished.length || look.hand.length < 15 || look.hand.length > 22) return null;
  const move = game.legal().filter((m) => m.kind === E.Kind.Bomb && m.cards.length >= 5 && m.cards.length < 8).sort((a, b) => b.cards.length - a.cards.length)[0];
  return move && { move, value: move.cards.length * 3 + look.last.cards.length * 2 + trick(look).length * 3 - Math.abs(look.hand.length - 18) * 0.5 };
});
/** The last cards of a round that one wins together with one's partner. */
const POSITION_END = () => find((look, game) => {
  if (look.finished.length !== 1 || look.finished[0] !== 2 || look.hand.length > 6) return null;
  const move = game.legal().find((m) => m.cards.length === look.hand.length);
  const left = look.left.reduce((n, x, s) => n + (s % 2 && x ? x : 0), 0);
  return move && { move, value: 1 + (bomb(move) ? 20 : 0) + move.cards.length + Math.min(left, 12) * 0.3 };
});
/** In the middle of a round, one's own turn. */
const POSITION_TURN = () => find((look, game) => {
  const wilds = look.hand.filter((c) => c === look.level * 4 + 1).length;
  const pictures = new Set(look.hand.map((c) => c >> 2)).size;
  if (!look.last || bomb(look.last) || look.finished.length || look.hand.length < 17 || look.hand.length > 21) return null;
  if (game.legal().filter((m) => m.cards.length && !bomb(m)).length < 2) return null;
  return { value: trick(look).length * 4 + look.last.cards.length * 2 + wilds * 3 + (look.hand.includes(53) ? 2 : 0) + pictures * 0.3 };
});
/** Six people, the sun about to rise: a turn of one's own, with plays of several others on the table. */
const SIX = { ...E.RULES, people: 6 };
const POSITION_SIX = () => find((look, game) => {
  if (!look.last || bomb(look.last) || look.finished.length || look.hand.length < 15 || look.hand.length > 21) return null;
  if (game.legal().filter((m) => m.cards.length && !bomb(m)).length < 2) return null;
  const wilds = look.hand.filter((c) => c === look.level * 4 + 1).length;
  return { value: trick(look).length * 4 + look.last.cards.length * 2 + wilds * 3 + (look.hand.includes(53) ? 2 : 0) };
}, { deals: 400, rules: SIX, start: { levels: [12, 11], banker: 0 } });
const positions = {};
const position = (name) => (positions[name] ??= { bomb: POSITION_BOMB, end: POSITION_END, turn: POSITION_TURN, six: POSITION_SIX }[name]());

/** As the game itself keeps a match: src/table/table.ts. */
/** Three in what came for the New Year and three as they always are, so that both are seen. */
const FRIENDS = { 1: say('三姐'), 3: say('大刘'), 5: say('豆豆') };
const AT_SIX = [[0], [1, 's15h18b18'], [6], [5, 's14h17b17n7'], [7], [2, 's17h20b20']];
const saved = (game, six) => ({
  v: 1,
  settings: { rules: six ? SIX : E.RULES, clock: 0, recall: 'all', chat: true },
  chairs: (six ? AT_SIX : [[0], [6], [7], [2]]).map(([face, look], i) => ({ robot: 3, face, ...(look && { person: { key: `${KEY}-${i}`, name: FRIENDS[i], face, look, host: false } }), ...(!i && { person: { key: KEY, name: PEOPLE[0], face, host: true } }) })),
  game,
  ...(six && { friends: true, lan: true }),
});

// ---- the page ----

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', wasm: 'application/wasm', svg: 'image/svg+xml', webp: 'image/webp', woff2: 'font/woff2', png: 'image/png', webmanifest: 'application/manifest+json' };
const server = createServer((q, r) => {
  const file = join(dist, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!file.startsWith(dist + sep) || !existsSync(file)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': TYPES[file.split('.').pop()] ?? 'application/octet-stream', 'content-length': statSync(file).size });
  createReadStream(file).pipe(r);
});
const address = () => `http://localhost:${server.address().port}/`;

const sleep = (ms) => new Promise((go) => setTimeout(go, ms));

/** A page with the game in it, whose time stands still from when the table is there. */
async function open(browser, { width, height, scale = 2, game = null, place = 'yard', lan = false, six = false, prefs = {} }) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme: 'dark', locale: LANG || 'zh-CN' });
  await context.addInitScript(({ stored, lan }) => {
    for (const [k, v] of Object.entries(stored)) localStorage.setItem(`guandan.${k}`, JSON.stringify(v));
    let a = 20260101;
    Math.random = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
    };
    // What the app gives to its page; here nobody is behind it.
    // A room on the web needs the internet. In the picture it has a link that leads nowhere, and no second way in.
    if (lan === 'web') Object.defineProperty(crypto, 'subtle', { value: undefined });
    if (lan) window.guandanLan = { open: async () => ({ links: [lan === 'web' ? 'https://boyugou.github.io/guandan/play/#r=this-room-is-a-picture' : 'http://192.168.1.23:8899/'] }), close() {}, send() {}, drop() {}, onguest() {} };
  }, { stored: { key: KEY, prefs: { name: PEOPLE[0], face: 0, place, sound: 0, voice: 0, music: false, ...prefs }, ...(game && { table: saved(game, six) }) }, lan });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error('in the page:', e.message));
  await page.goto(address());
  await page.waitForFunction(() => !document.getElementById('veil'), null, { timeout: 60_000 });
  if (await page.evaluate(() => document.querySelector('canvas.world') === null)) throw new Error('This machine draws no three dimensions.');
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 1000);
  await page.evaluate((scale) => {
    const { stage } = document.querySelector('canvas.world');
    // the game spares the phone; here every point is drawn, and for films more than that
    const set = stage.renderer.setPixelRatio.bind(stage.renderer);
    stage.renderer.setPixelRatio = () => set(scale);
    stage.resize(stage.size.w, stage.size.h, stage.margins);
    // the new clock begins at nothing, and time must not run backwards
    stage.last = performance.now();
    const since = new Map();
    window.__tick = (ms) => {
      for (const a of document.getAnimations()) {
        if (!since.has(a)) a.pause(), since.set(a, 0);
        const t = since.get(a) + ms;
        since.set(a, t);
        if (t >= a.effect.getComputedTiming().endTime) a.finish();
        else a.currentTime = t;
      }
    };
  }, Math.max(2, scale));
  return {
    page,
    /** Lets `ms` go by. */
    async run(ms, each = async () => {}) {
      for (let t = 0; t < ms; ) {
        const step = Math.min(33 + (Math.round(t / 33) % 3 ? 0 : 1), ms - t);
        await page.clock.runFor(step);
        await page.evaluate((ms) => window.__tick(ms), step);
        t += step;
        await each();
      }
    },
    press: (text) => page.evaluate((text) => [...document.querySelectorAll('button')].filter((b) => b.textContent.includes(text) || b.ariaLabel?.includes(text)).sort((a, b) => (b.textContent === text || b.ariaLabel === text) - (a.textContent === text || a.ariaLabel === text))[0].click(), say(text)),
    /** Takes up the cards of a move. */
    choose: (cards) => page.evaluate((cards) => {
      const all = [...document.querySelectorAll('.unseen .card')];
      for (const c of cards) {
        const i = all.findIndex((b) => +b.dataset.id >> 1 === c);
        all.splice(i, 1)[0].click();
      }
    }, cards),
    async put() {
      await page.evaluate((play) => [...document.querySelectorAll('.unseen .playing button')].find((b) => b.textContent === play).click(), say('出牌'));
      await sleep(50);
      await page.evaluate(() => document.querySelector('.readings .main')?.click());
    },
    shot: (path, type = 'png') => page.screenshot({ path, type, ...(type === 'jpeg' && { quality: 96 }), animations: 'allow', scale: 'device' }),
    close: () => context.close(),
  };
}

const webp = (from, to, quality = 84, width = 0) => execFileSync('cwebp', ['-quiet', '-q', String(quality), '-m', '6', '-sharp_yuv', '-resize', String(width), '0', from, '-o', to]);

/** The 3D table stamps the letters as the cards land. Wait for the last one to settle. */
const stamped = (g) => g.page.evaluate(() => {
  const title = document.querySelector('.climax b');
  return !!title?.textContent.trim() && getComputedStyle(title.parentElement).opacity === '1'
    && title.getAnimations({ subtree: true }).every((a) => a.playState === 'finished');
});

/** Every scene, up to the moment of its picture. */
const scenes = {
  async home(g) {
    await g.run(2600);
  },
  async turn(g) {
    await g.press('继续牌局');
    await g.run(3400);
  },
  async six(g) {
    await g.press('继续牌局');
    await g.run(1000);
    await sleep(200);
    // the three friends are there again, in what they wear
    await g.page.evaluate((all) => all.forEach(([face, look, name], i) => {
      if (!name) return;
      window.guandanLan.onguest(i, 'open');
      window.guandanLan.onguest(i, 'text', JSON.stringify({ do: 'hello', v: 1, seats: 6, key: `pictures-of-the-game-${i}`, name, face, look }));
    }), AT_SIX.map((who, i) => [...who, FRIENDS[i]]));
    await g.run(5200);
  },
  async bomb(g, before) {
    await g.press('继续牌局');
    await g.run(3000);
    if (before) await before();
    await g.choose(position('bomb').move.cards);
    await g.run(500);
    await g.put();
    for (let t = 0; t < 1500 && !(await stamped(g)); t += 33) await g.run(33);
  },
  async end(g) {
    await g.press('继续牌局');
    await g.run(3000);
    await g.choose(position('end').move.cards);
    await g.run(300);
    await g.put();
    await g.run(4600);
  },
  async room(g) {
    await g.press('好友对战');
    await g.run(700);
    await sleep(200);
    await g.run(700);
    // two friends come in
    await g.page.evaluate((names) => [[names[1], 5], [names[2], 3]].forEach(([name, face], i) => {
      window.guandanLan.onguest(i + 1, 'open');
      window.guandanLan.onguest(i + 1, 'text', JSON.stringify({ do: 'hello', v: 1, key: `guest-of-the-picture-${i}`, name, face }));
    }), PEOPLE);
    await g.run(2200);
  },
};
const needs = { turn: 'turn', six: 'six', bomb: 'bomb', end: 'end' };

// Every picture shows another place.
const WHERE = { bomb: 'yard', home: 'yard', turn: 'lamp', room: 'feast', end: 'lake', six: 'summit' };

async function still(browser, name, path, size, { app = false } = {}) {
  const g = await open(browser, { ...size, place: WHERE[name], six: name === 'six', lan: app || name === 'six' || (name === 'room' && 'web'), game: needs[name] ? position(needs[name]).game : null });
  await scenes[name](g);
  // nobody blinks in a picture
  for (let t = 0; t < 1000 && (await g.page.evaluate(() => document.querySelector('canvas.world').stage.eggs.some((e) => e.blink < 0.1))); t += 33) await g.run(33);
  if (name === 'bomb' && !(await stamped(g))) throw new Error('The bomb caption is missing from ' + basename(path));
  await g.shot(path);
  await g.close();
  console.log(path.startsWith(root) ? path.replace(root, '') : `${relative(root, SITE)}/${basename(path, '.png')}.webp`);
}

/** A film of what `play` does, 30 pictures a second. */
async function film(browser, name, size, { game, play, fade = 0, rate = 30, crf = 25 }) {
  const dir = mkdtempSync(join(temp, 'film-'));
  const g = await open(browser, { ...size, game });
  let n = 0;
  let rolling = false;
  const camera = async () => void (rolling && (await g.shot(join(dir, `${String(n++).padStart(5, '0')}.jpg`), 'jpeg')));
  await play(g, { begin: () => (rolling = true), run: (ms) => g.run(ms, camera) });
  await g.close();
  const [w, h] = [size.width, size.height];
  // A film that goes round begins where it ended: the end is laid over the beginning.
  const length = n / rate;
  const filter = fade
    ? `[0:v]split[a][b];[a]trim=start=${fade},setpts=PTS-STARTPTS[body];[b]trim=end=${fade},setpts=PTS-STARTPTS[head];[body][head]xfade=transition=fade:duration=${fade}:offset=${length - 2 * fade},scale=${w}:${h}:flags=lanczos,format=yuv420p[v]`
    : `[0:v]scale=${w}:${h}:flags=lanczos,format=yuv420p[v]`;
  const from = ['-y', '-loglevel', 'error', '-framerate', String(rate), '-i', join(dir, '%05d.jpg'), '-filter_complex', filter, '-map', '[v]', '-an'];
  execFileSync('ffmpeg', [...from, '-c:v', 'libx264', '-preset', 'veryslow', '-crf', String(crf), '-movflags', '+faststart', join(SITE, `${name}.mp4`)]);
  execFileSync('ffmpeg', [...from, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', String(crf + 11), '-row-mt', '1', join(SITE, `${name}.webm`)]);
  // What is seen until the film comes is its first picture.
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(SITE, `${name}.mp4`), '-frames:v', '1', join(dir, 'first.png')]);
  webp(join(dir, 'first.png'), join(SITE, `${name}.webp`), 80);
  rmSync(dir, { recursive: true });
  console.log(`${relative(root, SITE)}/${name}.mp4, .webm and .webp, ${length.toFixed(1)} s`);
}

/** Only the table: a title and a portrait have no buttons. */
const bare = (g) => g.page.evaluate(() => {
  document.querySelector('canvas.world').stage.setMenu([]);
  document.querySelector('#app').style.visibility = 'hidden';
  document.querySelector('canvas.world').style.visibility = 'visible';
});

// The link preview is a group portrait. The normal camera leaves room for the menu on the right.
async function cover(browser) {
  const g = await open(browser, { width: 1280, height: 640, scale: 1 });
  await g.run(2200);
  await g.page.evaluate(() => {
    const stage = document.querySelector('canvas.world').stage;
    stage.setMenu([]);
    const home = stage.target();
    stage.target = () => ({ ...home, shift: 0.042, fov: 29, to: [0, 6, -6] });
    const [qin, doudou, , jiu] = stage.eggs;
    qin.sit(-13.95, 1.8, 1.54, 0.33);
    doudou.sit(11.3, 0.35, 1.52, -0.27);
    jiu.sit(20.35, -4.4, 1.58, -0.44);
    for (const egg of stage.eggs) egg.eyesOn.set(0, 12, 46);
  });
  await bare(g);
  await g.run(2850);
  const path = join(SITE, 'share.jpg');
  await g.page.screenshot({ path, type: 'jpeg', quality: 91 });
  await g.close();
  console.log(relative(root, path));
}

// The README asks for a play that beats a straight flush. A new deal would change the answer.
async function readme(browser) {
  const { game, move } = position('bomb');
  const deal = engine.load(Buffer.from(game, 'base64'));
  const { level, last, lastPlayer, hand } = deal.look(0);
  deal.close();
  const wild = level * 4 + 1;
  const ranks = (cards) => [...cards].sort((a, b) => a - b).map((c) => c === 53 ? 'Y' : '23456789TJQKAx'[c >> 2]).join('');
  if (level !== 0 || lastPlayer !== 3 || last?.kind !== E.Kind.FullHouse || ranks(last.cards) !== '88AAA'
    || ranks(hand) !== '2234444455589TTQQQQKxY' || !move.cards.includes(wild) || ranks(move.cards) !== '244444') {
    throw new Error('Check the hand in both READMEs before replacing the pictures.');
  }
  const g = await open(browser, { width: 1280, height: 592, scale: 1.5, game });
  const folder = join(root, 'docs/pictures', LANG);
  mkdirSync(folder, { recursive: true });
  const take = async (name) => {
    const path = join(folder, name + '.webp');
    const frame = join(temp, name + '.png');
    await g.shot(frame);
    webp(frame, path, 86);
    console.log(relative(root, path));
  };
  await scenes.bomb(g, () => take('hand'));
  await g.run(165);
  if (!(await stamped(g))) throw new Error('Missing bomb caption in the README answer');
  await take('answer');
  await g.close();
}

const titles = (size) => ({
  play: async (g, camera) => {
    await g.run(2200);
    await bare(g);
    await g.run(4000);
    camera.begin();
    await camera.run(9000);
  },
  fade: 1,
  crf: size.height > size.width ? 27 : 26,
});

await slot('browser', 18);

const browser = await playwright.chromium.launch({
  ...(process.env.CHROMIUM && { executablePath: process.env.CHROMIUM }),
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'],
});
await new Promise((go) => server.listen(0, go));
try {
  if (!existsSync(join(dist, 'index.html'))) throw new Error('dist/ is empty: npm run build');
  mkdirSync(SITE, { recursive: true });
  if (only === 'readme') await readme(browser);
  // ---- the website ----
  if (wanted('site', 'share')) await cover(browser);
  const wide = { width: 1600, height: 900, scale: 2 };
  const tall = { width: 720, height: 1280, scale: 2 };
  if (wanted('site', 'hero')) await film(browser, 'hero', { ...wide, scale: 1.5 }, titles(wide));
  if (wanted('site', 'hero-tall')) await film(browser, 'hero-tall', { ...tall, scale: 1.5 }, titles(tall));
  if (wanted('site', 'bomb')) {
    const { game, move } = position('bomb');
    await film(browser, 'bomb', { width: 1280, height: 592, scale: 1.5 }, {
      game,
      fade: 0.5,
      play: async (g, camera) => {
        await g.press('继续牌局');
        await g.run(2600);
        camera.begin();
        await camera.run(1300);
        for (const c of move.cards) {
          await g.choose([c]);
          await camera.run(110);
        }
        await camera.run(450);
        await g.put();
        await camera.run(3600);
        const turn = () => g.page.evaluate((hint) => [...document.querySelectorAll('.unseen button, .unseen .playing button')].some((b) => b.textContent === hint), say('提示'));
        for (let t = 0; t < 9000 && !(await turn()); t += 100) await camera.run(100);
        await camera.run(600);
        // and the next trick, as the game advises
        await g.press('提示');
        await g.page.waitForSelector('.unseen .card.chosen', { state: 'attached' });
        await camera.run(900);
        await g.put();
        await camera.run(4600);
      },
    });
  }
  const PICTURES = { turn: { width: 1280, height: 592, scale: 2 }, end: { width: 1280, height: 592, scale: 2 }, six: { width: 1280, height: 592, scale: 2 }, room: { width: 844, height: 390, scale: 3 }, phone: { width: 844, height: 390, scale: 3 }, pad: { width: 1180, height: 820, scale: 2 }, mac: { width: 1440, height: 900, scale: 2 } };
  const OF = { phone: 'turn', pad: 'bomb', mac: 'home' };
  for (const [name, size] of Object.entries(PICTURES)) {
    if (!wanted('site', name)) continue;
    const path = join(temp, `${name}.png`);
    await still(browser, OF[name] ?? name, path, size);
    webp(path, join(SITE, `${name}.webp`), 82);
    webp(path, join(SITE, `${name}-small.webp`), 80, 1200);
  }
  // ---- the App Store ----
  const DEVICES = { iphone: { width: 956, height: 440, scale: 3 }, ipad: { width: 1376, height: 1032, scale: 2 }, mac: { width: 1440, height: 900, scale: 2 } };
  for (const [device, size] of Object.entries(DEVICES)) {
    mkdirSync(join(STORE, device), { recursive: true });
    for (const [i, name] of ['bomb', 'home', 'turn', 'room', 'end'].entries()) if (wanted('store', device) || wanted('store', name)) await still(browser, name, join(STORE, device, `${i + 1}-${name}.png`), size, { app: true });
  }
} finally {
  await browser.close();
  server.close();
  rmSync(temp, { recursive: true, force: true });
}
