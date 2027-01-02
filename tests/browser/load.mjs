// From the tap on the link to the first card, on a phone that is four times slower than this machine and on slow lines:
// node tests/browser/load.mjs [address of a build, sent with gzip]. MBITS=5,1.5 SLOWER=4 LIST=1. Chromium only.
import { browser } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const slower = Number(process.env.SLOWER ?? 4);
const b = await browser('chromium');
console.log(`processor ${slower} times slower, 60 ms there and back, nothing kept from before; seconds after the tap, MB that had come by then\n| line | something is seen | one may begin at the plain table | the real table | a card of one's own after that |\n|---|---|---|---|---|`);
for (const mbits of (process.env.MBITS ?? '5,1.5').split(',').map(Number)) {
  const context = await b.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, locale: 'zh-CN' });
  // a browser that is driven counts as touched, and would fetch the sounds before anybody has
  await context.addInitScript(() => localStorage.setItem('guandan.prefs', JSON.stringify({ sound: 0 })));
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: (mbits * 1e6) / 8, uploadThroughput: 1e5 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: slower });
  const files = new Map();
  let t0 = 0, bytes = 0;
  const at = (t) => t - t0;
  cdp.on('Network.requestWillBeSent', (e) => ((t0 ||= e.timestamp), files.set(e.requestId, { url: e.request.url.replace(/.*\//, '').slice(0, 40), from: at(e.timestamp), size: 0 })));
  cdp.on('Network.dataReceived', (e) => ((bytes += e.encodedDataLength), files.get(e.requestId) && (files.get(e.requestId).size += e.encodedDataLength)));
  cdp.on('Network.loadingFinished', (e) => files.get(e.requestId) && (files.get(e.requestId).to = at(e.timestamp)));
  const begun = Date.now();
  const now = () => `${((Date.now() - begun) / 1000).toFixed(1)} s, ${(bytes / 1e6).toFixed(1)} MB`;
  const wait = (f) => page.waitForFunction(f, null, { timeout: 180_000, polling: 100 });
  await page.goto(url, { waitUntil: 'commit' });
  const first = wait(() => performance.getEntriesByName('first-contentful-paint').length).then(now);
  const table = wait(() => document.querySelector('canvas.world') && !document.querySelector('#veil:not(.gone)')).then(now);
  const offer = wait(() => document.querySelector('#veil button') || document.querySelector('#veil.gone') || !document.querySelector('#veil')).then(async () => ((await page.evaluate(() => !!document.querySelector('#veil:not(.gone) button'))) ? now() : 'not offered'));
  const there = await table;
  await page.evaluate(() => [...document.querySelectorAll('.front button')].find((x) => /人机对战/.test(x.textContent))?.click());
  await wait(() => document.querySelector('.room .begin'));
  await page.evaluate(() => document.querySelector('.room .begin').click());
  const card = await wait(() => document.querySelectorAll('.hand .card').length > 20).then(now);
  console.log(`| ${mbits} Mbit/s | ${await first} | ${await offer} | ${there} | ${card} |`);
  if (process.env.LIST) console.log([...files.values()].sort((a, b) => a.from - b.from).map((f) => `${f.from.toFixed(2).padStart(7)} ${(f.to ?? NaN).toFixed(2).padStart(7)} ${(f.size / 1024).toFixed(0).padStart(6)} KB  ${f.url}`).join('\n'));
  await context.close();
}
await b.close();
