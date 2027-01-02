// Two people who type to each other, and a table where played cards may not all be looked up, in both pictures of the
// table: node tests/browser/talk.mjs [the folder of a build]
import { hostScript, start } from '../../scripts/relay.mjs';
import { act, browser, done, errors, ready } from './player.mjs';

const root = process.argv[2] ?? 'dist';
const b = await browser();
const must = (ok, what) => {
  console.log(`${ok ? '  ok  ' : '  BAD '}${what}`);
  if (!ok) errors.push(what);
};
/** A page whose keyboard takes `keys` px of the height while somebody types, as on an iPhone. */
const keyboard = () => {
  const real = window.visualViewport;
  const v = new EventTarget();
  let keys = 0;
  Object.defineProperties(v, { offsetTop: { get: () => 0 }, offsetLeft: { get: () => 0 }, width: { get: () => real.width }, height: { get: () => real.height - keys } });
  Object.defineProperty(window, 'visualViewport', { value: v });
  window.keys = (n) => ((keys = n), v.dispatchEvent(new Event('resize')));
};
const press = (page, text) => page.evaluate((text) => {
  const el = [...document.querySelectorAll('button')].filter((x) => x.textContent.includes(text) || x.ariaLabel?.includes(text)).sort((a, b) => (b.textContent === text || b.ariaLabel === text) - (a.textContent === text || a.ariaLabel === text))[0];
  if (!el) throw new Error(`no button ${text}`);
  el.click();
}, text);
const SHOTS = process.env.SHOTS;

