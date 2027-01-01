// A short match without tribute, hardly mixed cards, four colours, and a question before a bomb is taken apart:
// node tests/browser/options.mjs [address]. SHOTS=<folder> for pictures.
import { act, browser, done, errors, open } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const b = await browser();
const must = (ok, what) => (console.log(`  ${ok ? 'ok ' : 'BAD'} ${what}`), ok || errors.push(what));
const RULES = { ace: 0, streak: false, report: 6, double: 3, giveLevel: false, tribute: false, aceDouble: false, rounds: 4, bunched: true };
for (const flat of [false, true]) {
  console.log(flat ? 'plain' : 'real');
  const page = await open(b, url, { viewport: { width: 844, height: 390 }, prefs: { flat, four: true, rising: true, careful: true } });
  const press = (text) => page.evaluate((text) => [...document.querySelectorAll('button')].find((x) => x.textContent.includes(text) || x.ariaLabel === text).click(), text);
  const shoot = (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/options-${name}${flat ? '-flat' : ''}.png` });
  // a set of rules is taken with one touch, and single ones are changed after it
  await press('设置');
  await press('全桌一样');
  await press('短场');
  await press('不洗牌，炸弹多');
  await page.evaluate(() => document.querySelector('[aria-label="进贡"]').querySelectorAll('button')[1].click());
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('guandan.setup')).settings.rules);
  must(JSON.stringify(kept) === JSON.stringify(RULES), 'the next table plays by what was chosen');
  await page.keyboard.press('Escape');
  await press('和机器人打');
  await page.waitForSelector('.hand .card');
  await page.waitForTimeout(3000);
  must((await page.textContent('.nth')) === '第 1/4 副', 'one sees which round it is');
  const hand = await page.evaluate(() => [...document.querySelectorAll('.hand .card')].map((x) => Number(x.dataset.id) >> 3));
  must(hand.indexOf(Math.max(...hand)) > hand.indexOf(Math.min(...hand.filter((r) => r > 0))), 'the lowest cards come first');
  await shoot('hand');
  let asked = false;
  for (const end = Date.now() + 240e3; Date.now() < end; await page.waitForTimeout(20)) {
    if (!asked && (await page.evaluate(() => document.querySelector('.readings')?.textContent.includes('拆了炸弹')))) asked = true, await shoot('asked');
    if ((await act(page)) === 'match over') break;
  }
  await page.waitForTimeout(1500);
  const text = await page.evaluate(() => document.querySelector('.result').textContent);
  must(/打满了|过 A|过了 A/.test(text), `the match has come to its end: ${text.slice(0, 50)}`);
  await shoot('end');
  await page.close();
}
await b.close();
done('options');
