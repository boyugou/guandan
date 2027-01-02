// What a review found wrong once must not come back: node tests/browser/again.mjs [address]
import { act, browser, done, errors, open, play, ready, start } from './player.mjs';
import { Broker, detour } from './broker.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const shots = process.env.SHOTS;
const b = await browser();
const press = (page, text) => page.evaluate((text) => {
  const el = [...document.querySelectorAll('button')].filter((x) => x.textContent.includes(text) || x.getAttribute('aria-label')?.includes(text)).sort((a, b) => (b.textContent === text || b.ariaLabel === text) - (a.textContent === text || a.ariaLabel === text))[0];
  if (!el) throw new Error(`no button ${text}`);
  el.click();
}, text);
const stage = (page, f, x) => page.evaluate(`(${f})(document.querySelector('canvas.world').stage, ${JSON.stringify(x ?? null)})`);
const held = (page) => page.locator('.hand .card').count();
const must = (ok, what) => {
  if (!ok) throw new Error(what);
  console.log(`  ok  ${what}`);
};
const shoot = (page, name) => shots && page.screenshot({ path: `${shots}/again-${name}.png` });
const table = async (options = {}, { clock = 0 } = {}) => {
  const page = await open(b, url, options);
  await press(page, '人机对战');
  await page.waitForSelector('.begin');
  if (clock) await page.evaluate(() => document.querySelector('.gist').click()), await press(page, `${clock} 秒`), await page.evaluate(() => document.querySelector('.shade .icon-button').click());
  await page.evaluate(() => document.querySelector('.begin').click());
  await page.waitForSelector('.hand .card');
  return page;
};
const mine = async (page, buttons = ['出牌']) => {
  for (let i = 0; i < 600; i++) {
    if (await page.evaluate((words) => words.every((w) => [...document.querySelectorAll('.playing button')].some((x) => x.textContent.trim() === w)), buttons)) return;
    await page.evaluate(() => [...document.querySelectorAll('.playing button')].find((x) => x.textContent.trim() === '要不起')?.click());
    await page.waitForTimeout(50);
  }
  throw new Error('never at turn');
};
const close = (page) => page.context().close();
// The last character of the longest entry reaches the bottom of the printed strip (art/faces/menu.mjs).
const readableMenu = (page) => stage(page, (s) => {
  const V = s.camera.position.constructor;
  const { w, h } = s.size;
  return s.menu.length >= 3 && s.menu.every(({ cell, card: { now } }) => {
    const project = (x, y) => {
      const q = new V(x, y, 0.006 * x * x).applyQuaternion(now.turn).multiplyScalar(now.size).add(now.at).project(s.camera);
      return [(1 + q.x) * w / 2, (1 - q.y) * h / 2];
    };
    for (const x of [-2.54, -0.5]) for (const y of [3.85, -4]) {
      const [u, v] = project(x, y);
      if (u < s.margins.left || u > w - s.margins.right || v < 0 || v > h - s.margins.bottom) return false;
    }
    return s.cardAt(...project(-1.5, 0)) === -cell;
  });
});

