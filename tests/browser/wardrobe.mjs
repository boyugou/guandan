// One's own egg is chosen in a panel, from every place where it can be seen: node tests/browser/wardrobe.mjs [address]
import { COMPOSE } from '../../src/looks.ts';
import { browser, done, open, say } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const shots = process.env.SHOTS;
const b = await browser();
const must = (ok, what) => {
  if (!ok) throw new Error(what);
  console.log(`  ok  ${what}`);
};
const press = (page, text) => page.evaluate((text) => [...document.querySelectorAll('button')].filter((x) => x.textContent.includes(text) || x.ariaLabel?.includes(text)).sort((a, b) => (b.textContent === text || b.ariaLabel === text) - (a.textContent === text || a.ariaLabel === text))[0].click(), say(text));
const kept = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('guandan.prefs')));
const SETS = ['s0h1b1g1f1', 's1h2b2', 's2h3b3n1', 's3h4b4', 's4h5b5e1', 's5h6b6', 's6h7b7f2', 's7h8b8'];
/** What the egg on the table has on, after a moment: a shell, and as many parts as the look names, or more where a part has several pieces. */
const wears = (page, look, what) => page.waitForFunction((look) => {
  const egg = document.querySelector('canvas.world').stage.eggs[0];
  return egg.look === look && egg.shell?.material.name === look.match(/s\d+/)[0].replace('s', 'shell');
}, look, { timeout: 8000 }).then(() => must(true, what), () => must(false, what));
const shoot = async (page, name) => shots && (await page.waitForTimeout(1600), page.screenshot({ path: `${shots}/wardrobe-${name}.png` }));

for (const [width, height, flat] of [[844, 390, false], [568, 320, false], [1180, 820, false], [820, 1180, false], [390, 844, false], [844, 390, true], [390, 844, true]]) {
  const size = `${width}x${height}${flat ? '-flat' : ''}`;
  // a phone is touched: where a finger lands on something else, or cannot get, this fails
  const hasTouch = Math.min(width, height) < 500;
  const hit = (what) => (hasTouch ? what.tap() : what.click());
  const page = await open(b, url, { viewport: { width, height }, hasTouch, prefs: { face: 1, flat } });
  await press(page, '设置');
  await hit(page.locator('.own-egg').last());
  await page.waitForSelector('.wardrobe');
  must((await page.locator('.rack').first().getByRole('radio').count()) === 8, `${size}: all eight are seen at once`);
  await hit(page.locator('.rack').first().getByRole('radio').nth(5));
  must((await kept(page)).face === 5, `${size}: one tap chooses and keeps`);
  if (!flat) await wears(page, SETS[5], `${size}: the egg on the table wears it`);
  await shoot(page, size);
  const bare = await page.evaluate(() => [...document.querySelectorAll('.wardrobe img')].filter((x) => !(x.complete && x.naturalWidth)).length);
  must(!bare, `${size}: every picture is there`);
  if (!COMPOSE) must(!(await page.getByRole('tab').count()) && !(await page.evaluate((text) => document.body.textContent.includes(text), say('随机搭配'))), `${size}: nothing of putting together can be seen`);
  else {
  // put together from parts: another hat, another shell whose voice comes along, and a small thing on and off again
  const tab = (i) => hit(page.getByRole('tab').nth(i));
  const part = (id) => hit(page.locator(`[data-part=${id}]`));
  await tab(2);
  await part('h9');
  await tab(1);
  await part('s10');
  await tab(4);
  await part('g2');
  await part('n3');
  await part('g2');
  const k = await kept(page);
  must(k.look === 's10h9b6n3' && k.face === 7, `${size}: an egg of one's own is kept: ${k.look}, voice ${k.face}`);
  if (!flat) await wears(page, 's10h9b6n3', `${size}: and stands on the table`);
  for (const [i, name] of ['sets', 'shell', 'hat', 'base', 'small', 'voice'].entries()) {
    await tab(i);
    const bad = await page.evaluate(() => [...document.querySelectorAll('.wardrobe .body img')].filter((x) => !x.getAttribute('src')).length + [...document.querySelectorAll('.wardrobe .body, .wardrobe .body button, .wardrobe .tabs button')].filter((x) => x.scrollWidth > x.clientWidth + 1).length);
    must(!bad, `${size}: ${name}: every choice has its picture and room for its name`);
    await shoot(page, `${size}-${name}`);
  }
  if (hasTouch && b.browserType().name() === 'chromium') {
    // a finger drags the list of hats to its end
    await tab(2);
    const turned = await page.evaluate(() => !!document.querySelector('#stage.turned'));
    const list = await page.evaluate(() => {
      const x = [...document.querySelectorAll('.wardrobe .body, .wardrobe .body *')].find((e) => e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY));
      if (!x) return null;
      x.id = 'dragged';
      const q = x.getBoundingClientRect();
      return { x: q.left + q.width / 2, y: q.top + q.height / 2, far: x.scrollHeight };
    });
    if (list) await (await page.context().newCDPSession(page)).send('Input.synthesizeScrollGesture', { x: list.x, y: list.y, ...(turned ? { xDistance: list.far } : { yDistance: -list.far }), speed: 4000, gestureSourceType: 'touch' });
    must(await page.evaluate(() => {
      const q = document.querySelector('[data-part=h20]').getBoundingClientRect();
      return document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2)?.closest('[data-part=h20]');
    }), `${size}: the last hat can be reached with a finger${list ? '' : ', without scrolling'}`);
    await tab(5);
  }
  await part('voice3');
  must((await kept(page)).face === 3, `${size}: another voice for the same egg`);
  await hit(page.locator('.wardrobe footer .button').first());
  must((await kept(page)).look !== 's10h9b6n3', `${size}: a surprise is another egg`);
  }
  const out = await page.evaluate(async () => {
    // once it has slid into its place
    await Promise.all(document.querySelector('.wardrobe .sheet').getAnimations().map((a) => a.finished));
    const r = document.querySelector('.wardrobe .sheet').getBoundingClientRect();
    return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight ? [r.left, r.top, r.right, r.bottom].join() : '';
  });
  must(!out, `${size}: the panel lies within the screen ${out}`);
  await page.keyboard.press('Escape');
  must((await page.locator('.wardrobe').count()) === 0 && (await page.locator('.sheet.settings').count()) === 1, `${size}: back to the settings`);
  await page.keyboard.press('Escape');
  await press(page, '人机对战');
  await page.waitForSelector('.room');
  await page.waitForTimeout(900);
  // in the real place one touches the egg itself
  if (flat) await hit(page.locator('.seat.at0 .self-egg .egg'));
  else {
    const [x, y] = await page.evaluate(() => {
      const { stage } = document.querySelector('canvas.world');
      const { head, foot } = JSON.parse(stage.told).eggs[0];
      const [x, y] = [(head[0] + foot[0]) / 2, (head[1] + foot[1]) / 2];
      // the page lies on its side on a phone that is held upright
      return document.querySelector('#stage.turned') ? [innerWidth - y, x] : [x, y];
    });
    await (hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  }
  await page.waitForSelector('.wardrobe');
  if (COMPOSE) await hit(page.getByRole('tab').first());
  await hit(page.locator('.rack').first().getByRole('radio').nth(2));
  await hit(page.locator('.wardrobe footer .main'));
  await page.waitForSelector('.room');
  must((await kept(page)).face === 2, `${size}: chosen in the room as well`);
  if (!flat) await wears(page, SETS[2], `${size}: and seen at the table`);
  await page.close();
}

