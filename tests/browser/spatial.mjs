// Exercise the same revisioned calls a Vision Pro sends, without a second engine or a headset.
import { slot } from '../../scripts/slots.mjs';
import assert from 'node:assert/strict';
import playwright from 'playwright-core';
import { browser, done, open, say } from './player.mjs';

await slot('browser', 4);

const b = process.env.CHROMIUM ? await playwright.chromium.launch({ executablePath: process.env.CHROMIUM }) : await browser();
try {
  const page = await open(b, process.argv[2] ?? 'http://localhost:5199/', { prefs: { flat: true } });
  await page.evaluate((label) => {
    window.guandanTable = json => { window.seat = json ? JSON.parse(json) : null; };
    [...document.querySelectorAll('button')].find(b => b.textContent.includes(label)).click();
  }, say('和机器人打'));
  await page.waitForFunction(() => window.seat?.hand.length === 27);
  const initial = await page.evaluate(() => window.seat);
  assert.equal(new Set(initial.hand).size, 27);
  assert.ok(!('rest' in initial) && !('log' in initial));
  await page.evaluate(() => window.guandanInput(window.seat.revision, 'card', window.seat.hand[0]));
  await page.waitForFunction(() => window.seat?.selected.length === 1);
  await page.evaluate((old) => window.guandanInput(old, 'clear', 0), initial.revision);
  assert.equal(await page.evaluate(() => window.seat.selected.length), 1);
  await page.evaluate(() => window.guandanInput(window.seat.revision, 'clear', 0));
  await page.waitForFunction(() => window.seat?.selected.length === 0);
  // An opponent may lead a trick that cannot be beaten. Keep passing until a playable turn.
  await page.waitForFunction(() => {
    const t = window.seat;
    if (t?.canHint) return true;
    if (t?.canPass) window.guandanInput(t.revision, 'pass', 0);
    return false;
  }, null, { polling: 180, timeout: 45000 });
  await page.waitForFunction(() => {
    const t = window.seat;
    if (t?.canPlay) return true;
    if (t?.canHint) window.guandanInput(t.revision, 'hint', 0);
    return false;
  }, null, { polling: 300 });
  await page.evaluate(() => window.guandanInput(window.seat.revision, 'play', 0));
  await page.waitForFunction(() => {
    const t = window.seat;
    if (t?.choices.length) window.guandanInput(t.revision, 'choice', 0);
    return t && t.hand.length < 27;
  });
  done('spatial selection, stale input, hints and legal play');
} finally {
  await b.close();
}
