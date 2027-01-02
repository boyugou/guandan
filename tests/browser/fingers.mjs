// What a person does to their own cards, with real touches where the browser has them, in both pictures of the table; and
// matches that stand at a certain point, made by the engine.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';
import { open } from './player.mjs';

export async function fingers(page, name = '') {
  const sheet = await page.context().newCDPSession(page).catch(() => null);
  /** The cards from left to right, and the points where each is seen, on the page. */
  const look = () => page.evaluate(() => {
    const stage = document.querySelector('canvas.world')?.stage;
    const turned = !!document.querySelector('.turned');
    return [...document.querySelectorAll('.hand .card')].map((c) => {
      const id = Number(c.dataset.id);
      if (stage) {
        const [x, y] = stage.cardOn(id);
        return { id, x, y, p: turned ? [innerWidth - y, x] : [x, y] };
      }
      const r = c.getBoundingClientRect(), cw = parseFloat(getComputedStyle(c).width);
      const p = turned ? [r.right - cw * 0.2, r.top + cw * 0.18] : [r.left + cw * 0.18, r.top + cw * 0.2];
      return { id, x: turned ? p[1] : p[0], y: turned ? innerWidth - p[0] : p[1], p };
    }).sort((a, b) => a.x - b.x || a.y - b.y);
  });
  /** When they lie still. Without a graphics chip that takes longer. */
  const hand = async () => {
    for (let was = await look(), n = 0; ; n++) {
      await page.waitForTimeout(150);
      const now = await look();
      if (n > 40 || now.every((c, i) => c.id === was[i]?.id && Math.hypot(c.x - was[i].x, c.y - was[i].y) < 1)) return now;
      was = now;
    }
  };
  const touch = (type, p) => sheet.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
  const tap = async (p) => {
    if (sheet) return await touch('touchStart', p), await touch('touchEnd');
    await page.touchscreen.tap(...p);
  };
  /** Rests on a point, goes to another, and lets go there. In WebKit with the mouse, which takes the same way. */
  const drag = async (p, q, rest = 420) => {
    if (sheet) await touch('touchStart', p);
    else await page.mouse.move(...p), await page.mouse.down();
    await page.waitForTimeout(rest);
    for (let i = 1; i <= 8; i++) {
      const at = [p[0] + ((q[0] - p[0]) * i) / 8, p[1] + ((q[1] - p[1]) * i) / 8];
      if (sheet) await touch('touchMove', at);
      else await page.mouse.move(...at);
      await page.waitForTimeout(25);
    }
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/drag-${name.replace(" ", "-")}-${rest}.png` });
    if (sheet) await touch('touchEnd');
    else await page.mouse.up();
    await page.waitForTimeout(700);
  };
  const chosen = () => page.locator('.hand .card.chosen').count();
  const prefs = () => page.evaluate(() => JSON.parse(localStorage.getItem('guandan.prefs')));
  const order = async () => (await page.evaluate(() => JSON.parse(localStorage.getItem('guandan.hand'))));
  const middle = async (q) => {
    const r = await page.locator(q).boundingBox();
    return [r.x + r.width / 2, r.y + r.height / 2];
  };
  /** A disc in the real place, or a button of the plain one. */
  const at = async (id, q) => {
    const on = await page.evaluate((id) => {
      const d = document.querySelector('canvas.world')?.stage.discs[id];
      return d && (d.shown ? (document.querySelector('.turned') ? [innerWidth - d.seen.y, d.seen.x] : [d.seen.x, d.seen.y]) : 'away');
    }, id);
    return on === 'away' ? null : on ?? middle(q);
  };
  return { sheet, hand, touch, tap, drag, chosen, prefs, order, middle, at };
}

const from = (path) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
export const E = (await runnerImport(from('src/engine/engine.ts'))).module;
export const arranging = (await runnerImport(from('src/ui/arrange.ts'))).module;
export const engine = await E.Engine.start(readFileSync(from('src/engine/rules.wasm')));
export const save = (game) => Buffer.from(game.save()).toString('base64');

/** Opens a page in which the person sits at `me` in this match. */
export async function sit(b, url, { game, me, size: [width, height], pace = 300, prefs = {} }) {
  const key = 'a-seat-for-the-tests';
  const table = { v: 1, settings: { rules: E.RULES, clock: 0 }, chairs: [4, 0, 5, 6].map((face, i) => ({ robot: 3, face, ...(i === me && { person: { key, name: 'Jun', face, host: true } }) })), game };
  // it is there before the page is: loading anew would break off what WebKit still fetches
  const page = await open(b, url, { pace, viewport: { width, height }, hasTouch: true, prefs: { sound: 0, air: false, ...prefs }, kept: { key, table } });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.includes('继续牌局')).click());
  await page.waitForSelector('.hand .card', { state: 'attached' });
  return page;
}
