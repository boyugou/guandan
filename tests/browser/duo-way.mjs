// The way to the ace, which the score opens, on both tables: one touch opens it, one puts it away and does nothing else,
// it leaves the hand free, and in one's own turn it goes by itself. The match is made up: node tests/browser/way.mjs [address]
import { browser, done, open } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const shots = process.env.SHOTS;
const RULES = { ace: 0, streak: false, report: 6, double: 3, giveLevel: false, tribute: true, aceDouble: false, rounds: 0, bunched: false };
const rounds = [[3, 0], [3, 2], [6, 2], [6, 5], [8, 5], [8, 8], [8, 11], [10, 11], [12, 11], [12, 12], [12, 12], [12, 12]].map((levels, i, all) => {
  const team = i && levels[0] === all[i - 1][0] ? 1 : 0;
  return { order: [team, team ^ 1, team + 2, (team ^ 1) + 2], levels, team };
});
/** The third try at one's own ace, with the longest notes there are; seat `current` is to play. */
const scene = (turn, current, n = 4) => ({
  seats: Array.from({ length: n }, (_, i) => i).map((i) => ({ kind: 'person', id: `p${i}`, name: ['我', '欧阳小铁匠八个', '上官大掌柜八个', '诸葛老先生八个', '司马小账房八个', '东方老寿星八个'][i], face: i * 2, here: true, host: i === 1, auto: false, place: i, loud: true })),
  settings: { rules: n === 4 ? RULES : { ...RULES, people: 6 }, clock: 0, recall: 'all', chat: true }, me: 0, host: false, left: null, turn, ready: [], rounds: n === 4 ? rounds : rounds.map((r, i) => (i % 2 ? r : { ...r, order: [r.team, r.team + 2, 1 - r.team, 3 - r.team, 5 - r.team, r.team + 4] })),
  look: { me: 0, rules: [0, 0, 6, 3, 0, 1, 0, 0, 0, n], levels: [12, 12], fails: [2, 0], banker: 0, level: 12, round: 13, phase: 1, current, hand: [1, 5, 9, 13, 17, 21, 22, 23, 30, 31, 32, 40, 41, 52], left: [14, ...Array(n - 1).fill(null)], finished: [], last: null, lastPlayer: 3, anti: false, relay: false, winner: -1, log: [], leads: [], tribute: [], can: true, out: null },
});

