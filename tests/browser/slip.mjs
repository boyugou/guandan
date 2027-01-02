// Cards are played by the button alone. A finger that slips upwards while it chooses a card, a little or as far as the
// middle of the table, chooses it and sends nothing off. Whoever has switched it on plays with a quick long stroke. node tests/browser/slip.mjs [address of a build]
import { E, engine, save, sit } from './fingers.mjs';
import { browser, done, errors } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
// Lead the first trick. With a random deal a player who can only pass never gets a Play button.
const deal = engine.open(E.RULES, [42, 77]);
const first = { game: save(deal), me: deal.look(0).current };
deal.close();
const b = await browser();
for (const [flat, swipe] of [[false, false], [true, false], [false, true]]) for (const [width, height] of [[844, 390], [1440, 900]]) {
  const name = `${flat ? 'plain' : 'real'} ${width}x${height}${swipe ? ', switched on' : ''}`;
  const page = await sit(b, url, { ...first, size: [width, height], prefs: { flat, ...(swipe && { swipe }) } });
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
  for (const far of swipe ? [14, 40, 70] : [14, 40, 70, 150]) {
    const [x, y] = await card();
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 5; i++) await page.mouse.move(x, y - (far * i) / 5);
    await page.mouse.up();
    await page.waitForTimeout(700);
    if ((await count()) !== before) break;
  }
  if (swipe) {
    // what was chosen so far is put back, a card that may be played is chosen, and then thrown
    if (before !== await count()) errors.push(`${name}: a slip is taken for a stroke`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent === '提示')?.click());
    await page.waitForTimeout(1500);
    const from = await page.evaluate(() => { const { stage } = document.querySelector('canvas.world'); const id = [...stage.chosen][0]; return id === undefined ? null : stage.cardOn(id); });
    if (!from) { errors.push(`${name}: no hint on the first lead`); await page.context().close(); continue; }
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(from[0], from[1] - height * 0.2);
    await page.mouse.move(from[0], from[1] - height * 0.4);
    await page.mouse.up();
    await page.waitForTimeout(900);
    if ((await count()) >= before) errors.push(`${name}: a quick stroke plays nothing`);
    console.log(`${name}: ${before} cards before and ${await count()} after the stroke`);
    await page.context().close();
    continue;
  }
  const after = await count();
  if (before !== after) errors.push(`${name}: a finger that slipped sent cards off`);
  console.log(`${name}: ${before} cards before and ${after} after`);
  await page.context().close();
}
await b.close();
done('slip');
