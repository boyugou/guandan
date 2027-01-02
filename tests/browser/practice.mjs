// Practising alone in a real browser: a finished round is looked back at, played on from the middle and with another hand,
// a play is taken back, and an endgame is lost, gone back to where it went wrong, and solved.
// node tests/browser/practice.mjs [URL], with SHOTS=folder to keep pictures, FLAT=1 for the plain table, LEFT=1 for the left hand, SIZE=WxH
import { act, browser, done, errors, open, ready, start } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:4173/';
const [width, height] = (process.env.SIZE ?? '844x390').split('x').map(Number);
const flat = !!process.env.FLAT;
const b = await browser();
const page = await open(b, url, { viewport: { width, height }, prefs: { flat, sound: 0, lefty: !!process.env.LEFT } });
let n = 0;
const shot = async (name, wait = 1200) => process.env.SHOTS && (await page.waitForTimeout(wait), await page.screenshot({ path: `${process.env.SHOTS}/${width}${flat ? 'f' : ''}${process.env.LEFT ? 'l' : ''}-${String(++n).padStart(2, '0')}-${name}.png` }));
const check = (ok, what) => ok || errors.push(what);
const press = (text) => page.evaluate((text) => {
  const all = [...document.querySelectorAll('button:not(:disabled)')];
  const el = all.find((e) => e.textContent.trim() === text || e.ariaLabel === text) ?? all.find((e) => e.textContent.includes(text));
  if (!el) throw new Error(`no button ${text}`);
  el.click();
}, text);
const has = (q) => page.$(q).then(Boolean);
const text = () => page.evaluate(() => document.body.textContent);
const until = async (q) => {
  for (let i = 0; i < 6000 && !(await has(q)); i++) (await act(page, { next: false }), await page.waitForTimeout(20));
  check(await has(q), `never came to ${q}`);
};
/** On the real table the title stands on nothing: not on the way to the ace, and not on what somebody was left with. */
const clear = async (when) => {
  if (flat) return;
  await page.waitForTimeout(process.env.SHOTS ? 0 : 2500);
  const on = await page.evaluate(() => {
    const { stage } = document.querySelector('canvas.world');
    const all = document.querySelector('#stage').getBoundingClientRect(), turned = !!document.querySelector('.turned');
    const [w, h] = turned ? [all.height, all.width] : [all.width, all.height];
    const range = document.createRange();
    range.selectNodeContents(document.querySelector('.finale h2'));
    const r = range.getBoundingClientRect();
    const t = turned ? [r.top - all.top, all.right - r.right, r.bottom - all.top, all.right - r.left] : [r.left - all.left, r.top - all.top, r.right - all.left, r.bottom - all.top];
    const cards = [...stage.path.cards, ...[...stage.spots.values()].flatMap((s) => s.cards)];
    return cards.filter((c) => {
      const p = c.goal.at, half = [3.1 * c.goal.size, 4.4 * c.goal.size];
      const at = [-1, 1].flatMap((x) => [-1, 1].map((z) => p.clone().set(p.x + x * half[0], p.y, p.z + z * half[1]).project(stage.camera))).map((q) => [(q.x + 1) / 2 * w, (1 - q.y) / 2 * h]);
      const [xs, ys] = [at.map((q) => q[0]), at.map((q) => q[1])];
      // the line of the title is higher than its characters
      return Math.min(...xs) < t[2] && Math.max(...xs) > t[0] && Math.min(...ys) < t[3] - 4 && Math.max(...ys) > t[1] + 4;
    }).length;
  });
  check(!on, `the title ${when} lies on ${on} cards`);
};
const OVER = '.practice-end, .practice-layer.result .sheet';

await shot('home');
await press('练牌');
check((await text()).includes('单独和机器人打完一副'), 'the list is not empty at first');
await shot('list');
await page.keyboard.press('Escape');
await press('人机对战');
await start(page);

// in the middle of a round, and back to it
await page.waitForSelector('.hand .card');
for (let i = 0, mine = 0; i < 2000 && mine < 3; i++) (['play', 'pass'].includes(await act(page, { next: false })) && mine++, await page.waitForTimeout(20));
// what one has put together stays so, whatever is looked at or tried in between
const turn = async () => {
  for (let i = 0; i < 3000 && !(await page.$('.playing button')); i++) await page.waitForTimeout(20);
  await page.waitForTimeout(400);
};
const order = () => page.$$eval('.hand .card', (x) => x.map((c) => c.dataset.id + (c.style.transform || '')).join());
await turn();
await page.evaluate(() => [...document.querySelectorAll('.hand .card')].slice(0, 2).forEach((c) => c.click()));
await page.keyboard.press('g');
await page.waitForTimeout(500);
const own = await order();
const kept = () => page.evaluate(() => localStorage.getItem('guandan.hand'));
const before = await kept();
check(JSON.parse(before).own.length === 1, 'two cards are put together');
await press('菜单');
await press('暂停并复盘这一副');
await page.waitForSelector('.review-bar');
check(!(await has('[aria-label="显示各家手牌"]')), 'in the middle of a round no hand is shown');
await shot('in-between');
await press('从这里重新打');
await turn();
await act(page);
await press('返回复盘');
await page.waitForSelector('.review-bar');
await press('回到牌局');
await turn();
check((await kept()) === before, 'the arranged hand is written down as it was');
check((await order()) === own, 'the hand lies as it was arranged');
await until('.review-now');
const record = () => page.evaluate(() => localStorage.getItem('guandan.record'));
const counted = await record();
check(JSON.parse(counted).rounds[0] === 1, 'the round of the match counts');
await shot('over', 2500);
await clear('of a round');
await press('复盘这一副');
await page.waitForSelector('.review-bar');
await shot('asking');
await page.waitForFunction(() => !document.querySelector('.dots .open'), null, { timeout: 90000 });
const dots = await page.$$eval('.dots button', (x) => x.length);
check(dots > 3, 'there are plays to look at');
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(300);
check((await page.$$eval('.dots button', (x) => x.findIndex((d) => d.classList.contains('on')))) > 0, 'the arrow key goes on');
await page.evaluate(() => (document.querySelector('.dots .bad, .dots .so') ?? document.querySelector('.dots button:nth-child(4)')).click());
await shot('mistake', 2500);
await press('显示各家手牌');
check((await page.$$eval('.hands .fan', (x) => x.length)) >= 2, 'the hands are open');
await shot('hands');
await page.keyboard.press('Escape');
await page.evaluate(() => document.querySelector('.dots .flag').click());
await shot('end', 2500);

