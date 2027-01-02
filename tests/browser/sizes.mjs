// The pictures in two sizes: a device is sent and keeps one of them, and a phone that is turned never needs the other.
//   node tests/browser/sizes.mjs [the folder of a build] [the folder of an older one, for the way from there to here]
// A service worker wants https, so this serves it with a certificate made for the moment. "Offline" is the server gone.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { browser, done, errors, ready } from './player.mjs';

const [root = 'dist', older] = process.argv.slice(2);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
const made = mkdtempSync(join(tmpdir(), 'sizes-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost', '-keyout', join(made, 'key'), '-out', join(made, 'cert')], { stdio: 'ignore' });
const [key, cert] = ['key', 'cert'].map((f) => readFileSync(join(made, f)));
rmSync(made, { recursive: true });

let folder = root;
let there = true;
let sent = [];
const server = createServer({ key, cert }, (q, a) => {
  if (!there) return q.socket.destroy();
  const path = new URL(q.url, 'https://x').pathname.slice(1) || 'index.html';
  const at = join(folder, path);
  if (!existsSync(at)) return a.writeHead(404).end();
  sent.push(path);
  a.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-cache' }).end(readFileSync(at));
});
await new Promise((ok) => server.listen(0, ok));
const url = `https://localhost:${server.address().port}/`;
const b = await browser('chromium', '--ignore-certificate-errors');
const must = (ok, what) => {
  console.log(`${ok ? '  ok  ' : '  BAD '}${what}`);
  if (!ok) errors.push(what);
};
// not thumb-yard, the little picture in the menu
const PAIR = /\/(faces|yard)(-phone)?-[\w-]{8}\.(webp|glb)$/;
const sizes = (files) => [...new Set(files.filter((f) => PAIR.test(f)).map((f) => (/-phone-/.test(f) ? 'phone ' : 'large ') + PAIR.exec(f)[1]))].sort().join(', ');
const PHONE = 'phone faces, phone yard';
const LARGE = 'large faces, large yard';
const kept = (page) => page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => r.url)))).flat());
const keeps = async (page, what) => {
  for (let i = 0; i < 60 && sizes(await kept(page)) !== what; i++) await page.waitForTimeout(500);
  return sizes(await kept(page));
};
const person = async (width, height) => {
  const context = await b.newContext({ viewport: { width, height }, screen: { width, height }, locale: 'zh-CN', ignoreHTTPSErrors: true });
  await context.addInitScript(() => {
    localStorage.setItem('guandan.prefs', JSON.stringify({ sound: 0, place: 'yard' }));
    // a phone that was unfolded
    if (localStorage.getItem('unfolded')) for (const k of ['width', 'height']) Object.defineProperty(screen, k, { get: () => 800 });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.stack ?? e.message));
  return page;
};
/** The table in the yard, with the faces on the cards: without either of them there is none. */
const table = (page) => page.waitForFunction(() => document.querySelector('canvas.world')?.stage?.world.place === 'yard', null, { timeout: 60_000 }).then(() => ready(page)).then(() => true, () => false);
const offline = async (page, what) => {
  there = false;
  server.closeAllConnections();
  await page.reload();
  must(await table(page), what);
  there = true;
};

for (const [what, width, height, size] of [['a phone', 844, 390, PHONE], ['a large screen', 1280, 800, LARGE]]) {
  sent = [];
  const page = await person(width, height);
  await page.goto(url);
  must(await table(page), `${what}: the table is there`);
  must((await keeps(page, size)) === size, `it keeps ${sizes(await kept(page))}`);
  must(sizes(sent) === size, `it was sent ${sizes(sent)}`);
  await offline(page, 'and is there without a connection');
  await page.setViewportSize({ width: height, height: width });
  await offline(page, 'also when it is turned');
  await page.setViewportSize({ width: 568, height: 320 });
  await offline(page, 'and in a small window');
  if (size === PHONE) {
    await page.evaluate(() => localStorage.setItem('unfolded', '1'));
    await offline(page, 'a phone that is unfolded without a connection uses what it has');
    await page.reload();
    await table(page);
    must((await keeps(page, LARGE)) === LARGE, `with a connection it changes to ${sizes(await kept(page))}`);
  }
  await page.context().close();
}
if (older) {
  folder = older;
  const page = await person(844, 390);
  await page.goto(url);
  await table(page);
  must((await keeps(page, LARGE)) === LARGE, `the older version kept ${sizes(await kept(page))}`);
  folder = root;
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    await reg.update();
    while (!reg.waiting) await new Promise((ok) => setTimeout(ok, 200));
    const taken = new Promise((ok) => navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true }));
    reg.waiting.postMessage('take over');
    await taken;
  }).catch((e) => /context was destroyed|navigation/.test(e.message) || Promise.reject(e));
  await offline(page, 'the new version, before it has the smaller pictures, is there without a connection');
  await page.reload();
  await table(page);
  must((await keeps(page, PHONE)) === PHONE, `with a connection it changes to ${sizes(await kept(page))}`);
  await offline(page, 'and is there without one');
  await page.context().close();
}
for (let i = errors.length; i--; ) if (/Failed to (load|fetch)|ERR_/i.test(errors[i])) errors.splice(i, 1);
done('pictures in two sizes');
await b.close();
server.close();
process.exit(process.exitCode ?? 0);
