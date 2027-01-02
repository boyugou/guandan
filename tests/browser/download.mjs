// node --experimental-strip-types tests/browser/download.mjs [path to the standalone HTML file]
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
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
    [...document.querySelectorAll('.home button, .unseen button')].find((b) => b.textContent.includes(label) || b.ariaLabel === label).click(), say(text));
  await page.goto(file);
  await ready(page);
  await press('设置');
  await page.locator('.licenses > summary').click();
  await page.locator('.licenses details > summary').first().click();
  assert(await page.locator('.licenses').getByText('guandan-rl', { exact: true }).first().isVisible());
  const texts = await page.locator('.licenses pre').allTextContents();
  const files = ['NOTICE', 'LICENSE', ...readdirSync('licenses').filter((x) => x.endsWith('.txt')).map((x) => 'licenses/' + x)];
  for (const path of files) assert(texts.includes(readFileSync(path, 'utf8').trim()), path + ' is available offline');
  assert(await page.locator('.settings .body').evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  await page.keyboard.press('Escape');
  await page.waitForSelector('.settings', { state: 'detached' });
  await press('人机对战');
  await page.waitForSelector('.begin', { state: 'attached' });
  // Deal and Next round share a moving disc. Make its movement deterministic by resizing
  // during a press. Moving the pointer off must still cancel, even if the disc itself moves.
  const disc = page.locator('.over-disc.begin');
  if (await disc.count()) {
    await disc.click({ trial: true });
    const { x, y, width, height } = await disc.boundingBox();
    const center = [x + width / 2, y + height / 2];
    await page.mouse.move(...center);
    await page.mouse.down();
    await page.mouse.move(10, 10);
    await page.mouse.up();
    assert(await disc.isVisible(), 'dragging off cancels Deal');
    await page.mouse.move(...center);
    await page.mouse.down();
    await page.setViewportSize({ width: 1480, height: 850 });
    await page.waitForFunction(([x, w]) => document.querySelector('canvas.world').stage.discs.play.seen.x > x + w,
      [center[0], width / 2], { timeout: 5000 });
    await page.mouse.up();
  } else {
    await page.locator('.begin').click();
  }
  await page.waitForFunction(() => document.querySelectorAll('.hand .card').length > 0, null, { timeout: 8000 });
  await page.setViewportSize({ width: 1180, height: 740 });
  const actions = await play(page, { until: (did) => did.next && did.play });
  console.log('Offline plays', actions.play);
  assert(actions.play && actions.next, 'play a hand without a network');
  // The click marks the seat ready. The next deal runs on a later tick. Wait for a real
  // decision, including returning tribute, before closing the page and comparing the cards.
  const hand = async () => {
    await page.waitForSelector('.playing button', { state: 'attached' });
    // the buttons may be there while the last cards are still on their way into the hand
    await page.waitForFunction(() => document.querySelectorAll('.hand .card').length >= 26, null, { timeout: 10_000 }).catch(() => {});
    return page.locator('.hand .card').evaluateAll((cards) => cards.map((c) => c.dataset.id).sort());
  };
  const dealt = await hand();
  assert(dealt.length >= 26 && dealt.length <= 28, `${dealt.length} cards: ${dealt}`);
  assert.equal(new Set(dealt).size, dealt.length);
  assert(await page.evaluate(() => !!localStorage.getItem('guandan.table')));
  await page.reload();
  await ready(page);
  await press('继续牌局');
  assert.deepEqual(await hand(), dealt);
  console.log('Restored all', dealt.length, 'cards of the next hand');
  assert.deepEqual(outside, []);
  done('one file, an offline hand and a saved match');
} finally {
  await b.close();
}
