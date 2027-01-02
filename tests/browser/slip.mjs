// Cards are played by the button alone. A finger that slips upwards while it chooses a card, a little or as far as the
// middle of the table, chooses it and sends nothing off. node tests/browser/slip.mjs [address of a build]
import { browser, done, errors, open } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const b = await browser();
for (const flat of [false, true]) for (const [width, height] of [[844, 390], [1440, 900]]) {
  const name = `${flat ? 'plain' : 'real'} ${width}x${height}`;
  const page = await open(b, url, { pace: 0.2, viewport: { width, height }, prefs: { flat, sound: 0 } });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.includes('和机器人打')).click());
  const mine = () => page.evaluate(() => [...document.querySelectorAll('button')].some((x) => x.textContent === '出牌'));
  const count = () => page.evaluate(() => document.querySelector('canvas.world')?.stage?.hand.size ?? document.querySelectorAll('.hand .card').length);
  for (let i = 0; i < 600 && !((await count()) === 27 && (await mine())); i++) await page.waitForTimeout(100);
  await page.waitForTimeout(2500);
  const before = await count();
  if (before !== 27 || !(await mine())) errors.push(`${name}: it never was one's own turn`);
  const card = () => page.evaluate(() => {
    const stage = document.querySelector('canvas.world')?.stage;
    if (stage) return stage.cardOn([...stage.hand.keys()].sort((a, b) => a - b)[20]);
    const r = [...document.querySelectorAll('.hand .card')][20].getBoundingClientRect();
    return [r.left + 9, r.top + 9];
  });
  for (const far of [14, 40, 70, 150]) {
    const [x, y] = await card();
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 5; i++) await page.mouse.move(x, y - (far * i) / 5);
    await page.mouse.up();
    await page.waitForTimeout(700);
    if ((await count()) !== before) break;
  }
  const after = await count();
  if (before !== after) errors.push(`${name}: a finger that slipped sent cards off`);
  console.log(`${name}: ${before} cards before and ${after} after`);
  await page.context().close();
}
await b.close();
done('slip');
