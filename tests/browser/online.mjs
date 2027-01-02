// The published website: one round in the page's own game, then the network goes away for real, the page is opened
// again and another round is played: node tests/browser/online.mjs [address]
// The browser reaches the network only through a small proxy here, which is then shut. Playwright's own "offline"
// does not hold for what a service worker fetches.
import { slot } from '../../scripts/slots.mjs';
import http from 'node:http';
import net from 'node:net';
import playwright from 'playwright-core';
import { done, errors, open, play, ready } from './player.mjs';

const site = process.argv[2] ?? 'https://boyugou.github.io/guandan/';
const lines = new Set();
let asked = 0;
const proxy = http.createServer((_, r) => r.writeHead(403).end());
proxy.on('connect', (q, near) => {
  asked++;
  const [host, port] = q.url.split(':');
  const far = net.connect(Number(port), host, () => {
    near.write('HTTP/1.1 200 OK\r\n\r\n');
    far.pipe(near).pipe(far);
  });
  for (const s of [near, far]) {
    lines.add(s);
    s.on('error', () => (near.destroy(), far.destroy()));
    s.on('close', () => lines.delete(s));
  }
});
await new Promise((ok) => proxy.listen(0, '127.0.0.1', ok));

const name = process.env.BROWSER ?? 'chromium';
await slot('browser', 7);
const b = await playwright[name].launch({
  proxy: { server: `http://127.0.0.1:${proxy.address().port}` },
  ...(name === 'chromium' ? { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] } : {}),
});
const press = (page, text) => page.evaluate((text) => [...document.querySelectorAll('.unseen button, .home button')].filter((x) => x.textContent.includes(text)).sort((a, b) => (b.textContent === text || b.ariaLabel === text) - (a.textContent === text || a.ariaLabel === text))[0].click(), text);
const round = (did) => (did.next ?? 0) >= 1;

const begin = Date.now();
const page = await open(b, new URL('play/', site).href);
console.log(`table after ${((Date.now() - begin) / 1000).toFixed(1)} s`);
await press(page, '牌局设置');
await page.waitForSelector('.begin');
await page.evaluate(() => document.querySelector('.begin').click());
console.log('online ', JSON.stringify(await play(page, { until: round })));

// everything for playing without a network is there
await page.evaluate(() => navigator.serviceWorker.ready);
// what the first round does without is fetched 20 seconds later (src/pwa.ts)
await page.waitForTimeout(23000);
await page.waitForFunction(async () => {
  const before = await count();
  await new Promise((ok) => setTimeout(ok, 3000));
  return before > 0 && before === (await count());
  async function count() {
    let n = 0;
    for (const k of await caches.keys()) n += (await (await caches.open(k)).keys()).length;
    return n;
  }
}, null, { timeout: 120000 });

proxy.close();
for (const s of lines) s.destroy();
const until = asked;
if (await page.evaluate(() => fetch(`https://example.com/?${Date.now()}`, { mode: 'no-cors' }).then(() => true, () => false))) throw new Error('still has a network');
errors.length = 0;
await page.reload();
await page.waitForSelector('.home, .front');
await ready(page);
await press(page, '继续牌局');
console.log('offline', JSON.stringify(await play(page, { until: round })), `${asked - until} connections`);
done('the published website, with a network and without');
await b.close();
process.exit(0);