// from the middle on, one play taken back
await page.evaluate(() => document.querySelector('.dots button:nth-child(3)').click());
await page.waitForTimeout(300);
await press('从这里重新打');
await shot('from');
await press('从这一手开始');
await page.waitForTimeout(600);
const cards = () => page.$$eval('.hand .card', (x) => x.length);
const held = await cards();
for (let i = 0; i < 400 && (await cards()) === held && !(await has(OVER)); i++) (await act(page), await page.waitForTimeout(40));
await page.waitForFunction(() => !document.querySelector('[aria-label="撤回一手"]')?.disabled);
await shot('again');
for (let i = 0; i < 20 && (await cards()) < held; i++) (await page.evaluate(() => document.querySelector('[aria-label="撤回一手"]:not(:disabled)')?.click()), await page.waitForTimeout(150));
check((await cards()) === held, 'a play is taken back');
await until(OVER);
await shot('again-over', 2500);
await clear('of what was played again');
await press('返回复盘');
await page.waitForSelector('.review-bar');

// with the cards of the partner, from the deal
await press('从这里重新打');
await press('换打对家的牌');
await page.waitForTimeout(800);
check((await cards()) >= 26, 'a whole hand from the deal');
await shot('partner');
await until(OVER);
await shot('partner-over', 2500);
await press('返回复盘');
await press('回到牌局');
await page.waitForTimeout(600);
check(await has('.review-now'), 'the match is as it was left');
check((await record()) === counted, 'what was tried does not count in the record');

// the endgames: a wrong first play, back to it, and the right ones
await page.evaluate(() => localStorage.removeItem('guandan.table'));
await page.goto(`${url}?again`);
await ready(page);
await page.waitForTimeout(2500);
await press('练牌');
// an empty panel stands there until what it shows has come
await page.waitForSelector('.tiers button');
check(await has('.rows b'), 'the round stands in the list');
await shot('list-after');
await page.evaluate(() => document.querySelector('.tiers button').click());
await page.waitForSelector('.goal');
await shot('problem', 2500);
await until(OVER);
check((await text()).includes('解题成功'), 'the hints solve it');
check(/头游.*末游|末游.*头游/s.test(await text()), 'everybody has their place');
await shot('solved', 2500);
await clear('of a solved endgame');
await press('重新开始');
for (let i = 0; i < 400 && !(await has(OVER)); i++) {
  // whatever the keyboard finds first, and never the hint
  await page.evaluate(async () => {
    const q = (x) => [...document.querySelectorAll('.playing button:not(:disabled)')].find((e) => e.textContent.trim() === x);
    const hand = [...document.querySelectorAll('.hand .card:not(.barred)')];
    if (q('要不起')) return q('要不起').click();
    if (q('不出')) return q('不出').click();
    if (hand.length && (q('出牌') || document.querySelector('.playing')) && !document.querySelector('.hand .card.chosen')) {
      const low = hand.at(-1);
      const r = low.getBoundingClientRect();
      if (low.closest('.unseen')) low.click();
      else for (const type of ['pointerdown', 'pointerup']) low.dispatchEvent(new PointerEvent(type, { clientX: r.left + 8, clientY: r.top + 6, bubbles: true, pointerId: 1, button: 0 }));
      await new Promise((ok) => setTimeout(ok, 60));
    }
    q('出牌')?.click();
  });
  await page.waitForTimeout(40);
}
await shot('wrong', 2500);
await clear('of a missed endgame');
check((await text()).includes('没有达成目标'), 'the lowest card first does not solve it');
await press('显示正确出法');
check((await page.$$eval('.plays', (x) => x.length)) === 2, 'the wrong play and the right ones are shown');
await shot('right', 600);
await clear('with the right plays');
await press('回到出错的一手');
await page.waitForFunction(() => !document.querySelector('.practice-end, .practice-layer.result'));
await until(OVER);
check((await text()).includes('解题成功'), 'solved after going back');
await shot('solved-after');
await clear('of an endgame solved later');
await press('离开');
await page.waitForSelector('.tiers');
check((await page.textContent('.tiers button em')).startsWith('1 / '), 'the endgame counts as solved, and the list is there again');
const first = await page.evaluate(() => JSON.parse(localStorage.getItem('guandan.problems')));
check(Object.values(first).join() === '1', 'a hint and a mistake are not the first try');
await b.close();
done('practice');
