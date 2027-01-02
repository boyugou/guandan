// Every panel lies within the screen at every size and can be closed: node tests/browser/panels.mjs [address]
// LOCALE=en-US looks at the English ones.
import { act, browser, done, locale, open, say } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const b = await browser();
const faults = [];
const SIZES = [[568, 320], [667, 375], [844, 390], [956, 440], [1180, 820], [1440, 900], [390, 844], [669, 390], [669, 470], [678, 380], [678, 466], [951, 580], [951, 669], [669, 951]];
// three at a time
const next = async () => { for (let size; (size = SIZES.shift()); ) await look(...size); };
async function look(width, height) {
  const page = await open(b, url, { viewport: { width, height } });
  const size = `${width}x${height}`;
  const press = (text) => page.evaluate((text) => [...document.querySelectorAll('button')].filter((x) => x.textContent.includes(text) || x.ariaLabel === text).sort((a, b) => (b.textContent === text || b.ariaLabel === text) - (a.textContent === text || a.ariaLabel === text))[0].click(), say(text));
  /** What of `q` is cut off by the edge of the screen. Inside a panel one may scroll up and down, never sideways; only the row of places slides. */
  const check = async (name, q) => {
    await page.waitForTimeout(700);
    const wrong = await page.evaluate(([q, w, h]) => {
      const box = document.querySelector(q);
      if (!box) return ['is not there'];
      const r = box.getBoundingClientRect();
      const out = [];
      if (r.left < -1 || r.top < -1 || r.right > w + 1 || r.bottom > h + 1) out.push(`reaches ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
      for (const x of box.querySelectorAll('button, input, .options, h2')) {
        const s = x.getBoundingClientRect();
        if (s.width && !x.closest('.where') && (s.left < r.left - 6 || s.right > r.right + 6) && innerWidth > innerHeight) out.push(`“${(x.textContent || x.ariaLabel || x.tagName).slice(0, 12)}” sticks out`);
      }
      return out;
    }, [q, width, height]);
    // what is under the finger has to be the button, not the table behind the panel
    await page.waitForTimeout(400);
    wrong.push(...await page.evaluate((q) => [...document.querySelectorAll(`${q} button`)].flatMap((b) => {
      const r = b.getBoundingClientRect(), [x, y] = [r.left + r.width / 2, r.top + r.height / 2], box = (b.closest('.body') ?? b.closest(q)).getBoundingClientRect();
      // what lies in a row that is closed is not shown, but has a place all the same
      if (!b.checkVisibility() || b.disabled || x < box.left || x > box.right || y < box.top || y > box.bottom) return [];
      const on = document.elementFromPoint(x, y);
      // what is scrolled away lies under the head of the panel, or beyond the edge of what scrolls
      return b.contains(on) || on?.closest('button, .sheet > header, .parts') ? [] : [`${b.textContent || b.ariaLabel} cannot be touched, ${on?.tagName} is there`];
    }), q));
    for (const w of wrong) faults.push(`${size} ${name}: ${w}`);
    await page.screenshot({ path: `${process.env.SHOTS ?? '/tmp'}/panel-${name}-${size}${locale === 'zh-CN' ? '' : `-${locale}`}.png` }).catch(() => {});
  };
  await press('设置');
  await check('settings', '.sheet');
  // everything about the picture, unfolded
  await page.evaluate(() => { document.querySelector('[data-part=view] .more').click(); document.querySelector('[data-part=view] .more').scrollIntoView(); });
  await check('picture', '.sheet');
  await page.evaluate(() => { document.querySelector('[data-part=view] .more').click(); document.querySelector('.settings .body').scrollTo(0, 0); });
  const row = await page.evaluate(() => {
    const all = [...document.querySelectorAll('.where button')].map((x) => x.getBoundingClientRect());
    const where = document.querySelector('.where'), last = where.lastElementChild;
    where.scrollLeft = 1e4;
    const a = last.getBoundingClientRect(), r = where.getBoundingClientRect();
    return { one: all.every((x) => Math.abs(x.top - all[0].top) < 1), low: Math.min(...all.map((x) => Math.min(x.width, x.height))), last: a.right <= r.right + 1 && a.bottom <= r.bottom + 1 };
  });
  if (!row.last || row.low < 43.5 || (width > height && !row.one)) faults.push(`${size} places: ${JSON.stringify(row)}`);
  // what stands above the line that leads to the parts is whole, as long as nothing is scrolled
  const egg = await page.evaluate(() => {
    const line = document.querySelector('.parts').getBoundingClientRect();
    // on a phone that is held upright the page lies on its side
    const under = (r) => (line.height > line.width ? line.right - r.left : r.bottom - line.top);
    return [...document.querySelectorAll('.own-line *')].map((e) => [e, e.getBoundingClientRect()]).filter(([, r]) => r.width && under(r) > 0.5).map(([e, r]) => `${e.className || e.tagName} ${Math.round(under(r))} px`);
  });
  if (egg.length) faults.push(`${size} under the line of the parts: ${egg}`);
  // each part of the settings is in sight after one touch, under the line that leads to it
  const parts = await page.evaluate(async () => {
    const wrong = [];
    for (const b of document.querySelectorAll('.parts button')) {
      b.click();
      // it glides there, and on a busy machine it sets out late
      const r = (e) => e.getBoundingClientRect();
      const there = () => {
        const h = document.querySelectorAll('.group[data-part] h3')[[...b.parentElement.children].indexOf(b)];
        const line = r(document.querySelector('.parts')), body = r(document.querySelector('.settings .body')), at = h && r(h);
        return at && !(at.top < line.bottom - 8 && at.left < line.right && line.width > line.height) && !(at.bottom > body.bottom + 2 && line.width > line.height) && b.classList.contains('on');
      };
      let calm = 0;
      for (let y = -1, n = 0; n < 60 && calm < 5; n++) {
        await new Promise((r) => setTimeout(r, 50));
        const now = document.querySelector('.settings .body').scrollTop;
        calm = now === y && there() ? calm + 1 : 0;
        y = now;
      }
      if (calm < 5) wrong.push(b.textContent);
    }
    return wrong;
  });
  if (parts.length) faults.push(`${size} not led to: ${parts}`);
  await press('房间设置');
  await check('next-rules', '.sheet');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await press('人机对战');
  await page.waitForSelector('.gist');
  await page.click('.gist');
  await check('rules', '.sheet');
  await press('更多规则');
  await page.evaluate(() => document.querySelector('.sheet .body').scrollTo(0, 1e4));
  await check('more-rules', '.sheet');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.locator('.skill').first().click();
  await check('skill', '.sheet');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('.begin').click());
  await page.waitForTimeout(3500);
  for (let i = 0, n = 0; i < 400 && n < 3; i++) {
    if (await act(page)) n++;
    await page.waitForTimeout(40);
  }
  // whatever the neighbours play, up to ten cards, no disc lies over it
  const under = await page.evaluate(() => {
    const s = document.querySelector('canvas.world').stage, out = new Set();
    // The thick rim can leave the screen even when the whole hit circle fits.
    const v = s.camera.position.clone();
    for (const { mesh, word } of Object.values(s.discs)) if (mesh.visible) {
      const points = mesh.geometry.attributes.position;
      for (let i = 0; i < points.count; i++) {
        v.fromBufferAttribute(points, i).applyMatrix4(mesh.matrixWorld).project(s.camera);
        if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1) out.add(`the rim of “${word}” is cut off`);
      }
    }
    for (const at of [1, 3]) for (let n = 1; n <= 10; n++) for (let seed = 0; seed < 130; seed += 13) for (let i = 0; i < n; i++) {
      const q = s.laid(at, n, i, seed);
      for (const u of [-2.9, -1.5, 0, 1.5, 2.9]) for (const v of [-4, 0, 4]) {
        const c = q.at.clone().set(u, v, 0).multiplyScalar(q.size).applyQuaternion(q.turn).add(q.at).project(s.base);
        const [x, y] = [((c.x + 1) / 2) * s.size.w, ((1 - c.y) / 2) * s.size.h];
        for (const [name, d] of Object.entries(s.discs)) if (name !== 'talk' && Math.hypot(d.seen.x - x, d.seen.y - y) < d.seen.r) out.add(`${n} cards of seat ${at} lie under “${name}”`);
      }
    }
    return [...out];
  });
  for (const w of under) faults.push(`${size} ${w}`);
  // three moves may all have been passes on a round that has just begun, and then it may be one's own turn: so one plays on
  const nothing = () => page.evaluate((l) => [...document.querySelectorAll('button')].find((x) => x.ariaLabel === l).disabled, say('回看出牌'));
  for (const end = Date.now() + 30e3; await nothing(); await page.waitForTimeout(40)) {
    if (Date.now() > end) throw new Error(`${size}: nothing can be looked back at`);
    await act(page);
  }
  await press('回看出牌');
  await check('past', '.past');
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.querySelector('.past .icon-button')?.click());
  await press('聊天');
  await check('talk', '.talk');
  await press('聊天');
  await press('记牌器');
  await check('counter', '.counter');
  await press('菜单');
  await check('menu', '.sheet');
  await press('房间设置');
  await check('fixed-rules', '.sheet');
  await page.close();
  console.log(size);
}
await Promise.all([next(), next(), next()]);
await b.close();
if (faults.length) throw new Error(faults.join('\n'));
done('panels');