// every part that can be chosen comes and can be put on, in the picture with three dimensions
{
  const page = await open(b, url, { prefs: { face: 4 } });
  const missing = [];
  page.on('console', (m) => m.type() === 'warning' && /part|fetch|load/i.test(m.text()) && missing.push(m.text()));
  const bad = await page.evaluate(async ([COMPOSE, SETS]) => {
    const { stage } = document.querySelector('canvas.world');
    const egg = stage.eggs[0], out = [];
    // while it starts, the page puts on this egg what its owner wears
    const wear = egg.wear.bind(egg);
    egg.wear = () => {};
    const all = !COMPOSE ? SETS : [...Array(14)].map((_, i) => `s${i}h${i + 1}b${i + 1}`).concat('s0h15b15', 's0h16b16', 's1g1f1n1e1', 's2g2f2n2e2', 's3f3n3e3', 's4f4n4e4', 's5f5n5', 's6n6', 's14h17b17n7e5', 's15h18b18n8e6', 's16h19b19', 's17h20b20', 's18h9b20f5n2');
    for (const look of all) {
      wear(look);
      const shell = look.match(/s\d+/)[0].replace('s', 'shell');
      for (let i = 0; i < 200 && !(egg.workshop.has(look) && egg.shell.material.name === shell); i++) await new Promise((ok) => setTimeout(ok, 50));
      const parts = look.match(/[a-z]\d+/g).length - 1;
      const { parts: got } = egg.workshop.made.get(look) ?? { parts: [] };
      if (got.length !== parts || egg.shell.material.name !== shell) out.push(look);
      for (const how of ['gold', 'cracked', null]) egg.end(how);
    }
    return out;
  }, [COMPOSE, SETS]);
  must(!bad.length && !missing.length, `every part comes: ${bad} ${missing}`);
  await page.close();
}
// an old page kept a number only, a bad look is forgotten
for (const [prefs, face, look] of [[{ face: 6 }, 6, undefined], [{ face: 99, look: 'x<1>' }, 0, undefined], [{ face: 2, look: 's9h12' }, 2, 's9h12']]) {
  const page = await open(b, url, { prefs: { ...prefs, flat: true } });
  const k = await kept(page);
  must(k.face === face && k.look === look, `what was kept as ${JSON.stringify(prefs)} is read again`);
  await page.close();
}
await b.close();
done('wardrobe');
