// Every place as it is seen in the running game, for judging them side by side. Needs a build in dist/, and magick.
//   node art/sheet.mjs <folder for the pictures> [--place yard,lamp] [--size 568x320,1440x900] [--scene home,turn,six,bomb,end,react,strip]
// --level 0,9,12: the same place as it looks when the higher side plays these levels, 0 for a 2 and 12 for an ace.
// react: what a place answers to a bomb, 0.5, 1.1 and 2 seconds after it; strip: the same every 100 ms for 3 seconds. Time stands still in the page and is pushed on by hand, so that every picture shows the same moment.
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';
import { browser } from '../tests/browser/player.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = resolve(process.env.DIST ?? join(root, 'dist'));
const [to] = process.argv.slice(2);
const of = (name, all) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1].split(',') : all);
const PLACES = of('place', [...new Set([...readFileSync(join(root, 'src/ui/place.tsx'), 'utf8').matchAll(/\['(\w+)', t\(/g)].map((m) => m[1]))]);
const SIZES = of('size', ['568x320', '844x390', '390x844', '1440x900']);
const SCENES = of('scene', ['home', 'turn', 'six', 'end']);
const LEVELS = of('level', ['']);
mkdirSync(to, { recursive: true });

const { module: E } = await runnerImport(join(root, 'src/engine/engine.ts'));
const engine = await E.Engine.start(readFileSync(join(root, 'src/engine/rules.wasm')));
const strong = (m) => [E.Kind.Bomb, E.Kind.StraightFlush, E.Kind.JokerBomb].includes(m.kind);

/** The best of some rounds that robots play, by what `worth` says of a turn of one's own. */
function find(people, worth, deals = people > 4 ? 60 : 250) {
  let best = null;
  for (let seed = 1; seed <= deals; seed++) {
    const game = engine.open({ ...E.RULES, people }, [seed, 77]);
    for (let n = 0; n < 400 && game.look(0).phase === E.Phase.Play; n++) {
      const look = game.look(0);
      const found = look.current === 0 && worth(look, game);
      if (found && found.value > (best?.value ?? 0)) best = { ...found, game: Buffer.from(game.save()).toString('base64') };
      // with six the robots live elsewhere: here each beats the one before it with the lowest it has
      const move = people > 4 ? game.legal().filter((m) => m.cards.length && !strong(m))[look.last ? 0 : n % 7] ?? game.think(1, 0, seed + n) : game.think(1, 0, seed + n);
      if (!game.play(look.current, move)) throw new Error('not allowed');
    }
    game.close();
  }
  if (!best) throw new Error('no such position');
  return best;
}
const trick = (look) => look.log.slice(look.leads.at(-1) ?? 0).filter((x) => x.m.cards.length);
const full = (least, most) => (look) => look.last && !look.finished.length && look.hand.length >= least && look.hand.length <= most && { value: trick(look).length * 4 + look.last.cards.length * 2 + 1 };
const made = {};
const REACTS = (scene) => scene === 'react' || scene === 'strip';
const AFTER = SCENES.includes('strip') ? Array(30).fill(100) : [500, 600, 900];
const POSITIONS = {
  turn: () => find(4, full(17, 21)),
  six: () => find(6, full(17, 22)),
  bomb: () => find(4, (look, game) => {
    if (!look.last || strong(look.last) || look.finished.length || look.hand.length < 15) return null;
    const move = game.legal().filter((m) => m.kind === E.Kind.Bomb && m.cards.length >= 5 && m.cards.length < 8)[0];
    return move && { move, value: move.cards.length * 3 + trick(look).length * 3 };
  }),
  react: () => POSITIONS.turn(),
  strip: () => POSITIONS.turn(),
  end: () => find(4, (look, game) => {
    if (look.finished.length !== 1 || look.finished[0] !== 2 || look.hand.length > 6) return null;
    const move = game.legal().find((m) => m.cards.length === look.hand.length);
    return move && { move, value: move.cards.length };
  }),
};
const KEY = 'pictures-of-the-places';
const saved = (game, people) => ({
  v: 1, settings: { rules: { ...E.RULES, people }, clock: 0, recall: 'all', counter: true, chat: true }, game,
  chairs: [0, 6, 7, 2, 4, 5].slice(0, people).map((face, i) => ({ robot: 3, face, ...(!i && { person: { key: KEY, name: '老秦', face, host: true } }) })),
});

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', wasm: 'application/wasm', svg: 'image/svg+xml', webp: 'image/webp', woff2: 'font/woff2' };
const server = createServer((q, r) => {
  const file = join(dist, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!file.startsWith(dist + sep) || !existsSync(file)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': TYPES[file.split('.').pop()] ?? 'application/octet-stream', 'content-length': statSync(file).size });
  createReadStream(file).pipe(r);
});
await new Promise((go) => server.listen(0, go));
const sleep = (ms) => new Promise((go) => setTimeout(go, ms));

const b = await browser();
async function look(scene, size) {
  const [width, height] = size.split('x').map(Number);
  const position = POSITIONS[scene] && (made[scene] ??= POSITIONS[scene]());
  const context = await b.newContext({ viewport: { width, height }, deviceScaleFactor: width > 1000 ? 1 : 2, hasTouch: width < 1000, locale: 'zh-CN' });
  await context.addInitScript((stored) => {
    for (const [k, v] of Object.entries(stored)) localStorage.setItem(`guandan.${k}`, JSON.stringify(v));
    let a = 20260101;
    Math.random = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
    };
  }, { key: KEY, prefs: { name: '老秦', face: 0, place: REACTS(scene) ? (PLACES[0] === 'yard' ? 'lamp' : 'yard') : PLACES[0], sound: 0, voice: 0, music: false }, ...(position && { table: saved(position.game, scene === 'six' ? 6 : 4) }) });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error('in the page:', e.message));
  page.on('console', (m) => m.type() === 'error' && console.error('in the page:', m.text().slice(0, 600)));
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.waitForFunction(() => !document.getElementById('veil'), null, { timeout: 90_000 });
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 1000);
  await page.evaluate(() => {
    const { stage } = document.querySelector('canvas.world');
    stage.last = performance.now();
    stage.sway.set(0, 0);
    stage.look = ((look) => (now, dt = 0) => look.call(stage, now, Math.max(0, dt)))(stage.look);
    window.__tick = (ms) => {
      for (const a of document.getAnimations()) {
        a.pause();
        const t = (a.currentTime ?? 0) + ms;
        if (t >= a.effect.getComputedTiming().endTime) a.finish();
        else a.currentTime = t;
      }
    };
  });
  const run = async (ms) => {
    for (let t = 0; t + 16 < ms; t += 33) await page.clock.runFor(33), await page.evaluate(() => window.__tick(33));
  };
  const press = (...texts) => page.evaluate((texts) => [...document.querySelectorAll('button')].find((b) => texts.some((x) => b.textContent.includes(x))).click(), texts);
  await run(1200);
  if (position) {
    await press('接着上回打', '继续');
    await run(scene === 'six' ? 4200 : 3400);
  }
  if (position?.move) {
    await page.evaluate((cards) => {
      const all = [...document.querySelectorAll('.unseen .card')];
      for (const c of cards) all.splice(all.findIndex((b) => +b.dataset.id >> 1 === c), 1)[0].click();
    }, position.move.cards);
    await run(400);
    await page.evaluate(() => [...document.querySelectorAll('.unseen .playing button')].find((b) => /^出/.test(b.textContent)).click());
    await sleep(60);
    await page.evaluate(() => document.querySelector('.readings .main')?.click());
    await run(scene === 'bomb' ? 720 : 5200);
  }
  for (const place of PLACES) {
    await page.evaluate((place) => {
      window.arrived = false;
      void document.querySelector('canvas.world').stage.enter(place).then(() => (window.arrived = true));
    }, place);
    for (let i = 0; i < 600 && !(await page.evaluate(() => window.arrived)); i++) await sleep(40), await run(33);
    await run(scene === 'bomb' ? 66 : 400);
    const shot = (name) => page.screenshot({ path: join(to, `${scene}-${size}-${name}.png`), scale: width > 1000 ? 'css' : 'device' });
    if (!REACTS(scene)) for (const level of LEVELS) {
      if (level) await page.evaluate((level) => { const { world } = document.querySelector('canvas.world').stage; world.tell(level, true); }, Number(level)), await run(66);
      await shot(place + (level && `-${level}`));
    }
    else {
      // the position may have had bombs in it: here it is the first one for a long time
      await page.evaluate(() => { const { world } = document.querySelector('canvas.world').stage; world.used = { to: 0, many: 0 }; world.strike(8, 1.5); });
      for (const [i, ms] of AFTER.entries()) await run(ms), await shot(`${place}-${i}`), process.env.DEBUG && console.log(place, i, JSON.stringify(await page.evaluate(() => { const s = document.querySelector('canvas.world').stage; return { clock: s.clock, still: s.still, used: s.world.used, busy: s.world.busy, shown: s.world.shown, every: s.every, passing: (() => { const r = []; s.world.group.traverse((o) => o.userData.passing && r.push([o.visible, o.parent?.visible, o.getWorldPosition(o.position.clone()).toArray(), o.getWorldScale(o.position.clone()).toArray(), o.material.uniforms.scared?.value.toArray(), o.material.uniforms.time.value])); return r; })(), programs: s.renderer.info.programs.filter((p) => p.diagnostics && !p.diagnostics.runnable).map((p) => p.name + JSON.stringify(p.diagnostics).slice(0, 500)), sun: s.world.sun.position.toArray() }; })));
    }
  }
  await context.close();
  const wide = width > height;
  execFileSync('magick', ['montage', ...PLACES.flatMap((p) => (REACTS(scene) ? AFTER.map((_, i) => `${p}-${i}`) : LEVELS.map((l) => p + (l && `-${l}`)))).map((p) => join(to, `${scene}-${size}-${p}.png`)), '-tile', `${scene === 'strip' ? 6 : scene === 'react' ? 3 : wide ? 2 : 4}x`, '-geometry', `${scene === 'strip' ? 420 : scene === 'react' ? 660 : wide ? 1000 : 480}x+8+8`, '-background', '#222', join(to, `sheet-${scene}-${size}.jpg`)]);
  console.log(join(to, `sheet-${scene}-${size}.jpg`));
}
try {
  for (const scene of SCENES) for (const size of SIZES) await look(scene, size);
} finally {
  await b.close();
  server.close();
}
