// Plays the game the way a person does: it looks at the page and clicks on it. Shared by the browser tests.
import playwright from 'playwright-core';
import { slot } from '../../scripts/slots.mjs';
import { en } from '../../src/lang/en.ts';

/** What a button says in the language of the page: the tests know them by the Chinese. LOCALE=en-US runs them in English, PLAIN=1 at the plain table. */
export const locale = process.env.LOCALE ?? 'zh-CN';
export const say = (text) => (locale.startsWith('en') ? en[text] ?? Object.entries(en).find(([zh]) => zh.includes(text))[1] : text);

let place;
/** One of the few that may run on this machine at a time; a test that opens several has one place for all. */
export const browser = async (name = process.env.BROWSER ?? 'chromium', ...more) => (await (place ??= slot('browser', 18)), playwright[name].launch(name === 'chromium' ? { args: [...(process.platform === 'darwin' ? ['--use-angle=metal'] : []), '--enable-gpu', '--ignore-gpu-blocklist', ...more] } : {}));

/** What the page shows of the match, for telling real progress from mere clicks or heartbeats. */
export const visibleState = (page) => page.evaluate(() => {
  const text = (q) => document.querySelector(q)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const hand = document.querySelectorAll('.hand .card').length;
  const pile = [...document.querySelectorAll('.pile .laid')].map((x) => x.textContent?.replace(/\s+/g, ' ').trim() ?? '').join('|');
  const result = text('.result');
  const sig = [text('.nth'), hand, pile, result].join('::');
  return { sig, round: text('.nth'), hand, pile: document.querySelectorAll('.pile .laid').length, phase: result ? 'over' : text('.playing'), result };
});
/** The WebGL renderer that is really in use, or plain / no canvas. */
export const rendererOf = (page) => page.evaluate(() => {
  const canvas = document.querySelector('canvas.world');
  if (!canvas) return document.querySelector('#stage.plain') ? 'plain' : 'no canvas';
  const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
  if (!gl) return 'no webgl';
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
});

export const errors = [];
/** A page that keeps its errors. `pace` is how much of the usual pauses the robots take, `kept` what the device remembers. */
export async function open(where, url, { pace = 0.02, prefs = {}, kept = {}, ...options } = {}) {
  const context = await where.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, locale, ...options });
  await context.addInitScript((kept) => {
    for (const [key, value] of Object.entries(kept)) if (!localStorage.getItem(`guandan.${key}`)) localStorage.setItem(`guandan.${key}`, JSON.stringify(value));
  }, { ...kept, prefs: { tempo: pace, ...(process.env.PLAIN && { flat: true }), ...prefs } });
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

/** Presses with a real mouse what is seen at a point of the stage, which lies on its side on a phone held upright. */
const at = (page, x, y) => page.evaluate(([x, y]) => (document.querySelector('.turned') ? [innerWidth - y, x] : [x, y]), [x, y]).then(([x, y]) => page.mouse.click(x, y));

/**
 * What there is to do on the page right now, and does it with the mouse. Returns what it did; null where there is nothing
 * to do, or where it cannot be touched yet: cards still fly, a disc still grows, something lies over it.
 * With `next` false it leaves the end of a round alone, also when the round ends just before it looks.
 */
