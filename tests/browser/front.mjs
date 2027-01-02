// The first page and what its entries lead to, at both tables: node tests/browser/front.mjs [address]. SHOTS=<folder> for pictures.
import { browser, done, errors, open, say } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const b = await browser();
const must = (ok, what) => (console.log(`  ${ok ? 'ok ' : 'BAD'} ${what}`), ok || errors.push(what));
for (const [width, height] of [[844, 390], [568, 320], [390, 844]]) for (const flat of [false, true]) {
  const what = `${width}x${height}${flat ? ' plain' : ''}`;
  const page = await open(b, url, { viewport: { width, height }, deviceScaleFactor: 1, prefs: { flat } });
  const shoot = (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/front-${name}-${width}${flat ? '-flat' : ''}.png` });
  const press = (text) => page.evaluate((text) => [...document.querySelectorAll('button')].find((x) => x.textContent.trim().startsWith(text) || x.ariaLabel === text).click(), say(text));
  const entries = () => page.evaluate(() => [...document.querySelectorAll('.unseen button, .corner button, .ways .button, .home .tools button')].map((x) => (x.firstChild?.nodeType === 3 ? x.firstChild.data : x.textContent).trim() || x.ariaLabel));
  // what an invitation is for stands apart on the real table
  const last = flat ? ['粘贴邀请链接', '设置'] : ['设置', '粘贴邀请链接'];
  const which = () => page.evaluate(() => { const e = document.querySelector('.which span'), r = e?.getBoundingClientRect(); return e && r.width >= e.scrollWidth - 1 ? e.textContent : `cut off: ${e?.textContent}`; });
  const is = async (...texts) => JSON.stringify(await entries()) === JSON.stringify(texts.map(say));
  await page.waitForTimeout(2500);
  await shoot('first');
  must(await is('人机对战', '好友对战', '练牌', ...last), `${what}: what one can do is said once each: ${await entries()}`);
  await press('人机对战');
  await page.waitForSelector('.room .begin');
  await page.waitForTimeout(2500);
  await shoot('robots');
  const seen = await page.evaluate(() => {
    const big = document.querySelector('.room .begin'), sets = document.querySelector('.sets-room'), r = sets.getBoundingClientRect();
    const over = (e) => { const q = e.getBoundingClientRect(), hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return e.contains(hit); };
    return { title: document.querySelector('.room h1').textContent, begin: (big.getAttribute('aria-label') ?? big.textContent).trim(), skills: document.querySelectorAll('button.skill').length, sets: over(sets), high: Math.min(r.width, r.height), asks: document.querySelector('.offer button')?.textContent, out: document.documentElement.scrollWidth > innerWidth };
  });
  must(seen.title === say('人机对战') && seen.begin === say('开始') && seen.skills === 3 && seen.sets && seen.high >= 40 && seen.asks === say('邀请好友') && !seen.out, `${what}: seats, robots and rules are on one page, which bears the name of its entry: ${JSON.stringify(seen)}`);
  await press('开始');
  await page.waitForSelector('.hand .card');
  await page.waitForTimeout(2500);
  await press('菜单');
  await page.waitForTimeout(500);
  await shoot('menu');
  must(await page.evaluate((text) => [...document.querySelectorAll('.menu .go .label')].some((x) => x.firstChild.textContent === text), say('结束牌局，返回人机对战')), `${what}: the way back has the same name`);
  await press('保存并离开');
  await page.waitForSelector('.front, .home');
  await page.waitForTimeout(2500);
  await shoot('again');
  must(await is('继续牌局', '人机对战', '好友对战', '练牌', ...last), `${what}: a match that was left comes first: ${await entries()}`);
  must((await which()).includes(say('人机对战')), `${what}: and is named: ${await which()}`);
  // the seats may be looked at without losing it, and another match asks first
  await press('人机对战');
  await page.waitForSelector('.room .begin');
  await press('离开');
  await page.waitForSelector('.front, .home');
  must(await is('继续牌局', '人机对战', '好友对战', '练牌', ...last), `${what}: who only looks at the seats keeps it`);
  await page.close();
}
await b.close();
done('the first page');
