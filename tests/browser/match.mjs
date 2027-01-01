// One whole match alone against robots, from 2 to beyond A, in a real browser: node tests/browser/match.mjs [address]
import { browser, done, open, play } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const b = await browser();
const page = await open(b, url);
await page.click('text=挑对手');
for (const r of await page.locator('.strength button:nth-child(1)').all()) await r.click();
await page.click('.begin');
const begin = Date.now();
// after a while the page is loaded anew, and the match has to go on where it was
let again = false;
const did = await play(page, {
  minutes: 20,
  until: async (did) => {
    if (again || (did.next ?? 0) < 2 || (did.play ?? 0) < 20) return false;
    again = true;
    const before = await page.locator('.levels').getAttribute('aria-label');
    await page.reload();
    await page.click('text=接着上回打');
    await page.waitForSelector('.levels');
    if ((await page.locator('.levels').getAttribute('aria-label')) !== before) throw new Error('not the match it was');
    return false;
  },
});
console.log(JSON.stringify(did), await page.locator('.result h2').textContent(), await page.locator('.result .gain').textContent(), `${Math.round((Date.now() - begin) / 1000)} s`);
if (!again) throw new Error('never loaded anew');
done('whole match alone');
await b.close();
