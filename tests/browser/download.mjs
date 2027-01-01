// node --experimental-strip-types tests/browser/download.mjs [path to the standalone HTML file]
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { browser, done, errors, play, ready, say, locale } from './player.mjs';

const file = pathToFileURL(process.argv[2] ?? 'dist/掼蛋.html').href;
const b = await browser();
try {
  const page = await b.newPage({ viewport: { width: 1180, height: 740 }, locale });
  const outside = [];
  page.on('request', (r) => {
    if (r.url() !== file && !/^(blob:|data:)/.test(r.url())) outside.push(r.url().split('?')[0]);
  });
  page.on('websocket', () => outside.push('websocket'));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.context().setOffline(true);
  await page.addInitScript(() => {
    if (!localStorage.getItem('guandan.prefs')) {
      localStorage.setItem('guandan.prefs', JSON.stringify({ sound: 0, voice: 0, tempo: 0.04 }));
    }
  });
  const press = (text) => page.evaluate((label) =>
    [...document.querySelectorAll('.home button, .unseen button')].find((b) => b.textContent.includes(label)).click(), say(text));
  await page.goto(file);
  await ready(page);
  await press('挑对手');
  await page.waitForSelector('.begin', { state: 'attached' });
  await page.evaluate(() => document.querySelector('.begin').click());
  await page.waitForFunction(() => document.querySelectorAll('.hand .card').length > 0);
  const actions = await play(page, { until: (did) => did.next && did.play });
  console.log(actions);
  assert(actions.play && actions.next, 'play a hand without a network');
  await page.reload();
  await ready(page);
  await press('接着上回打');
  await page.waitForFunction(() => document.querySelectorAll('.hand .card').length > 0);
  assert.deepEqual(outside, []);
  done('one file, an offline hand and a saved match');
} finally {
  await b.close();
}
