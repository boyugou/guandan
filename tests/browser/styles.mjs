// What comes after the page (src/ui/more.ts) must look as if it had been there from the beginning:
//   node tests/browser/styles.mjs [the folder of a build] [another build, or the single file, to compare with]
// Two pages go the same way through the panels. One is as it is; in the other the late style stands in its place, after the
// style of the page, before anything runs. Every element has to have the same computed style in both, and what was there
// before the late style came must not change when it comes.
import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { act, browser, done, errors, open, say } from './player.mjs';

const [root = 'dist', other] = process.argv.slice(2);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json' };
const late = readdirSync(join(root, 'assets')).filter((f) => f.endsWith('.css') && !readFileSync(join(root, 'index.html'), 'utf8').includes(f));
if (late.length !== 1) throw new Error(`one style comes later, and not ${late.length}: ${late}`);
const server = createServer((q, a) => {
  const [, kind, rest] = /^\/(now|whole|other)\/(.*)$/.exec(decodeURIComponent(q.url.split('?')[0])) ?? [];
  const file = kind && (kind === 'other' && statSync(other).isFile() ? other : join(kind === 'other' ? other : root, rest || 'index.html'));
  if (!file || !existsSync(file) || !statSync(file).isFile()) return a.writeHead(404).end();
  let body = readFileSync(file);
  if (kind === 'whole' && !rest) body = body.toString().replace(/<link rel="stylesheet"[^>]*>/, (link) => `${link}<link rel="stylesheet" crossorigin href="./assets/${late[0]}">`);
  a.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
}).listen(0);
const at = (kind) => `http://localhost:${server.address().port}/${kind}/`;

/** The computed styles of everything in `q`: by what an element is and lies in, all that occur. What moves or is measured while it runs is left out. */
const look = (page, q) => page.evaluate((q) => {
  const OUT = /^(--|-webkit-locale|grid-template|animation|transition|transform|perspective|will-change|opacity|visibility|scale|translate|rotate|width|height|inline-size|block-size|top|left|right|bottom|inset|cursor)|-origin|^-webkit-(perspective|transform)/;
  const all = {};
  const name = (e) => `${e.tagName.toLowerCase()}${[...e.classList].filter((c) => !/^(on|wait|new)$/.test(c)).sort().map((c) => `.${c}`).join('')}`;
  const path = (e) => { const up = []; for (let x = e; x && x !== document.body; x = x.parentElement) up.unshift(name(x)); return up.slice(-4).join(' > '); };
  for (const top of document.querySelectorAll(q)) for (const e of [top, ...top.querySelectorAll('*')]) {
    // other cards in each round
    if (!e.checkVisibility() || e.closest('.card') || e.closest('svg') !== null && e.tagName !== 'svg') continue;
    for (const part of ['', '::before', '::after']) {
      const s = getComputedStyle(e, part || null);
      if (part && s.content === 'none') continue;
      const mine = (all[`${path(e)}${part}${e.matches('.on, :checked, [aria-checked=true]') ? ' (on)' : ''}`] ??= {});
      for (const p of s) if (!OUT.test(p)) (mine[p] ??= {})[s.getPropertyValue(p).replace(/url\([^)]*\)/g, 'url()')] = 1;
    }
  }
  return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([p, x]) => [p, Object.keys(x).sort().join(' | ')]))]));
}, q);

const SIZES = process.env.WIDTH ? [[568, 320]] : [[568, 320], [844, 390], [390, 844], [1180, 820]];
const b = await browser();
let seen = 0;
const wrong = new Map();
/** What is another style in the second one. Elements that only one of them has are a matter of other tests. */
function compare(where, one, two) {
  let both = 0;
  for (const [e, style] of Object.entries(one)) if (two[e]) {
    both++;
    const not = Object.keys(style).filter((p) => style[p] !== two[e][p]);
    if (not.length) wrong.set(`${e}: ${not.slice(0, 6).map((p) => `${p} ${style[p]}, should be ${two[e][p]}`).join('; ').slice(0, 260)}`, where);
  }
  // what a round shows is another thing each time
  if (!both || (both < Object.keys(one).length * 0.8 && !where.endsWith('review'))) errors.push(`${where}: only ${both} of ${Object.keys(one).length} elements are in both pages`);
  seen += both;
}

