// A short match without tribute, hardly mixed cards, four colours, and a question before a bomb is taken apart:
// node tests/browser/options.mjs [address]. SHOTS=<folder> for pictures.
import { isDeepStrictEqual } from 'node:util';
import { act, browser, done, errors, open, start } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const b = await browser();
const must = (ok, what) => (console.log(`  ${ok ? 'ok ' : 'BAD'} ${what}`), ok || errors.push(what));
/** Tries to lead a part of four to six cards alike. False where there is nothing like it, or it is not one's turn to lead. */
const breaks = (page) => page.evaluate(async () => {
  const button = (text) => [...document.querySelectorAll('.playing button')].find((b) => b.textContent.trim() === text);
  const cards = [...document.querySelectorAll('.hand .card')];
  const rank = (c) => Number(c.dataset.id) >> 3;
  const alike = (c) => cards.filter((x) => rank(x) === rank(c));
  // one of four, two of five, or three of six
  // the level stands apart: its hearts are wild and count for no bomb
  const level = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'].indexOf(/打 (\S+?)，/.exec(document.querySelector('.scores').ariaLabel)[1]);
  const one = cards.find((c) => rank(c) !== level && rank(c) < 13 && alike(c).length >= 4 && alike(c).length <= 6);
  if (!one || !button('提示') || button('不出')) return false;
  // while the cards are dealt nothing is said yet, and a finger cannot press either: the discs wait
  if (!document.querySelector('.speaks') || document.querySelector('canvas.world').stage.discs.play.wait) return false;
  document.querySelectorAll('.card.chosen').forEach((c) => c.click());
  const ids = alike(one).slice(3).map((c) => c.dataset.id);
  for (const id of ids) document.querySelector(`.hand [data-id="${id}"]`).click();
  await new Promise((done) => setTimeout(done, 100));
  button('出牌').click();
  return true;
});
const RULES = { people: 4, ace: 0, streak: false, report: 6, double: 3, giveLevel: false, tribute: false, aceDouble: false, rounds: 4, bunched: true };
for (const flat of [false, true]) {
  console.log(flat ? 'plain' : 'real');
  const page = await open(b, url, { viewport: { width: 844, height: 390 }, prefs: { flat, four: true, rising: true, careful: true, lefty: true } });
  const press = async (text) => {
    await page.waitForFunction((text) => [...document.querySelectorAll('button')].some((x) => x.textContent.includes(text) || x.ariaLabel === text), text, { timeout: 10_000 });
    await page.evaluate((text) => [...document.querySelectorAll('button')].filter((x) => x.textContent.includes(text) || x.ariaLabel === text).sort((a, b) => (b.textContent === text || b.ariaLabel === text) - (a.textContent === text || a.ariaLabel === text))[0].click(), text);
  };
  const shoot = (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/options-${name}${flat ? '-flat' : ''}.png` });
  // a set of rules is taken with one touch, and single ones are changed after it
  await press('设置');
  await press('房间设置');
  await press('短场');
  await press('不洗牌，炸弹多');
  await page.evaluate(() => [...document.querySelectorAll('[role=switch]')].find((x) => x.textContent === '进贡').click());
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('guandan.setup')).settings.rules);
  must(isDeepStrictEqual(kept, RULES), `the next table plays by what was chosen: ${JSON.stringify(kept)}`);
  await page.keyboard.press('Escape');
  await press('人机对战');
  await start(page);
  await page.waitForSelector('.hand .card');
  await page.waitForTimeout(3000);
  must((await page.textContent('.nth')) === '第 1/4 副', 'one sees which round it is');
  const hand = await page.evaluate(() => [...document.querySelectorAll('.hand .card')].sort((a, b) => (a.closest('.unseen') ? 0 : a.getBoundingClientRect().x - b.getBoundingClientRect().x)).map((x) => Number(x.dataset.id) >> 3));
  must(hand.indexOf(Math.max(...hand)) > hand.indexOf(Math.min(...hand.filter((r) => r > 0))), 'the lowest cards come first');
  await shoot('hand');
  const sides = await page.evaluate((flat) => {
    const x = (q) => { const r = document.querySelector(q)?.getBoundingClientRect(); return r && r.left + r.width / 2; };
    const d = document.querySelector('canvas.world')?.stage.discs;
    return flat ? [x('.playing .button.main') ?? 0, x('.sorting')] : [d.play.seen.x, d.sort.seen.x];
  }, flat);
  must(sides[0] < sides[1], `what one plays with is on the left ${sides}`);
  let asked = false;
  for (const end = Date.now() + 240e3; Date.now() < end; await page.waitForTimeout(20)) {
    if (!flat && !asked && (await breaks(page))) {
      await page.waitForTimeout(300);
      await shoot('asked');
      asked = await page.evaluate(() => document.querySelector('.readings')?.textContent.includes('拆开炸弹'));
      must(asked, 'one is asked before a bomb is taken apart');
      await page.evaluate(() => [...document.querySelectorAll('.readings button')].at(-1).click());
      asked = true;
    }
    if ((await act(page)) === 'match over') break;
  }
  await page.waitForTimeout(1500);
  const text = await page.evaluate(() => document.querySelector('.result').textContent);
  must(/打完了|过 A/.test(text), `the match has come to its end: ${text.slice(0, 50)}`);
  const book = () => page.evaluate(() => JSON.parse(localStorage.getItem('guandan.record')));
  const r = await book();
  must(r.matches[0] === 1 && r.rounds[0] >= 1 && r.places.reduce((a, b) => a + b) === r.rounds[0] && !r.people.length, `it is in one's own record: ${JSON.stringify(r)}`);
  if (!flat && !asked) console.log('  no bomb to take apart this time');
  await shoot('end');
  await press('菜单');
  await press('战绩');
  must((await page.textContent('.record .sums')).includes(`/${r.rounds[0]}`), 'and can be read there');
  await press('清除战绩');
  await press('确认清除');
  must((await book()).rounds[0] === 0 && (await page.textContent('.record')).includes('暂无战绩'), 'and is thrown away');
  await page.close();
}
await b.close();
done('options');
