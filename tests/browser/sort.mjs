// Arranging one's own cards with a finger, in both pictures of the table: the ways, the panel, dragging, undoing, loading
// the page anew. node tests/browser/sort.mjs [address]
import { browser, done, errors, open } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const b = await browser();
const SIZES = [[568, 320], [390, 844], [1180, 820]];
for (const flat of [true, false]) for (const [width, height] of SIZES) {
  const name = `${flat ? 'plain' : 'real'} ${width}x${height}`;
  const must = (ok, what) => ok || (console.log(`  BAD ${what}`), errors.push(`${name}: ${what}`));
  const page = await open(b, url, { pace: 40, viewport: { width, height }, hasTouch: true, prefs: { flat, big: !flat && width === 1180 } });
  const sheet = await page.context().newCDPSession(page).catch(() => null);
  const turned = height > width;
  const begin = () => page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.includes('和机器人打')).click());
  await begin();
  const ready = async () => {
    await page.waitForFunction(() => document.querySelectorAll('.hand .card').length === 27);
    await page.waitForTimeout(3600);
  };
  await ready();
  /** The cards from left to right, and the points where each is seen, on the page. */
  const look = () => page.evaluate(() => {
    const stage = document.querySelector('canvas.world')?.stage;
    const turned = !!document.querySelector('.turned');
    return [...document.querySelectorAll('.hand .card')].map((c) => {
      const id = Number(c.dataset.id);
      if (stage) {
        const [x, y] = stage.cardOn(id);
        return { id, x, y, p: turned ? [innerWidth - y, x] : [x, y] };
      }
      const r = c.getBoundingClientRect(), cw = parseFloat(getComputedStyle(c).width);
      const p = turned ? [r.right - cw * 0.2, r.top + cw * 0.18] : [r.left + cw * 0.18, r.top + cw * 0.2];
      return { id, x: turned ? p[1] : p[0], y: turned ? innerWidth - p[0] : p[1], p };
    }).sort((a, b) => a.x - b.x || a.y - b.y);
  });
  /** When they lie still. Without a graphics chip that takes longer. */
  const hand = async () => {
    for (let was = await look(), n = 0; ; n++) {
      await page.waitForTimeout(150);
      const now = await look();
      if (n > 40 || now.every((c, i) => c.id === was[i]?.id && Math.hypot(c.x - was[i].x, c.y - was[i].y) < 1)) return now;
      was = now;
    }
  };
  const touch = (type, p) => sheet.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
  const tap = async (p) => {
    if (sheet) return await touch('touchStart', p), await touch('touchEnd');
    await page.touchscreen.tap(...p);
  };
  /** Rests on a point, goes to another, and lets go there. In WebKit with the mouse, which takes the same way. */
  const drag = async (p, q, rest = 420) => {
    if (sheet) await touch('touchStart', p);
    else await page.mouse.move(...p), await page.mouse.down();
    await page.waitForTimeout(rest);
    for (let i = 1; i <= 8; i++) {
      const at = [p[0] + ((q[0] - p[0]) * i) / 8, p[1] + ((q[1] - p[1]) * i) / 8];
      if (sheet) await touch('touchMove', at);
      else await page.mouse.move(...at);
      await page.waitForTimeout(25);
    }
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/drag-${name.replace(" ", "-")}-${rest}.png` });
    if (sheet) await touch('touchEnd');
    else await page.mouse.up();
    await page.waitForTimeout(700);
  };
  const chosen = () => page.locator('.hand .card.chosen').count();
  const prefs = () => page.evaluate(() => JSON.parse(localStorage.getItem('guandan.prefs')));
  const order = async () => (await page.evaluate(() => JSON.parse(localStorage.getItem('guandan.hand'))));
  const middle = async (q) => {
    const r = await page.locator(q).boundingBox();
    return [r.x + r.width / 2, r.y + r.height / 2];
  };
  const disc = () => page.evaluate(() => {
    const { x, y } = document.querySelector('canvas.world').stage.discs.sort.seen;
    return document.querySelector('.turned') ? [innerWidth - y, x] : [x, y];
  });
  /** In every way and every layout each card is hit where it is seen. */
  const hits = async (what, n = 27) => {
    const cards = await hand();
    must(cards.length === n && new Set(cards.map((c) => c.id)).size === n, `${what}: ${cards.length} cards`);
    const missed = [];
    for (const c of cards) {
      const other = await page.evaluate(([id, p]) => {
        const stage = document.querySelector('canvas.world')?.stage;
        const el = document.elementFromPoint(...p);
        if (!stage) return Number(el?.closest('[data-id]')?.dataset.id) === id ? '' : `${el?.className}`;
        const q = document.querySelector('.turned') ? [p[1], innerWidth - p[0]] : p;
        // The rank could still be tapped when its suit was completely below the screen.
        const { at, size, turn } = stage.hand.get(id).now;
        const { w, h } = stage.size;
        const { left, right, bottom } = stage.margins;
        const project = (x, y) => {
          const v = at.clone().set(x, y, 0.006 * x * x).applyQuaternion(turn).multiplyScalar(size).add(at).project(stage.camera);
          return [(1 + v.x) * w / 2, (1 - v.y) * h / 2];
        };
        for (const x of [-2.78, -1.76]) for (const y of [4, 1.32]) {
          const [u, down] = project(x, y);
          if (u < left || u > w - right || down < 0 || down > h - Math.max(bottom, stage.turned ? 24 : 0)) return `index outside at ${u},${down}`;
        }
        // Even when there are 20 pixels between ranks, the next card can cover the right of the suit.
        if (stage.shape !== 'columns' && stage.rows === 1 && stage.cardAt(...project(-1.84, 1.8)) !== id) return 'suit under its neighbour';
        const [x, y] = project(-2.25, 3.9);
        if (document.elementFromPoint(...(stage.turned ? [innerWidth - y, x] : [x, y]))?.closest('.sorter')) return 'rank behind the sorting panel';
        if (stage.discAt(...q)) return 'under a disc';
        return el !== stage.canvas ? `${el?.className}` : stage.cardAt(...q) === id ? '' : `card ${stage.cardAt(...q)}, over ${stage.over}`;
      }, [c.id, c.p]);
      if (other) missed.push(`${c.id} at ${c.p.map(Math.round)}: ${other}`);
    }
    must(!missed.length, `${what}: cards cannot be touched: ${missed.join('; ')}`);
  };

  // a tap: the next way
  const sort = flat ? () => middle('.sort-button .button') : disc;
  await hits('rank');
  if (!flat && turned) {
    await page.setViewportSize({ width: 402, height: 714 });
    await page.waitForFunction(() => document.querySelector('canvas.world').stage.size.w === 714);
    await hits('portrait with browser controls');
    const drift = await page.evaluate(() => {
      const s = document.querySelector('canvas.world').stage;
      const points = () => [...s.hand.keys()].flatMap((id) => s.cardOn(id));
      const before = points();
      s.thump(2.4, 0); // the four jokers
      s.look(false, 1 / 60);
      return Math.max(...points().map((v, i) => Math.abs(v - before[i])));
    });
    must(drift < 1, `a bomb moved the hand by ${drift} px`);
    const edges = await page.addStyleTag({ content: '#stage:not(.turned) { --left: 62px; --right: 62px; --bottom: 21px }' });
    await page.setViewportSize({ width: 874, height: 402 });
    await page.waitForFunction(() => document.querySelector('canvas.world').stage.margins.bottom === 21);
    await hits('landscape with safe areas');
    await edges.evaluate((el) => el.remove());
    await page.setViewportSize({ width, height });
    await page.waitForFunction(() => document.querySelector('canvas.world').stage.turned);
    await hand();
  }
  for (const way of ['type', 'suit', 'rank']) {
    await tap(await sort());
    await page.waitForTimeout(900);
    must((await prefs()).arrange === way, `a tap does not lead to ${way}`);
    await hits(way);
  }

  // the panel, by its button, or by the disc beside the one for the next way, or by resting on that one
  const ways = async () => {
    await page.waitForTimeout(500);
    return page.evaluate(() => {
      const { shown, seen: { x, y } } = document.querySelector('canvas.world').stage.discs.ways;
      return shown && (document.querySelector('.turned') ? [innerWidth - y, x] : [x, y]);
    });
  };
  if (flat) await tap(await middle('.sort-button .icon-button'));
  else {
    const at = await ways();
    must(at, 'there is no disc that leads to the panel');
    await tap(at);
    await page.waitForSelector('.sorter');
    await tap(await middle('.sorter header .icon-button >> nth=1'));
    await page.waitForSelector('.sorter', { state: 'detached' });
    const p = await sort();
    if (sheet) await touch('touchStart', p), await page.waitForTimeout(600), await touch('touchEnd');
    else await page.mouse.move(...p), await page.mouse.down(), await page.waitForTimeout(600), await page.mouse.up();
  }
  await page.waitForSelector('.sorter');
  await page.waitForTimeout(500);
  must((await prefs()).arrange === 'rank', 'resting on the disc is not a tap');
  const press = async (text, n = 0) => {
    const el = page.locator('.sorter button', { hasText: text }).nth(n);
    await el.scrollIntoViewIfNeeded();
    const r = await el.boundingBox();
    await tap([r.x + r.width / 2, r.y + r.height / 2]);
    await page.waitForTimeout(800);
  };
  for (const [shape, text] of [['fan', '一排'], ['rows', '两排'], ['columns', '竖排']]) {
    await press(text);
    must((await prefs()).shape === shape, `${text} is not chosen`);
    if (!flat && shape === 'fan') must(await page.evaluate(() => document.querySelector('canvas.world').stage.rows === 1), 'one row split in two');
    await hits(`rank ${shape}`);
    if (!flat && turned && shape === 'fan') {
      // Pass isn't visible on every deal. Test its hit area even when we're leading.
      const { x, y, r } = await page.evaluate(() => document.querySelector('canvas.world').stage.discs.pass.seen);
      const distance = (c) => Math.hypot(c.x - x, c.y - y);
      const nearest = (await hand()).sort((a, b) => distance(a) - distance(b))[0];
      await tap(nearest.p);
      await page.waitForTimeout(450);
      const lifted = (await hand()).find((c) => c.id === nearest.id);
      must((await chosen()) === 1 && lifted.y < nearest.y, 'the card below Pass did not rise');
      must(distance(lifted) > r * 1.12, 'a second tap on the lifted card would pass');
      await tap(lifted.p);
      await page.waitForTimeout(450);
      must(!(await chosen()), 'a second tap on the card did not put it back');
    }
    const [r, cards] = [await page.locator('.sorter').boundingBox(), await hand()];
    const over = cards.filter(({ p: [x, y] }) => x > r.x && x < r.x + r.width && y > r.y && y < r.y + r.height);
    must(!over.length, `the panel covers ${over.length} cards in ${shape}`);
    if (width > 1000) {
      const buttons = flat ? (await page.locator('.acts').boundingBox()).y : await page.evaluate(() => { const { y, r } = document.querySelector('canvas.world').stage.discs.play.seen; return y - r; });
      must(r.y + r.height <= buttons + 1, `the panel reaches ${Math.round(r.y + r.height - buttons)} px over the buttons in ${shape}`);
    }
  }
  await press('自动');
  await press('按牌型');
  must(await page.evaluate(() => { const b = document.querySelector('.sorter .body'); return b.scrollHeight <= b.clientHeight + 1; }), 'the panel does not show all it has at once');
  for (const text of ['按牌型', '手数少', '炸弹不拆', '同花顺', '按花色']) {
    await press(text);
    await hits(`columns ${text}`);
  }
  // one tap takes a combination, and two quick ones a single card of it; dragging takes the card under the finger
  for (const { id, p } of await hand()) {
    await tap(p);
    await page.waitForTimeout(450);
    const n = await chosen();
    await page.evaluate(() => document.querySelectorAll('.hand .card.chosen').forEach((c) => c.click()));
    await page.waitForTimeout(450);
    must(!(await chosen()), 'nothing is chosen any more');
    if (n < 2) continue;
    await tap(p);
    await tap(p);
    await page.waitForTimeout(300);
    must((await chosen()) === 1, `two quick taps choose ${await chosen()} cards, not the one (${id})`);
    break;
  }
  await press('按点数');
  await press('自动');
  await tap(await middle('.sorter header .icon-button >> nth=1'));
  await page.waitForSelector('.sorter', { state: 'detached' });

  // a card goes to another place, and nothing was chosen by that
  await page.waitForTimeout(600);
  let cards = await hand();
  const last = cards.at(-1);
  // in two rows the hand begins at the left of the upper one
  const first = cards.filter((c) => c.x < cards[0].x + (flat ? 10 : 50)).sort((a, b) => a.y - b.y)[0];
  const edge = cards.filter((c) => Math.abs(c.y - first.y) < 14)[0];
  await drag(last.p, turned ? [edge.p[0], edge.p[1] - 4] : [edge.p[0] - 4, edge.p[1]]);
  must((await order()).fixed?.[0].ids[0] === last.id, 'the last card is not the first one after dragging');
  must(!(await chosen()), 'dragging chooses nothing');
  await hits('dragged');
  // a quick way over the cards still chooses them
  cards = await hand();
  const level = (y) => cards.filter((c) => Math.abs(c.y - y) < 14);
  const row = [level(cards[13].y), level(Math.max(...cards.map((c) => c.y)))].sort((a, b) => b.length - a.length)[0];
  await drag(row[0].p, row[3].p, 0);
  must((await chosen()) > 1, 'a finger that goes over cards chooses them');
  // the same after the page was loaded anew
  const before = (await order()).fixed.map((c) => c.ids).join('|');
  await page.reload();
  await page.waitForSelector('.home, .front', { timeout: 20000 });
  await page.waitForFunction(() => !document.querySelector('#veil:not(.gone)'), null, { timeout: 40000 });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.includes('接着上回打')).click());
  await ready();
  must((await order()).fixed?.map((c) => c.ids).join('|') === before, 'the order is lost when the page is loaded anew');
  await hits('loaded anew');
  // the other picture of the table, and back: nothing is lost
  for (const other of [!flat, flat]) {
    await page.evaluate(() => document.querySelector('.tools button:last-child').click());
    await page.waitForSelector('.sheet .form');
    await page.evaluate((text) => [...document.querySelectorAll('.sheet button, .sheet label')].filter((x) => x.textContent === text).at(-1).click(), other ? '简洁' : '省电');
    await page.waitForTimeout(500);
    await page.evaluate(() => document.querySelector('.sheet [aria-label="关闭"]').click());
    await page.waitForFunction((other) => !!document.querySelector('main.table') === other, other, { timeout: 40000 });
    await ready();
    must((await order()).fixed?.map((c) => c.ids).join('|') === before, `the order is lost in the ${other ? 'plain' : 'real'} picture`);
  }
  // putting it in order, and back again
  await tap(await sort());
  await page.waitForTimeout(700);
  must(!(await order()).fixed && (await prefs()).arrange === 'rank', 'what was moved is put in order first');
  await page.keyboard.press('z');
  await page.waitForTimeout(700);
  must((await order()).fixed?.map((c) => c.ids).join('|') === before, 'it cannot be taken back');
  await page.context().close();
  console.log(name);
}
done('sort');
await b.close();
