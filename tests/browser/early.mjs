// On a slow line one may begin at the plain table, and the real one comes between two hands, never within one:
// node tests/browser/early.mjs [address]
import { browser, done, errors, play, start } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const b = await browser();
const must = (ok, what) => {
  if (!ok) throw new Error(what);
  console.log(`  ok  ${what}`);
};
const context = await b.newContext({ viewport: { width: 844, height: 390 }, locale: 'zh-CN' });
await context.addInitScript(() => localStorage.setItem('guandan.prefs', '{"sound":0,"tempo":0.02}'));
const page = await context.newPage();
page.on('pageerror', (e) => errors.push(e.stack ?? e.message));
let come;
const coming = new Promise((r) => (come = r));
const asked = [];
page.on('request', (r) => asked.push(r.url()));
await page.route(/(faces|yard)[\w-]*\.(webp|glb)/, async (route) => (await coming, route.continue()));
await page.goto(url);
await page.waitForTimeout(3000);
must(!(await page.locator('#veil button').count()), 'nothing is offered to somebody who has hardly waited');
await page.waitForSelector('#veil button', { timeout: 10000 });
if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/early.png` });
must(!asked.some((x) => /brain-[\w-]+\.bin/.test(x)), 'the network of the robots does not take the line away from the picture');
await page.locator('#veil button').click({ timeout: 10000 });
await page.waitForSelector('#stage.plain .home');
must(true, 'the plain front page is there');
await page.getByRole('button', { name: '人机对战' }).click();
await start(page);
await page.waitForSelector('.hand .card');
await play(page, { until: (did) => (did.play ?? 0) + (did.pass ?? 0) > 1 });
come();
await page.waitForTimeout(4000);
must(await page.evaluate(() => !!document.querySelector('#stage.plain .hand .card') || !!document.querySelector('.result')), 'the hand is played to its end where it was begun');
await play(page, { until: () => page.evaluate(() => !!document.querySelector('canvas.world:not([hidden])') && !document.querySelector('#stage.plain')) });
await page.waitForSelector('main.live .hand .card');
await page.waitForTimeout(1500);
const cards = await page.evaluate(() => [document.querySelector('canvas.world').stage.hand.size, document.querySelectorAll('.hand .card').length]);
must(cards[0] > 20 && cards[0] === cards[1], `the next one is dealt at the real table: ${cards}`);
await play(page, { until: (did) => (did.play ?? 0) + (did.pass ?? 0) > 3 });
must((await page.locator('canvas.world').count()) === 1, 'and goes on there');
await b.close();
done('early');