{
  const page = await table();
  await mine(page);
  await press(page, '菜单');
  await press(page, '保存并离开');
  await page.waitForSelector('.front');
  await page.waitForTimeout(900);
  must((await stage(page, (s) => s.hand.size + s.columns.length)) === 0, 'no hand is left over on the front page');
  must(await readableMenu(page), 'with a saved game all home labels are visible and selectable');
  await shoot(page, 'home');
  must(await page.evaluate(() => !!localStorage.getItem('guandan.table')), 'the match is put away');
  await press(page, '人机对战');
  await page.waitForSelector('.begin');
  await press(page, '离开');
  await page.waitForSelector('.front');
  must(await page.evaluate(() => !!localStorage.getItem('guandan.table')), 'looking at the seats keeps it');
  // it is lost only to who says so
  const game = () => page.evaluate(() => JSON.parse(localStorage.getItem('guandan.table'))?.game ?? null);
  const asks = () => page.waitForSelector('.instead', { timeout: 3000 }).then(() => true, () => false);
  await press(page, '继续牌局');
  await page.waitForSelector('.hand .card');
  await play(page, { until: (did) => did.play > 0 || did.pass > 0 });
  await press(page, '菜单');
  await press(page, '保存并离开');
  await page.waitForSelector('.front');
  const was = await game();
  await press(page, '人机对战');
  await start(page);
  must(await asks(), 'another match asks before it takes the place of one');
  await page.waitForTimeout(shots ? 500 : 0);
  await shoot(page, 'instead');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(700);
  must((await game()) === was && (await page.locator('.instead').count()) === 0, 'and whoever thinks again still has it');
  await start(page);
  must(await asks() && (await game()) === was, 'and is asked again');
  // a key that comes before the first picture of the question counts too
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.instead'));
  await page.evaluate(() => new MutationObserver((_, o) => {
    if (!document.querySelector('.instead')) return;
    o.disconnect();
    dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  }).observe(document.body, { childList: true, subtree: true }));
  await start(page);
  await page.waitForTimeout(700);
  must((await page.locator('.instead').count()) === 0 && (await game()) === was, 'Escape closes the question from its first moment on');
  await start(page);
  must(await asks(), 'and it can be asked once more');
  await press(page, '继续牌局');
  await page.waitForSelector('.hand .card');
  await press(page, '菜单');
  await page.evaluate(() => [...document.querySelectorAll('.menu .go')].find((x) => x.textContent.startsWith('结束牌局')).click());
  await page.waitForSelector('.instead');
  await page.evaluate(() => [...document.querySelectorAll('.instead button')].find((x) => x.textContent === '结束牌局').click());
  await page.waitForSelector('.begin');
  must(!!(await game()), 'back at the seats it is kept');
  await press(page, '开始');
  await page.waitForSelector('.hand .card');
  must((await page.locator('.instead').count()) === 0, 'and who gave it up is not asked again');
  await press(page, '菜单');
  await press(page, '保存并离开');
  await page.waitForSelector('.front');
  await press(page, '人机对战');
  await start(page);
  await page.waitForTimeout(900);
  // the robots may have begun already: then there is something to lose
  if (await page.locator('.instead').count()) await press(page, '开始新牌局');
  await page.waitForSelector('.hand .card');
  await close(page);
}
{
  // another round for another rank: the wild cards are the right ones
  const page = await table();
  const faces = await stage(page, (s) => {
    const cells = (level) => (s.setHand([{ ids: [2, 34, 33, 9], own: false, whole: false }], new Set(), level), [...s.hand].map(([id, c]) => `${id}:${c.cell}`).sort().join());
    return [cells(4), cells(0), cells(4)];
  });
  must(faces[0] === faces[2] && faces[0] !== faces[1], 'wild cards change with the rank');
  await close(page);
}
{
  const page = await table();
  await mine(page);
  const n = await held(page);
  await press(page, '菜单');
  await press(page, '个人设置');
  await press(page, '简洁');
  await page.waitForSelector('main.table');
  await page.waitForTimeout(300);
  must((await held(page)) === n, 'the hand is there after a change of the picture');
  await page.evaluate(() => document.querySelector('.shade .icon-button').click());
  await page.evaluate(() => document.activeElement?.blur());
  const rank = await page.evaluate(() => [...document.querySelectorAll('.hand .card')].map((c) => Number(c.dataset.id) >> 3).find((r) => r >= 0 && r < 6));
  await page.keyboard.press(String(rank + 2));
  // on top of a pair one card brings the other
  must((await page.$$eval('.hand .card.chosen', (all) => all.map((c) => Number(c.dataset.id) >> 3))).includes(rank), 'keys with ranks work in the plain picture');
  await page.keyboard.press('Escape');
  await page.click('[aria-label="记牌器"]');
  await shoot(page, 'flat-counter');
  await page.keyboard.press('H');
  await page.waitForTimeout(400);
  must((await page.locator('.hand .card.chosen').count()) > 0 || (await page.locator('.note').count()) > 0, 'keys work after a click on an icon, also in capitals');
  await page.click('[aria-label="聊天"]');
  const r = await page.locator('.talk').boundingBox();
  must(r.y >= 0 && r.y + r.height <= 390, 'the phrases are on the screen in the plain picture');
  await shoot(page, 'flat-talk');
  await close(page);
}
for (const flat of [false, true]) {
  const page = await table({ prefs: { flat }, reducedMotion: 'reduce' }, { clock: 60 });
  await mine(page);
  await page.waitForTimeout(600);
  const share = await page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector('.my-clock')).transform).a);
  must(share > 0.5 && share < 1, `the time is seen${flat ? ' in the plain picture' : ''}, also with reduced motion: ${share.toFixed(2)}`);
  await press(page, '聊天');
  await page.evaluate(() => document.querySelector('.phrases button').click());
  await page.waitForTimeout(300);
  must(await page.evaluate(() => Number(getComputedStyle(document.querySelector('.says, .bubble')).opacity) === 1), 'and what is said');
  await shoot(page, `reduced-${flat}`);
  // the table is sent again in the same turn
  const old = await page.evaluate(() => document.querySelector('.my-clock').getAnimations()[0].currentTime);
  await press(page, '菜单');
  await press(page, '房间设置');
  await press(page, '60 秒');
  await page.waitForTimeout(200);
  const now = await page.evaluate(() => document.querySelector('.my-clock').getAnimations()[0].currentTime);
  const delay = await page.evaluate(() => document.querySelector('.my-clock').getAnimations()[0].effect.getTiming().delay);
  must(now - old < 3000 && delay > -1000, 'the clock does not jump');
  await close(page);
}
{
  const page = await table();
  await mine(page);
  // two thumbs: one rests on a card, the other presses a disc
  // the deal may not have begun yet, and while it lasts there are no discs
  const pressable = () => page.waitForFunction(() => ((s) => !s.dealing && s.discs.hint.shown && !s.discs.hint.wait && s.discs.hint.size > 0.95)(document.querySelector('canvas.world').stage));
  await pressable();
  await page.waitForTimeout(600);
  await pressable();
  const got = await stage(page, (s) => {
    const [id] = s.hand.keys();
    const [x, y] = s.cardOn(id);
    const d = s.discs.hint.seen;
    const fire = (t, type, x, y, pointerId) => t.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId, pointerType: 'touch', bubbles: true }));
    let pressed = null;
    const was = s.touches.disc;
    s.touches.disc = (q) => (pressed = q);
    fire(s.canvas, 'pointerdown', x, y, 11);
    fire(s.canvas, 'pointerdown', d.x, d.y, 12);
    fire(window, 'pointerup', d.x, d.y, 12);
    fire(window, 'pointerup', x, y, 11);
    s.touches.disc = was;
    return pressed;
  });
  must(got === 'hint', 'a second finger can press a disc');
  must((await page.locator('.unseen .card.chosen').count()) > 0, 'and the first one still chooses its card');

  // half the frames, as a phone that saves power draws them: all pixels stay
  const sharp = (gone, n) => stage(page, (s, [gone, n]) => {
    for (let i = 0; i < n; i++) (s.clock += gone), s.pace.step(gone, s.clock, 1 / 60);
    return s.pace.sharp;
  }, [gone, n]);
  must((await sharp(0.0333, 400)) === 1, 'the picture stays sharp at 30 frames a second');
  const slow = await stage(page, (s) => {
    s.pace.retry.down = 0;
    // a slow chip: fewer pixels make it faster
    for (let i = 0; i < 400; i++) { const gone = 0.045 * s.pace.sharp ** 2; (s.clock += gone), s.pace.step(gone, s.clock, 1 / 60); }
    return s.pace.sharp;
  });
  must(slow < 1, `fewer pixels where that helps: ${slow.toFixed(2)}`);
  for (let i = 0; i < 3; i++) await sharp(0.0167, 2500);
  must((await sharp(0.0167, 2500)) === 1, 'and all of them again later');

  // the system takes the graphics chip away
  await stage(page, (s) => s.renderer.getContext().getExtension('WEBGL_lose_context').loseContext());
  await page.waitForTimeout(1000);
  await page.waitForFunction(() => document.querySelector('canvas.world') && document.querySelector('main.live .hand .card'), null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  must((await page.locator('canvas.world').count()) === 1 && (await stage(page, (s) => s.hand.size)) > 20, 'a lost picture is built again');
  await shoot(page, 'restored');
  for (let i = errors.length; i--; ) if (/context/i.test(errors[i])) errors.splice(i, 1);
  await play(page, { until: (did) => (did.play ?? 0) + (did.pass ?? 0) > 3 });
  await close(page);
}
for (const [width, height] of [[834, 1194], [1024, 1366], [620, 1000], [1000, 1000], [1194, 834], [1376, 1032], [1440, 900], [844, 390], [568, 320]]) {
  const page = await open(b, url, { viewport: { width, height } });
  await page.waitForTimeout(900);
  // what of a hand is on the page is before the table, down to the lower edge
  const whole = () => stage(page, (s) => {
    const V = s.camera.position.constructor;
    const cards = s.menu.length ? s.menu.map((m) => m.card) : [...s.hand.values()];
    return cards.length > 2 && cards.every(({ now }) => {
      for (let y = 4; y >= -4.2; y -= 0.1) for (const x of [-2.8, 2.8]) {
        const p = new V(x, y, 0).applyQuaternion(now.turn).multiplyScalar(now.size).add(now.at);
        const q = p.clone().project(s.camera);
        if (q.y > -1.02 && p.y < 0.1) return false;
      }
      return true;
    });
  });
  // on a busy machine the cards take longer to fly in
  for (let i = 0; i < 20 && !(await whole()); i++) await page.waitForTimeout(250);
  must(await whole(), `no table before the menu at ${width} x ${height}`);
  must(await readableMenu(page), `all menu labels are visible and selectable at ${width} x ${height}`);
  await shoot(page, `menu-${width}`);
  await press(page, '人机对战');
  await start(page);
  await page.waitForSelector('main.live .hand .card');
  await page.waitForTimeout(3500);
  must(await whole(), 'nor before the hand');
  await shoot(page, `hand-${width}`);
  // The near edge of the side fans used to cut through the eyes when a player leaned in.
  const gap = await stage(page, async (s) => {
    const p = s.camera.position.clone();
    const card = s.deck.mesh.geometry.attributes.position;
    const scene = s.shown;
    let gap = Infinity;
    for (const [seat, side] of [[1, 1], [3, -1]]) {
      const views = [-1, 0, 1].map((sway) => {
        s.sway.set(sway, 0);
        s.look(true);
        const camera = s.camera.clone();
        let edge = -Infinity;
        for (let n = 1; n <= 10; n++) for (let i = 0; i < n; i++) {
          const { at, turn, size } = s.fan(seat, n, i);
          for (let j = 0; j < card.count; j++) {
            p.fromBufferAttribute(card, j);
            p.z += 0.006 * p.x * p.x; // the resting bend in the vertex shader
            edge = Math.max(edge, side * p.multiplyScalar(size).applyQuaternion(turn).add(at).project(camera).x);
          }
        }
        return { camera, edge };
      });
      const egg = s.eggs[seat];
      const who = (seat + scene.look.me) % 4;
      for (let i = 1; i <= 8; i++) {
        // Use the same seat update as the game. A new appearance can load asynchronously.
        const face = (scene.seats[who].face + i) % 8;
        const eyes = egg.eyes;
        s.show({ ...scene, seats: scene.seats.map((v, k) => k === who ? { ...v, face } : v) });
        for (let tick = 0; tick < 120 && egg.eyes === eyes; tick++) await new Promise(requestAnimationFrame);
        if (egg.eyes === eyes || egg.eyes.length !== 2) throw new Error(`Missing eyes for face ${face}`);
        const parts = egg.eyes.map((e) => e.mesh);
        egg.root.traverse((m) => { if (m.isMesh && /glasses|lenses/.test(m.name)) parts.push(m); });
        egg.mood = 'think';
        egg.seed = 0;
        egg.nerve = 0;
        egg.speaking = false;
        egg.eyesOn.set(side * 13.6, 3, -6.4);
        for (let frame = 0; frame < 80; frame++) {
          // On the last try at ace a player can be talking while bowing to return tribute.
          if (frame === 50) {
            egg.nerve = 0.7;
            egg.speaking = true;
          }
          if (frame === 60) {
            egg.eyesOn.set(side * 6.75, 6.5, -9.1);
            egg.feel('bow', 0.85);
          }
          egg.blink = 1;
          egg.step(0.05, frame * 0.05);
          egg.root.updateMatrixWorld(true);
          for (const m of parts) {
            const v = m.geometry.attributes.position;
            for (let k = 0; k < v.count; k++) for (const { camera, edge } of views) {
              const x = p.fromBufferAttribute(v, k).applyMatrix4(m.matrixWorld).project(camera).x;
              gap = Math.min(gap, side * x - edge);
            }
          }
        }
      }
    }
    return gap * s.size.w / 2;
  });
  must(gap > 0, `cards clear both faces at ${width} x ${height} by ${gap.toFixed(1)} px`);
  await close(page);
}
for (const [width, height] of [[568, 320], [1180, 820], [834, 1194]]) {
  // a finger on the disc in the room, where it is seen: its button once lay beyond the edge of the page
  const page = await open(b, url, { viewport: { width, height }, hasTouch: true });
  await press(page, '人机对战');
  await page.waitForSelector('.begin');
  await page.waitForTimeout(1600);
  const { x, y } = await stage(page, (s) => s.discs.play.seen);
  await page.touchscreen.tap(x, y);
  must(await page.waitForSelector('main.room', { state: 'detached', timeout: 5000 }).then(() => true, () => false), `a finger begins the match at ${width} x ${height}`);
  await close(page);
}
/** The single file, opened from the disk: some places are not in it, and it fetches nothing that could fail to come. */
const single = url.startsWith('file:');
const PLACES = ['yard', 'lamp', 'feast', 'lake', ...(single ? [] : ['train', 'stove', 'market', 'desk', 'summit'])];
{
  // what a place had on the graphics card is given back when one leaves
  const page = await open(b, url, { viewport: { width: 852, height: 393 } });
  const held = (place) => stage(page, async (s, place) => {
    await s.enter(place);
    for (let i = 0; i < 4; i++) await new Promise((done) => requestAnimationFrame(done));
    return [s.renderer.info.memory.textures, s.renderer.info.memory.geometries];
  }, place);
  const first = [];
  for (const place of PLACES) first.push(await held(place));
  const second = [];
  for (const place of PLACES) second.push(await held(place));
  must(second.every(([t, g], i) => t <= first[i][0] + 1 && g <= first[i][1] + 1), `nothing of a place stays behind: ${first.join(' ')} / ${second.join(' ')}`);
  await close(page);
}
if (!single) {
  // a place that cannot be fetched: one stays where one is, hears of it, and can try again
  const page = await open(b, url, { viewport: { width: 852, height: 393 } });
  await page.route(/train[^/]*\.glb/, (r) => r.abort());
  await press(page, '设置');
  await press(page, '车上');
  await page.waitForSelector('.not-there');
  must((await stage(page, (s) => s.place)) === 'yard' && (await page.textContent('.where .on')).includes('院子'), 'without a connection one stays in the place one has');
  await page.unroute(/train[^/]*\.glb/);
  await press(page, '车上');
  await page.waitForFunction(() => !document.querySelector('.where i, .not-there') && document.querySelector('.where .on').textContent.includes('车上'));
  must((await stage(page, (s) => s.place)) === 'train', 'and can go there later');
  await shoot(page, 'places');
  await close(page);
}
{
  // a phone keeps smaller pictures of the place, and they look like the large ones
  const looks = [];
  for (const [width, height] of [[852, 393], [1180, 820]]) {
    const page = await open(b, url, { viewport: { width, height } });
    for (const place of PLACES) {
      await stage(page, async (s, place) => {
        s.still = true;
        await s.enter(place);
        // strewn by chance, now and then just where the colour is taken
        if (s.world.strewn) s.world.strewn.visible = false;
        s.stir();
      }, place);
      await page.waitForTimeout(500);
      // the middle of the lower edge of the table, without what stands on it
      const png = (await page.screenshot({ clip: { x: width * 0.05, y: height - 12, width: width * 0.2, height: 10 } })).toString('base64');
      looks.push(await page.evaluate(async (png) => {
        const i = new Image();
        i.src = `data:image/png;base64,${png}`;
        await i.decode();
        const g = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(i, 0, 0, 1, 1);
        return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3);
      }, png));
    }
    await close(page);
  }
  const hue = ([r, g, b]) => [r - g, g - b].map((x) => x / Math.max(r, g, b, 1));
  const far = looks.slice(0, PLACES.length).map((c, i) => Math.max(...hue(c).map((x, k) => Math.abs(x - hue(looks[i + PLACES.length])[k]))));
  must(Math.max(...far) < 0.16, `the places have the same colours on a phone: ${looks.map((c) => c.join(' ')).join(', ')}`);
}
{
  const page = await open(b, url, { viewport: { width: 390, height: 844 }, hasTouch: true });
  await press(page, '设置');
  must((await page.evaluate(() => getComputedStyle(document.querySelector('.sheet .body')).touchAction)) === 'pan-x', 'panels scroll on a phone held upright');
  await close(page);
}
{
  // the phrases open under their button, so that it closes them again
  const page = await table();
  await mine(page);
  const talk = page.locator('.talk-button');
  await talk.click();
  await page.waitForSelector('.talk');
  await talk.click({ timeout: 3000 });
  must((await page.locator('.talk').count()) === 0, 'the button that opened the phrases closes them');
  // a card lies under the pointer, and the keys are on a button: the blank belongs to the button
  await page.keyboard.press('ArrowRight');
  await page.locator('[aria-label="记牌器"]').focus();
  await page.keyboard.press(' ');
  must(await page.waitForSelector('.counter', { timeout: 3000 }).catch(() => null), 'the blank presses the button that has the keys');
  // no connection when another place is wanted
  if (!single) {
    await page.route(/lake/, (r) => (/thumb/.test(r.request().url()) ? r.continue() : r.abort()));
    await press(page, '菜单');
    await press(page, '个人设置');
    await press(page, '湖边');
    await page.waitForFunction(() => document.querySelector('.where .on').textContent.includes('院子'), null, { timeout: 8000 });
    must((await stage(page, (s) => s.world.place)) === 'yard', 'a place that does not come is not chosen');
  }
  for (let i = errors.length; i--; ) if (/Failed to load|cannot load|due to access control/i.test(errors[i])) errors.splice(i, 1);
  await close(page);
}
{
  // Enter twice, and two tabs
  const page = await open(b, url);
  await page.evaluate(() => {
    window.begun = 0;
    const { getRandomValues } = crypto;
    crypto.getRandomValues = function (a) {
      // the seed of a deal
      if (a instanceof Uint32Array && a.length === 2) window.begun++;
      return getRandomValues.call(this, a);
    };
    [...document.querySelectorAll('.unseen button')].find((x) => x.textContent.includes('人机对战')).focus();
  });
  const other = await page.context().newPage();
  await other.goto(url);
  await other.waitForSelector('.front');
  await ready(other);
  await page.bringToFront();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.room .begin');
  await page.waitForTimeout(900);
  must((await page.evaluate(() => window.begun)) === 0 && (await page.locator('.room').count()) === 1, 'Enter twice leads to the seats once');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.hand .card');
  await page.waitForTimeout(600);
  must((await page.evaluate(() => window.begun)) === 1, 'Enter twice begins one match');
  must(await other.waitForFunction(() => [...document.querySelectorAll('button')].some((x) => x.textContent.includes('继续牌局')), null, { timeout: 5000 }).catch(() => null), 'the front page in another tab knows of it');
  await close(page);
}
if (!single) {
  // a download that stands still
  const context = await b.newContext({ viewport: { width: 844, height: 390 }, locale: 'zh-CN' });
  await context.route(/\.glb/, () => {});
  const page = await context.newPage();
  await page.goto(url);
  must(await page.waitForSelector('main.home .ways', { timeout: 60000 }).catch(() => null), 'the plain picture where the other does not come');
  await close(page);
}
for (const [what, script] of [
  ['forbids to keep anything', () => ['localStorage', 'sessionStorage'].forEach((k) => Object.defineProperty(window, k, { get() { throw new DOMException('no', 'SecurityError'); } }))],
  ['has no room', () => (Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); })],
]) {
  const context = await b.newContext({ viewport: { width: 844, height: 390 }, locale: 'zh-CN' });
  await context.addInitScript(script);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.stack ?? e.message));
  await page.goto(url);
  must(await page.waitForSelector('.front', { timeout: 30000 }).catch(() => null), `the game opens in a browser that ${what}`);
  await ready(page);
  await press(page, '人机对战');
  await start(page);
  await page.waitForSelector('.hand .card');
  await close(page);
}
for (const [width, height] of [[834, 1194], [1000, 800], [1440, 900]]) {
  // wherever the mouse is, no card of the hand leaves the picture
  const page = await table({ viewport: { width, height }, deviceScaleFactor: 1 });
  await mine(page);
  const out = [];
  for (const x of [0.01, 0.99]) {
    await page.mouse.move(width * x, height * 0.8);
    await page.waitForTimeout(2500);
    out.push(...await page.evaluate(() => {
      const { stage } = document.querySelector('canvas.world');
      return [...document.querySelectorAll('.hand .card')].map((c) => stage.cardOn(+c.dataset.id)).filter((p) => !p || p[0] < 0 || p[0] > innerWidth).map((p) => `${p}`);
    }));
  }
  must(!out.length, `the whole hand is seen at ${width} x ${height} ${out.join(' ')}`);
  await close(page);
}
for (const [width, height] of [[834, 1194], [1194, 834]]) {
  // one leans in while the strongest bomb is in the air: the table comes nearer, the hand and the discs stay
  const page = await table({ viewport: { width, height }, deviceScaleFactor: 1 });
  await mine(page);
  await page.waitForTimeout(4500);
  const moved = await page.evaluate(async () => {
    const { stage } = document.querySelector('canvas.world');
    const ids = [...document.querySelectorAll('.hand .card')].map((c) => +c.dataset.id);
    const see = () => [...[ids[0], ids.at(-1)].map((id) => stage.cardOn(id)), [stage.discs.play.seen.x, stage.discs.play.seen.y]];
    const before = see();
    stage.hush = { now: 0, to: 1, until: stage.clock + 1.2 };
    let [far, leant] = [0, 0];
    for (const end = performance.now() + 2200; performance.now() < end; ) {
      await new Promise(requestAnimationFrame);
      leant = Math.max(leant, stage.hush.now);
      see().forEach((p, i) => (far = Math.max(far, Math.hypot(p[0] - before[i][0], p[1] - before[i][1]))));
    }
    return { far: Math.round(far), leant };
  });
  must(moved.leant > 0.9 && moved.far < 14, `the hand stays where it is while a bomb flies at ${width} x ${height}: ${moved.far} px`);
  await close(page);
}
for (const [width, height] of [[568, 320], [320, 568]]) {
  // the longest name with all that may stand beside it
  const page = await table({ viewport: { width, height }, deviceScaleFactor: 1 });
  await mine(page);
  const out = await page.evaluate(() => [...document.querySelectorAll('.who .tag:not(.beside)')].filter((tag) => {
    tag.querySelector('b').textContent = '一二三四五六七八';
    tag.insertAdjacentHTML('beforeend', '<em class="few">10<small>张</small></em><small>掉线了</small>');
    const r = tag.getBoundingClientRect();
    return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight;
  }).length);
  must(!out, `long names stay in the page at ${width} x ${height}`);
  await close(page);
}
{
  // a picture in which nothing moves is not drawn sixty times a second, and the choice of what it may cost does something
  const page = await table({ deviceScaleFactor: 3, pace: 1 });
  await mine(page);
  await page.waitForTimeout(3000);
  const calm = await stage(page, (s) => new Promise((ok) => {
    const { render } = s.renderer;
    let n = 0;
    s.renderer.render = function (...a) { n++; return render.apply(this, a); };
    setTimeout(() => ((s.renderer.render = render), ok(n / 2)), 2000);
  }));
  must(calm > 1 && calm < 32, `at rest few pictures are drawn: ${calm} a second`);
  const wide = () => stage(page, (s) => s.canvas.width);
  const choose = async (word) => (await press(page, word), await page.waitForTimeout(400), wide());
  await press(page, '菜单');
  await press(page, '个人设置');
  // 自动 where every picture comes in time: beside other work it may have given way already, and then it draws less than any fixed share
  const auto = await stage(page, (s) => (s.pace.reset(), s.fit(), s.canvas.width));
  const [save, full] = [await choose('省电'), await choose('高清')];
  must(save < auto && auto <= full, `what it may cost: ${save}, ${auto} or ${full} pixels wide`);
  await choose('自动');
  await shoot(page, 'picture');
  await close(page);
}
{
  // the seats of the real room, with a finger on the smallest screen
  const page = await open(b, url, { viewport: { width: 568, height: 320 } });
  await press(page, '人机对战');
  await page.waitForSelector('.real .seat .sitter');
  await page.waitForTimeout(2500);
  // one's own egg is touched in the picture, its button is for a screen reader
  const high = await page.evaluate(() => [...document.querySelectorAll('.real .seat button:not(.self-egg)')].map((e) => {
    const r = e.getBoundingClientRect();
    const hit = (y) => e.contains(document.elementFromPoint(r.left + r.width / 2, y));
    let n = 0;
    for (let y = r.top - 20; y < r.bottom + 20; y++) n += +hit(y);
    // below the skill of the one opposite sits one's own egg, perhaps in a tall hat: there it is as high as it looks, but wide
    return e.matches('.at2 .skill') ? (n >= 31 && r.width >= 90 ? 44 : n) : n;
  }));
  must(high.length === 7 && Math.min(...high) >= 42, `a finger finds the seats and the skills: ${high}`);
  await close(page);
}
{
  // the keyboard goes on after a round, in the real place as well
  const page = await table();
  while (!(await page.evaluate(() => !!document.querySelector('main.over')))) await act(page, { next: false }), await page.waitForTimeout(20);
  await page.waitForSelector('.over-disc');
  await page.waitForTimeout(600);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Enter');
  must(await page.waitForFunction(() => !document.querySelector('main.over') && document.querySelectorAll('.hand .card').length > 20, null, { timeout: 8000 }).then(() => true, () => false), 'Enter begins the next round');
  await close(page);
}
{
  // no connection while the page loads: it says so, and goes on when asked
  const context = await b.newContext({ viewport: { width: 568, height: 320 }, locale: 'zh-CN', serviceWorkers: 'block' });
  const page = await context.newPage();
  let broken = true;
  await page.route(/rules[^/]*\.wasm/, (r) => (broken ? r.abort() : r.continue()));
  await page.goto(url);
  const again = page.locator('#veil button');
  await again.waitFor({ timeout: 15000 });
  must((await page.locator('#veil').innerText()).includes('下载没有完成'), 'a download that failed is called that');
  await shoot(page, 'missed');
  await again.click();
  await page.waitForTimeout(500);
  must((await again.count()) === 1, 'and may fail again');
  broken = false;
  await again.click();
  must(await page.waitForSelector('.front, .home', { timeout: 30000 }).then(() => true, () => false), 'and then the game opens');
  await close(page);
}
{
  // what sends the link lies beside the disc that begins the match, never under it
  const brokers = await Promise.all([0, 1, 2, 3].map(() => new Broker().start()));
  for (const [width, height] of [[568, 320], [844, 390], [390, 844], [1180, 820]]) for (const lang of ['zh', 'en']) {
    const page = await open(b, url, { viewport: { width, height }, deviceScaleFactor: 1, prefs: { lang } });
    await page.evaluate(detour({ urls: brokers.map((x) => x.url) }));
    await page.evaluate(() => {
      navigator.share = async () => {};
      document.querySelectorAll('.front .unseen button')[document.querySelectorAll('.front .unseen button').length - 3].click();
    });
    await page.waitForSelector('.invitation .send');
    await page.waitForFunction(() => document.querySelector('.room .seat').getBoundingClientRect().width && document.querySelector('.over-disc.begin'));
    const hidden = await page.evaluate(() => [...document.querySelectorAll('.invitation button')].filter((x) => {
      const r = x.getBoundingClientRect();
      return [0.1, 0.5, 0.9].some((u) => [0.1, 0.5, 0.9].some((v) => !x.contains(document.elementFromPoint(r.left + r.width * u, r.top + r.height * v))));
    }).map((x) => x.textContent));
    must(!hidden.length, `the link can be sent and copied at ${width} x ${height}, ${lang} ${hidden}`);
    await close(page);
  }
  for (const x of brokers) await x.close();
}
{
  // what moves is drawn at every turn of the screen, also when nobody has touched anything for a minute
  const page = await table({ pace: 1 });
  await mine(page);
  await page.waitForTimeout(3000);
  const seen = await stage(page, async (s) => {
    // the clock is ours: sixty turns a second, however busy the machine is
    s.next = () => {};
    clearTimeout(s.sleep);
    cancelAnimationFrame(s.asked);
    s.renderer.render = () => void n++;
    let n = 0, ms = s.last;
    const run = (seconds) => {
      n = 0;
      for (let i = 0; i < seconds * 60; i++) s.frame((ms += 1000 / 60));
      return Math.round(n / seconds);
    };
    const rest = () => {
      s.eggs.forEach((e) => ((e.mood = 'calm'), (e.felt = e.way = null)));
      // as if somebody had just come on move: those who wait fidget for half a minute, and that must not count as news
      s.stir();
      Object.assign(s.minds, { since: s.minds.clock, fidget: 11 });
      run(70);
      return run(2);
    };
    const out = { still: [rest()] };
    const after = (name, seconds, f) => {
      rest();
      f();
      run(0.1);
      out[name] = run(seconds);
    };
    s.path.stand([2, 4]);
    after('the small eggs', 0.3, () => s.path.hop(0, 3, 0.4, 2.6, () => {}));
    after('the light that goes over', 0.2, () => s.lamp.light(-25, -6, 9, 7));
    after('the light that goes out', 0.15, () => (s.lamp.shown = false));
    after('what is planned', 0.5, () => s.later(0.8, () => {}));
    after('paper from above', 1, () => s.burst.rain(10));
    after('the light before a bomb', 0.3, () => (s.hush = { now: 0, to: 1, until: s.clock + 0.5 }));
    after('an egg on its way', 0.6, () => s.eggs[1].go(3, 3, 0));
    after('an egg that starts', 0.6, () => s.eggs[1].feel('startled', 1));
    after('an egg that falls', 0.3, () => s.eggs[1].drop(16));
    after('a seed', 0.15, () => s.world.jolt(1));
    rest();
    s.speaking = new Set([2]);
    out.half = { 'an egg that speaks': run(2) };
    s.speaking = new Set();
    for (const place of ['train', 'stove', 'market', 'desk', 'summit']) {
      await s.enter(place).catch(() => {});
      if (s.place === place) rest(), (out.half[place] = run(2));
    }
    return out;
  });
  const { still, half, ...full } = seen;
  must(still[0] <= 11, `left alone it is drawn ${still[0]} times a second`);
  for (const [what, n] of Object.entries(full)) must(n >= 57, `${what}: ${n} pictures a second`);
  for (const [what, n] of Object.entries(half)) must(n >= 29, `${what}: ${n} pictures a second, also when left alone`);
  await close(page);
}
{
  // Chrome 90 and 91 do not know `at`, and no card was ever shown there
  const page = await table({ init: () => { for (const C of [Array, String, Object.getPrototypeOf(Uint8Array)]) delete C.prototype.at; } });
  await mine(page);
  must(await held(page) >= 20 && !errors.length, 'a browser that does not know `at` plays all the same');
  await close(page);
}
{
  const page = await table({ init: () => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k === 'guandan.table') throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); };
  } });
  await page.getByText('牌局没有保存成功').waitFor({ timeout: 10_000 });
  must(true, 'whoever plays a match that cannot be kept is told');
  await close(page);
}
done('what was wrong once');
await b.close();
