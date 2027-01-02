// The picture in three dimensions under a finger: every card of the hand, sweeping, throwing, the wooden discs. node tests/browser/touch.mjs [address]
import { browser, done, drawn, errors, open, start } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const b = await browser();
for (const [width, height] of [[568, 320], [667, 375], [844, 390], [1180, 820], [1440, 900], [669, 390], [669, 470], [678, 380], [678, 466], [951, 580], [951, 669], [669, 951], [466, 678]]) {
  const page = await open(b, url, { pace: 0.1, viewport: { width, height } });
  const say = (ok, what) => {
    if (!ok) errors.push(`${width}x${height}: ${what}`);
  };
  await page.evaluate(() => [...document.querySelectorAll('.unseen button')].find((x) => x.textContent.includes('人机对战')).click());
  await start(page);
  await page.waitForSelector('.unseen .card');
  // sometimes nothing in the hand beats the first trick: then one passes, and waits for the next
  await page.waitForFunction(() => {
    const button = (text) => [...document.querySelectorAll('.unseen button')].find((x) => x.textContent === text);
    button('要不起')?.click();
    return document.querySelectorAll('.unseen .card').length >= 2 && button('提示');
  }, null, { timeout: 60000, polling: 300 });
  await drawn(page, 2500);
  const ids = await page.$$eval('.unseen .card', (all) => all.map((x) => +x.dataset.id));
  // the table as the stage has it, which lies on its side on a phone held upright, and where that is on the page
  const turned = await page.evaluate(() => !!document.querySelector('.turned'));
  const [w, h] = turned ? [height, width] : [width, height];
  const to = ([x, y]) => (turned ? [width - y, x] : [x, y]);
  const on = (id) => page.evaluate((id) => document.querySelector('.world').stage.cardOn(id), id);
  const empty = to([w / 2, h * 0.42]);
  const chosen = async () => (await page.waitForTimeout(40), page.$$eval('.unseen .card.chosen', (all) => all.map((x) => +x.dataset.id)));
  let missed = 0;
  let narrow = 1e9;
  let last = null;
  for (const id of ids) {
    const at = await on(id);
    if (last && Math.abs(at[1] - last[1]) < 30) narrow = Math.min(narrow, at[0] - last[0]);
    last = at;
    await page.mouse.click(...to(at));
    const now = await chosen();
    // on top of a pair a card brings the other one along
    if (!now.includes(id) || await page.evaluate((at) => document.querySelector('.world').stage.cardAt(...at), at) !== id && now.length > 1) missed++;
    await page.mouse.click(...empty);
    await page.waitForTimeout(150);
  }
  say(missed === 0, `${missed} of ${ids.length} cards were not hit`);
  // over several cards. A finger that rests before it moves takes the card up (src/scene/stage.ts): where the machine was so
  // busy that it stood still that long, it has rested, and goes over them once more
  let many;
  for (let again = 0; again < 5; again++) {
    await page.evaluate(() => {
      const s = window.stroke = { far: Infinity };
      addEventListener('pointerdown', (e) => Object.assign(s, { t: e.timeStamp, x: e.clientX, y: e.clientY }), { once: true, capture: true });
      const move = (e) => s.t && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 11 && (s.far = e.timeStamp - s.t, removeEventListener('pointermove', move, true));
      addEventListener('pointermove', move, true);
    });
    const [p, q] = [await on(ids[1]), await on(ids[5])];
    await page.mouse.move(...to(p));
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(...to([p[0] + ((q[0] - p[0]) * i) / 12, p[1] + ((q[1] - p[1]) * i) / 12]));
    await page.mouse.up();
    many = await chosen();
    const rested = await page.evaluate(() => window.stroke.far);
    if (rested < 240) break;
    console.log(`${width}x${height}: the finger stood still for ${Math.round(rested)} ms, once more`);
    // the card that was taken up goes back to its place
    await page.mouse.click(...empty);
    await page.keyboard.press('z');
    await drawn(page, 900);
  }
  say(many.length === 5, `swept ${many.length} instead of 5`);
  await page.mouse.click(...empty);
  say((await chosen()).length === 0, 'a touch of the table does not put the cards down');
  // the discs
  const disc = async (name) => to(await page.evaluate((name) => { const { x, y } = document.querySelector('.world').stage.discs[name].seen; return [x, y]; }, name));
  await page.mouse.click(...(await disc('hint')));
  await page.waitForFunction(() => document.querySelector('.unseen .card.chosen') || document.querySelector('.speaks p:not(.waits)'), null, { timeout: 8000 });
  const hinted = (await chosen()).length;
  if (hinted) {
    await page.waitForTimeout(500);
    await page.mouse.click(...(await disc('play')));
    // with a wild card it may ask what is meant, and whether a bomb is to be broken
    await page.waitForFunction((n) => (document.querySelector('.readings button')?.click(), document.querySelectorAll('.unseen .card').length === n), ids.length - hinted, { timeout: 5000 }).catch(() => say(false, 'the disc did not play'));
  }
  const fps = await page.evaluate(() => new Promise((ok) => { let n = 0; const t = performance.now(); const f = () => (++n, performance.now() - t > 2000 ? ok(n / 2) : requestAnimationFrame(f)); f(); }));
  console.log(`${width}x${height}: ${ids.length} cards, narrowest strip ${narrow.toFixed(1)} px, hint chose ${hinted}, ${fps.toFixed(0)} frames a second`);
  await page.context().close();
}
done('touch');
await b.close();
