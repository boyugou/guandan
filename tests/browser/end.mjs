// The end of a match, as a guest sees it while others wait or are waited for: nothing that is written lies under the
// cards of the biggest bomb or the disc, at any size and for either hand. The table is made up: node tests/browser/end.mjs [address]
import { writeFile } from 'node:fs/promises';
import { browser, done, drawn, open } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const shots = process.env.SHOTS;
/** A match over four rounds as a table told it, without the plays of the last one. */
const SCENE = JSON.parse('{"seats":[{"kind":"person","id":"147uv2n","name":"\\u7532","face":1,"here":true,"host":true,"auto":false,"place":0,"loud":true},{"kind":"robot","level":1,"name":"\\u5927\\u5218","face":5},{"kind":"robot","level":1,"name":"\\u6885\\u59e8","face":7},{"kind":"robot","level":1,"name":"\\u5c0f\\u6ee1","face":3}],"settings":{"rules":{"ace":0,"streak":false,"report":6,"double":3,"giveLevel":false,"tribute":true,"aceDouble":false,"rounds":4,"bunched":false},"clock":0,"recall":"all","chat":true},"me":0,"host":false,"look":{"me":0,"rules":[0,0,6,3,0,1,0,4,0],"levels":[4,3],"fails":[0,0],"banker":1,"level":4,"round":4,"phase":3,"current":1,"hand":[0,0,1,4,12,15,24,35],"left":[8,0,null,0],"finished":[3,1],"last":null,"lastPlayer":1,"anti":false,"relay":false,"winner":0,"log":[],"leads":[],"tribute":[{"from":0,"to":2,"card":53,"back":false},{"from":2,"to":0,"card":4,"back":true}],"out":[0,1,0,1,0,0,0,0,2,1,0,0,0,0,2],"result":{"order":[3,1,0,2],"team":1,"gain":3,"over":true,"passed":false,"reset":false,"before":[4,0],"after":[4,3]},"rest":[[],[],[],[]]},"left":null,"turn":404,"ready":[],"story":{"rounds":[{"order":[0,3,2,1],"levels":[2,0]},{"order":[2,3,1,0],"levels":[3,0]},{"order":[2,1,3,0],"levels":[4,0]},{"order":[3,1,0,2],"levels":[4,3]}],"bomb":{"seat":3,"move":{"kind":8,"key":12,"cards":[9,49,49,50,50,51]},"round":2,"level":2}}}');
const LONG = ['欧阳小铁匠八个', '上官大掌柜八个', '诸葛老先生八个'];
const SHORT = ['阿庄', '小丁', '大伟'];
/** Who has said that they are ready; seat 0 is this page. */
const STATES = { 'nobody waits': [], 'one waits': [1], 'two wait': [1, 2], 'three wait': [1, 2, 3], 'three are waited for': [0] };
const SIZES = [[568, 320], [667, 375], [844, 390], [1180, 820], [820, 1180], [320, 568], [678, 466], [951, 669], [669, 951], [699, 395]];