/**
 * A match of several people just before its end, which only a whole match can give: played once, alone, and then another
 * person is written into one of the chairs. They are not there, and a robot plays for them.
 */
async function evening() {
  const page = await open(b, at('now'), { prefs: { flat: true, face: 1, name: '阿庄' }, kept: { setup: { of: 7, levels: [1, 1, 1, 1], settings: { rules: { rounds: 4 } } } } });
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k === 'guandan.table' && v !== 'null') window.last = v; return set.call(this, k, v); };
  });
  await page.evaluate((text) => [...document.querySelectorAll('button')].find((x) => x.textContent.includes(text)).click(), say('人机对战'));
  await page.waitForSelector('.begin');
  await page.evaluate(() => document.querySelector('.begin').click());
  for (const end = Date.now() + 240_000; (await act(page)) !== 'match over'; await page.waitForTimeout(15)) if (Date.now() > end) throw new Error('a match that does not end');
  const saved = JSON.parse(await page.evaluate(() => window.last));
  await page.context().close();
  const free = saved.chairs.findIndex((c) => !c.person);
  Object.assign(saved.chairs[free], { stand: true, person: { key: 'g'.repeat(20), name: '小丁', face: 3, host: false, place: 2 } });
  return saved;
}
const played = evening();

/** What stands below the result of a match with others, and the panels that it opens. */
async function end(kind, width, height, flat, got) {
  const page = await open(b, at(kind), { viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce', prefs: { flat, face: 1, name: '阿庄' }, kept: { table: await played } });
  const press = (text) => page.evaluate((text) => [...document.querySelectorAll('button')].find((x) => x.textContent.includes(text)).click(), say(text));
  await press('继续牌局');
  for (const end = Date.now() + 60_000; !(await page.evaluate((text) => [...document.querySelectorAll('.review-now')].some((x) => x.textContent.includes(text)), say('换座位'))); await page.waitForTimeout(30)) {
    await act(page, { next: false });
    if (Date.now() > end) throw new Error('no result with other people');
  }
  await page.waitForTimeout(3000);
  got.ends = await look(page, '.review-now');
  for (const [name, text] of [['seats-after', '换座位'], ['picture', '结果图片']]) {
    await page.evaluate((text) => [...document.querySelectorAll('.review-now')].find((x) => x.textContent.includes(text)).click(), say(text));
    await page.waitForSelector(name === 'picture' ? '.sheet.picture img' : '.change-seats');
    await page.waitForTimeout(650);
    got[name] = await look(page, '.sheet');
    if (process.env.SHOTS && kind === 'now') await page.screenshot({ path: `${process.env.SHOTS}/style-${name}-${width}${flat ? '-flat' : ''}.png` });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
  }
  await page.context().close();
}

async function way(kind, width, height, flat) {
  const page = await open(b, at(kind), { viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce', prefs: { flat, face: 1, name: '阿庄' } });
  const got = {}, alters = {};
  const rest = () => page.waitForTimeout(650);
  const press = (text) => page.evaluate((text) => {
    const all = [...document.querySelectorAll('button, summary')].filter((x) => x.checkVisibility()), hit = all.find((x) => x.textContent.trim() === text || x.ariaLabel === text) ?? all.find((x) => x.textContent.includes(text));
    if (!hit) throw new Error(`there is no “${text}”`);
    hit.click();
  }, say(text));
  const take = async (name, q = '.sheet') => { await rest(); got[name] = await look(page, q); if (process.env.SHOTS && kind === 'now') await page.screenshot({ path: `${process.env.SHOTS}/style-${name}-${width}${flat ? '-flat' : ''}.png` }); };
  /** What is there from the beginning, without the late style and with it. */
  const calm = async (name, q) => {
    if (kind !== 'now') return;
    await rest();
    const turn = (off) => page.evaluate((off) => [...document.styleSheets].filter((s) => /\/more-/.test(s.href)).forEach((s) => (s.disabled = off)), off);
    const after = await look(page, q);
    await turn(true);
    alters[name] = [after, await look(page, q)];
    await turn(false);
  };
  await calm('home', '.home, .front');
  await press('设置');
  await page.waitForSelector('.settings .rows-of');
  await take('own');
  await page.evaluate(() => document.querySelectorAll('.settings .more, .settings summary').forEach((x) => x.click()));
  await take('own-open');
  await press('房间设置');
  await page.evaluate(() => document.querySelectorAll('.settings .more').forEach((x) => x.click()));
  await take('room');
  // these pages are in such a hurry as nobody can choose, and the nearest is marked all the same
  const none = await page.evaluate(() => [...document.querySelectorAll('.settings [role=radiogroup]')].filter((g) => g.querySelectorAll('[aria-checked=true]').length !== 1).map((g) => g.ariaLabel));
  if (none.length) errors.push(`${width}x${height}: not one is marked of ${none}`);
  await press('个人设置');
  await press('更换形象');
  await page.waitForSelector('.wardrobe, .rack');
  await take('wardrobe');
  await page.keyboard.press('Escape');
  await rest();
  await page.keyboard.press('Escape');
  await rest();
  // who has never been asked is asked before anything connects
  await press('好友对战');
  await page.waitForSelector('.online-notice');
  await take('notice');
  await press('暂不连接');
  await rest();
  await page.goto(`${at(kind)}?list`);
  await page.waitForSelector('.home, .front');
  await page.waitForTimeout(1500);
  await press('练牌');
  await page.waitForSelector('.tiers button');
  await take('practice');
  await page.click('.tiers button');
  await page.waitForSelector('.goal');
  await page.waitForTimeout(1500);
  await take('problem', '.practice-layer');
  await page.goto(`${at(kind)}?again`);
  await page.waitForSelector('.home, .front');
  await page.waitForTimeout(1500);
  await press('人机对战');
  await page.waitForSelector('.begin');
  await calm('seats', '.room');
  await page.evaluate(() => document.querySelector('.begin').click());
  await page.waitForSelector('.hand .card');
  await page.waitForTimeout(2500);
  // a round can be looked at once cards have been played
  for (let i = 0; i < 1000 && !['play', 'pass'].includes(await act(page, { next: false })); i++) await page.waitForTimeout(30);
  await calm('table', '.playing, .tools, .hand');
  await press('菜单');
  await page.waitForSelector('.sides-of');
  await take('match');
  await press('个人设置');
  await take('match-own');
  await press('房间设置');
  await take('match-room');
  await press('牌局');
  await press('暂停并复盘这一副');
  await page.waitForSelector('.review-bar');
  await take('review', '.practice-layer');
  await page.context().close();
  await end(kind, width, height, flat, got);
  return { got, alters };
}
for (const [width, height] of SIZES) for (const flat of [false, true]) {
  const where = `${width}x${height}${flat ? ' plain' : ''}`;
  const [now, whole] = await Promise.all([way('now', width, height, flat), way(other ? 'other' : 'whole', width, height, flat)]);
  for (const name in now.got) compare(`${where} ${name}`, now.got[name], whole.got[name]);
  for (const name in now.alters) compare(`${where} ${name}, altered by the late style`, ...now.alters[name]);
  console.log(where);
}
await b.close();
server.close();
console.log(`${seen} kinds of elements compared`);
if (wrong.size || errors.length) throw new Error([...errors, `${wrong.size} have another style`, ...[...wrong].slice(0, 40).map(([what, where]) => `${where}: ${what}`)].join('\n'));
done('styles');
