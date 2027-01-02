// The sides of the settings, where they open, what is kept and what goes back to how it was: node tests/browser/settings.mjs [address].
// SHOTS=<folder> for pictures.
import { browser, done, errors, open, start } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const b = await browser();
const must = (ok, what) => (console.log(`  ${ok ? 'ok ' : 'BAD'} ${what}`), ok || errors.push(what));
const at = (page, q, text) => page.locator(q).filter({ hasText: text }).first();
const press = async (page, q, text) => { await at(page, q, text).evaluate((e) => e.click()); await page.waitForTimeout(150); };
const kept = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('guandan.prefs')));
const side = (page) => page.evaluate(() => document.querySelector('.sides-of [aria-selected=true]')?.textContent);
const open_ = (page) => page.evaluate(() => [...document.querySelectorAll('button')].find((x) => ['设置', '菜单', 'Settings', 'Menu'].includes(x.ariaLabel) || ['设置', 'Settings'].includes(x.textContent)).click()).then(() => page.waitForSelector('.sides-of'));
const shut = async (page) => { await page.keyboard.press('Escape'); await page.waitForTimeout(250); };
/** Whether a row can be seen without scrolling. */
const seen = (page, text) => page.evaluate((text) => {
  const row = [...document.querySelectorAll('.sheet .rows-of > *')].find((x) => x.textContent.startsWith(text));
  if (!row) return false;
  const r = row.getBoundingClientRect(), box = document.querySelector('.sheet .body').getBoundingClientRect();
  return r.top >= box.top - 1 && r.bottom <= box.bottom + 1 && r.left >= box.left - 1 && r.right <= box.right + 1;
}, text);

