// A file of the page that does not come, and a page that is older than the site: node tests/browser/fresh.mjs [the folder of a build]
// The same build is served as two versions: in the old one the program and the three dimensions have other names.
import { createServer } from 'node:http';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { act, browser, done, errors, ready, start } from './player.mjs';

const root = process.argv[2] ?? 'dist';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
const names = readdirSync(join(root, 'assets')).filter((f) => /^(index|game|stage|more)-.*\.js$/.test(f));
const aged = (f) => f.replace(/-.*\./, '-OLDOLDOL.');
/** Which version the site has, which one the page is of that is handed out, and what does not come. */
const site = { files: 'new', page: 'new', stop: () => '' };
let pages = 0;
let missed = 0;
const waiting = [];
const server = createServer((q, a) => {
  const path = new URL(q.url, 'http://x').pathname.slice(1) || 'index.html';
  const how = site.stop(path);
  if (how === 'broken') return q.socket.destroy();
  if (how === 'still') return waiting.push(() => send());
  send();
  function send() {
    const file = site.files === 'old' ? names.find((f) => `assets/${aged(f)}` === path) : null;
    const gone = site.files === 'old' && names.some((f) => `assets/${f}` === path);
    const at = join(root, file ? `assets/${file}` : path);
    if (path === `assets/${aged(program)}` && !file) missed++;
    if (gone || !existsSync(at)) return a.writeHead(404).end();
    let body = readFileSync(at);
    if (path === 'index.html') pages++;
    const old = path === 'index.html' ? site.page === 'old' : site.files === 'old';
    if (old && /\.(html|js)$/.test(path)) body = names.reduce((s, f) => s.replaceAll(f, aged(f)), body.toString());
    a.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': path === 'index.html' ? 'max-age=600' : 'no-cache' }).end(body);
  }
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const b = await browser();
const must = (ok, what) => {
  console.log(`${ok ? '  ok  ' : '  BAD '}${what}`);
  if (!ok) errors.push(what);
};
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const person = async (prefs = {}) => {
  const context = await b.newContext({ viewport: { width: 844, height: 390 }, locale: 'zh-CN' });
  await context.addInitScript((prefs) => localStorage.getItem('guandan.prefs') ?? localStorage.setItem('guandan.prefs', JSON.stringify(prefs)), { tempo: 0.05, sound: 0, voice: 0, flat: true, ...prefs });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.stack ?? e.message));
  return page;
};
const home = (page, ms = 30_000) => page.waitForSelector('.home .ways, .front', { timeout: ms }).then(() => true, () => false);
const says = (page, ms = 10_000) => page.waitForSelector('#veil button', { timeout: ms }).then(() => true, () => false);
const program = names.find((f) => f.startsWith('index'));
const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/fresh-${name}.png` });

for (const [what, file] of [['the program', program], ['the style', readdirSync(join(root, 'assets')).find((f) => /^game-.*\.css$/.test(f))]]) {
  site.stop = (path) => (path.endsWith(file) ? 'broken' : '');
  const page = await person();
  await page.goto(url);
  must(await says(page), `${what} does not come: it is said`);
  await shot(page, 'failed');
  await page.locator('#veil button').click();
  await pause(1000);
  must(await says(page), 'and said again');
  site.stop = () => '';
  await page.locator('#veil button').click();
  must(await home(page), 'and then the game opens');
  await page.context().close();
}
{
  site.stop = (path) => (path.endsWith(program) ? 'still' : '');
  const page = await person();
  await page.goto(url, { waitUntil: 'commit' });
  must(await says(page, 40_000), 'the program stands still: it is said');
  site.stop = () => '';
  waiting.splice(0).forEach((go) => go());
  must(await home(page), 'and when it comes after all the game opens by itself');
  must((await page.locator('#veil button').count()) === 0, 'and nothing is said any more');
  await page.context().close();
}
{
  // the style comes a little after the program, which Safari begins all the same
  const style = readdirSync(join(root, 'assets')).find((f) => /^game-.*\.css$/.test(f));
  site.stop = (path) => (path.endsWith(style) ? 'still' : '');
  const page = await person();
  await page.goto(url, { waitUntil: 'commit' });
  await pause(1500);
  must((await page.locator('#veil button').count()) === 0, 'a style that is a little late is no failure');
  site.stop = () => '';
  waiting.splice(0).forEach((go) => go());
  must(await home(page), 'and the game opens when it is there');
  must(await page.evaluate(() => !!getComputedStyle(document.documentElement).getPropertyValue('--stock')), 'with its style');
  await page.context().close();
}
{
  // the page comes out of the cache of the browser, and what it asks for is gone
  Object.assign(site, { files: 'old', page: 'old' });
  const page = await person();
  await page.goto(url);
  await home(page);
  Object.assign(site, { files: 'new', page: 'new' });
  const again = await page.context().newPage();
  await again.goto(url);
  must((await home(again)) && (await again.evaluate((f) => !!document.querySelector(`script[src*="${f}"]`), program)), 'an old page from the cache makes room for the new version by itself');
  // Playwright's WebKit asks for the page each time
  if (missed || process.env.BROWSER !== 'webkit') must(missed > 0, 'which was an old page indeed');
  await page.context().close();
}
{
  // the site hands out the old page for a while longer
  Object.assign(site, { files: 'new', page: 'old' });
  const page = await person();
  pages = 0;
  await page.goto(url);
  must(await says(page), 'a page that stays old is said to be not complete');
  await pause(4000);
  must(pages <= 3, `and is not loaded over and over: ${pages} times`);
  site.page = 'new';
  await page.locator('#veil button').click();
  must(await home(page), 'until the new one is there');
  await page.context().close();
}
{
  // a match is being played while a new version is published, and then something is needed that is gone
  Object.assign(site, { files: 'old', page: 'old' });
  const page = await person();
  await page.goto(url);
  await home(page);
  await ready(page);
  await page.getByText('人机对战').click();
  await start(page);
  await page.waitForSelector('.hand .card');
  for (let n = 0; n < 2; ) if (/play|pass/.test((await act(page, { next: false })) ?? '')) n++; else await pause(50);
  // the last one is drawn, and then it is one's turn again
  await pause(300);
  await page.waitForFunction(() => document.querySelector('.playing button'), null, { timeout: 60_000 });
  const hand = () => page.evaluate(() => [...document.querySelectorAll('.hand .card')].map((c) => c.dataset.id >> 1).sort().join());
  const had = await hand();
  Object.assign(site, { files: 'new', page: 'new' });
  await page.getByLabel('菜单').click();
  await page.getByRole('tab', { name: '个人设置' }).click();
  await page.getByRole('radiogroup', { name: '牌桌样式' }).getByRole('radio', { name: '实景' }).click();
  must(await page.waitForFunction(() => document.querySelector('canvas.world') && document.querySelector('.live .hand .card'), null, { timeout: 60_000 }).then(() => true, () => false), 'the picture that is gone comes with the new version');
  const has = await hand();
  must(has === had, `and the match goes on with the same hand${has === had ? '' : `: ${had} / ${has}`}`);
  must(await page.evaluate((f) => !!document.querySelector(`script[src*="${f}"]`), program), 'on the new version');
  await page.context().close();
}
{
  // the panels come after the table: slowly, not at all, and then after all
  const panels = /\/more-[\w-]+\.js$/;
  site.stop = (path) => (panels.test(path) ? 'still' : '');
  let page = await person();
  await page.goto(url);
  await home(page);
  await ready(page);
  const opens = async () => (await page.getByLabel('设置').click(), page.waitForSelector('.sheet', { timeout: 1000 }).then(() => true, () => false));
  const t0 = Date.now();
  must(await opens(), `settings that are still on their way open at once: ${Date.now() - t0} ms`);
  must(await page.locator('.sheet .wait').count() === 1 && !(await page.locator('.sheet .group').count()), 'and say that something comes');
  await shot(page, 'panel-coming');
  await page.keyboard.press('Escape');
  must(!(await page.locator('.sheet').count()), 'they can be closed again');
  await opens();
  site.stop = () => '';
  waiting.splice(0).forEach((go) => go());
  must(await page.waitForSelector('.sheet .group', { timeout: 5000 }).then(() => true, () => false), 'and are filled when it is there');
  await page.context().close();
  site.stop = (path) => (panels.test(path) ? 'broken' : '');
  page = await person();
  await page.goto(url);
  await home(page);
  await ready(page);
  await pause(1500);
  must(!(await page.locator('[role=alert]').count()), 'panels that do not come are no matter to whoever plays');
  await opens();
  must(await page.waitForSelector('.sheet [role=alert]', { timeout: 5000 }).then(() => true, () => false), 'and whoever opens one is told');
  await shot(page, 'panel-failed');
  site.stop = () => '';
  await page.locator('.sheet .button').click();
  must(await page.waitForSelector('.sheet .group', { timeout: 5000 }).then(() => true, () => false), 'and can ask again');
  await page.context().close();
}
{
  // a match is being played on a page whose panels never came, and a new version is published
  Object.assign(site, { files: 'old', page: 'old' });
  site.stop = (path) => (/\/more-/.test(path) ? 'broken' : '');
  const page = await person();
  await page.goto(url);
  await home(page);
  await ready(page);
  await page.getByText('人机对战').click();
  await start(page);
  await page.waitForSelector('.hand .card');
  await page.waitForFunction(() => document.querySelector('.playing button'), null, { timeout: 60_000 });
  const hand = () => page.evaluate(() => [...document.querySelectorAll('.hand .card')].map((c) => c.dataset.id >> 1).sort().join());
  const had = await hand();
  Object.assign(site, { files: 'new', page: 'new' });
  site.stop = () => '';
  await Promise.all([page.waitForEvent('load', { timeout: 20_000 }).catch(() => {}), page.getByLabel('菜单').click()]);
  await page.waitForSelector('.hand .card', { timeout: 30_000 });
  await pause(1500);
  must(await page.evaluate((f) => !!document.querySelector(`script[src*="${f}"]`), program), 'a panel that is gone from the site brings the new version');
  must((await hand()) === had, 'and the same hand');
  await page.getByLabel('菜单').click();
  must(await page.waitForSelector('.sheet .go', { timeout: 5000 }).then(() => true, () => false), 'where the menu opens');
  await page.context().close();
}
{
  // The connection ends before the background downloads start. The menu has never opened.
  const page = await person({ flat: false });
  await page.goto(url);
  await ready(page);
  // On localhost the worker can run, but the game only starts it over HTTPS.
  await page.evaluate(() => navigator.serviceWorker.register('./sw.js'));
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
  await page.getByText('人机对战').press('Enter');
  await start(page);
  await page.waitForSelector('.hand .card', { state: 'attached' });
  site.stop = () => 'broken';
  await page.getByLabel('菜单').click();
  await page.getByRole('tab', { name: '个人设置' }).click();
  await page.waitForSelector('.where img');
  const previews = await page.locator('.where img').evaluateAll((all) => Promise.all(all.map((image) => image.decode())).then(() => true, () => false));
  must(previews, 'all places have a picture on the first offline visit to the menu');
  site.stop = () => '';
  await page.context().close();
}
await b.close();
server.close();
done('files that do not come');
