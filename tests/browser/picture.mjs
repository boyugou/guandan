// What one chooses for the picture does what it says, in the middle of a round and without losing anything of it:
// node tests/browser/picture.mjs [address]. SHOTS=<folder> for pictures.
import { act, browser, done, errors, open, start } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const b = await browser();
const must = (ok, what) => (console.log(`  ${ok ? 'ok ' : 'BAD'} ${what}`), ok || errors.push(what));
const table = async (o) => {
  const page = await open(b, url, { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, pace: 1, ...o, prefs: { sound: 0, ...o?.prefs } });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent === '人机对战').click());
  await start(page);
  await page.waitForSelector('.hand .card');
  for (let n = 0; n < 1; ) if (/play|pass/.test((await act(page)) ?? '')) n++; else await page.waitForTimeout(40);
  await page.waitForFunction(() => [...document.querySelectorAll('.playing button')].some((x) => ['出牌', '要不起'].includes(x.textContent)), null, { timeout: 60000 });
  await page.waitForTimeout(1200);
  return page;
};
const click = (page, q, text) => page.evaluate(([q, text]) => [...document.querySelectorAll(q)].find((x) => x.textContent.startsWith(text)).click(), [q, text]);
const style = (page, name) => click(page, '.styles button', name);
const quality = (page, name) => click(page, '[aria-label="画质"] button', name);
const turn = (page, name) => click(page, '[data-part=view] .switch', name);
const has = (page, name) => page.evaluate((name) => [...document.querySelectorAll('[data-part=view] .switch')].find((x) => x.textContent.startsWith(name)).ariaChecked === 'true', name);
const menu = async (page) => {
  await page.evaluate(() => document.querySelector('.tools > button:last-child').click());
  await page.waitForSelector('.sides-of');
  await click(page, '.sides-of button', '个人设置');
  await page.waitForSelector('.styles');
};
const kept = (page) => page.evaluate(() => { const { flat, drive, own } = JSON.parse(localStorage.getItem('guandan.prefs')); return { flat, drive, own }; });
const chosen = (page) => page.evaluate(() => document.querySelector('[aria-label="画质"] .on')?.textContent);
const hand = (page) => page.evaluate(() => [...document.querySelectorAll('.hand .card')].map((c) => `${c.dataset.id}${c.classList.contains('chosen') ? '+' : ''}`).sort().join());
const S = (page, f, ...more) => page.evaluate(`(${f})(document.querySelector('canvas.world').stage, ${more.map((x) => JSON.stringify(x))})`);
/** Pictures a second while something moves all the time. */
const rate = (page) => S(page, `async (s) => { const on = setInterval(() => s.stir(0.5), 50); await new Promise((r) => setTimeout(r, 500)); const [n, t] = [s.drawn, performance.now()]; await new Promise((r) => setTimeout(r, 2000)); clearInterval(on); return ((s.drawn - n) * 1000) / (performance.now() - t); }`);
/** What of the picture is red, green and blue, in one that is drawn for it. */
const bomb = (page) => S(page, `async (s) => { s.land({ kind: 8, cards: [1, 2, 3, 4, 5, 6] }, 2, null); const out = { shake: 0, bits: false, flare: 0 }; for (let i = 0; i < 20; i++) { await new Promise(requestAnimationFrame); out.shake = Math.max(out.shake, s.shake); out.flare = Math.max(out.flare, s.flare); out.bits ||= s.burst.busy; } return out; }`);

