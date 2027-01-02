// A new version is offered on the first page, without opening anything: node tests/browser/newer.mjs [the folder of a build]
// A service worker wants https, so this serves it with a certificate made for the moment. The new version is the same
// build with another word at the end of its worker.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { browser, done, errors } from './player.mjs';

const root = process.argv[2] ?? 'dist';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
const made = mkdtempSync(join(tmpdir(), 'newer-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost', '-keyout', join(made, 'key'), '-out', join(made, 'cert')], { stdio: 'ignore' });
const [key, cert] = ['key', 'cert'].map((f) => readFileSync(join(made, f)));
rmSync(made, { recursive: true });
let edition = 1;
const server = createServer({ key, cert }, (q, a) => {
  const path = new URL(q.url, 'https://x').pathname.slice(1) || 'index.html';
  const at = join(root, path);
  if (!existsSync(at)) return a.writeHead(404).end();
  const body = readFileSync(at);
  a.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-cache' }).end(path === 'sw.js' ? `${body}\n// ${edition}` : body);
});
await new Promise((ok) => server.listen(0, ok));
const url = `https://localhost:${server.address().port}/`;
const b = await browser('chromium', '--ignore-certificate-errors');
const must = (ok, what) => {
  console.log(`${ok ? '  ok  ' : '  BAD '}${what}`);
  if (!ok) errors.push(what);
};
const OFFER = '.newer button';
const offered = (page, ms = 30_000) => page.waitForSelector(OFFER, { timeout: ms }).then(() => true, () => false);

for (const flat of [false, true]) for (const [width, height] of [[568, 320], [844, 390], [390, 844], [1440, 900]]) {
  const what = `${flat ? 'plain' : 'real'} ${width}x${height}`;
  const context = await b.newContext({ viewport: { width, height }, locale: 'zh-CN', ignoreHTTPSErrors: true });
  await context.addInitScript((flat) => localStorage.setItem('guandan.prefs', JSON.stringify({ sound: 0, voice: 0, flat })), flat);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.stack ?? e.message));
  const home = () => page.waitForSelector('.home .ways, .front', { timeout: 60_000 });
  await page.goto(url);
  await home();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await home();
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.waitForTimeout(1500);
  must(!(await page.$(OFFER)), `${what}: nothing is offered while there is nothing new`);
  edition++;
  // the page stays open, and somebody comes back to it after a while
  await page.evaluate(() => {
    const now = Date.now;
    Date.now = () => now() + 11 * 60e3;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  must(await offered(page), `${what}: a page that was open all the time offers the new version by itself`);
  await page.waitForTimeout(700);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/newer-${flat ? 'plain' : 'real'}-${width}.png` });
  const clear = await page.evaluate((q) => {
    const e = document.querySelector(q), r = e.getBoundingClientRect();
    const turned = document.querySelector('.turned');
    const over = [...document.querySelectorAll('.ways button, .ways input, .tools button')].filter((x) => { const o = x.getBoundingClientRect(); return Math.min(o.right, r.right) > Math.max(o.left, r.left) && Math.min(o.bottom, r.bottom) > Math.max(o.top, r.top); });
    return { in: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, hit: e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)), high: turned ? r.width : r.height, over: over.length };
  }, OFFER);
  must(clear.in && clear.hit && clear.high >= 44 && !clear.over, `${what}: it is whole, as high as a finger and over nothing else: ${JSON.stringify(clear)}`);
  await page.evaluate(() => (window.old = true));
  await page.click(OFFER);
  must(await page.waitForFunction(() => !window.old && document.querySelector('.home .ways, .front'), null, { timeout: 60_000 }).then(() => true, () => false), `${what}: one tap, and the page is the new one`);
  await page.waitForTimeout(1500);
  must(!(await page.$(OFFER)), `${what}: and nothing is offered any more`);
  if (width === 844) {
    // the usual way: the old page comes out of its store, and the new version is found behind it
    edition++;
    await page.reload();
    await home();
    must(await offered(page), `${what}: whoever opens the game reads it at once`);
  }
  await context.close();
}
done('a new version on the first page');
await b.close();
server.close();
process.exit(process.exitCode ?? 0);
