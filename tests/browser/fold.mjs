// A phone that folds: it is opened and closed in the middle of a round, at both tables. Nothing is lost, the picture fits
// the page again, and the cards are where a finger looks for them: node tests/browser/fold.mjs [address]
import { act, browser, done, errors, open, start } from './player.mjs';
import { fingers } from './fingers.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const shots = process.env.SHOTS;
const b = await browser();
/** Closed under the bars of the browser, open, open upright, closed upright, closed. */
const FOLDS = [[951, 669], [951, 580], [669, 951], [466, 678], [678, 466], [678, 380]];
for (const flat of [true, false]) {
  const page = await open(b, url, { pace: 1, viewport: { width: 678, height: 380 }, hasTouch: true, prefs: { flat, name: '我', sound: 0, air: false, counter: true } });
  const { hand, tap } = await fingers(page);
  await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.includes('人机对战')).click());
  await start(page);
  await page.waitForFunction(() => document.querySelectorAll('.hand .card').length === 27);
  const held = () => page.evaluate(() => [...document.querySelectorAll('.hand [data-id]')].map((e) => e.dataset.id).sort().join());
  const mine = () => page.evaluate(() => !document.querySelector('.giving') && [...document.querySelectorAll('button')].some((x) => x.textContent === '提示'));
  // a few plays, and then it is one's own turn: nothing moves while the phone is folded
  const until = Date.now() + 120e3;
  for (;;) {
    if (Date.now() > until) throw new Error('it is never one’s turn with fewer cards');
    const n = (await held()).split(',').length;
    if (n < 23 && n > 8 && (await page.waitForTimeout(700), await mine())) break;
    await act(page);
    await page.waitForTimeout(60);
  }
  await page.keyboard.press('Escape');
  const before = await held();
  for (const [width, height] of FOLDS) {
    const where = `${flat ? 'plain' : 'real'} ${width}x${height}`;
    const must = (ok, what) => ok || errors.push(`${where}: ${what}`);
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(1200);
    const cards = await hand();
    must(await held() === before && await mine(), 'the cards or the turn have changed');
    const seen = await page.evaluate(() => {
      const stage = document.querySelector('#stage').getBoundingClientRect(), on = document.querySelector('canvas.world')?.stage;
      return { stage: [stage.left, stage.top, stage.right - innerWidth, stage.bottom - innerHeight], wide: document.documentElement.scrollWidth - innerWidth, turned: !!document.querySelector('.turned'), real: !!on, size: on && [on.size.w, on.size.h] };
    });
    must(seen.stage.every((x) => Math.abs(x) < 2) && seen.wide <= 0, `the table does not fill the page: ${seen.stage}, ${seen.wide}`);
    must(seen.turned === (height > width && width < 600), 'it lies on the wrong side');
    must(seen.real !== flat && (flat || seen.size.join() === (seen.turned ? [height, width] : [width, height]).join()), `another table or size: ${seen.size}`);
    must(cards.every(({ p: [x, y] }) => x > 0 && y > 0 && x < width && y < height), 'a card is off the page');
    // one card follows the finger, and goes back
    const card = cards.at(-1);
    await tap(card.p);
    await page.waitForTimeout(450);
    const chosen = () => page.$$eval('.hand .card.chosen', (all) => all.map((x) => +x.dataset.id));
    must((await chosen()).includes(card.id), 'a touch does not reach the card');
    if (shots) await page.screenshot({ path: `${shots}/fold-${where.replace(' ', '-')}.png` });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    must(!(await chosen()).length, 'the card stays chosen');
  }
  // and the match goes on
  for (let i = 0; i < 400 && (await held()) === before && (await mine()); i++) await act(page), await page.waitForTimeout(50);
  if ((await held()) === before && (await mine())) errors.push(`${flat ? 'plain' : 'real'}: one cannot play after folding`);
  console.log(`${flat ? 'plain' : 'real'}: ${before.split(',').length} cards kept through ${FOLDS.length} sizes`);
  await page.context().close();
}
done('fold');
await b.close();
