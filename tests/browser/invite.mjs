// The way in, the rules and the button to begin lie beside or under each other and never over each other: in a room that
// an app has opened, by every way in, on every size, in both pictures, with an empty table and with somebody waiting,
// for four and for six; with six the seats and who has just come as well.
//   node tests/browser/invite.mjs [the folder of a build]        WIDTH=568 PEOPLE=6 for some of it
import { WebSocket } from 'ws';
import { hostScript, start } from '../../scripts/relay.mjs';
import { Broker, detour } from './broker.mjs';
import { browser, done, errors, ready, say } from './player.mjs';

const root = process.argv[2] ?? 'dist';
const SHOTS = process.env.SHOTS;
// not those of this machine, which has Tailscale on one day and not on another
const WIFI = ['http://192.168.100.123:58899/', 'http://192.168.200.101:58899/'], TAIL = ['http://100.101.102.103:58899/'];
const b = await browser();
const broker = await new Broker().start();

/** What lies over something else, is cut off, can only be reached by moving the column, or cannot be pressed. */
const wrong = () => {
  const turned = document.querySelector('.turned');
  const bad = [];
  const box = (e) => {
    const r = e.getBoundingClientRect();
    if (!e.matches('.egg')) return r;
    // the picture of an egg is empty at its edges
    const [x, y] = [r.width * 0.2, r.height * 0.06];
    return new DOMRect(r.x + x, r.y + y, r.width - 2 * x, r.height - 2 * y);
  };
  const seats = document.querySelector('.room.six') ? ', .over-disc span, .room.six .sitter, .room.six .dismiss, .room .ask, .room.six .ear, .comings'
    : ', .real .sitter, .real .skill, .plain .sitter .egg, .plain .sitter > span:last-child, .plain .skill, .dismiss, .room .ask, .comings';
  const all = [...document.querySelectorAll(`.invitation > svg, .invitation p, .invitation button, .gist, .room .begin, .room aside .pair button, .over-disc button, .room > header button${seats}`)].filter((e) => box(e).width && getComputedStyle(e).visibility !== 'hidden');
  const name = (e) => e.ariaLabel || e.textContent.slice(0, 12) || e.className;
  for (const e of all) {
    const r = box(e);
    if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) bad.push(`${name(e)} is not on the page`);
    if (e.matches('.close-room') && e.firstChild.getClientRects().length > 1) bad.push(`${name(e)} takes two lines`);
    const column = e.closest('.invitation')?.getBoundingClientRect();
    if (column && (r.left < column.left - 1 || r.right > column.right + 1)) bad.push(`${name(e)} is cut off by the column`);
    if (e.matches('.send button') && e.scrollWidth > e.clientWidth + 1) bad.push(`${name(e)} is wider than its button`);
    if (e.tagName === 'BUTTON' && !e.disabled) {
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!e.contains(hit)) bad.push(`${name(e)} cannot be pressed`);
    }
    for (const f of all) {
      if (f === e || f.contains(e) || e.contains(f) || all.indexOf(f) < all.indexOf(e)) continue;
      const q = box(f);
      const [x, y] = [Math.min(r.right, q.right) - Math.max(r.left, q.left), Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top)];
      if (x > 1 && y > 1) bad.push(`${name(e)} and ${name(f)} by ${Math.round(x)} x ${Math.round(y)}`);
    }
  }
  for (const q of ['.invitation', '.room aside']) {
    const e = document.querySelector(q);
    if (e && e.scrollHeight > e.clientHeight + 1) bad.push(`${q} is ${e.scrollHeight - e.clientHeight} too high${turned ? ', turned' : ''}`);
  }
  return [...new Set(bad)];
};

