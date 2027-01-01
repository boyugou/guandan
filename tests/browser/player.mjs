// Plays the game the way a person does: it looks at the page and clicks on it. Shared by the browser tests.
import playwright from 'playwright-core';
import { en } from '../../src/lang/en.ts';

/** What a button says in the language of the page: the tests know them by the Chinese. LOCALE=en-US runs them in English. */
export const locale = process.env.LOCALE ?? 'zh-CN';
export const say = (text) => (locale.startsWith('en') ? en[text] ?? Object.entries(en).find(([zh]) => zh.includes(text))[1] : text);

export const browser = (name = process.env.BROWSER ?? 'chromium', ...more) => playwright[name].launch(name === 'chromium' ? { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', ...more] } : {});

export const errors = [];
/** A page that keeps its errors. `pace` is how much of the usual pauses the robots take. */
export async function open(where, url, { pace = 0.02, prefs = {}, ...options } = {}) {
  const context = await where.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, locale, ...options });
  await context.addInitScript((prefs) => {
    if (!localStorage.getItem('guandan.prefs')) localStorage.setItem('guandan.prefs', JSON.stringify(prefs));
  }, { tempo: pace, ...prefs });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.stack ?? e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(url);
  await page.waitForSelector('.home, .front', { timeout: 20000 });
  await ready(page);
  return page;
}

/** Nobody can touch anything before the loading screen has gone. */
export const ready = (page) => page.waitForFunction(() => !document.querySelector('#veil:not(.gone)'), null, { timeout: 40000 });

/** What there is to do on the page right now, and does it. Returns what it did. */
export async function act(page) {
  return page.evaluate(async (en) => {
    const $ = (q) => document.querySelector(q);
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const button = (text) => [...document.querySelectorAll('.playing button, .result button')].find((b) => b.textContent.trim() === (en?.[text] ?? text) && !b.disabled);
    const tap = (el) => {
      // in the picture with three dimensions the cards are on the page for the keyboard only
      if (el.closest('.unseen')) return el.click();
      const r = el.getBoundingClientRect();
      const at = { clientX: r.left + r.width * 0.2, clientY: r.top + 6, bubbles: true, pointerId: 1, button: 0 };
      el.dispatchEvent(new PointerEvent('pointerdown', at));
      el.dispatchEvent(new PointerEvent('pointerup', at));
    };
    if ($('.sheet.over, .finale.match')) return 'match over';
    const next = button('下一副');
    if (next) return next.click(), 'next';
    const reading = $('.readings .main');
    if (reading) return reading.click(), 'reading';
    if (button('要不起')) return button('要不起').click(), 'pass';
    const giving = $('.giving');
    if (giving) {
      const card = $('.hand .card:not(.barred)');
      if (!$('.hand .card.chosen')) {
        tap(card);
        await wait(60);
      }
      if (button('还贡')) return button('还贡').click(), 'give';
      return 'giving';
    }
    if (button('提示')) {
      button('提示').click();
      for (let i = 0; i < 200 && !$('.hand .card.chosen') && !$('.note'); i++) await wait(10);
      await wait(20);
      if (button('出牌') && !button('出牌').classList.contains('weak')) return button('出牌').click(), 'play';
      if (button('不出')) return button('不出').click(), 'pass';
      // the advice was to pass: the next hint says what could be played
      await wait(30);
      return 'hint';
    }
    return null;
  }, locale.startsWith('en') ? en : null);
}

/** Plays until the match is over, or `until` is true. */
export async function play(page, { until = () => false, minutes = 10 } = {}) {
  const end = Date.now() + minutes * 60e3;
  const did = {};
  let idle = Date.now();
  while (Date.now() < end) {
    const what = await act(page);
    if (what) {
      did[what] = (did[what] ?? 0) + 1;
      idle = Date.now();
    } else if (Date.now() - idle > 60e3) throw new Error('nothing has happened for a minute');
    if (what === 'match over' || (await until(did))) return did;
    await page.waitForTimeout(what ? 15 : 30);
  }
  throw new Error(`not over after ${minutes} minutes: ${JSON.stringify(did)}`);
}
export function done(name) {
  if (errors.length) {
    console.error(errors.slice(0, 5).join('\n'));
    throw new Error(`${name}: ${errors.length} errors in the page`);
  }
  console.log(`ok  ${name}`);
}
