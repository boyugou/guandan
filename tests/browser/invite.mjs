// The way in, the rules and the button to begin lie beside or under each other and never over each other: in a room that
// an app has opened, by every way in, on every size, in both pictures, with an empty table and with somebody waiting.
//   node tests/browser/invite.mjs [the folder of a build]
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
  const box = (e) => e.getBoundingClientRect();
  const all = [...document.querySelectorAll('.invitation > svg, .invitation p, .invitation button, .gist, .room .begin, .room aside .pair button, .over-disc button, .real .sitter, .real .skill')].filter((e) => box(e).width);
  const name = (e) => e.ariaLabel || e.textContent.slice(0, 12);
  for (const e of all) {
    const r = box(e);
    if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) bad.push(`${name(e)} is not on the page`);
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

for (const [width, height] of [[568, 320], [667, 375], [844, 390], [390, 844], [1180, 820], [1440, 900]].filter(([w]) => !process.env.WIDTH || w === +process.env.WIDTH)) for (const flat of [false, true]) {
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
  await page.evaluate((label) => [...document.querySelectorAll('.unseen button, .ways button')].find((x) => x.textContent === label).click(), say('开房间，和朋友打'));
  await page.waitForSelector('.invitation .code');
  const look = async (who) => {
    const tabs = page.locator('.invitation .ways-in button');
    for (let i = 0; i < await tabs.count(); i++) {
      await tabs.nth(i).click({ timeout: 3000 }).catch(() => errors.push('a way in cannot be chosen'));
      await page.waitForTimeout(450);
      const what = `${width}x${height}${flat ? ' plain' : ''}, ${who}, ${await tabs.nth(i).textContent()}`;
      const bad = await page.evaluate(wrong);
      console.log(`${bad.length ? '  BAD ' : '  ok  '}${what}${bad.map((x) => `\n        ${x}`).join('')}`);
      if (bad.length) errors.push(`${what}: ${bad.join('; ')}`);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/invite-${width}${flat ? '-plain' : ''}-${who.replaceAll(' ', '-')}-${i}.png` });
    }
  };
  await look('alone');
  const lines = [];
  // Guests take the opposite, right and left seats in order. Use full-length names on both sides.
  for (const [i, name] of ['小丁丁丁丁丁丁丁', '小魏小魏小魏小魏', '大伟大伟大伟大伟', '老五老五老五老五'].entries()) {
    const line = new WebSocket(`ws://127.0.0.1:${relay.port}/ws`);
    await new Promise((ok, no) => line.once('open', ok).once('error', no));
    line.send(JSON.stringify({ do: 'hello', v: 1, key: `${i}`.repeat(20), name, face: i }));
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
  for (const line of lines) line.terminate();
  await context.close();
  await relay.close();
}
await broker.close();
await b.close();
done('invite');
