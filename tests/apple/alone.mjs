// What a player has in the app without friends: the parts that come late and the other language, from the app's own files;
// practice; two matches that are kept over quitting; and clearing it all, also in the file of the app.
//   node tests/apple/app.mjs mac && node scripts/slots.mjs node tests/apple/alone.mjs      SHOTS=folder keeps pictures
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { act } from '../browser/player.mjs';
import { faults, file, fresh, launch, page, pause, quit, until } from './app.mjs';

const bad = [];
const say = (ok, what) => (console.log(`${ok ? '  ok  ' : '  BAD '}${what}`), ok || bad.push(what));
const read = () => page.evaluate(() => document.body.innerText);
const has = (q) => page.evaluate((q) => !!document.querySelector(q), q);
const press = (text, q = 'button') => until(() => page.evaluate(([q, text]) => {
  const b = [...document.querySelectorAll(q)].filter((x) => !x.disabled && (x.textContent.includes(text) || x.ariaLabel?.includes(text))).sort((a, b) => (b.textContent === text || b.ariaLabel === text) - (a.textContent === text || a.ariaLabel === text))[0];
  return b ? (b.click(), true) : false;
}, [q, text]), `presses ${text}`);
const shut = async () => {
  for (let i = 0; i < 3 && (await has('.sheet')); i++) {
    await press('关闭', '.sheet button');
    await pause(500);
  }
};
const shot = (name) => process.env.SHOTS && page.screenshot({ path: join(process.env.SHOTS, `app-alone-${name}.png`) });
const play = async (until) => {
  for (const end = Date.now() + 6 * 60e3; !(await until()); await pause(25)) {
    if (Date.now() > end) throw new Error('the play does not end');
    await act(page, { next: false });
  }
};
const some = (n) => () => --n < 0;
const begin = async () => {
  await page.evaluate(() => document.querySelector('.begin').click());
  await page.waitForSelector('.hand .card');
};
try {
  await launch();
  await fresh();
  const styles = await page.evaluate(() => [...document.styleSheets].flatMap((s) => (s.href ? [/([a-z]+)-[\w-]{8}\.css$/.exec(s.href)[1]] : [])));
  say(styles.length === 2 && styles[1] === 'more', `the late style stands after that of the page: ${styles}`);
  await press('设置');
  await page.waitForSelector('.sides-of');
  await pause(600);
  say(!(await has('.fetching')), 'the settings come from the files of the app');
  await shot('settings');
  await press('Language');
  await pause(400);
  await press('English');
  await until(async () => (await read()).includes('Language') && !(await read()).includes('语言'), 'English');
  say(JSON.parse(file()['guandan.prefs']).lang === 'en', 'so does English, and the app has written it down');
  await press('中文');
  await until(async () => (await read()).includes('语言'), 'Chinese');
  await shut();

  await press('人机对战');
  await page.waitForSelector('.room .begin');
  await pause(800);
  await begin();
  for (let n = 1; n <= 3; n++) {
    await play(() => has('.result'));
    await pause(1500);
    await press('复盘这一副');
    const began = Date.now();
    await pause(300);
    const there = await until(async () => !(await read()).includes('正在分析'), 'the review', 60_000).catch(() => false);
    say(there && !(await read()).includes('加载失败'), `the review of round ${n} is worked out after ${Date.now() - began} ms`);
    if (n === 1 || !there) await shot('review');
    await press('回到牌局');
    await pause(800);
    await press('下一副');
    await pause(1200);
  }
  await play(some(40));
  await quit();
  await launch();
  say((await read()).includes('继续牌局'), 'after quitting, the match alone is offered');

  // another one with a friend, who does nothing but sit there
  await press('好友对战');
  await page.waitForSelector('.invitation');
  const port = await until(async () => /\.\d+:(\d+)/.exec(await read())?.[1], 'the address');
  const friend = new WebSocket(`ws://127.0.0.1:${port}/ws`, { origin: `http://127.0.0.1:${port}` });
  await new Promise((ok, no) => friend.on('open', ok).on('error', no));
  friend.send(JSON.stringify({ do: 'hello', v: 1, key: 'f'.repeat(32), name: '小丁', face: 1 }));
  await until(async () => (await read()).includes('小丁'), 'the friend sits');
  await begin();
  await pause(1500);
  await quit();
  await launch();
  await press('继续牌局');
  await pause(900);
  const both = await page.evaluate(() => [...document.querySelectorAll('.sheet .rows button')].map((b) => b.textContent));
  say(both.length === 2 && both.some((b) => b.includes('小丁')) && both.some((b) => b.includes('人机对战')), `both matches are kept over quitting: ${both.join(' | ')}`);
  await shot('which');
  await shut();
  await press('练牌');
  await pause(700);
  say((await page.evaluate(() => document.querySelectorAll('.practice .rows button').length)) >= 3, 'so are the rounds for practice');
  await shot('practice');
  await shut();

  await press('设置');
  await page.waitForSelector('.privacy summary');
  await page.evaluate(() => (document.querySelector('.privacy summary').click(), (window.old = true)));
  await pause(300);
  await page.evaluate(() => document.querySelector('.erase-game .prepare').click());
  await pause(300);
  await page.evaluate(() => document.querySelector('.erase-game .main').click());
  await until(() => page.evaluate(() => !window.old).catch(() => false), 'the page loads anew');
  await quit();
  await launch();
  say(!/继续|Continue/.test(await read()) && !['table', 'other', 'rounds', 'record'].some((k) => file()[`guandan.${k}`]), 'cleared: nothing is offered after quitting, and nothing is in the file');
} catch (e) {
  say(false, e.stack);
  await shot('stuck');
}
const all = await faults().catch((e) => [e.message]);
say(!all.length, `no errors ${all.join('\n')}`);
await quit();
process.exit(bad.length ? 1 : 0);