const b = await browser();
let bad = 0;
for (const lefty of [false, true]) for (const passed of [true, false]) {
  let line, turn = 100;
  /** Before the end the last round is played, and this page sees it: only then the result is its own. */
  const tell = (ready, names, over = true) => line.send(JSON.stringify({ at: 'scene', scene: {
    ...SCENE, ...(!over ? { story: undefined } : { evening: { matches: 3, people: ['我', ...names].map((name, i) => ({ id: `p${i}`, name, won: [2, 1, 2, 1][i] })) } }), me: 0, turn: ++turn, ready,
    seats: [0, 1, 2, 3].map((i) => ({ kind: 'person', id: `p${i}`, name: i ? names[i - 1] : '我', face: i * 2, here: true, host: i === 1, auto: false, place: i, loud: true })),
    look: { ...SCENE.look, me: 0, ...(over ? { winner: 0, result: { ...SCENE.look.result, passed, ...(passed && { after: [12, 3] }) } } : { phase: 1, winner: -1, levels: SCENE.look.result.before, result: undefined, rest: undefined }) },
  } }));
  const page = await open(b, `${url}#join`, { deviceScaleFactor: 1, prefs: { lefty, name: '我', sound: 0 } });
  // the page dials when it is told to go in
  await page.routeWebSocket(/\/ws$/, (ws) => {
    line = ws;
    ws.onMessage((m) => JSON.parse(m).do === 'hello' && (tell([], SHORT, false), setTimeout(() => tell([], SHORT), 1200)));
  });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.includes('进房间')).click());
  await page.waitForSelector('.finale.match');
  await page.waitForTimeout(1500);
  const title = await page.locator('.finale h2').textContent();
  if (!title.includes('我们赢了')) throw new Error(`not the title it is about: ${title}`);
  await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerdown')));
  // whoever taps and is in the next match at once, with the bomb still in the air
  for (const wait of [400, 470, 540, 610, 680]) {
    await page.waitForTimeout(wait);
    tell([], SHORT, false);
    await page.waitForFunction(() => !document.querySelector('.finale'));
    await page.waitForTimeout(700);
    const at = await page.evaluate(() => document.querySelector('canvas.world').stage.clock);
    tell([], SHORT);
    await page.waitForSelector('.finale.match');
    const drawn = await page.waitForFunction((at) => document.querySelector('canvas.world').stage.clock > at + 0.5, at, { timeout: 5000 }).then(() => true, () => false);
    if (!drawn) bad++;
    console.log(`${drawn ? '  ok ' : '  BAD'} on to the next match ${wait} ms after the tap: the picture ${drawn ? 'goes on' : 'stands still'}`);
    await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerdown')));
  }
  await page.waitForTimeout(1500);
  for (const [width, height] of lefty ? [SIZES[0], SIZES[2]] : SIZES) {
    // once the machine is busy just then, and the next picture comes long after the page has its new size
    if (width === 1180) await page.evaluate(() => {
      const raf = window.requestAnimationFrame, until = performance.now() + 2500;
      window.requestAnimationFrame = (f) => raf.call(window, performance.now() < until ? () => setTimeout(() => raf.call(window, f), until - performance.now()) : f);
    });
    await page.setViewportSize({ width, height });
    for (const [state, ready] of Object.entries(STATES)) for (const names of !ready.length ? [SHORT] : ready[0] ? [LONG] : [SHORT, LONG]) {
      tell(ready, names);
      await drawn(page, 1700);
      const { over, prize, low } = await page.evaluate(() => {
        const s = document.querySelector('canvas.world').stage;
        const all = document.querySelector('#stage').getBoundingClientRect(), turned = !!document.querySelector('.turned');
        const own = (r) => (turned ? [r.top - all.top, all.right - r.right, r.bottom - all.top, all.right - r.left] : [r.left - all.left, r.top - all.top, r.right - all.left, r.bottom - all.top]);
        // a label has a second line that only its box knows; the box of a title is wider than what is written
        const boxes = (q) => [...document.querySelectorAll(q)].map((e) => own(e.getBoundingClientRect()));
        const words = (q) => [...document.querySelectorAll(q)].map((e) => {
          const r = document.createRange();
          r.selectNodeContents(e);
          return own(r.getBoundingClientRect());
        });
        const box = (points) => [0, 1].map((k) => Math.min(...points.map((p) => p[k]))).concat([0, 1].map((k) => Math.max(...points.map((p) => p[k]))));
        const V = s.camera.position.constructor;
        const prize = s.room ? s.prize : [];
        const cards = prize.flatMap(({ now }) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => {
          const v = new V(x * 2.9, y * 4.2, 0).applyQuaternion(now.turn).multiplyScalar(now.size).add(now.at).project(s.camera);
          return [((v.x + 1) / 2) * s.size.w, ((1 - v.y) / 2) * s.size.h];
        }));
        const { play } = s.discs, { x, y, r } = play.seen;
        const things = [['title', words('.finale h2')[0]], ...words('.finale .gain span').map((w) => ['line', w]), ['caption', boxes('.biggest')[0]], ...boxes('.live .who').map((r) => ['name', r]), ...boxes('.live .tools').map((r) => ['tools', r]), ...boxes('.finale-ends button').map((r) => ['button', r]), ...boxes('.finale .changes > *').map((r) => ['level', r]), ['note', boxes('.over-disc span')[0]], ['waiting', boxes('.finale-wait')[0]],
          ['cards', cards.length ? box(cards) : null], ['disc', play.shown ? [x - r * 0.9, y - r * 0.9, x + r * 0.9, y + r * 0.9] : null]].filter(([, r]) => r);
        const over = [];
        // the title and its lines are one text, whose letters have empty space around them
        things.forEach(([a, p], i) => {
          if (p[0] < 0 || p[1] < 0 || p[2] > s.size.w || p[3] > s.size.h) over.push(`${a} leaves the page`);
          for (const [b, q] of things.slice(i + 1)) if (a !== b && !(a === 'title' && /line|level/.test(b)) && !(a === 'line' && b === 'level') && Math.min(p[2], q[2]) - Math.max(p[0], q[0]) > 2 && Math.min(p[3], q[3]) - Math.max(p[1], q[1]) > 2) over.push(`${a} and ${b}`);
        });
        // every name has its number
        const gain = document.querySelector('.finale .gain'), [g] = gain ? boxes('.finale .gain') : [];
        if (g && words('.finale .gain span').some((w) => w[0] < g[0] - 1 || w[2] > g[2] + 1)) over.push('a line is cut off');
        // the lower edge of the disc is above the table, or it is not seen whole
        const low = play.shown ? play.mesh.localToWorld(new V(0, -1, 0)).y : 1;
        return { over, prize: cards.length, low };
      });
      const where = `${width} x ${height}${lefty ? ' left hand' : ''}, ${passed ? 'past the ace' : 'all rounds'}, ${state}${names === LONG ? ', long names' : ''}`;
      if (!prize && !ready.length) over.push('no bomb, though nobody waits');
      if (low < 0) over.push('the disc lies in the table');
      if (over.length) bad++;
      console.log(`${over.length ? '  BAD' : '  ok '} ${where}${prize ? '' : ' (no room for the bomb)'} ${over.join('; ')}`);
      if (shots) await page.screenshot({ path: `${shots}/end-${width}-${lefty ? 'left' : 'right'}-${passed ? 'ace' : 'rounds'}-${Object.keys(STATES).indexOf(state)}${names === LONG ? 'l' : 's'}.png` });
    }
  }
  // the picture to send into a chat, with names that are long
  await page.setViewportSize({ width: 568, height: 320 });
  tell([], LONG);
  await page.waitForTimeout(600);
  await page.evaluate(() => [...document.querySelectorAll('.finale-ends button')].find((x) => x.textContent === '结果图片').click());
  const made = await page.waitForFunction(() => { const i = document.querySelector('.picture img'); return i?.complete && i.naturalWidth && [i.naturalWidth, i.naturalHeight].join(); }, null, { timeout: 15000 }).then((h) => h.jsonValue(), () => 'none');
  if (made !== '1080,1350') bad++;
  console.log(`${made === '1080,1350' ? '  ok ' : '  BAD'} the picture of the result: ${made}`);
  if (shots) {
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${shots}/end-picture-${lefty}-${passed}.png` });
    const data = await page.evaluate(async () => { const b = await (await fetch(document.querySelector('.picture img').src)).arrayBuffer(); return btoa([...new Uint8Array(b)].map((x) => String.fromCharCode(x)).join('')); });
    await writeFile(`${shots}/result-${lefty}-${passed}.png`, Buffer.from(data, 'base64'));
  }
  await page.context().close();
}
if (bad) throw new Error(`${bad} ends of a match in which something lies over something`);
done('the end of a match');
await b.close();