{
  const page = await table();
  const had = await hand(page);
  await menu(page);
  // materials that differ only in what is added to them must not share a program: each card would show all of them
  must(await S(page, `(s) => { const g = s.renderer.getContext(); return g.getShaderSource(s.renderer.properties.get(s.deck.mesh.material).currentProgram.fragmentShader).includes('corner_'); }`), 'the cards are drawn by a program of their own');
  await page.waitForSelector('.styles');
  must(!(await page.$('.more[aria-expanded=true]')) && (await chosen(page)) === '自动', 'one sees the names first, and the rest is folded away');
  const wide = () => S(page, '(s) => s.canvas.width');
  // where every picture comes in time: beside other work 自动 may have given way already, and then it draws less than any fixed share
  const auto = await S(page, '(s) => { s.pace.reset(); s.fit(); return s.canvas.width; }');
  await quality(page, '省电');
  await page.waitForTimeout(300);
  const save = await wide(), slow = await rate(page);
  must(save < auto && slow > 27 && slow < 32, `to save power: ${save} instead of ${auto} pixels wide, ${slow.toFixed(0)} pictures a second`);
  const late = (gone, n) => S(page, '(s, gone, n) => { for (let i = 0; i < n; i++) if (s.pace.step(gone * (gone > 0.034 ? s.pace.sharp ** 2 : 1), (s.clock += gone), 1 / 60, s.picture.rate)) s.fit(); return s.canvas.width; }', gone, n);
  const less = await S(page, '(s) => { s.pace.reset(); s.fit(); return s.canvas.width; }').then(() => late(0.08, 300));
  must(less < save, `and fewer where 30 pictures a second come late: ${less}`);
  // what 自动 has found out holds for 省电 as well, and not for a size that is fixed
  await quality(page, '自动');
  await page.waitForTimeout(300);
  const found = await S(page, '(s) => { s.pace.reset(); s.fit(); }').then(() => late(0.045, 300));
  const turns = [];
  for (const name of ['省电', '高清', '省电']) await quality(page, name), await page.waitForTimeout(300), turns.push(await wide());
  must(found < auto && turns[0] <= found && turns[1] > auto && turns[2] <= found, `自动 had to go down to ${found}: then 省电, 高清, 省电 are ${turns.join(', ')}`);
  // and it is there again after the page has been loaded anew
  const begins = async (kept) => {
    const other = await page.context().newPage();
    await other.goto(url);
    await other.evaluate((kept) => localStorage.setItem('guandan.pace', JSON.stringify(kept)), { ...was, ...kept });
    await other.reload();
    await other.waitForFunction(() => document.querySelector('canvas.world')?.stage.size.w > 1, null, { timeout: 60000 });
    const sharp = await S(other, '(s) => s.pace.known');
    await other.close();
    return sharp;
  };
  await quality(page, '自动');
  await page.waitForTimeout(300);
  await S(page, '(s) => { s.pace.reset(); s.fit(); }').then(() => late(0.045, 300));
  await page.waitForFunction(() => localStorage.getItem('guandan.pace'), null, { timeout: 5000 });
  // the page that stays open goes on trying
  const was = await S(page, "(s) => { s.onfound = () => {}; return JSON.parse(localStorage.getItem('guandan.pace')); }");
  const [same, older, aged] = [await begins({}), await begins({ version: '0' }), await begins({ at: 1 })];
  must(same < 1 && older === 1 && aged > same, `after a reload it begins with ${same}, in another version with ${older}, after a day with ${aged}`);
  await quality(page, '省电');
  await page.waitForTimeout(300);
  await click(page, '[data-part=view] .more', '更多画面设置');
  must((await page.$$eval('[data-part=view] .go', (x) => x.map((e) => e.textContent).join())) === '恢复默认设置', 'one row leads back to how it was at first');
  await turn(page, '阴影');
  await page.waitForTimeout(300);
  must((await chosen(page)) === '自定义' && (await kept(page)).own.rate === 30 && !(await S(page, '(s) => s.world.sun.castShadow')), 'one change makes it one\'s own, and keeps the rest of the name it came from');
  await turn(page, '阴影');
  must((await chosen(page)) === '省电' && (await S(page, '(s) => true')), 'changed back it has the name again');
  for (const name of ['特效', '镜头晃动', '背景动态']) await turn(page, name);
  await page.waitForTimeout(200);
  const calm = await bomb(page);
  must(calm.shake < 0.01 && !calm.bits && !calm.flare, `no effects, no trembling: ${JSON.stringify(calm)}`);
  const wind = await S(page, '(s) => new Promise((r) => { s.stir(1); setTimeout(() => r([s.world.lives, s.lively]), 400); })');
  must(!wind[0] && !wind[1], 'nothing moves behind the table');
  const canvas = await page.evaluateHandle(() => document.querySelector('canvas.world'));
  await turn(page, '抗锯齿');
  await page.waitForFunction((c) => document.querySelector('canvas.world') && document.querySelector('canvas.world') !== c, canvas, { timeout: 30000 });
  await page.waitForTimeout(500);
  must(!(await S(page, '(s) => s.renderer.getContext().getContextAttributes().antialias')) && (await hand(page)) === had, 'without smooth edges, on a new canvas, with the same hand');
  await turn(page, '显示帧率');
  await page.waitForTimeout(2300);
  must(/^\d+ 帧$/.test(await page.textContent('.rate')), `the counter: ${await page.textContent('.rate')}`);
  await click(page, '[data-part=view] .go', '恢复');
  await page.waitForFunction(() => document.querySelector('canvas.world')?.stage.renderer.getContext().getContextAttributes().antialias, null, { timeout: 30000 });
  await page.waitForTimeout(500);
  const back = await bomb(page);
  must((await chosen(page)) === '自动' && (await kept(page)).own === null && back.shake > 0 && back.bits, 'and everything back as it was');
  // the other table and back, in the middle of a round
  await style(page, '简洁');
  await page.waitForSelector('main.table');
  await page.waitForTimeout(400);
  must((await hand(page)) === had && !(await page.$('[aria-label="画质"]')) && !(await page.$('.where')) && (await has(page, '特效')), 'the simple table has the same hand, and neither places nor quality');
  await turn(page, '特效');
  must(await page.$('#stage.sober'), 'its bombs can be quiet too');
  await style(page, '实景');
  await page.waitForFunction(() => document.querySelector('canvas.world') && document.querySelector('.live .hand .card'), null, { timeout: 40000 });
  await page.waitForTimeout(400);
  must((await hand(page)) === had && (await chosen(page)) === '自定义', 'and the scenic one again, with what was changed meanwhile');
  await page.evaluate(() => document.querySelector('.sheet [aria-label="关闭"]').click());
  let went = null;
  for (const end = Date.now() + 20000; !went && Date.now() < end; await page.waitForTimeout(40)) went = /play|pass/.test((await act(page)) ?? '');
  must(went, 'and one plays on');
  await page.context().close();
}
{
  // what was kept before there were so many choices
  for (const [prefs, name] of [[{ drive: 'full' }, '高清'], [{ drive: 'save' }, '省电'], [{}, '自动'], [{ drive: 'flat', own: 7 }, '自动']]) {
    const page = await open(b, url, { prefs: { sound: 0, ...prefs } });
    await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent === '设置' || x.ariaLabel === '设置').click());
    await page.waitForSelector('.styles');
    must((await chosen(page)) === name, `kept ${JSON.stringify(prefs)}: ${await chosen(page)}`);
    await page.context().close();
  }
}
{
  // the system asks for less motion, and says so while one plays
  const page = await table({ reducedMotion: 'reduce' });
  await menu(page);
  await click(page, '[data-part=view] .more', '更多画面设置');
  const off = await page.$$eval('[data-part=view] .switch:disabled', (all) => all.map((x) => x.querySelector('.label').firstChild.textContent));
  must(off.join() === '背景动态,特效,镜头晃动', `less motion: ${off} cannot be had`);
  const still = await bomb(page);
  must(still.shake < 0.01 && !still.bits, 'and a bomb does not shake the table');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForTimeout(300);
  must(!(await S(page, '(s) => s.still')) && (await bomb(page)).shake > 0, 'it follows the system at once');
  await page.context().close();
}
{
  // no WebGL 2 at all
  const c = await b.newContext({ viewport: { width: 844, height: 390 }, locale: 'zh-CN' });
  await c.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...o) { return /webgl/.test(k) ? null : g.call(this, k, ...o); }; });
  const page = await c.newPage();
  await page.goto(url);
  await page.waitForSelector('.home', { timeout: 30000 });
  await page.waitForFunction(() => !document.querySelector('#veil:not(.gone)'), null, { timeout: 40000 });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent === '设置' || x.ariaLabel === '设置').click());
  await page.waitForSelector('.styles');
  const [real, plain] = await page.$$eval('.styles button', (all) => all.map((x) => [x.disabled, x.ariaChecked, x.textContent]));
  must(real[0] && /WebGL/.test(real[2]) && plain[1] === 'true', `without WebGL: ${real[2]}`);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/no-webgl.png` });
  await c.close();
}
await b.close();
done('picture');
