import { act, browser, open } from './player.mjs';
const [, , url, out] = process.argv;
const b = await browser('webkit');
for (const flat of [true, false]) {
  const page = await open(b, url, { pace: 1, viewport: { width: 678, height: 380 }, hasTouch: true, prefs: { flat, name: '我', sound: 0, counter: true } });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.includes('和机器人打')).click());
  await page.waitForFunction(() => document.querySelectorAll('.hand .card').length === 27); await page.waitForTimeout(4000);
  for (let i = 0; i < 400; i++) { await act(page).catch(() => {}); await page.waitForTimeout(60); if (await page.evaluate(() => { const n = document.querySelectorAll('.hand .card').length; return n && n < 22; })) break; }
  const ids = () => page.evaluate(() => [...document.querySelectorAll('.hand [data-id]')].map((e) => e.dataset.id).sort().join());
  for (const [w, h] of [[678, 380], [951, 669], [951, 580], [669, 951], [466, 678], [678, 466]]) {
    const before = await ids();
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(1600);
    console.log(flat ? 'plain' : 'real', w, h, before === await ids() ? 'same cards' : 'CARDS CHANGED (maybe played)', await page.evaluate(() => [document.documentElement.scrollWidth > innerWidth, !!document.querySelector('.turned'), !!document.querySelector('canvas.world')?.stage]));
    await page.screenshot({ path: `${out}/${flat ? 'plain' : 'real'}-${w}x${h}.png` });
  }
  await page.context().close();
}
await b.close();