export async function act(page, { next: goOn = true } = {}) {
  const todo = await page.evaluate(([en, goOn]) => {
    const $ = (q) => document.querySelector(q);
    const stage = $('canvas.world')?.stage;
    const button = (text) => [...document.querySelectorAll('.playing button, .result button')].find((b) => b.textContent.trim().startsWith(en?.[text] ?? text) && !b.disabled);
    /** The middle of it on the page, if that is what a finger would touch there. */
    const seen = (el, x = 0.5, y = 0.5) => {
      const r = el.getBoundingClientRect();
      const p = [r.left + r.width * x, r.top + r.height * y];
      return el.contains(document.elementFromPoint(...p)) ? { p } : null;
    };
    const onStage = (q) => {
      if (!q) return null;
      const p = $('.turned') ? [innerWidth - q[1], q[0]] : q;
      return document.elementFromPoint(...p) === stage.canvas ? { q } : null;
    };
    /** The disc in the real place, the button in the plain picture. */
    const press = (id, el) => {
      if (!el.closest('.unseen')) return seen(el);
      const d = stage?.discs[id];
      return d?.shown && !d.wait && d.size > 0.6 ? onStage([d.seen.x, d.seen.y]) : null;
    };
    const does = (what, where) => where && { what, ...where };
    // `again`: also into another match
    if ($('.sheet.over, .finale.match')) {
      const more = goOn === 'again' && button('再来一场');
      return more ? does('again', seen(more)) : { what: 'match over' };
    }
    if (button('下一副')) return goOn ? { what: 'next' } : null;
    const reading = $('.readings .main');
    if (reading) return does('reading', seen(reading));
    if (button('要不起')) return does('pass', press('pass', button('要不起')));
    if ($('.giving')) {
      if (button('还贡') && $('.hand .card.chosen')) return does('give', press('play', button('还贡')));
      const card = $('.hand .card:not(.barred)');
      // on a busy machine the hand may have moved under the click: then another card is tapped, as a person would
      const wrong = $('.hand .card.chosen.barred');
      if (!card || (!wrong && $('.hand .card.chosen'))) return null;
      return does(wrong ? 'giving another' : 'giving', card.closest('.unseen') ? stage && !stage.dealing && !stage.busy && onStage(stage.cardOn(+card.dataset.id)) : seen(card, 0.2, 0.1));
    }
    const hint = button('提示');
    if (!hint) return null;
    if ($('.hand .card.chosen') && !button('出牌')?.classList.contains('weak')) return button('出牌') ? does('play', press('play', button('出牌'))) : null;
    return does('hint', press('hint', hint));
  }, [locale.startsWith('en') ? en : null, goOn]);
  if (!todo) return null;
  const { what, p, q } = todo;
  // The disc moves from Play to Next. Let the browser wait for a stable hit target before pressing.
  if (what === 'next') await page.locator('.result').getByRole('button', { name: say('下一副'), exact: true }).click();
  else if (p) await page.mouse.click(...p);
  else if (q) await at(page, ...q);
  if (what !== 'hint') return what;
  // the advice comes from another thread
  const got = await page.waitForFunction(() => (document.querySelector('.hand .card.chosen') ? 'cards' : document.querySelector('.note, .speaks p') ? 'pass' : ''), null, { timeout: 2500, polling: 10 }).then((x) => x.jsonValue(), () => null);
  // where it is to pass, one passes if one may; else the next hint says what could be played
  if (got === 'pass' && (await pass(page))) return 'pass';
  return what;
}
async function pass(page) {
  const word = say('不出');
  const where = await page.evaluate((word) => {
    const el = [...document.querySelectorAll('.playing button')].find((b) => b.textContent.trim() === word);
    if (!el) return null;
    if (!el.closest('.unseen')) {
      const r = el.getBoundingClientRect();
      return { p: [r.left + r.width / 2, r.top + r.height / 2] };
    }
    const d = document.querySelector('canvas.world')?.stage.discs.pass;
    return d?.shown && !d.wait && d.size > 0.6 ? { q: [d.seen.x, d.seen.y] } : null;
  }, word);
  if (where?.p) await page.mouse.click(...where.p);
  else if (where?.q) await at(page, ...where.q);
  return !!where;
}

/** Plays until the match is over, or `until` is true. Progress means the shown game moved, not a repeated click. */
export async function play(page, { until = () => false, minutes = 10 } = {}) {
  const end = Date.now() + minutes * 60e3;
  const did = {};
  let idle = Date.now();
  let last = '';
  const stall = Number(process.env.PLAY_STALL_MS ?? 60e3);
  while (Date.now() < end) {
    const what = await act(page);
    if (what) did[what] = (did[what] ?? 0) + 1;
    const state = await visibleState(page).catch(() => null);
    if (state && state.sig !== last) {
      last = state.sig;
      idle = Date.now();
    } else if (Date.now() - idle > stall) throw new Error(`nothing has happened for ${Math.round(stall / 1000)} s: ${JSON.stringify(did)}`);
    if (what === 'match over' || (await until(did))) return did;
    await page.waitForTimeout(what ? 15 : 30);
  }
  throw new Error(`not over after ${minutes} minutes: ${JSON.stringify(did)}`);
}
/** From the seats to the cards. */
export async function start(page) {
  await page.waitForSelector('.room .begin');
  await page.evaluate(() => document.querySelector('.room .begin').click());
}
export function done(name) {
  if (errors.length) {
    console.error(errors.slice(0, 5).join('\n'));
    throw new Error(`${name}: ${errors.length} errors in the page`);
  }
  console.log(`ok  ${name}`);
}
