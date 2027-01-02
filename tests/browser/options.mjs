// A short match without tribute, hardly mixed cards, four colours, and a question before a bomb is taken apart:
// node tests/browser/options.mjs [address]. SHOTS=<folder> for pictures.
// Limits can be tightened or a fault injected for checks of the test itself:
// OPTIONS_TIMEOUT_MS, OPTIONS_STALL_MS, OPTIONS_PROGRESS_MS, OPTIONS_FAULT=freeze|noresult
import { isDeepStrictEqual } from 'node:util';
import { act, browser, done, errors, open, rendererOf, start, visibleState } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const TOTAL = Number(process.env.OPTIONS_TIMEOUT_MS ?? 0);
const STALL = Number(process.env.OPTIONS_STALL_MS ?? 60_000);
const PROGRESS_EVERY = Number(process.env.OPTIONS_PROGRESS_MS ?? 30_000);
const FAULT = process.env.OPTIONS_FAULT ?? '';
const b = await browser();
const must = (ok, what) => (console.log(`  ${ok ? 'ok ' : 'BAD'} ${what}`), ok || errors.push(what));
/** Tries to lead a part of four to six cards alike. False where there is nothing like it, or it is not one's turn to lead. */
const breaks = (page) => page.evaluate(async () => {
  const button = (text) => [...document.querySelectorAll('.playing button')].find((b) => b.textContent.trim() === text);
  const cards = [...document.querySelectorAll('.hand .card')];
  const rank = (c) => Number(c.dataset.id) >> 3;
  const alike = (c) => cards.filter((x) => rank(x) === rank(c));
  // one of four, two of five, or three of six
  const one = cards.find((c) => rank(c) > 0 && rank(c) < 13 && alike(c).length >= 4 && alike(c).length <= 6);
  if (!one || !button('提示') || button('不出')) return false;
  document.querySelectorAll('.card.chosen').forEach((c) => c.click());
  const ids = alike(one).slice(3).map((c) => c.dataset.id);
  for (const id of ids) document.querySelector(`.hand [data-id="${id}"]`).click();
  await new Promise((done) => setTimeout(done, 100));
  button('出牌').click();
  return true;
});
const RULES = { people: 4, ace: 0, streak: false, report: 6, double: 3, giveLevel: false, tribute: false, aceDouble: false, rounds: 4, bunched: true };
try {
  for (const flat of [false, true]) {
    const mode = flat ? 'plain' : 'real';
    console.log(mode);
    const limit = TOTAL || (flat ? 180_000 : 600_000);
    const page = await open(b, url, { viewport: { width: 844, height: 390 }, prefs: { flat, four: true, rising: true, careful: true, lefty: true } });
    let failed = false;
    try {
      const press = (text) => page.evaluate((text) => [...document.querySelectorAll('button')].filter((x) => x.textContent.includes(text) || x.ariaLabel === text).sort((a, b) => (b.textContent === text || b.ariaLabel === text) - (a.textContent === text || a.ariaLabel === text))[0].click(), text);
      const shoot = (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/options-${name}${flat ? '-flat' : ''}.png` });
      // a set of rules is taken with one touch, and single ones are changed after it
      await press('设置');
      await press('房间设置');
      await press('短场');
      await press('不洗牌，炸弹多');
      await page.evaluate(() => [...document.querySelectorAll('[role=switch]')].find((x) => x.textContent === '进贡').click());
      const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('guandan.setup')).settings.rules);
      must(isDeepStrictEqual(kept, RULES), `the next table plays by what was chosen: ${JSON.stringify(kept)}`);
      await page.keyboard.press('Escape');
      await press('人机对战');
      await start(page);
      await page.waitForSelector('.hand .card');
      await page.waitForTimeout(3000);
      must((await page.textContent('.nth')) === '第 1/4 副', 'one sees which round it is');
      const hand = await page.evaluate(() => [...document.querySelectorAll('.hand .card')].sort((a, b) => (a.closest('.unseen') ? 0 : a.getBoundingClientRect().x - b.getBoundingClientRect().x)).map((x) => Number(x.dataset.id) >> 3));
      must(hand.indexOf(Math.max(...hand)) > hand.indexOf(Math.min(...hand.filter((r) => r > 0))), 'the lowest cards come first');
      await shoot('hand');
      const sides = await page.evaluate((flat) => {
        const x = (q) => { const r = document.querySelector(q)?.getBoundingClientRect(); return r && r.left + r.width / 2; };
        const d = document.querySelector('canvas.world')?.stage.discs;
        return flat ? [x('.playing .button.main') ?? 0, x('.sorting')] : [d.play.seen.x, d.sort.seen.x];
      }, flat);
      must(sides[0] < sides[1], `what one plays with is on the left ${sides}`);
      const started = Date.now();
      let lastSig = '';
      let lastProgress = started;
      let lastLog = started;
      let lastAction = '-';
      let reachedEnd = false;
      let failure = '';
      let asked = false;
      let renderer = await rendererOf(page).catch(() => 'unknown');
      const actions = {};
      const report = async (label) => {
        const state = await visibleState(page).catch(() => null);
        renderer = await rendererOf(page).catch(() => renderer);
        const elapsed = ((Date.now() - started) / 1000).toFixed(1);
        console.log(`  [${label}] mode=${mode} t=${elapsed}s round=${state?.round || '-'} hand=${state?.hand ?? '-'} plays=${state?.pile ?? '-'} last=${lastAction} actions=${JSON.stringify(actions)} renderer=${renderer} errors=${errors.length}`);
      };
      while (Date.now() < started + limit) {
        if (FAULT === 'freeze') {
          // only a repeated hint click and waiting: no game state changes
          await page.evaluate(() => {
            const button = [...document.querySelectorAll('.playing button')].find((b) => b.textContent.trim() === '提示');
            button?.click();
          }).catch(() => {});
          lastAction = 'hint(frozen)';
        } else {
          if (!flat && !asked && (await breaks(page))) {
            await page.waitForTimeout(300);
            await shoot('asked');
            asked = await page.evaluate(() => !!document.querySelector('.readings')?.textContent.includes('拆开炸弹'));
            must(asked, 'one is asked before a bomb is taken apart');
            await page.evaluate(() => [...document.querySelectorAll('.readings button')].at(-1).click());
            asked = true;
          }
          const what = await act(page);
          if (what) {
            lastAction = what;
            actions[what] = (actions[what] ?? 0) + 1;
            if (what === 'match over') {
              reachedEnd = true;
              break;
            }
          } else lastAction = 'wait';
        }
        const state = await visibleState(page).catch(() => null);
        if (state && state.sig !== lastSig) {
          lastSig = state.sig;
          lastProgress = Date.now();
        }
        if (Date.now() - lastProgress > STALL) {
          failure = `no progress for ${Math.round(STALL / 1000)} s`;
          console.log(`  BAD ${failure}`);
          await report('stalled');
          errors.push(`${mode}: ${failure}`);
          break;
        }
        if (Date.now() - lastLog >= PROGRESS_EVERY) {
          lastLog = Date.now();
          await report('progress');
        }
        await page.waitForTimeout(FAULT === 'freeze' ? 100 : 20);
      }
      if (!failure && !reachedEnd) {
        failure = `total timeout after ${Math.round(limit / 1000)} s`;
        console.log(`  BAD ${failure}`);
        await report('timeout');
        errors.push(`${mode}: ${failure}`);
      } else {
        await report(failure ? 'stopped' : 'finished');
      }
      if (failure) {
        failed = true;
        continue;
      }
      await page.waitForTimeout(1500);
      if (FAULT === 'noresult') await page.evaluate(() => document.querySelectorAll('.result').forEach((e) => e.remove())).catch(() => {});
      const box = await page.$('.result');
      if (!box) {
        must(false, 'the match has come to its end: the result is missing');
        failed = true;
        continue;
      }
      const text = await page.evaluate(() => document.querySelector('.result')?.textContent ?? '');
      must(/打完了|打满了|过 A|过了 A/.test(text), `the match has come to its end: ${text.slice(0, 50)}`);
      const book = () => page.evaluate(() => JSON.parse(localStorage.getItem('guandan.record')));
      const r = await book();
      must(r.matches[0] === 1 && r.rounds[0] >= 1 && r.places.reduce((a, b) => a + b) === r.rounds[0] && !r.people.length, `it is in one's own record: ${JSON.stringify(r)}`);
      if (!flat && !asked) console.log('  no bomb to take apart this time');
      await shoot('end');
      await press('菜单');
      await press('战绩');
      must((await page.textContent('.record .sums')).includes(`/${r.rounds[0]}`), 'and can be read there');
      await press('清除战绩');
      await press('确认清除');
      must((await book()).rounds[0] === 0 && (await page.textContent('.record')).includes('暂无战绩'), 'and is thrown away');
      const rendererEnd = await rendererOf(page).catch(() => 'unknown');
      const hasCanvas = await page.evaluate(() => !!document.querySelector('canvas.world')).catch(() => false);
      must(flat ? !hasCanvas : hasCanvas, flat ? 'the plain table is used, without the real stage' : 'the real table is used, with its stage');
      if (!flat) must(!['plain', 'no canvas', 'no webgl', 'unknown'].includes(rendererEnd), `the real stage actually rendered: ${rendererEnd}`);
      console.log(`  renderer ${rendererEnd}`);
    } finally {
      await page.close().catch(() => {});
    }
    if (failed) continue;
  }
} finally {
  await b.close().catch(() => {});
}
done('options');