const b = await browser();
const wrong = [];
for (const n of [4, 6]) for (const flat of [false, true]) for (const lefty of [false, true]) {
  let line, turn = 100;
  const tell = (current) => line.send(JSON.stringify({ at: 'scene', scene: scene(++turn, current, n) }));
  const page = await open(b, `${url}#join`, { deviceScaleFactor: 1, prefs: { lefty, flat, name: '我', sound: 0 } });
  // the page dials when it is told to go in
  await page.routeWebSocket(/\/ws$/, (ws) => {
    line = ws;
    ws.onMessage((m) => JSON.parse(m).do === 'hello' && tell(1));
  });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.includes('进房间')).click());
  await page.waitForSelector('.way-button');
  await page.waitForTimeout(3500);
  const dark = await page.evaluate(() => getComputedStyle(document.querySelector('.way-button')).color.match(/\d+/g).slice(0, 3).every((x) => x < 120));
  if (dark) wrong.push(`${flat ? 'plain' : 'real'} table: the score is dark on dark`);
  const there = () => page.evaluate(() => !!document.querySelector('.way-panel'));
  const tap = async (what) => {
    const { x, y, width, height } = await page.locator(what).boundingBox();
    await page.mouse.click(x + width / 2, y + height / 2);
    await page.waitForTimeout(350);
  };
  for (const [width, height] of lefty ? [[678, 466], [678, 380], [951, 669], [951, 580], [669, 951], [466, 678]] : [[678, 466], [678, 380], [951, 669], [951, 580], [669, 951], [466, 678]]) {
    await page.setViewportSize({ width, height });
    const where = `${n} people, ${flat ? 'plain' : 'real'} table, ${width} x ${height}${lefty ? ', left hand' : ''}`;
    const need = (ok, what) => ok || wrong.push(`${where}: ${what}`);
    tell(1);
    await page.waitForTimeout(900);
    // one card is chosen, and stays chosen whatever happens to the panel
    await page.evaluate(() => document.querySelector('.hand .card:not(.chosen)').click());
    const chosen = () => page.evaluate(() => document.querySelectorAll('.hand .card.chosen').length);
    const before = await chosen();
    await tap('.way-button');
    need(await there(), 'one touch does not open it');
    const faults = await page.evaluate(() => {
      const stage = document.querySelector('#stage').getBoundingClientRect(), p = document.querySelector('.way-panel').getBoundingClientRect(), on = document.querySelector('canvas.world')?.stage;
      const turned = !!document.querySelector('.turned');
      const low = turned ? stage.right - p.left : p.bottom - stage.top;
      const cards = [...document.querySelectorAll('.table .hand .card')].map((c) => c.getBoundingClientRect()).map((r) => (turned ? stage.right - r.right : r.top - stage.top));
      // on the real table the cards are in the picture: the upper corners of each, as they are seen
      const seen = cards.length ? [] : [...on.hand.values()].flatMap(({ now }) => [-2.9, 2.9].map((x) => {
        const v = new on.camera.position.constructor(x, 4.2, 0).applyQuaternion(now.turn).multiplyScalar(now.size).add(now.at).project(on.camera);
        return (v.x + 1) / 2 * on.size.w < (turned ? p.bottom - stage.top : p.right - stage.left) ? ((1 - v.y) / 2) * on.size.h : Infinity;
      }));
      const hand = Math.min(...cards, ...seen);
      const cut = [...document.querySelectorAll('.way-panel td, .way-panel th, .way-panel p span')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.textContent);
      const small = [...document.querySelectorAll('.way-panel *')].filter((e) => e.childElementCount === 0 && e.textContent && parseFloat(getComputedStyle(e).fontSize) < 9).map((e) => e.textContent);
      const strip = document.querySelector('.rounds');
      return [
        (p.left < stage.left || p.top < stage.top || p.right > stage.right || p.bottom > stage.bottom) && 'it leaves the page',
        low > hand + 2 && `it lies on the hand by ${Math.round(low - hand)} px`,
        cut.length && `cut off: ${cut}`, small.length && `too small: ${[...new Set(small)]}`,
        strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 2 && 'the newest round is not seen',
      ].filter(Boolean);
    });
    faults.forEach((f) => need(false, f));
    const words = await page.locator('.way-panel').innerText();
    for (const w of [...(n === 4 ? ['过 A', '退回 2'] : ['头游那队升 0 到 3 级']), '我们第 3 次打 A，这次不过就退回 2', '他们到 A 了，赢一副才轮到打 A']) need(words.includes(w), `it does not say “${w}”`);
    if (shots) await page.screenshot({ path: `${shots}/way-${n}-${flat ? 'plain' : 'real'}-${width}${lefty ? '-left' : ''}.png` });
    await page.mouse.click(width > height || height > 600 ? width * 0.8 : width * 0.5, height * 0.52);
    await page.waitForTimeout(250);
    need(!(await there()), 'a touch beside it leaves it open');
    need((await chosen()) === before, 'the touch that puts it away lets go of the chosen cards');
    await tap('.way-button');
    need(await there(), 'it does not open again');
    await tap('.way-panel');
    need(!(await there()), 'a touch on it leaves it open');
  }
  // when it is one's turn it does not stay
  await tap('.way-button');
  tell(0);
  await page.waitForTimeout(3000);
  if (!(await there())) wrong.push('it goes before one could read it');
  await page.waitForTimeout(3600);
  if (await there()) wrong.push('it stays over one’s own turn');
  await page.context().close();
}
if (wrong.length) throw new Error(wrong.join('\n'));
done('the way to the ace');
await b.close();