for (const [width, height] of [[568, 320], [667, 375], [844, 390], [390, 844], [1180, 820], [1440, 900], [678, 466], [951, 669], [669, 951]].filter(([w]) => !process.env.WIDTH || w === +process.env.WIDTH)) for (const flat of [false, true]) for (const people of [4, 6].filter((n) => !process.env.PEOPLE || n === +process.env.PEOPLE)) {
  const relay = await start({ port: 0, root, links: [...WIFI, ...TAIL] });
  const context = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 1, locale: process.env.LOCALE ?? 'zh-CN' });
  await context.addInitScript(hostScript(relay.port));
  await context.addInitScript(detour({ urls: [broker.url], direct: false }));
  await context.addInitScript((flat) => {
    if (location.protocol === 'about:') return;
    // phones have it, and with it one more button
    navigator.share = async () => {};
    localStorage.setItem('guandan.prefs', JSON.stringify({ name: '阿庄', flat, sound: 0, voice: 0 }));
    // rules that take two lines to say
    localStorage.setItem('guandan.setup', JSON.stringify({ settings: { rules: { rounds: 8, bunched: true, tribute: false }, clock: 30, recall: 'last' } }));
  }, flat);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.stack ?? e.message));
  await page.goto(`http://127.0.0.1:${relay.port}/`);
  await ready(page);
  await page.evaluate((label) => [...document.querySelectorAll('.unseen button, .ways button')].find((x) => x.textContent === label).click(), say('好友对战'));
  await page.waitForSelector('.invitation .code');
  if (people === 6) await page.locator('.how-many button').last().click(), await page.waitForSelector('.room.six'), await page.waitForTimeout(1500);
  const look = async (who) => {
    const tabs = page.locator('.invitation .ways-in button');
    for (let i = 0; i < await tabs.count(); i++) {
      await tabs.nth(i).click({ timeout: 3000 }).catch(() => errors.push('a way in cannot be chosen'));
      await page.waitForTimeout(450);
      const what = `${width}x${height}${flat ? ' plain' : ''}, ${people} people, ${who}, ${await tabs.nth(i).textContent()}`;
      const bad = await page.evaluate(wrong);
      console.log(`${bad.length ? '  BAD ' : '  ok  '}${what}${bad.map((x) => `\n        ${x}`).join('')}`);
      if (bad.length) errors.push(`${what}: ${bad.join('; ')}`);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/invite-${width}${flat ? '-plain' : ''}-${people}-${who.replaceAll(' ', '-')}-${i}.png` });
    }
  };
  await look('alone');
  const lines = [];
  // Full-length names on both sides also exercise the edges of the four-seat table.
  for (const [i, name] of ['小丁丁丁丁丁丁丁', '小魏小魏小魏小魏', '大伟大伟大伟大伟', '老五老五老五老五', '豆豆豆豆豆豆豆豆', '梅姨梅姨梅姨梅姨'].slice(0, people).entries()) {
    const line = new WebSocket(`ws://127.0.0.1:${relay.port}/ws`);
    await new Promise((ok, no) => line.once('open', ok).once('error', no));
    line.send(JSON.stringify({ do: 'hello', v: 1, key: `${i}`.repeat(20), name, face: i, seats: 6 }));
    await new Promise((ok) => line.once('message', ok));
    lines.push(line);
  }
  await page.waitForSelector('.invitation .queue');
  await look('one waits');
  // and with a link on the web as well, without leaving for the real ones
  await page.locator('.invitation .ways-in button').nth(1).click();
  await page.locator('.invitation .open-web').click();
  await page.waitForSelector('.invitation .send');
  await look('one waits, and on the web');
  {
    // A landscape phone's safe edges bring the deal caption towards the lower right seat.
    if (width === 844 && people === 6 && !flat) {
      await page.locator('#stage').evaluate((e) => {
        for (const side of ['left', 'right']) e.style.setProperty(`--${side}`, '62px', 'important');
        e.style.setProperty('--bottom', '20px', 'important');
      });
      await page.setViewportSize({ width: 874, height: 402 });
      await page.waitForTimeout(550);
    }
    const { width: w, height: h } = page.viewportSize();
    const leave = page.locator('.places .dismiss');
    for (let at = people - 1; at > 0; at--) {
      const seat = page.locator(`.at${at} .sitter`);
      const name = await seat.locator('b').textContent();
      await seat.click();
      await leave.waitFor({ timeout: 3000 });
      await page.waitForTimeout(450);
      await look(`guest ${at} selected`);
      if (!(await leave.textContent()).includes(name)) errors.push(`wrong guest selected instead of ${name}`);
      for (const problem of await page.evaluate(wrong)) errors.push(`${w}x${h} with seat ${at} selected: ${problem}`);
      if (at !== 1) await seat.click();
    }
    // what does not fit into the top line is behind one button, and every word of it can be read there
    const more = page.locator('.room > header .room-acts.crowded + button');
    if (await more.count()) {
      const names = await page.locator('.room-acts button').allTextContents();
      await more.click({ timeout: 3000 });
      const listed = await page.locator('.sheet .go').allTextContents();
      if (listed.join() !== names.join()) errors.push(`behind the button: ${listed}, should be ${names}`);
      await page.waitForTimeout(400);
      const hidden = await page.evaluate(() => [...document.querySelectorAll('.sheet .go')].filter((e) => { const r = e.getBoundingClientRect(); return !e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }).map((e) => e.textContent));
      if (hidden.length) errors.push(`behind the button, and cannot be pressed: ${hidden}`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    }
    await leave.click({ timeout: 3000 });
    await page.locator('.sheet.instead .button.main').click({ timeout: 3000 });
    // these test guests never send another hello: a robot takes the seat
    await page.locator('.room .at1 .skill').waitFor({ timeout: 3000 });
  }
  for (const line of lines) line.terminate();
  await context.close();
  await relay.close();
}
await broker.close();
await b.close();
done('invite');
