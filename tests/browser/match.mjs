// One whole match alone against robots, from 2 to beyond A, in a real browser: node tests/browser/match.mjs [address]
import { browser, done, open, play, ready } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const b = await browser();
const page = await open(b, url);
const press = (q, text) => page.evaluate(([q, text]) => [...document.querySelectorAll(q)].find((x) => x.textContent.includes(text)).click(), [q, text]);
await press('.unseen button, .home button', '挑对手');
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
    // how far both sides are; which level is played changes when the next round begins, and that may be just now
    const far = async () => (await page.locator('.levels, .scores').getAttribute('aria-label')).split(/[，,]/).slice(1).join();
    const before = await far();
    await page.reload();
    await page.waitForSelector('.home, .front');
    await ready(page);
    await press('.unseen button, .home button', '接着');
    await page.waitForSelector('.levels, .scores');
    const now = await far();
    if (now !== before || !/\d|[JQKA]/.test(now)) throw new Error(`not the match it was: ${before}, now ${now}`);
    return false;
  },
});
console.log(JSON.stringify(did), await page.locator('.result h2').textContent(), await page.locator('.result .gain').textContent(), `${Math.round((Date.now() - begin) / 1000)} s`);
if (!again) throw new Error('never loaded anew');
done('whole match alone');
await b.close();
