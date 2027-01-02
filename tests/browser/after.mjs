// What a table has begun ends with it: whoever leaves while a bomb is in the air, or a round has just ended, finds nothing
// of it at the next table, and nobody of the old one speaks any more. The table is made up: node tests/browser/after.mjs [address]
import { browser, done, errors, open } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const BOMB = { kind: 8, key: 3, cards: [12, 13, 14, 15] };
const HAND = [0, 1, 4, 8, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52];
const b = await browser();
for (const flat of [true, false]) {
  let line, turn = 100;
  const tell = (look, recall = 'all') => line.send(JSON.stringify({ at: 'scene', scene: {
    seats: [0, 1, 2, 3].map((i) => ({ kind: 'person', id: `p${i}`, name: ['我', '阿庄', '小丁', '大伟'][i], face: i * 2, here: true, host: i === 1, auto: false, place: i, loud: true })),
    settings: { rules: { people: 4, ace: 0, streak: false, report: 6, double: 3, giveLevel: false, tribute: true, aceDouble: false, rounds: 0, bunched: false }, clock: 0, recall, chat: true },
    me: 0, host: false, left: null, turn: ++turn, ready: [], story: { rounds: [], bomb: null },
    look: { me: 0, rules: [0, 0, 6, 3, 0, 1, 0, 0, 0, 4], levels: [0, 0], fails: [0, 0], banker: -1, level: 0, round: 1, phase: 1, current: 2, hand: HAND, left: [14, null, null, null], finished: [], last: null, lastPlayer: 1, anti: false, relay: false, winner: -1, log: [], leads: [], tribute: [], out: Array(15).fill(4), ...look },
  } }));
  const page = await open(b, `${url}#join`, { deviceScaleFactor: 1, prefs: { flat, name: '我', voice: 1 } });
  await page.evaluate(() => {
    window.heard = [];
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (at, from, length) {
      // speech is cut out of a longer recording
      if (!(this.context instanceof OfflineAudioContext)) window.heard.push({ now: performance.now(), length, all: this.buffer.duration });
      return start.apply(this, [at, from, length].filter((x) => x !== undefined));
    };
    window.seen = [];
    new MutationObserver(() => document.querySelector('.smash, .climax, .blast, .bubble, .says') && window.seen.push(performance.now())).observe(document.body, { childList: true, subtree: true });
  });
  await page.routeWebSocket(/\/ws$/, (ws) => {
    line = ws;
    ws.onMessage((m) => JSON.parse(m).do === 'hello' && tell({}));
  });
  const click = async (words) => {
    const at = await page.waitForFunction((words) => {
      for (const e of document.querySelectorAll('button')) {
        if (!(e.textContent.includes(words) || e.ariaLabel?.includes(words))) continue;
        const r = e.getBoundingClientRect(), p = [r.left + r.width / 2, r.top + r.height / 2];
        if (r.width && e.contains(document.elementFromPoint(...p))) return p;
      }
    }, words, { timeout: 15000, polling: 10 }).then((x) => x.jsonValue());
    await page.mouse.click(...at);
  };
  const join = async () => {
    await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.includes('进房间')).click());
    await page.waitForFunction(() => document.querySelector('.hand .card'));
  };
  const leave = async () => {
    await click('菜单');
    await click('离开');
    await page.waitForFunction(() => !document.querySelector('.hand'));
    return page.evaluate(() => performance.now());
  };
  const say = (ok, what) => (console.log(`${ok ? '  ok ' : '  BAD'} ${flat ? 'plain' : 'real'}: ${what}`), ok || errors.push(what));
  await join();
  await page.waitForTimeout(2500);
  tell({ last: BOMB, lastPlayer: 1, log: [{ p: 1, m: BOMB }], leads: [0] });
  await page.waitForFunction(() => window.seen.length, null, { polling: 10 });
  const from = await page.evaluate(() => performance.now());
  const gone = await leave();
  await page.waitForTimeout(3000);
  await page.evaluate(() => { location.hash = '#join'; window.seen = []; });
  await page.waitForTimeout(500);
  await join();
  await page.waitForTimeout(600);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/after-${flat}.png` });
  say(!(await page.evaluate(() => window.seen.length)), `left ${Math.round(gone - from)} ms after a bomb, and it is not in the air at the next table`);
  // a round that has just ended
  await page.waitForTimeout(2000);
  tell({ phase: 2, current: 1, finished: [1, 3], left: [14, 0, 5, 0], last: null, rest: [HAND, [], [1, 2, 3, 5, 6], []], result: { order: [1, 3, 2, 0], team: 1, gain: 3, over: false, passed: false, reset: false, before: [0, 0], after: [0, 3] }, levels: [0, 3] });
  const end = await page.evaluate(() => performance.now());
  const left = await leave();
  await page.waitForTimeout(2500);
  const late = await page.evaluate((left) => window.heard.filter((x) => x.now > left + 50), left);
  say(!late.some((x) => x.length !== undefined), `left ${Math.round(left - end)} ms after a round: ${late.length ? late.map((x) => `${Math.round(x.now - left)} ms later ${x.length} of ${Math.round(x.all)}`) : 'nothing is heard'}`);
  // With only the last trick available, trick three changes places when trick four starts.
  await page.evaluate(() => { location.hash = '#join'; });
  await join();
  const single = (card) => ({ kind: 1, key: card / 4, cards: [card] });
  const trick = (card) => [1, 2, 3, 0].map((p, i) => ({ p, m: i ? { kind: 0, key: 0, cards: [] } : single(card) }));
  tell({ current: 1, out: undefined, log: [...trick(12), ...trick(24)], leads: [0, 4], gone: 4, goneTricks: 1 }, 'last');
  await click('看出过的牌');
  const title = page.locator('.past h2');
  const buttons = page.locator('.past footer button');
  const back = buttons.first(), next = buttons.last();
  const plays = page.locator('.past li');
  const third = await title.textContent();
  const rows = await plays.allTextContents();
  tell({ last: single(32), out: undefined, log: [...trick(24), { p: 1, m: single(32) }], leads: [0, 4], gone: 8, goneTricks: 2 }, 'last');
  await page.waitForFunction((old) => document.querySelector('.past h2')?.textContent !== old || document.querySelector('.past footer button:last-child:enabled'), third);
  say(third.includes('3') && await title.textContent() === third && rows.length === 4 && String(await plays.allTextContents()) === String(rows), 'the previous trick stays open when the next player leads');
  say(await back.isDisabled() && await next.isEnabled(), 'the older trick is no longer available');
  if (await next.isEnabled()) await next.click();
  say((await title.textContent()).includes('4') && await plays.count() === 1, 'the new trick has one play');
  await back.click();
  say(await title.textContent() === third, 'back to the trick just read');
  tell({ last: single(40), out: undefined, log: [...trick(32), { p: 1, m: single(40) }], leads: [0, 4], gone: 12, goneTricks: 3 }, 'last');
  await page.waitForFunction((old) => document.querySelector('.past h2')?.textContent !== old, third);
  say((await title.textContent()).includes('4') && await back.isDisabled(), 'when the selected trick expires, the oldest available one is shown');
  await next.click();
  say((await title.textContent()).includes('5') && await plays.count() === 1, 'the next trick can still be reached in one click');
  await page.context().close();
}
await b.close();
done('what is left behind');
