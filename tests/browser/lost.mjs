// The system takes the graphics chip away, as iPhones do with a page in the background: the picture comes back, and
// nobody loses a card or a choice over it. node tests/browser/lost.mjs [address]
import { browser, done, errors, open, play, start } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const b = await browser();
const must = (ok, what) => {
  if (!ok) throw new Error(what);
  console.log(`  ok  ${what}`);
};
const press = (page, text) => page.evaluate((text) => [...document.querySelectorAll('button')].filter((x) => x.textContent.includes(text) || x.getAttribute('aria-label')?.includes(text)).sort((a, b) => (b.textContent === text || b.ariaLabel === text) - (a.textContent === text || a.ariaLabel === text))[0].click(), text);
const lose = (page) => page.evaluate(() => {
  const s = document.querySelector('canvas.world').stage;
  window.lost = s;
  s.renderer.getContext().getExtension('WEBGL_lose_context').loseContext();
});
/** Another stage than the one that was lost, which draws, and not all in one colour. */
const back = (page) => page.waitForFunction(() => {
  const s = document.querySelector('canvas.world')?.stage;
  if (!s || s === window.lost || document.querySelectorAll('canvas.world').length !== 1) return false;
  const g = s.renderer.getContext();
  if (g.isContextLost()) return false;
  s.renderer.render(s.scene, s.camera);
  const [w, h] = [g.drawingBufferWidth, g.drawingBufferHeight];
  const seen = new Set();
  const px = new Uint8Array(4);
  for (let i = 1; i < 12; i++) g.readPixels((w * i) / 12, (h * (1 + (i * 5) % 11)) / 13, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px), seen.add(px.join());
  return seen.size > 5 && g.getError() === 0;
}, null, { timeout: 20000, polling: 50 });
/** As if somebody had gone to another app. */
const hide = (page, hidden) => page.evaluate((hidden) => {
  for (const [k, v] of [['hidden', hidden], ['visibilityState', hidden ? 'hidden' : 'visible']]) Object.defineProperty(document, k, { configurable: true, get: () => v });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);
const hand = (page) => page.evaluate(() => [...document.querySelectorAll('.hand .card')].map((x) => `${x.dataset.id}${x.classList.contains('chosen') ? '!' : ''}`).sort().join());

{
  const page = await open(b, url, { prefs: { tempo: 1 } });
  await press(page, '人机对战');
  await start(page);
  await page.waitForFunction(() => [...document.querySelectorAll('.playing button')].some((x) => ['出牌', '要不起'].includes(x.textContent)), null, { timeout: 60000 });
  await page.evaluate(() => document.querySelector('.hand .card:not(.barred)').click());
  const was = await hand(page);
  must(was.includes('!'), 'a card is chosen');
  const t = Date.now();
  await lose(page);
  await page.waitForTimeout(450);
  must(await page.evaluate(() => !!document.querySelector('.unseen .card') || !!document.querySelector('.anew')), 'the page does not go blank meanwhile');
  await back(page);
  console.log(`      back after ${Date.now() - t} ms`);
  must((await hand(page)) === was, 'the same hand, and the same card chosen');
  // three times to another app and back within a minute
  for (let i = 0; i < 3; i++) {
    await hide(page, true);
    await page.waitForTimeout(200);
    await lose(page);
    await page.waitForTimeout(600);
    await hide(page, false);
    await back(page);
    await page.waitForTimeout(300);
  }
  must(await page.evaluate(() => !document.querySelector('#stage.plain')), 'as often as somebody looks at another app');
  must((await hand(page)) === was, 'and still the same hand');
  // while another place is on its way
  await page.evaluate(() => {
    const s = (window.lost = document.querySelector('canvas.world').stage);
    const pack = s.world.pack.bind(s.world);
    s.world.pack = (m) => (s.renderer.getContext().getExtension('WEBGL_lose_context').loseContext(), pack(m));
  });
  await press(page, '菜单');
  await press(page, '个人设置');
  await page.waitForSelector('.where');
  await page.evaluate(() => document.querySelector('.where button:not(.on)').click());
  await back(page);
  await page.waitForTimeout(1500);
  const [wanted, seen] = await page.evaluate(() => [JSON.parse(localStorage.getItem('guandan.prefs')).place, document.querySelector('canvas.world').stage.place]);
  must(wanted !== 'yard' && seen === wanted, `the place that was chosen is there: ${seen}`);
  await page.evaluate(() => document.querySelector('.shade .icon-button')?.click());
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  for (let i = errors.length; i--; ) if (/context|WebGL/i.test(errors[i])) errors.splice(i, 1);
  await play(page, { until: (did) => (did.play ?? 0) + (did.pass ?? 0) > 3 });
  must(true, 'the match goes on');
  await page.context().close();
}
{
  // before anything is to be seen, and somebody is in another app at that moment
  const context = await b.newContext({ viewport: { width: 844, height: 390 }, locale: 'zh-CN' });
  await context.addInitScript(() => {
    localStorage.setItem('guandan.prefs', '{"sound":0}');
    const own = WebGL2RenderingContext.prototype.fenceSync;
    WebGL2RenderingContext.prototype.fenceSync = function (...a) {
      if (!window.took) (window.took = true), this.getExtension('WEBGL_lose_context').loseContext();
      return own.apply(this, a);
    };
  });
  const page = await context.newPage();
  await page.goto(url);
  await back(page);
  must(await page.evaluate(() => window.took && !document.querySelector('#stage.plain')), 'lost while it was loading, and there all the same');
  await context.close();
}
{
  // A GPU can accept every upload and silently lose all smaller copies of a packed sRGB picture.
  const context = await b.newContext({ viewport: { width: 402, height: 714 }, isMobile: true, locale: 'zh-CN' });
  await context.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype;
    const send = gl.compressedTexSubImage2D;
    gl.compressedTexSubImage2D = function (...args) {
      if (args[1] > 0 && args[6] === 0x93d0) { // COMPRESSED_SRGB8_ALPHA8_ASTC_4x4_KHR
        window.missing = true;
        return;
      }
      return send.apply(this, args);
    };
  });
  const page = await context.newPage();
  await page.goto(url);
  await back(page);
  await press(page, '人机对战');
  await start(page);
  await page.waitForFunction(() => document.querySelector('canvas.world')?.stage?.hand.size === 27);
  const usable = await page.evaluate(() => {
    const map = document.querySelector('canvas.world').stage.deck.mesh.material.map;
    return map.image.width > 0 && (!window.missing || !map.isCompressedTexture);
  });
  must(usable, 'the deck keeps the original picture when the smaller copies cannot be read');
  await context.close();
}
for (let i = errors.length; i--; ) if (/context|WebGL/i.test(errors[i])) errors.splice(i, 1);
await b.close();
done('lost');
