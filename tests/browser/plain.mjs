// The plain table at every size: nothing lies over what one has to see or touch, every card answers to a finger, nothing
// moves while one thinks, and nothing of the other table is fetched. node tests/browser/plain.mjs [address of a build]
import { E, engine, save, sit } from './fingers.mjs';
import { act, browser, done, errors, open, start } from './player.mjs';

// what still flies in is not measured
const settle = (page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().endTime === Infinity), null, { timeout: 8000 }).catch(() => {});

const url = process.argv[2] ?? 'http://localhost:5199/';
const b = await browser();
for (const [width, height] of [[568, 320], [667, 375], [844, 390], [1180, 820], [1440, 900], [390, 844], [669, 390], [669, 470], [678, 380], [678, 466], [951, 580], [951, 669], [669, 951]]) {
  const page = await open(b, url, { pace: 0.1, viewport: { width, height }, prefs: { flat: true, sound: 0, air: false, counter: width === 844 || width === 568 } });
  const say = (ok, what) => void (ok || errors.push(`${width}x${height}: ${what}`));
  // the first time it was not known yet that it would be the plain one
  const fetched = [];
  page.on('request', (r) => fetched.push(r.url().split('/').pop()));
  await page.reload();
  await page.waitForSelector('.home .ways');
  await page.waitForFunction(() => !document.querySelector('#veil:not(.gone)'), null, { timeout: 20000 });
  say(!fetched.some((f) => /^(stage|eggs|faces|yard)[-.]/.test(f)), `fetches ${fetched.filter((f) => /^(stage|eggs|faces|yard)[-.]/.test(f))}`);
  /** Pairs of things that lie over each other, and things that reach out of the screen. */
  const clear = async (where, ...names) => {
    await settle(page);
    const wrong = await page.evaluate((names) => {
      const all = names.flatMap((q) => [...document.querySelectorAll(q)].map((el) => ({ q, el, r: el.getBoundingClientRect() }))).filter((x) => x.r.width && getComputedStyle(x.el).opacity > 0.1);
      const out = [];
      for (const [i, { q, el, r }] of all.entries()) {
        if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`${q} reaches ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
        for (const o of all.slice(i + 1)) {
          // cards of one hand lie over each other
          if (o.el.contains(el) || el.contains(o.el) || (el.matches('.hand .card') && o.el.matches('.hand .card'))) continue;
          const [x, y] = [Math.min(r.right, o.r.right) - Math.max(r.left, o.r.left), Math.min(r.bottom, o.r.bottom) - Math.max(r.top, o.r.top)];
          if (x > 3 && y > 3) out.push(`${q} and ${o.q} by ${Math.round(x)} x ${Math.round(y)}`);
        }
      }
      return out;
    }, names);
    say(!wrong.length, `${where}: ${[...new Set(wrong)].join('; ')}`);
  };
  await clear('at home', '.poster b', '.ways .button', '.name-field', '.tools button');
  await page.evaluate(() => [...document.querySelectorAll('.home button')].find((x) => x.textContent.includes('人机对战')).click());
  await page.waitForTimeout(700);
  await clear('the seats', '.sitter', '.skill', 'header', 'aside > *');
  await page.evaluate(() => document.querySelector('.begin').click());
  const mine = () => page.waitForFunction(() => [...document.querySelectorAll('.playing button')].some((x) => x.textContent === '提示'), null, { timeout: 60000, polling: 50 });
  let ids = [];
  // where nothing can be beaten there is no advice, and one passes: that may be so for several turns
  for (let i = 0; i < 30; i++) {
    await page.waitForFunction(() => document.querySelector('.playing .button'), null, { timeout: 60000 });
    if (await page.evaluate(() => [...document.querySelectorAll('.playing button')].some((x) => x.textContent === '提示'))) break;
    await act(page);
    await page.waitForTimeout(300);
  }
  await mine();
  // the title before the first card is over by then
  await page.waitForTimeout(3000);
  await clear('the table', '.levels', '.tools button', '.counter', '.player:not(.at0) .egg', '.player:not(.at0) .name', '.player .left', '.player .pass', '.deep0 .fan', '.playing .button', '.sorting .button', '.talk-button');
  // the row of buttons has its three places: how to sort at the left, what one plays in the middle
  const row = await page.evaluate(() => { const at = (q) => { const r = document.querySelector(q)?.getBoundingClientRect(); return r && [r.left, r.right]; }; return { all: at('.acts'), sort: at('.acts .sorting'), play: at('.acts .playing') }; });
  if (width > height) say(Math.abs(row.play[0] + row.play[1] - row.all[0] - row.all[1]) < width * .12 && row.sort[0] - row.all[0] < 30, `the buttons have their places ${JSON.stringify(row)}`);
  // names of eight characters are read in full at every seat, and reach over nothing
  const names = await page.$$eval('.player:not(.at0) .name', (all) => all.map((x) => { const was = x.textContent; x.textContent = '一二三四五六七八'; return was; }));
  const cut = await page.$$eval('.player:not(.at0) .name', (all) => all.filter((x) => x.scrollWidth > x.clientWidth + 1).length);
  say(!cut, `${cut} long names are cut`);
  await clear('with long names', '.levels', '.tools button', '.counter', '.about', '.player .left', '.deep0 .fan', '.playing .button', '.sorting .button', '.talk-button');
  await page.$$eval('.player:not(.at0) .name', (all, names) => all.forEach((x, i) => (x.textContent = names[i])), names);
  const still = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').map((a) => a.animationName ?? a.transitionProperty));
  say(!still.length, `moves while one thinks: ${still}`);
  // every card, where it can be seen
  ids = await page.$$eval('.hand .card', (all) => all.map((x) => +x.dataset.id));
  const on = (id) => page.evaluate((id) => {
    const el = document.querySelector(`.hand [data-id="${id}"]`), r = el.getBoundingClientRect(), turned = document.querySelector('.turned');
    // the middle of its corner
    return turned ? [r.right - r.width * 0.12, r.top + r.height * 0.2] : [r.left + r.width * 0.2, r.top + r.height * 0.12];
  }, id);
  const chosen = async () => (await page.waitForTimeout(40), page.$$eval('.hand .card.chosen', (all) => all.map((x) => +x.dataset.id)));
  const empty = width > height ? [width / 2, 4] : [width - 4, height / 2];
  let missed = 0;
  for (const id of ids) {
    const at = await on(id);
    const there = await page.evaluate((p) => +document.elementFromPoint(...p)?.closest('.hand [data-id]')?.dataset.id, at);
    await page.mouse.click(...at);
    // on top of a pair a card brings the other one along
    if (there !== id || !(await chosen()).includes(id)) missed++;
    await page.mouse.click(...empty);
    await page.waitForTimeout(260);
  }
  say(!missed, `${missed} of ${ids.length} cards were not hit`);
  // one plays while the panel to talk is open, and a tap beside it takes no card out of the hand
  await page.mouse.click(...await on(ids[0]));
  // what goes with the first card may have come along
  let taken = await chosen();
  say(taken.includes(ids[0]), 'a tap does not choose the card');
  // the highest column as a whole, which rises the furthest: all of its rank, as five and more stand in two stacks
  const column = await page.$$eval('.hand .card', (all) => { const of = all.map((x) => ({ id: +x.dataset.id, x: new DOMMatrix(getComputedStyle(x).transform) })); const top = of.reduce((a, c) => (c.x.f < a.x.f ? c : a)); return of.filter((c) => c.id >> 3 === top.id >> 3).map((c) => c.id); });
  // a tap may bring others along, or take back what it brought: as often as it takes
  for (let i = 0; i < 12; i++) {
    const open = column.filter((id) => !taken.includes(id));
    if (!open.length) break;
    await page.mouse.click(...await on(open[0]));
    await page.waitForTimeout(500);
    taken = await chosen();
  }
  say(await page.locator('.hand .card.raised').count() >= column.length, 'the highest column is not chosen');
  const held = (await chosen()).join();
  await page.locator('.talk-button').click();
  await page.waitForTimeout(500);
  await clear('while one talks', '.talk', '.acts button', '.hand .card.chosen');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/plain-talk-${width}x${height}.png` });
  await page.mouse.click(...(width > height ? [4, height * 0.45] : [width * 0.55, 4]));
  await page.waitForTimeout(100);
  say(!(await page.locator('.talk').count()), 'a tap beside the panel does not close it');
  say((await chosen()).join() === held, 'a tap beside the panel gives up the chosen card');
  await page.locator('.talk-button').click();
  await page.waitForTimeout(400);
  const before = await page.locator('.hand .card').count();
  // the hint chooses cards, or advises to pass; what is ready is played
  const answer = async () => (await page.locator('.hand .card').count()) < before || (await page.locator('.playing .note').count()) > 0;
  for (let i = 0; i < 3 && !(await answer()); i++) {
    const ready = page.locator('.playing .button.main:not(.weak):not(:disabled)');
    await ((await ready.count()) ? ready.first() : page.locator('.playing .button', { hasText: '提示' })).click({ timeout: 2000 });
    await page.waitForTimeout(300);
  }
  say(await answer(), 'nothing can be played from the open panel');
  // one's own play flies from the hand into the middle
  // the page itself keeps watch: a flight is shorter than a busy machine may take to look
  await page.evaluate(() => {
    const watch = () => void (document.querySelector('.throw.mine .card')?.getAnimations().length ? (window.flew = true) : requestAnimationFrame(watch));
    watch();
  });
  let flew = 0;
  for (let i = 0; i < 400 && !flew; i++) {
    const what = await act(page);
    // where the cards can be read in several ways nothing flies before one of them is chosen
    if (what === 'play' && !(await page.waitForTimeout(60), await page.locator('.readings').count())) flew = await page.waitForFunction(() => window.flew, null, { timeout: 1500 }).then(() => 1, () => -1);
    await page.waitForTimeout(30);
  }
  say(flew === 1, 'the cards do not fly from the hand');
  const fps = await page.evaluate(() => new Promise((ok) => { let n = 0; const t = performance.now(); const f = () => (++n, performance.now() - t > 2000 ? ok(n / 2) : requestAnimationFrame(f)); f(); }));
  console.log(`${width}x${height}: ${ids.length} cards, ${fps.toFixed(0)} frames a second`);
  await page.context().close();
}
// The first player has 27 cards, including a ten beside a nine. The suit as well as the rank must
// still belong to its card after lifting a neighbour and after rotating the phone.
const deal = engine.open(E.RULES, [42, 77]);
const first = { game: save(deal), me: deal.look(0).current };
deal.close();
for (const shape of ['rows', 'fan', 'columns']) {
  const page = await sit(b, url, { ...first, size: [568, 320], prefs: { flat: true, big: true, shape } });
  const corners = async (when) => {
    await settle(page);
    const hidden = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.hand .card')];
      const bad = new Set();
      if (cards.length !== 27) bad.add(`${cards.length} cards`);
      if (cards.some((c) => !c.querySelector('.index b') || (!c.matches('.joker') && !c.querySelector('.index svg')))) bad.add('missing rank or suit');
      for (const card of cards) for (const part of card.querySelectorAll('.index b, .index svg')) {
        const r = part.getBoundingClientRect();
        for (const x of [0.2, 0.8]) for (const y of [0.2, 0.8]) {
          const hit = document.elementFromPoint(r.left + x * r.width, r.top + y * r.height);
          if (!r.width || !r.height || hit?.closest('.card') !== card) bad.add(card.ariaLabel);
        }
      }
      return [...bad];
    });
    if (hidden.length) errors.push(`${shape} ${when}: hidden corners ${hidden.join(', ')}`);
  };
  await corners('dealt');
  const at = await page.evaluate(() => {
    const front = [...document.querySelectorAll('.hand .index b')].map((e) => e.getBoundingClientRect()).sort((a, b) => b.bottom - a.bottom);
    const r = front.find((r) => r.left > innerWidth * 0.4 && r.left < innerWidth * 0.6) ?? front[0];
    return [r.left + r.width / 2, r.top + r.height / 2];
  });
  await page.touchscreen.tap(...at);
  await page.waitForSelector('.hand .card.chosen');
  await corners('chosen');
  await page.setViewportSize({ width: 402, height: 714 });
  await page.waitForSelector('.turned');
  await corners('turned');
  await page.context().close();
}
// A wide play from every side, with a pass label at each of the next two seats.
const wide = [];
for (let seed = 1; seed < 400 && !wide.length; seed++) {
  const game = engine.open(E.RULES, [seed, 77]);
  for (let n = 0; n < 40 && !wide.length && game.look(0).phase === E.Phase.Play; n++) {
    const long = game.legal().find((m) => m.cards.length > 5);
    const { current } = game.look(0);
    if (!game.play(current, long ?? game.think(1, 0, seed + n))) break;
    if (long) {
      for (let i = 0; i < 2; i++) if (!game.play(game.look(0).current, E.PASS)) errors.push('expected a pass after the wide play');
      for (const side of [1, 2, 3]) wide.push({ side, me: (current - side + 4) % 4, game: save(game), n: long.cards.length });
    }
  }
  game.close();
}
if (!wide.length) errors.push('no wide play was found');
for (const { side, me, game, n } of wide) for (const [width, height] of [[568, 320], [760, 320], [667, 375], [844, 390], [1180, 820], [390, 844], [669, 390], [669, 470], [678, 380], [678, 466], [951, 580], [951, 669], [669, 951]]) {
  const page = await sit(b, url, { game, me, size: [width, height], prefs: { flat: true, counter: true, ...(width === 760 && { big: true, shape: 'rows' }) } });
  await page.waitForSelector('.deep0 .fan');
  await page.waitForTimeout(1500);
  const checks = await page.evaluate(() => {
    const row = document.querySelector('.deep0 .fan').getBoundingClientRect();
    const kind = document.querySelector('.deep0 .kind').getBoundingClientRect();
    return [...document.querySelectorAll('.counter, .player .pass, .player:not(.at0) .about, .playing button')].map((label) => {
      const q = label.closest('.playing') ? kind : row;
      const p = label.getBoundingClientRect();
      const by = [Math.min(p.right, q.right) - Math.max(p.left, q.left), Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top)].map(Math.round);
      return { name: label.className, by };
    });
  });
  if (!checks.some((x) => x.name.includes('pass')) || !checks.some((x) => x.name.includes('counter'))) errors.push('missing pass or counter');
  for (const { name, by } of checks) if (by[0] > 3 && by[1] > 3) errors.push(`${width}x${height}: ${n} cards from side ${side} and ${name} by ${by.join(' x ')}`);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/wide-${width}-${side}.png` });
  await page.context().close();
}
console.log(`${wide.map((w) => `${w.n} cards from side ${w.side}`).join(', ')}, beside the counter`);
// the result, with the longest texts there are, at every size: what one has to press is on the screen
{
  const page = await open(b, url, { viewport: { width: 844, height: 390 }, prefs: { flat: true, sound: 0, air: false, tempo: 0.02 } });
  await page.getByText('人机对战').click();
  await start(page);
  for (let i = 0; i < 6000 && !(await page.$('.verdict')); i++) if (!(await act(page, { next: false }))) await page.waitForTimeout(30);
  await page.waitForTimeout(2500);
  const LONG = [['这一副他们赢', '双下，升 3 级。级数一样，加赛一副', false], ['打完了，他们赢了', '加赛由头游决定胜负，已打满 12 副', true], ['打完了，我们赢了', '级数高的队获胜，已打满 1 副', true], ['这一副我们赢', '双下，级数不变。我们三次没过 A，退回 2', false]];
  for (const [width, height] of [[568, 320], [844, 390], [932, 430], [390, 844], [320, 568], [820, 1180], [768, 1024], [1024, 1366], [1024, 768], [1180, 820], [1366, 1024], [1440, 900], [669, 390], [669, 470], [678, 380], [678, 466], [951, 580], [951, 669], [669, 951]]) {
    await page.setViewportSize({ width, height });
    for (const [title, gain, over] of LONG) {
      await page.evaluate(([title, gain, over]) => {
        const at = (q) => document.querySelector(`.verdict ${q}`);
        at('h2').textContent = title;
        at('.gain').textContent = gain;
        at('.sheet').classList.toggle('over', over);
        for (const e of document.querySelectorAll('.verdict .order li > span:last-child')) e.textContent = '隔壁的王大爷来了';
      }, [title, gain, over]);
      await page.waitForTimeout(150);
      await settle(page);
      const wrong = await page.evaluate(() => {
        const out = [];
        const box = (e) => { const r = document.createRange(); r.selectNodeContents(e); return e.matches('button, .egg') ? e.getBoundingClientRect() : r.getBoundingClientRect(); };
        const all = ['h2', '.gain', '.order .egg', '.order li > span:last-child', '.steps li', '.mark em', 'footer .button'].flatMap((q) => [...document.querySelectorAll(`.verdict ${q}`)].map((e) => [q, box(e)]));
        all.push(...[...document.querySelectorAll('.tools button')].map((e) => ['.tools', e.getBoundingClientRect()]).filter(([, r]) => r.width));
        for (const [i, [q, r]] of all.entries()) {
          if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`${q} reaches ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
          for (const [p, o] of all.slice(i + 1)) if (q !== '.steps li' && Math.min(r.right, o.right) - Math.max(r.left, o.left) > 2 && Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top) > 2) out.push(`${q} and ${p}`);
        }
        for (const e of document.querySelectorAll('.verdict footer .button, .tools [aria-label="菜单"]')) {
          const r = e.getBoundingClientRect();
          if (!e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) out.push(`${e.textContent || e.ariaLabel} cannot be pressed`);
        }
        // a comma stands beside the character before it, and not at the beginning of the next line; the page may be turned
        const { firstChild: text } = document.querySelector('.verdict .gain');
        const middle = (i) => { const r = document.createRange(); r.setStart(text, i); r.setEnd(text, i + 1); const q = r.getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2, Math.max(q.width, q.height)]; };
        for (const { index: i } of text.data.matchAll(/[，。]/g)) {
          const [[x, y, size], [u, v]] = [middle(i - 1), middle(i)];
          if (Math.hypot(x - u, y - v) > size * 1.2) out.push('a line begins with a comma');
        }
        return [...new Set(out)];
      });
      if (wrong.length) errors.push(`result ${width}x${height} ${title}: ${wrong.join('; ')}`);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/plain-result-${width}x${height}-${LONG.findIndex((x) => x[0] === title)}.png` });
    }
  }
  await page.context().close();
}
await b.close();
done('plain');