for (const [width, height] of [[568, 320], [390, 844], [1440, 900]]) {
  const page = await open(b, url, { viewport: { width, height }, deviceScaleFactor: 1, prefs: { tempo: 1 } });
  const size = `${width}x${height}`;
  console.log(size);
  await open_(page);
  must((await page.locator('.sides-of [role=tab]').count()) === 2 && (await side(page)).startsWith('个人设置'), 'at home there are two sides, one\'s own first');
  await shut(page);
  await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent === '人机对战').click());
  await start(page);
  await page.waitForSelector('.hand .card');
  await page.waitForTimeout(2500);
  await open_(page);
  must((await side(page)) === '牌局' && (await seen(page, '保存并离开')), 'in a match what one does comes first, and the way out is in sight');
  must(!(await page.locator('.menu .choice, .menu [role=switch]').count()), 'and nothing is set there');
  await press(page, '.sides-of button', '个人设置');
  must(await seen(page, '音效音量'), 'the sound is two touches away');
  await shut(page);
  await open_(page);
  must((await side(page)) === '个人设置', 'it opens again where it was left');
  await press(page, '.sides-of button', '房间设置');
  must((await page.locator('[aria-label="一场的长度"] button').count()) === 3 && !(await page.locator('.sheet button:disabled, .sheet .fact').count()), 'every rule can change, and no button does nothing');
  await press(page, '.switch', '进贡');
  await press(page, '[aria-label="一场的长度"] button', '8 副');
  must((await at(page, '.switch', '进贡').textContent()).includes('下一副生效') && (await at(page, '.choice', '一场的长度').textContent()).includes('下一副生效') && !(await page.locator('.nth').count()), 'from the next round on, as it says there');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/rules-${size}.png` });
  // the match is to end after this round, and then not
  await press(page, '.sides-of button', '牌局');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/menu-${size}.png` });
  await press(page, '.go', '打完这一副就结束');
  await page.waitForTimeout(400);
  must((await page.textContent('.nth')) === '最后一副' && (await page.textContent('.comings')).includes('级数高的队获胜') && !(await page.locator('.sheet').count()), 'the end is announced on the table');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/last-${size}.png` });
  await open_(page);
  must(await seen(page, '保存并离开'), 'the way out is still in sight');
  await press(page, '.go', '不提前结束，继续打');
  await page.waitForTimeout(400);
  must(!(await page.locator('.nth').count()) && (await page.textContent('.comings')).includes('继续打'), 'and taken back');
  await open_(page);
  await press(page, '.sides-of button', '房间设置');
  await shut(page);
  await page.context().close();
}
{
  console.log('what is changed, and back');
  const page = await open(b, url, { prefs: { tempo: 1 } });
  await open_(page);
  const resets = () => page.locator('.still').count();
  must(!(await resets()), 'nothing was changed: nothing to restore');
  await page.fill('.name-field input', '小丁');
  await press(page, '[aria-label="音效音量"] button', '轻');
  await press(page, '.switch', '快捷短句配音');
  await press(page, '[aria-label="排序"] button', '按牌型');
  await press(page, '.switch', '四色花色');
  must((await resets()) === 2, `each changed part can be restored: ${await resets()}`);
  await page.locator('[aria-label="声音：恢复默认设置"]').evaluate((e) => e.click());
  await page.waitForTimeout(150);
  let p = await kept(page);
  must(p.sound === 0.8 && p.phrases && p.arrange === 'type' && p.four && p.name === '小丁', 'the sound as at first, and nothing else');
  await page.locator('[aria-label="声音：撤销恢复默认设置"]').evaluate((e) => e.click());
  await page.waitForTimeout(150);
  p = await kept(page);
  must(p.sound === 0.4 && !p.phrases, 'and taken back');
  await page.locator('[aria-label="手牌：恢复默认设置"]').evaluate((e) => e.click());
  await page.waitForTimeout(150);
  p = await kept(page);
  must(p.arrange === 'rank' && !p.four && p.name === '小丁' && p.sound === 0.4, 'the same for the hand');
  // what nothing would be heard of cannot be set
  await press(page, '[aria-label="音效音量"] button', '关');
  must((await page.locator('[aria-label="出牌语音"] button:disabled').count()) === 3 && (await at(page, '.switch', '环境音').isDisabled()), 'without sound its voices cannot be set');
  // keys: one place to stop at in each row, the arrows choose
  await page.locator('[aria-label="背景音乐"] [aria-checked=true]').focus();
  await page.keyboard.press('ArrowRight');
  must((await kept(page)).music === 0.5 && (await page.evaluate(() => document.activeElement.textContent)) === '轻', 'the arrows choose the next');
  must(await page.evaluate(() => [...document.querySelectorAll('.sheet .rows-of [role=radiogroup]')].every((g) => g.querySelectorAll('[tabindex="0"]').length === 1)), 'one stop of the Tab key in each row');
  await page.locator('.sides-of [aria-selected=true]').focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(150);
  must((await side(page)).startsWith('房间设置'), 'and between the sides as well');
  // where the next match begins; it is no rule, so that the plan stays what it is
  await press(page, '[aria-label="开始级数"] button', '指定级数');
  await press(page, '[aria-label="我方级数"] button', '10');
  await press(page, '[aria-label="对方级数"] button', 'K');
  await press(page, '[aria-label="庄家"] button', '对方');
  const from = await page.evaluate(() => JSON.parse(localStorage.getItem('guandan.setup')).settings.start);
  must(from.levels.join() === '8,11' && from.banker === 1 && (await page.textContent('[aria-label="规则方案"] [aria-checked=true]')) === '通用', `the next match begins where it is told to: ${JSON.stringify(from)}`);
  for (const [width, height] of [[568, 320], [390, 844], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.locator('[aria-label="庄家"]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    // a narrow page is turned, and the row with it
    must(await page.evaluate(() => {
      const box = document.querySelector('.sheet').getBoundingClientRect();
      const rows = ['我方级数', '对方级数'].map((x) => [...document.querySelectorAll(`[aria-label="${x}"] button`)].map((b) => b.getBoundingClientRect()));
      const line = (r) => new Set(r.map((b) => Math.round(innerWidth < innerHeight ? b.left : b.top))).size === 1;
      return rows.every((r) => r.length === 13 && line(r) && r.every((b) => b.left >= box.left && b.right <= box.right && Math.min(b.width, b.height) >= 28));
    }), `all thirteen levels fit at ${width}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/start-${width}.png` });
  }
  // a plan of rules is one row, and says when it is none of them
  await press(page, '[aria-label="规则方案"] button', '比赛');
  must((await page.evaluate(() => JSON.parse(localStorage.getItem('guandan.setup')).settings.clock)) === 30, 'a whole plan with one touch');
  const back = at(page, '.switch', '允许收回刚出的牌');
  must((await back.getAttribute('aria-checked')) === 'false', 'at a tournament no play is taken back');
  await press(page, '[aria-label="出牌时限"] button', '15');
  must(!(await page.locator('[aria-label="规则方案"] [aria-checked=true]').count()) && (await page.textContent('[aria-label="规则方案"]')).includes('已自定义'), 'then one rule changed: it says so');
  // the language, from a list, and back to where one was
  await press(page, '.sides-of button', '个人设置');
  await press(page, '.go', 'Language');
  await press(page, '.languages [role=radio]', 'English');
  must((await page.evaluate(() => document.documentElement.lang)) === 'en', 'another language');
  await shut(page);
  must((await side(page)).startsWith('My settings'), 'and back in the settings');
  await page.context().close();
}
{
  console.log('kept by older versions');
  const silent = await open(b, url, { prefs: { tempo: 1, voice: 0, begin: 'type', gap: 2 } });
  must(!(await kept(silent)).phrases, 'whoever wanted no voices hears no phrases');
  await open_(silent);
  must((await at(silent, '.choice', '新的一副').count()) === 1 && (await at(silent, '.choice', '间距').count()) === 1, 'what is no longer offered is still there for whoever chose it');
  await silent.locator('[aria-label="手牌：恢复默认设置"]').evaluate((e) => e.click());
  await silent.waitForTimeout(200);
  must(!(await silent.locator('[aria-label="新的一副"], [aria-label="间距"]').count()) && (await kept(silent)).begin === null, 'until it is as at first');
  await silent.context().close();
  const loud = await open(b, url, { prefs: { tempo: 1, voice: 1 } });
  must((await kept(loud)).phrases, 'and everybody else hears them');
  await open_(loud);
  must(!(await loud.locator('[aria-label="新的一副"], [aria-label="间距"]').count()), 'others do not see it');
  await loud.context().close();
}
await b.close();
done('settings');