for (const [width, height, flat] of [[568, 320, false], [667, 375, true], [844, 390, false], [390, 844, false], [1180, 820, true], [1440, 900, false]].filter(([w]) => !process.env.WIDTH || w === +process.env.WIDTH)) {
  const size = `${width}x${height}${flat ? ' plain' : ''}`;
  console.log(size);
  const relay = await start({ port: 0, root, links: ['http://192.168.1.20:8899/', 'http://100.101.102.103:8899/'] });
  const at = `http://127.0.0.1:${relay.port}/`;
  const person = async (name, scripts, path) => {
    const context = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 2, locale: 'zh-CN' });
    for (const s of scripts) await context.addInitScript(s);
    await context.addInitScript((prefs) => localStorage.getItem('guandan.prefs') ?? localStorage.setItem('guandan.prefs', JSON.stringify(prefs)), { name, face: name.length, flat, tempo: 0.05, sound: 0, voice: 0, counter: true });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(`${name}: ${e.stack ?? e.message}`));
    await page.goto(path);
    await page.waitForSelector('.home, .front');
    await ready(page);
    return page;
  };
  const shoot = (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/talk-${name}-${width}x${height}.png` });
  const host = await person('阿庄', [hostScript(relay.port), keyboard], at);
  await press(host, '好友对战');
  await host.waitForSelector('.invitation');
  await host.locator('.gist').click();
  await press(host, '只看上一轮');
  await host.getByRole('radiogroup', { name: '记牌器' }).getByRole('radio', { name: '不允许', exact: true }).click();
  await press(host, '不洗牌，炸弹多');
  await host.waitForTimeout(600);
  await shoot(host, 'rules');
  await host.keyboard.press('Escape');
  const guest = await person('小丁丁', [keyboard], `${at}#join`);
  await press(guest, '进房间');
  await guest.waitForSelector('.gist');
  must((await guest.locator('.gist').textContent()).includes('只能回看上一轮'), 'the guest reads that only the last trick can be looked up');
  must((await guest.locator('.gist b').textContent()).includes('不洗牌') && !(await host.locator('.gist b').allTextContents()).join().includes('不洗牌'), 'the guest reads first what is not as usual');
  await guest.waitForTimeout(600);
  await shoot(guest, 'room');
  // at the seats one talks as at the table
  const clear = (page, q) => page.evaluate((q) => {
    const a = document.querySelector(q)?.getBoundingClientRect();
    if (!a) return [`no ${q}`];
    const out = a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight ? ['the edge'] : [];
    for (const x of document.querySelectorAll('.begin, .code, .room aside button, .room > header > *, .sitter b, .self-name')) {
      if (x.contains(document.querySelector(q)) || document.querySelector(q).contains(x)) continue;
      const r = x.getBoundingClientRect();
      if (r.width && Math.min(a.right, r.right) - Math.max(a.left, r.left) > 2 && Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top) > 2) out.push(x.className || x.textContent);
    }
    return out;
  }, q);
  await guest.locator('.talk-button').click();
  await guest.waitForTimeout(400);
  const lies = (await clear(guest, '.talk')).filter((x) => /edge|begin|code/.test(x));
  must(lies.length === 0, `at the seats the panel leaves the start and the code free ${lies}`);
  must((await guest.locator('.usual button').first().textContent()) === '来来来，坐下打一局', 'and offers first what one says while waiting');
  await shoot(guest, 'seats-panel');
  await guest.locator('.usual button').first().click();
  for (const p of [host, guest]) await p.waitForFunction(() => document.querySelector('.says')?.textContent.includes('坐下打一局'), null, { timeout: 5000 });
  // both at once, for it goes away by itself
  const seen = await Promise.all([clear(host, '.says'), clear(guest, '.says')]);
  for (const [i, who] of ['the host', 'the guest'].entries()) {
    const over = seen[i];
    must(over.length === 0, `${who} sees it over an egg, and it covers nothing ${over}`);
  }
  await host.waitForTimeout(500);
  await shoot(host, 'seats-said');
  await guest.waitForTimeout(1000);
  await guest.locator('.talk-button').click();
  await guest.locator('.write').click();
  await guest.keyboard.type('小美还在路上，再等她五分钟');
  await guest.keyboard.press('Enter');
  await host.waitForFunction(() => document.querySelector('.says')?.textContent.includes('五分钟'), null, { timeout: 5000 }).catch(() => must(false, 'what is typed comes to the seats'));
  const typed = await clear(host, '.says');
  must(typed.length === 0, `what is typed covers nothing either ${typed}`);
  await host.waitForTimeout(500);
  await shoot(host, 'seats-typed');
  await host.evaluate(() => document.querySelector('.begin').click());
  for (const p of [host, guest]) await p.waitForSelector('.hand .card');
  await host.waitForTimeout(2200);
  must((await guest.locator('.counter').count()) === 0 && (await guest.getByLabel('记牌器').count()) === 0, 'no counter of cards');

  const size0 = await guest.evaluate(() => document.querySelector('#stage').style.cssText);
  await guest.locator('.talk-button').click();
  await guest.waitForTimeout(400);
  await shoot(guest, 'panel');
  const groups = await guest.locator('.purposes button').count();
  must(groups === 5, 'the phrases are in five groups');
  for (let i = 0; i < groups; i++) {
    await guest.locator('.purposes button').nth(i).click();
    const out = await guest.evaluate(() => {
      const box = document.querySelector('.talk').getBoundingClientRect();
      return [...document.querySelectorAll('.talk .phrases button')].filter((b) => {
        const r = b.getBoundingClientRect();
        return b.scrollWidth > b.clientWidth + 1 || r.left < box.left || r.right > box.right + 1 || r.top < box.top || r.bottom > box.bottom + 1 || r.bottom > innerHeight;
      }).map((b) => b.textContent);
    });
    must(out.length === 0, `every phrase of group ${i + 1} is whole and in sight ${out}`);
    await shoot(guest, `group${i + 1}`);
  }
  await guest.locator('.write').click();
  must(await guest.evaluate(() => document.activeElement?.matches('.writer input')), 'the field is ready to type in at once');
  // the keyboard of a phone: half of the screen
  const keys = Math.round(height * (width > height ? 0.55 : 0.4));
  await guest.evaluate((n) => window.keys(n), keys);
  const chosen = () => guest.locator('.hand .card.chosen').count();
  const before = await chosen();
  await guest.keyboard.type('10 JQK <b>P</b> h ');
  must((await chosen()) === before, 'what is typed chooses no cards and plays nothing');
  const box = await guest.evaluate(() => {
    const r = document.querySelector('.writer form').getBoundingClientRect();
    return [r.left, r.top, r.right, r.bottom];
  });
  must(box[0] >= 0 && box[1] >= 0 && box[2] <= width && box[3] <= height - keys, `the field is above the keyboard: ${box.map(Math.round)}`);
  // some browsers make the page itself lower
  await guest.setViewportSize({ width, height: height - keys });
  await guest.waitForTimeout(200);
  must((await guest.evaluate(() => document.querySelector('#stage').style.cssText)) === size0, 'the table stays as it is');
  await shoot(guest, 'typing');
  await guest.setViewportSize({ width, height });
  await guest.locator('.writer input').fill('🥚'.repeat(70));
  must((await guest.evaluate(() => [...document.querySelector('.writer input').value].length)) === 60, 'not more than sixty characters');
  const long = '这一手你别急着出，我手里还有两个炸弹，等他们把大王打掉以后，你再把那副顺子和对子全都跑出去，<b>稳稳</b>的';
  await guest.locator('.writer input').fill(long);
  await guest.keyboard.press('Enter');
  await guest.evaluate(() => window.keys(0));
  const words = '.says.typed, .bubble.typed';
  for (const p of [host, guest]) await p.waitForSelector(words);
  must((await host.locator(words).textContent()) === long && (await host.locator(`${words.split(',').map((w) => `${w} b`)}`).count()) === 0, 'it is read by the others as it was typed, as plain text');
  await host.waitForTimeout(500);
  const out = await Promise.all([host, guest].map((p) => p.evaluate((q) => {
    const r = document.querySelector(q).getBoundingClientRect();
    return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight ? [r.left, r.top, r.right, r.bottom].map(Math.round).join() : '';
  }, words)));
  must(!out.join(''), `the bubbles lie within the screen ${out.filter(Boolean).join(' / ')}`);
  await Promise.all([shoot(host, 'heard'), shoot(guest, 'said')]);
  await host.waitForTimeout(3200);
  must((await host.locator(words).count()) === 1, 'it stays longer than a phrase');
  must((await guest.locator('.writer').count()) === 0, 'the field has gone');

  await host.locator('.talk-button').click();
  await press(host, '聊天记录');
  must((await host.locator('.lately-list li').last().textContent()).includes(long), 'it can be read again');
  await host.waitForTimeout(300);
  await shoot(host, 'lately');
  await host.locator('.silence button').click();
  must((await host.locator('.lately-list .none').count()) === 1, 'whoever is silenced is not read any more');
  await guest.locator('.talk-button').click();
  await guest.locator('.write').click();
  await guest.keyboard.type('听得见吗');
  await guest.keyboard.press('Enter');
  await guest.waitForFunction((q) => [...document.querySelectorAll(q)].some((x) => x.textContent === '听得见吗'), words);
  await host.waitForTimeout(300);
  must(!(await host.evaluate(() => document.body.innerText.includes('听得见吗'))), 'nor shown');
  await host.evaluate(() => document.querySelector('.silence .off').click());

  // phrases count as well: what is typed after many of them comes a little later, and is not lost
  // all in the page itself, so that a busy machine does not stretch them over more time than is counted
  // and what was said before is no longer counted
  await guest.waitForTimeout(15_500);
  await guest.evaluate(async () => {
    const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
    for (let i = 0; i < 5; i++) {
      document.querySelector('.talk-button').click();
      for (let n = 0; n < 50 && !document.querySelectorAll('.talk .phrases button')[i]; n++) await pause(10);
      document.querySelectorAll('.talk .phrases button')[i].click();
      await pause(950);
    }
  });
  await guest.locator('.talk-button').click();
  await guest.locator('.write').click();
  await guest.keyboard.type('这句不能丢');
  await guest.keyboard.press('Enter');
  must(await guest.waitForFunction(() => document.body.innerText.includes('稍后自动发送'), null, { timeout: 3000 }).then(() => true, () => false), 'who says too much is told that it comes later');
  // The host still has the conversation open. With cards on the table there is no second copy above it.
  const latest = host.locator('.lately-list li:last-child span').filter({ hasText: /^这句不能丢$/ });
  must(await latest.waitFor({ timeout: 20_000 }).then(() => true, () => false), 'and it does come');

  // the host ends it for all
  await press(host, '菜单');
  await press(host, '房间设置');
  await host.evaluate(() => [...document.querySelectorAll('[role=switch]')].find((x) => x.textContent === '打字聊天').click());
  // a rule is changed from the next round on, and the guests read it before
  await host.evaluate(() => [...document.querySelectorAll('[role=switch]')].find((x) => x.textContent.startsWith('进贡')).click());
  must(await guest.waitForFunction(() => document.querySelector('.comings')?.textContent.includes('下一副生效：不进贡'), null, { timeout: 5000 }).then(() => true, () => false), 'the guest reads which rule is another one from the next round on');
  await host.keyboard.press('Escape');
  await guest.locator('.talk-button').click();
  await guest.waitForSelector('.own-words p');
  must((await guest.locator('.write').count()) === 0, 'the host has switched typing off');
  await guest.waitForTimeout(200);
  await guest.mouse.click(3, height * 0.45);
  await guest.waitForTimeout(150);
  must((await guest.locator('.talk').count()) === 0, 'a tap beside the panel closes it');

  // some tricks later only the last one is there
  // the panel of the host still lies over the discs
  if (await host.locator('.talk').count()) await host.mouse.click(3, height * 0.45);
  await host.waitForSelector('.talk', { state: 'detached' });
  for (let i = 0; i < 900; i++) {
    const n = await guest.evaluate(() => {
      document.querySelector('[aria-label="回看出牌"]:not(:disabled)')?.click();
      return new Promise((ok) => setTimeout(() => {
        const title = document.querySelector('.past h2')?.textContent;
        // a trick that has only just begun shows one play
        const late = /第 ([5-9]|\d\d)/.test(title ?? '') && document.querySelectorAll('.past li').length > 1;
        if (!late) document.querySelector('.past .icon-button')?.click();
        ok(late);
      }, 30));
    });
    if (n) break;
    await Promise.all([act(host), act(guest)]);
    await guest.waitForTimeout(40);
  }
  // the robots may still play, and a new trick begin: what is read stays
  const title = () => guest.evaluate(() => document.querySelector('.past h2')?.textContent);
  const read = await title();
  await guest.waitForTimeout(600);
  must((await title()) === read, `the trick that is read stays: ${read}, ${await title()}`);
  const last = await guest.evaluate(() => document.querySelector('.past')?.innerText.replace(/\s+/g, ' '));
  must((await guest.locator('.past li').count()) > 1, `the last trick can be looked up: ${last}`);
  const back = guest.locator('.past footer button').first();
  // The next lead can remove the older trick during the sheet animation.
  // Check and use the button in the same event loop turn, before another room update.
  await back.evaluate((button) => { if (!button.disabled) button.click(); });
  // the page draws the change a moment after the click
  must(await guest.waitForFunction(() => document.querySelector('.past footer button')?.disabled, null, { timeout: 2000 }).then(() => true, () => false), 'and nothing before it');
  await shoot(guest, 'past');
  for (const p of [host, guest]) await p.context().close();
  await relay.close();
}
await b.close();
done('talk');
