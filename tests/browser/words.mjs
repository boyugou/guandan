// Whoever plays in English meets no Chinese, at neither table: not in the page, not in what the program draws on discs and
// pictures, not printed on a card. From the first page to the end of a match: node tests/browser/words.mjs [address]. SHOTS=<folder>.
process.env.LOCALE = 'en-US';
const { browser, done, errors, open, play, say, start } = await import('./player.mjs');

const url = process.argv[2] ?? 'http://localhost:5199/';
const b = await browser();
const must = (ok, what) => (console.log(`  ${ok ? 'ok ' : 'BAD'} ${what}`), ok || errors.push(what));

/** Keeps everything that is ever written, and the last picture of all cards beside the one it was made from. */
const listen = () => {
  const HAN = /\p{Script=Han}/u;
  const met = (window.met = { chinese: new Set(), page: 0, drawn: 0 });
  const read = (text, where) => (met[where]++, HAN.test(text ?? '') && met.chinese.add(`${where}: ${text.trim().slice(0, 60)}`));
  // index.html itself is one for all languages: its title until the program sets it, and the name on the loading screen
  const look = (n) => {
    if (n.nodeName === 'TITLE' || n.id === 'veil') return;
    if (n.nodeType === 3) return void (!n.parentElement?.closest('script, style, noscript, title, #veil') && n.data.trim() && read(n.data, 'page'));
    if (n.nodeType !== 1) return;
    for (const a of ['aria-label', 'title', 'alt', 'placeholder']) if (n.hasAttribute(a)) read(n.getAttribute(a), 'page');
    for (const c of n.childNodes) look(c);
  };
  new MutationObserver((all) => all.forEach((m) => (m.type === 'childList' ? m.addedNodes.forEach(look) : look(m.target)))).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-label', 'title', 'alt', 'placeholder'] });
  const g = CanvasRenderingContext2D.prototype;
  for (const f of ['fillText', 'strokeText']) {
    const own = g[f];
    g[f] = function (text, ...at) { return read(String(text), 'drawn'), own.call(this, text, ...at); };
  }
  const own = g.drawImage;
  g.drawImage = function (image, ...at) {
    // the other faces are laid over the Chinese ones
    if (/words-/.test(image.src ?? '') && !this.canvas.dataset.faces) {
      const was = document.createElement('canvas');
      [was.width, was.height] = [this.canvas.width, this.canvas.height];
      was.dataset.faces = 'was';
      own.call(was.getContext('2d'), this.canvas, 0, 0);
      this.canvas.dataset.faces = 'now';
      window.faces = { was: window.faces?.was ?? was, now: this.canvas };
    }
    return own.call(this, image, ...at);
  };
  // the picture is emptied once the graphics card has it: a copy stays here
  for (const side of ['width', 'height']) {
    const had = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, side);
    Object.defineProperty(HTMLCanvasElement.prototype, side, { ...had, set(n) {
      if (!n && window.faces?.now === this) {
        const copy = document.createElement('canvas');
        [copy.width, copy.height] = [this.width, this.height];
        own.call(copy.getContext('2d'), this, 0, 0);
        window.faces.now = copy;
      }
      had.set.call(this, n);
    } });
  }
};
/** The cards on the table with a word on them that is still the Chinese one. The jokers are 52 and 53, the back 54. */
const printed = (page) => page.evaluate(() => {
  const s = document.querySelector('canvas.world').stage;
  const shown = [...new Set([...s.deck.cards].map((c) => c.cell))].filter((cell) => cell >= 52 && cell !== 54);
  if (!window.faces) return { shown, left: shown };
  const { was, now } = window.faces, [w, h] = [now.width / 10, now.height / 8];
  const part = (c, cell) => c.getContext('2d').getImageData(Math.round((cell % 10) * w), Math.round(Math.floor(cell / 10) * h), Math.floor(w), Math.floor(h)).data;
  const left = shown.filter((cell) => {
    const [a, z] = [part(was, cell), part(now, cell)];
    let other = 0;
    for (let i = 0; i < a.length; i += 4) other += Math.abs(a[i] - z[i]) + Math.abs(a[i + 1] - z[i + 1]) + Math.abs(a[i + 2] - z[i + 2]) > 120;
    // the sign of a wild card is small
    return other < a.length / 4 / 500;
  });
  return { shown, left };
});

for (const flat of [false, true]) {
  const what = flat ? 'plain' : 'real';
  // four rounds and the match is over
  const page = await open(b, url, { init: listen, pace: 0.02, prefs: { flat, sound: 0 }, kept: { setup: { settings: { rules: { rounds: 4 } } } } });
  const shoot = (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/words-${what}-${name}.png` });
  const cards = async (when, least) => {
    if (flat) return;
    const { shown, left } = await printed(page);
    must(shown.length >= least && !left.length, `${what}, ${when}: of the cards ${shown} none has its Chinese word${left.length ? `, but ${left}` : ''}`);
  };
  // on a busy machine the stage takes its time
  if (!flat) await page.waitForFunction(() => document.querySelector('canvas.world')?.stage?.deck.cards.size >= 6, null, { timeout: 60000 });
  await page.waitForTimeout(2500);
  await shoot('first');
  await cards('first page', 6);
  await page.evaluate((text) => [...document.querySelectorAll('.unseen button, .home button')].find((x) => x.textContent.startsWith(text)).click(), say('人机对战'));
  await page.waitForSelector('.room .begin');
  await page.waitForTimeout(1000);
  await shoot('seats');
  await start(page);
  await page.waitForSelector('.hand .card');
  let rounds = 0;
  await play(page, { minutes: 15, until: async (did) => {
    if ((did.next ?? 0) > rounds) rounds = did.next;
    return false;
  } });
  await page.waitForTimeout(2500);
  await shoot('end');
  const over = !!(await page.$('.finale.match, .sheet.over'));
  await cards('end of the match', 0);
  const met = await page.evaluate(() => ({ ...window.met, chinese: [...window.met.chinese, .../\p{Script=Han}/u.test(document.title) ? [document.title] : []] }));
  must(over && rounds >= 1 && met.page > 300 && (flat || met.drawn > 10), `${what}: a match of ${rounds + 1} rounds was read, ${met.page} texts in the page and ${met.drawn} drawn`);
  must(!met.chinese.length, `${what}: none of them is Chinese${met.chinese.map((x) => `\n        ${x}`).join('')}`);
  await page.close();
}
await b.close();
done('no Chinese in English');
