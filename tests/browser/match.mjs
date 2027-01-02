// One whole match alone against robots, from 2 to beyond A, in a real browser: node tests/browser/match.mjs [address]
import { browser, done, open, play, ready } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const b = await browser();
const page = await open(b, url);
const press = (q, text) => page.evaluate(([q, text]) => [...document.querySelectorAll(q)].filter((x) => x.textContent.includes(text)).sort((a, b) => (b.textContent === text || b.ariaLabel === text) - (a.textContent === text || a.ariaLabel === text))[0].click(), [q, text]);
await press('.unseen button, .home button', '牌局设置');
await page.waitForSelector('.skill');
// beginners, so that it takes its time
await page.locator('.skill').first().click();
await page.locator('.skills button').first().click();
await page.locator('.alike').click();
await page.keyboard.press('Escape');
if ((await page.locator('.skill').allTextContents()).some((t) => !t.includes('入门'))) throw new Error('not all beginners');
await page.evaluate(() => document.querySelector('.begin').click());
const begin = Date.now();
// after a while the page is loaded anew, and the match has to go on where it was
let again = false;
const did = await play(page, {
  minutes: 20,
  until: async (did) => {
    if (again || (did.next ?? 0) < 2 || (did.play ?? 0) < 20) return false;
    again = true;
    // How far both sides are. The round may end or the next one begin just now, so it may be further afterwards, never less.
    const far = async () => (await page.locator('.levels, .scores').getAttribute('aria-label')).split(/[，,]/).slice(1).map((x) => ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'].indexOf(x.match(/10|[2-9JQKA]/)?.[0]));
    const before = await far();
    await page.reload();
    await page.waitForSelector('.home, .front');
    await ready(page);
    await press('.unseen button, .home button', '继续牌局');
    await page.waitForSelector('.levels, .scores');
    const now = await far();
    const on = now.map((x, i) => x - before[i]);
    if (before.length !== 2 || before.includes(-1) || now.includes(-1) || Math.min(...on) < 0 || on[0] * on[1] || Math.max(...on) > 3) throw new Error(`not the match it was: ${before}, now ${now}`);
    return false;
  },
});
console.log(JSON.stringify(did), await page.locator('.result h2').textContent(), await page.locator('.result .gain').textContent(), `${Math.round((Date.now() - begin) / 1000)} s`);
if (!again) throw new Error('never loaded anew');
done('whole match alone');
await b.close();
