// One's own egg is chosen in a panel, from every place where it can be seen: node tests/browser/wardrobe.mjs [address]
import { browser, done, open, say } from './player.mjs';
import { lookOf } from '../../src/looks.ts';

const url = process.argv[2] ?? 'http://localhost:5199/';
const shots = process.env.SHOTS;
const b = await browser();
const must = (ok, what) => {
  if (!ok) throw new Error(what);
  console.log(`  ok  ${what}`);
};
const press = (page, text) => page.evaluate((text) => [...document.querySelectorAll('button')].find((x) => x.textContent.includes(text) || x.ariaLabel?.includes(text)).click(), say(text));
const kept = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('guandan.prefs')));
/** What the egg on the table looks like, after a moment. */
const wears = (page, face, what) => page.waitForFunction((look) => document.querySelector('canvas.world').stage.eggs[0].look === look, lookOf({ face }), { timeout: 5000 }).then(() => must(true, what), () => must(false, what));
const shoot = async (page, name) => shots && (await page.waitForTimeout(1600), page.screenshot({ path: `${shots}/wardrobe-${name}.png` }));

for (const [width, height, flat] of [[844, 390, false], [568, 320, false], [1180, 820, false], [820, 1180, false], [844, 390, true], [390, 844, true]]) {
  const size = `${width}x${height}${flat ? '-flat' : ''}`;
  const page = await open(b, url, { viewport: { width, height }, prefs: { face: 1, flat } });
  await press(page, '设置');
  await page.locator('.own-egg').last().click();
  await page.waitForSelector('.wardrobe');
  must((await page.locator('.rack').first().getByRole('radio').count()) === 8, `${size}: all eight are seen at once`);
  await page.locator('.rack').first().getByRole('radio').nth(5).click();
  must((await kept(page)).face === 5, `${size}: one tap chooses and keeps`);
  if (!flat) await wears(page, 5, `${size}: the egg on the table wears it`);
  await shoot(page, size);
  const out = await page.evaluate(async () => {
    // once it has slid into its place
    await Promise.all(document.querySelector('.wardrobe .sheet').getAnimations().map((a) => a.finished));
    const r = document.querySelector('.wardrobe .sheet').getBoundingClientRect();
    return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight ? [r.left, r.top, r.right, r.bottom].join() : '';
  });
  must(!out, `${size}: the panel lies within the screen ${out}`);
  await page.keyboard.press('Escape');
  must((await page.locator('.wardrobe').count()) === 0 && (await page.locator('.sheet.settings').count()) === 1, `${size}: back to the settings`);
  await page.keyboard.press('Escape');
  await press(page, '挑对手');
  await page.waitForSelector('.room');
  await page.waitForTimeout(900);
  // in the real place one touches the egg itself
  if (flat) await page.locator('.seat.at0 .sitter').click();
  else {
    const [x, y] = await page.evaluate(() => {
      const { stage } = document.querySelector('canvas.world');
      const { head, foot } = JSON.parse(stage.told).eggs[0];
      return [(head[0] + foot[0]) / 2, (head[1] + foot[1]) / 2];
    });
    await page.mouse.click(x, y);
  }
  await page.waitForSelector('.wardrobe');
  await page.locator('.rack').first().getByRole('radio').nth(2).click();
  await page.locator('.wardrobe footer .main').click();
  await page.waitForSelector('.room');
  must((await kept(page)).face === 2, `${size}: chosen in the room as well`);
  if (!flat) await wears(page, 2, `${size}: and seen at the table`);
  await page.close();
}
await b.close();
done('wardrobe');
