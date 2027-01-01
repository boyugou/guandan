// The plain table at every size: nothing lies over what one has to see or touch, every card answers to a finger, nothing
// moves while one thinks, and nothing of the other table is fetched. node tests/browser/plain.mjs [address of a build]
import { readFileSync } from 'node:fs';
import { runnerImport } from 'vite';
import { act, browser, done, errors, open, ready } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const b = await browser();
for (const [width, height] of [[568, 320], [667, 375], [844, 390], [1180, 820], [1440, 900], [390, 844]]) {
  const page = await open(b, url, { pace: 0.1, viewport: { width, height }, prefs: { flat: true, sound: 0, air: false, counter: width === 844 || width === 568 } });
  const say = (ok, what) => void (ok || errors.push(`${width}x${height}: ${what}`));
  // the first time it was not known yet that it would be the plain one
  const fetched = [];
  page.on('request', (r) => fetched.push(r.url().split('/').pop()));
  await page.reload();
  await page.waitForSelector('.home .ways');
  await page.waitForFunction(() => !document.querySelector('#veil:not(.gone)'), null, { timeout: 20000 });
  say(!fetched.some((f) => /^(stage|eggs|faces|yard)[-.]/.test(f)), `fetches ${fetched.filter((f) => /^(stage|eggs|faces|yard)[-.]/.test(f))}`);
  /** Pairs of things that lie over each other, and things that reach out of the screen. */
  const clear = async (where, ...names) => {
    const wrong = await page.evaluate((names) => {
      const all = names.flatMap((q) => [...document.querySelectorAll(q)].map((el) => ({ q, el, r: el.getBoundingClientRect() }))).filter((x) => x.r.width && getComputedStyle(x.el).opacity > 0.1);
      const out = [];
      for (const [i, { q, el, r }] of all.entries()) {
        if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`${q} reaches ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
        for (const o of all.slice(i + 1)) {
          if (o.el.contains(el) || el.contains(o.el)) continue;
          const [x, y] = [Math.min(r.right, o.r.right) - Math.max(r.left, o.r.left), Math.min(r.bottom, o.r.bottom) - Math.max(r.top, o.r.top)];
          if (x > 3 && y > 3) out.push(`${q} and ${o.q} by ${Math.round(x)} x ${Math.round(y)}`);
        }
      }
      return out;
    }, names);
    say(!wrong.length, `${where}: ${[...new Set(wrong)].join('; ')}`);
  };
  await clear('at home', '.poster b', '.ways .button', '.name-field', '.tools button');
  await page.evaluate(() => [...document.querySelectorAll('.home button')].find((x) => x.textContent.includes('改规矩')).click());
  await page.waitForTimeout(700);
  await clear('the seats', '.sitter', '.skill', 'header', 'aside > *');
  await page.evaluate(() => document.querySelector('.begin').click());
  const mine = () => page.waitForFunction(() => [...document.querySelectorAll('.playing button')].some((x) => x.textContent === '提示'), null, { timeout: 60000, polling: 50 });
  let ids = [];
  for (let i = 0; i < 3; i++) {
    await page.waitForFunction(() => document.querySelector('.playing .button'), null, { timeout: 60000 });
    if (await page.evaluate(() => [...document.querySelectorAll('.playing button')].some((x) => x.textContent === '提示'))) break;
    await act(page);
    await page.waitForTimeout(300);
  }
  await mine();
  await page.waitForTimeout(1500);
  await clear('the table', '.levels', '.tools button', '.counter', '.player:not(.at0) .egg', '.player:not(.at0) .name', '.player .left', '.player .pass', '.deep0 .fan', '.playing .button', '.sorting .button', '.talk-button');
  const still = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').map((a) => a.animationName ?? a.transitionProperty));
  say(!still.length, `moves while one thinks: ${still}`);
  // every card, where it can be seen
  ids = await page.$$eval('.hand .card', (all) => all.map((x) => +x.dataset.id));
  const on = (id) => page.evaluate((id) => {
    const el = document.querySelector(`.hand [data-id="${id}"]`), r = el.getBoundingClientRect(), turned = document.querySelector('.turned');
    // the middle of its corner
    return turned ? [r.right - r.width * 0.12, r.top + r.height * 0.2] : [r.left + r.width * 0.2, r.top + r.height * 0.12];
  }, id);
  const chosen = async () => (await page.waitForTimeout(40), page.$$eval('.hand .card.chosen', (all) => all.map((x) => +x.dataset.id)));
  const empty = width > height ? [width / 2, 4] : [width - 4, height / 2];
  let missed = 0;
  for (const id of ids) {
    await page.mouse.click(...await on(id));
    const now = await chosen();
    if (now.length !== 1 || now[0] !== id) missed++;
    await page.mouse.click(...empty);
    await page.waitForTimeout(260);
  }
  say(!missed, `${missed} of ${ids.length} cards were not hit`);
  // one plays while the panel to talk is open, and a tap beside it takes no card out of the hand
  await page.mouse.click(...await on(ids[0]));
  await page.locator('.talk-button').click();
  await page.waitForTimeout(500);
  await clear('while one talks', '.talk', '.acts button', '.hand .card.chosen');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/plain-talk-${width}x${height}.png` });
  await page.mouse.click(...(width > height ? [4, height * 0.45] : [width * 0.55, 4]));
  await page.waitForTimeout(100);
  say(!(await page.locator('.talk').count()), 'a tap beside the panel does not close it');
  say((await chosen()).join() === `${ids[0]}`, 'a tap beside the panel gives up the chosen card');
  await page.locator('.talk-button').click();
  await page.waitForTimeout(400);
  const before = await page.locator('.hand .card').count();
  // the hint chooses cards, or advises to pass; what is ready is played
  const answer = async () => (await page.locator('.hand .card').count()) < before || (await page.locator('.playing .note').count()) > 0;
  for (let i = 0; i < 3 && !(await answer()); i++) {
    const ready = page.locator('.playing .button.main:not(.weak):not(:disabled)');
    await ((await ready.count()) ? ready.first() : page.locator('.playing .button', { hasText: '提示' })).click({ timeout: 2000 });
    await page.waitForTimeout(300);
  }
  say(await answer(), 'nothing can be played from the open panel');
  // one's own play flies from the hand into the middle
  let flew = 0;
  // watched from before the play: on a busy machine the flight may be over when one comes to look
  await page.evaluate(() => (function watch() { (window.flew ||= !!document.querySelector('.throw.mine .card')?.getAnimations().length) || requestAnimationFrame(watch); })());
  for (let i = 0; i < 400 && !flew; i++) {
    const what = await act(page);
    if (what === 'play') flew = await page.waitForFunction(() => window.flew, null, { timeout: 1500 }).then(() => 1, () => -1);
    await page.waitForTimeout(30);
  }
  say(flew === 1, 'the cards do not fly from the hand');
  const fps = await page.evaluate(() => new Promise((ok) => { let n = 0; const t = performance.now(); const f = () => (++n, performance.now() - t > 2000 ? ok(n / 2) : requestAnimationFrame(f)); f(); }));
  console.log(`${width}x${height}: ${ids.length} cards, ${fps.toFixed(0)} frames a second`);
  await page.context().close();
}
// The widest plays from every side, beside the counter: the engine plays on until one lies there.
const { module: E } = await runnerImport(new URL('../../src/engine/engine.ts', import.meta.url).pathname);
const engine = await E.Engine.start(readFileSync(new URL('../../src/engine/rules.wasm', import.meta.url)));
const wide = [];
for (let seed = 1; seed < 400 && !wide.length; seed++) {
  const game = engine.open(E.RULES, [seed, 77]);
  for (let n = 0; n < 40 && !wide.length && game.look(0).phase === E.Phase.Play; n++) {
    const long = game.legal().find((m) => m.cards.length > 5);
    const { current } = game.look(0);
    if (!game.play(current, long ?? game.think(1, 0, seed + n))) break;
    if (long) for (const side of [1, 2, 3]) wide.push({ side, me: (current - side + 4) % 4, game: Buffer.from(game.save()).toString('base64'), n: long.cards.length });
  }
  game.close();
}
if (!wide.length) errors.push('no wide play was found');
for (const { side, me, game, n } of wide) for (const [width, height] of [[568, 320], [667, 375], [844, 390], [1180, 820], [390, 844]]) {
  const page = await open(b, url, { pace: 300, viewport: { width, height }, prefs: { flat: true, sound: 0, air: false, counter: true } });
  await page.evaluate(({ me, game, rules }) => {
    localStorage.setItem('guandan.key', '"plain-test-seat-1"');
    localStorage.setItem('guandan.table', JSON.stringify({ v: 1, settings: { rules, clock: 0 }, chairs: [4, 0, 5, 6].map((face, i) => ({ robot: 3, face, ...(i === me && { person: { key: 'plain-test-seat-1', name: 'Jun', face, host: true } }) })), game }));
  }, { me, game, rules: E.RULES });
  await page.reload();
  await page.waitForSelector('.home .ways');
  await ready(page);
  await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.includes('接着上回打')).click());
  await page.waitForSelector('.deep0 .fan');
  await page.waitForTimeout(1500);
  const by = await page.evaluate(() => {
    const [p, q] = ['.counter', '.deep0 .fan'].map((s) => document.querySelector(s).getBoundingClientRect());
    return [Math.min(p.right, q.right) - Math.max(p.left, q.left), Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top)].map(Math.round);
  });
  if (by[0] > 3 && by[1] > 3) errors.push(`${width}x${height}: ${n} cards from side ${side} and the counter by ${by.join(' x ')}`);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/wide-${width}-${side}.png` });
  await page.context().close();
}
console.log(`${wide.map((w) => `${w.n} cards from side ${w.side}`).join(', ')}, beside the counter`);
await b.close();
done('plain');
