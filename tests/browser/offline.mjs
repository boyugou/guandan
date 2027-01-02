// What is fetched in which language, and what there is without a connection after the first visit: node tests/browser/offline.mjs [the folder of a build]
// Served with a certificate made for the moment, for a service worker wants https.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { browser, done, errors, ready, start } from './player.mjs';

const root = process.argv[2] ?? 'dist';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
const made = mkdtempSync(join(tmpdir(), 'newer-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost', '-keyout', join(made, 'key'), '-out', join(made, 'cert')], { stdio: 'ignore' });
const [key, cert] = ['key', 'cert'].map((f) => readFileSync(join(made, f)));
rmSync(made, { recursive: true });
let edition = 1;
let off = false;
const asked = [];
const server = createServer({ key, cert }, (q, a) => {
  const path = new URL(q.url, 'https://x').pathname.slice(1) || 'index.html';
  asked.push(path);
  if (off) return q.socket.destroy();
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
const WORDS = /^assets\/lang-/;
const HAN = /\p{Script=Han}/u;
const kept = (page, name) => page.evaluate(async (name) => (await Promise.all((await caches.keys()).map(async (c) => (await (await caches.open(c)).keys()).map((r) => r.url)))).flat().some((u) => new RegExp(name).test(u)), name);
const until = async (page, name) => { for (let n = 0; n < 150; n++) if (await kept(page, name)) return true; else await page.waitForTimeout(200); return false; };

for (const [locale, title, other] of [['zh-CN', '设置', 'English'], ['en-GB', 'Settings', '中文'], ['fr-FR', 'Settings', '中文']]) {
  off = false;
  asked.length = 0;
  const context = await b.newContext({ viewport: { width: 844, height: 390 }, locale, ignoreHTTPSErrors: true });
  await context.addInitScript(() => {
    if (!localStorage.getItem('guandan.prefs')) localStorage.setItem('guandan.prefs', JSON.stringify({ sound: 0, voice: 0, flat: true }));
    // every text that is ever shown, also for a moment
    window.shown = [];
    new MutationObserver(() => document.body && window.shown.push(document.body.innerText)).observe(document, { childList: true, subtree: true, characterData: true });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.stack ?? e.message));
  const home = () => page.waitForSelector('.home .ways, .front', { timeout: 60_000 });
  const settings = () => page.getByLabel(title, { exact: true }).first().click();
  const zh = locale === 'zh-CN';
  await page.goto(url);
  await home();
  await ready(page);
  // the worker asks for its own copy, which comes out of the cache of the browser
  const words = [...new Set(asked.filter((f) => WORDS.test(f)))];
  must(zh ? !words.length : words.length === 1, `${locale}: ${zh ? 'no other language is fetched' : 'one language is fetched'}: ${words.join(' ') || 'none'}`);
  const flash = await page.evaluate(() => window.shown);
  if (!zh) must(!flash.some((s) => HAN.test(s.replace(/掼蛋|中文/g, ''))), `${locale}: no Chinese is seen, not even for a moment`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  if (!zh) must(await until(page, '/lang-en-'), `${locale}: the language is kept`);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.waitForTimeout(1500);
  if (zh) must(!(await kept(page, '/lang-')), `${locale}: and none is kept`);

  off = true;
  await page.reload();
  await home();
  await ready(page);
  must(true, `${locale}: it opens without a connection`);
  await settings();
  must(await page.waitForSelector('.sheet .group', { timeout: 5000 }).then(() => true, () => false), `${locale}: so do the settings`);
  await page.getByRole('button', { name: /Language/ }).click();
  const choice = (name) => page.getByRole('radio', { name, exact: true });
  must(await choice('English').count() === 1 && await choice('中文').count() === 1, `${locale}: the list names every language`);
  await choice(other).click();
  if (zh) {
    must(await page.waitForSelector('.languages [role=alert]', { timeout: 15_000 }).then(() => true, () => false), `${locale}: a language that cannot be fetched is said not to be there`);
    must(await choice('中文').getAttribute('aria-checked') === 'true', `${locale}: and the one that was on stays`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/offline-language.png` });
    off = false;
    await choice(other).click();
    must(await page.waitForFunction(() => document.documentElement.lang === 'en', null, { timeout: 15_000 }).then(() => true, () => false), `${locale}: with a connection it comes`);
    must(await until(page, '/lang-en-'), `${locale}: and is kept from then on`);
    // a new version brings the language along
    edition++;
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
    await page.waitForFunction(() => navigator.serviceWorker.getRegistration().then((r) => !!r.waiting), null, { timeout: 60_000 });
    off = true;
    await page.reload();
    await home();
    must(await page.evaluate(() => document.documentElement.lang) === 'en', `${locale}: and is there without a connection`);
  } else {
    must(await page.waitForFunction(() => document.documentElement.lang === 'zh-Hans', null, { timeout: 5000 }).then(() => true, () => false), `${locale}: Chinese is always there`);
    await choice('English').click();
    await page.waitForFunction(() => document.documentElement.lang === 'en');
    await page.keyboard.press('Escape');
    await page.reload();
    await home();
    await page.locator('.home .ways button, .front button').first().waitFor();
  }
  await context.close();
}
await b.close();
server.close();
done('languages, and without a connection');
