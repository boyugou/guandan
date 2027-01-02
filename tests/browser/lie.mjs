// How the cards lie on the real table: the plays of two seats not over each other, one's own not behind one's own hand, and
// where cards do lie over each other, far enough apart for any depth buffer, or the picture flickers. All of it is worked
// out from where the cards are, so that it does not depend on the graphics chip that runs the test.
//   node tests/browser/lie.mjs [address]   TABLE=1: prints each case
import { browser, done, errors, open, say, start } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const SIZES = [[568, 320], [667, 375], [844, 390], [932, 430], [1024, 420], [1180, 820], [1024, 768], [820, 1180], [1440, 900], [1728, 1050], [1920, 1080], [2200, 1240], [1600, 700], [1400, 520], [1000, 900], [900, 900], [760, 700], [700, 560]];
const HANDS = [['auto'], ['auto', true], ['fan'], ['rows'], ['columns'], ['columns', true]];

const K = { Single: 1, Pair: 2, FullHouse: 4, Straight: 5, Tube: 6, Bomb: 8 };
const c = (rank, suit = 0) => rank * 4 + suit;
const play = {
  pass: () => ({ kind: 0, key: 0, cards: [] }),
  single: (r) => ({ kind: K.Single, key: r, cards: [r > 12 ? 52 : c(r, r % 4)] }),
  straight: (r) => ({ kind: K.Straight, key: r, cards: [0, 1, 2, 3, 4].map((i) => c(r + i, i * 3 % 4)) }),
  tube: (r) => ({ kind: K.Tube, key: r, cards: [0, 1, 2].flatMap((i) => [c(r + i), c(r + i, 2)]) }),
  bomb: (r, n) => ({ kind: K.Bomb, key: r, cards: Array.from({ length: n }, (_, i) => c(r, i % 4)) }),
};
/** What lies there: one play of every seat, the last one's own. */
const TRICKS = {
  singles: (n, i) => play.single(i ? i + 1 : 13),
  straights: (n, i) => play.straight(i),
  tubes: (n, i) => play.tube(i),
  bombs: (n, i) => play.bomb(i + 2, n > 4 ? [6, 8, 10, 12, 9, 7][i] : [6, 5, 8, 7][i]),
};
const LEVEL = 4;
/** What the table is told, without an engine: only where things lie matters here. */
function scene(n, log, more = {}) {
  const seats = Array.from({ length: n }, (_, i) => ({ kind: 'person', id: `p${i}`, name: `${i}`, face: i, here: true, host: !i, auto: false, place: i, loud: true }));
  const last = log.filter((x) => x.m.kind).at(-1);
  const look = { me: 0, rules: [], levels: [4, 6], fails: [0, 1], banker: 0, level: LEVEL, round: 5, phase: 1, current: 0, hand: [], left: seats.map(() => 15), finished: [], last: last?.m ?? null, lastPlayer: last?.p ?? null, anti: false, winner: -1, log, leads: [0], tribute: [], can: true, ...more };
  return { seats, me: 0, look, settings: { rules: { people: n } } };
}

/** In the page. The table belongs to the test from here on; what the game goes on to say is not heard. */
const take = () => {
  const s = document.querySelector('canvas.world').stage;
  const P = Object.getPrototypeOf(s);
  for (const k of ['show', 'setHand', 'setShape', 'setPeople']) s[k] = () => {};
  const [v3, qt] = [s.camera.position.constructor, s.camera.quaternion.constructor];
  // nothing is drawn, and the clock goes as fast as one likes
  s.hold(true);
  s.renderer.render = () => {};
  let ms = performance.now();
  s.last = ms;
  const bits = s.renderer.getContext().getParameter(s.renderer.getContext().DEPTH_BITS);
  const [W, H] = [5.8, 8.4];
  const numbers = new WeakMap();
  let many = 0;
  const number = (x) => numbers.get(x) ?? (numbers.set(x, ++many), many);
  window.lie = {
    bits,
    show: (x) => P.show.call(s, x),
    shape: (shape, big) => (P.setShape.call(s, shape, 1), (s.big = !!big)),
    /** Cards of eleven ranks, one of them six times: the columns are as high as they come. */
    hand(n) {
      const ranks = [11, 11, 11, 10, 10, 9, 9, 9, 9, 9, 9, 8, 8, 7, 6, 6, 5, 5, 3, 3, 2, 2, 1, 1, 0, 0, 0].slice(0, n);
      const columns = [];
      ranks.forEach((r, i) => (ranks[i - 1] === r ? columns.at(-1).ids.push(r * 8 + (i % 8)) : columns.push({ ids: [r * 8 + (i % 8)], own: false, whole: false })));
      P.setHand.call(s, columns, new Set(), 4);
    },
    still: (on) => (s.still = on),
    go(seconds, each = () => {}) { for (let i = 0; i < seconds * 60; i++) s.stir(1), s.frame((ms += 1000 / 60)), each(i / 60); },
    /** Everything is where it goes, at once. */
    settle() {
      s.layHand(true);
      s.follow();
      for (const x of s.deck.cards) if (!x.flight) x.now.at.copy(x.goal.at), x.now.turn.copy(x.goal.turn), (x.now.size = x.goal.size);
    },
    pile: () => s.pile.length,
    prize(m) {
      s.still = true;
      s.final = true;
      s.room = [0.1, 0.9, 0.5];
      s.boast(m, 0, 0);
      this.go(1);
      const all = new Set(s.prize);
      const found = this.over({ only: all });
      s.boast(null);
      s.final = false;
      s.room = null;
      return { n: all.size, found };
    },
    cards: () => s.deck.cards.size,
    /** Pairs of cards over each other, as seen: how far apart they are in steps of a depth buffer with 16 bits. */
    over({ hand = false, moving = false, ids = false, only = null } = {}) {
      const cam = s.camera;
      cam.updateMatrixWorld();
      const held = new Set(s.hand.values());
      const whose = new Map();
      const rows = new Set();
      for (const [at, { cards }] of s.spots) cards.forEach((x, i) => (whose.set(x, `${at}.${i}`), cards.length > 8 && rows.add(x)));
      s.pile.forEach((x, i) => whose.set(x, `heap ${i}`));
      for (const [at, all] of s.fans) all.forEach((x, i) => whose.set(x, `fan${at} ${i}`));
      const list = [...s.deck.cards].filter((x) => (!only || only.has(x)) && x.fade > 0.3 && x.now.size > 0.05 && x.now.at.y > -15 && (hand || !held.has(x)) && (moving || !x.flight)).map((x) => {
        const see = (a, b) => { const p = new v3(a * W / 2, b * H / 2, x.bend * (a * W / 2) ** 2).applyQuaternion(x.now.turn).multiplyScalar(x.now.size).add(x.now.at).project(cam); return [p.x, p.y]; };
        let quad = [see(-1, -1), see(1, -1), see(1, 1), see(-1, 1)];
        const area = quad.reduce((n, p, i) => n + p[0] * quad[(i + 1) % 4][1] - p[1] * quad[(i + 1) % 4][0], 0);
        if (area < 0) quad = quad.reverse();
        const back = new qt().copy(x.now.turn).invert();
        return { x, quad, back, name: whose.get(x) ?? (held.has(x) ? 'hand' : `cell ${x.cell}`), up: new v3(0, 0, 1).applyQuaternion(x.now.turn), eye: cam.position.clone().sub(x.now.at).applyQuaternion(back).divideScalar(x.now.size) };
      });
      const clip = (a, b) => {
        let out = a;
        for (let i = 0; i < 4 && out.length; i++) {
          const [p, q] = [b[i], b[(i + 1) % 4]];
          const side = (r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
          out = out.flatMap((r, k) => {
            const t = out[(k + 1) % out.length];
            const [u, v] = [side(r), side(t)];
            const cut = () => [r[0] + ((t[0] - r[0]) * u) / (u - v), r[1] + ((t[1] - r[1]) * u) / (u - v)];
            return u >= 0 ? (v >= 0 ? [r] : [r, cut()]) : v >= 0 ? [cut()] : [];
          });
        }
        return out;
      };
      const depth = (o, [a, b]) => {
        const ray = new v3(a, b, 0.5).unproject(cam).sub(cam.position);
        const d = ray.clone().applyQuaternion(o.back).divideScalar(o.x.now.size);
        let t = -o.eye.z / d.z;
        for (let i = 0; i < 4; i++) {
          const u = o.eye.x + t * d.x;
          t -= (o.eye.z + t * d.z - o.x.bend * u * u) / (d.z - 2 * o.x.bend * u * d.x);
        }
        const p = cam.position.clone().addScaledVector(ray, t);
        const z = -p.clone().applyMatrix4(cam.matrixWorldInverse).z;
        return { z, step: p.project(cam).z * 0.5 * 65535 };
      };
      const found = [];
      for (let i = 0; i < list.length; i++) for (let k = i + 1; k < list.length; k++) {
        const [a, b] = [list[i], list[k]];
        // two that cut through each other steeply make a line and do not flicker
        if (Math.abs(a.up.dot(b.up)) < 0.995) continue;
        const both = clip(a.quad, b.quad);
        if (both.length < 3) continue;
        const mid = both.reduce((m, p) => [m[0] + p[0] / both.length, m[1] + p[1] / both.length], [0, 0]);
        // not its very edge, and nothing that is smaller than a pixel
        const edge = both.map((p, i) => [(p[0] + both[(i + 1) % both.length][0]) / 2, (p[1] + both[(i + 1) % both.length][1]) / 2]);
        const at = [mid, ...[...both, ...edge].map((p) => [p[0] + (mid[0] - p[0]) * 0.03, p[1] + (mid[1] - p[1]) * 0.03])];
        const wide = (Math.max(...both.map((p) => p[0])) - Math.min(...both.map((p) => p[0]))) * s.size.w / 2;
        const high = (Math.max(...both.map((p) => p[1])) - Math.min(...both.map((p) => p[1]))) * s.size.h / 2;
        if (wide < 2 || high < 2) continue;
        const d = at.map((p) => { const [p1, p2] = [depth(a, p), depth(b, p)]; return { cm: p2.z - p1.z, steps: p2.step - p1.step }; });
        const same = d.every((x) => x.cm > 0) || d.every((x) => x.cm < 0);
        const [cm, steps] = [Math.min(...d.map((x) => Math.abs(x.cm))), Math.min(...d.map((x) => Math.abs(x.steps)))];
        found.push({ /** in two rows, over whose lower edge the next play may lie */ longer: rows.has(a.x) || rows.has(b.x), pair: ids ? `${number(a.x)} ${number(b.x)}` : `${a.name} ${b.name}`, names: `${a.name} ${b.name}`, how: [a, b].map(({ x }) => `${x.flight?.t.toFixed(2)} y${x.now.at.y.toFixed(2)}->${x.goal.at.y.toFixed(2)} x${x.now.at.x.toFixed(1)}`).join(' | ') + ` up ${a.up.y.toFixed(2)}`, cm: same ? cm : 0, steps: same ? steps : 0, wide: Math.round(wide), high: Math.round(high) });
      }
      return found;
    },
    /** How much of one's own play the hand hides, 0 to 1, and how large it is. */
    hidden() {
      const own = s.spots.get(0)?.cards ?? [];
      s.camera.updateMatrixWorld();
      let [n, away] = [0, 0];
      for (const x of own) for (const a of [-0.8, -0.3, 0.3, 0.8]) for (const b of [-0.95, -0.6, -0.2, 0.2, 0.6, 0.95]) {
        const p = new v3(a * W / 2, b * H / 2, 0).applyQuaternion(x.now.turn).multiplyScalar(x.now.size).add(x.now.at).project(s.camera);
        n++;
        if (p.y < -1 || s.cardAt(((p.x + 1) / 2) * s.size.w, ((1 - p.y) / 2) * s.size.h) !== null) away++;
      }
      return n ? away / n : 0;
    },
    facts: () => ({ sc: s.scaled, lack: s.lack, own: s.spots.get(0)?.cards[0]?.goal.at.x, top: s.size.h / 2 - s.top * s.frame_(s.reach).px, mine: s.mine, size: s.spots.get(0)?.cards[0]?.goal.size, px: s.frame_(50).px * W * (s.spots.get(0)?.cards[0]?.goal.size ?? 1), near: s.camera.near }),
  };
};

const b = await browser();
const must = (ok, what) => ok || (errors.push(what), errors.length < 40 && console.log(`  BAD ${what}`));
const seatOf = (name) => name.split('.')[0];
const clear = (found, where) => {
  for (const f of found) if (f.steps < 2) must(false, `${where}: ${f.pair} are ${f.cm.toFixed(3)} cm apart, ${f.steps.toFixed(1)} steps of 16 bits, on ${f.wide} x ${f.high} px`);
  const two = found.filter((f) => { const [x, y] = f.pair.split(' ').map(seatOf); return !/heap|fan|cell|hand/.test(f.pair) && x !== y && !f.longer; });
  return two;
};

/** Whole stretches of a game, looked at picture by picture: two cards may pass each other, but never stay at one height. */
async function moving(page) {
  const LONG = 8; // pictures, of 60 a second
  for (const people of [4, 6]) for (const [width, height] of [[844, 390], [1728, 1050]]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(([w, h]) => { const { size } = document.querySelector('canvas.world').stage; return size.w === w && size.h === h; }, [width, height]);
    const round = Math.random();
    const log = [], leads = [0], steps = [];
    const of = [play.single, play.straight, play.tube, (r) => play.bomb(r, 6), (r) => play.single(r), (r) => play.bomb(r, people > 4 ? 10 : 8)];
    // the one that leads goes round, so the plays come down in every order
    for (let t = 0; t < 7; t++) {
      for (let i = 0; i < people; i++) log.push({ p: (i + t) % people, m: of[t % of.length]((i + t) % 8) }), steps.push(scene(people, [...log], { round, leads: [...leads] }));
      leads.push(log.length);
    }
    const gifts = people > 4 ? [[1, 0, 53], [3, 2, 52], [5, 4, 53]] : [[1, 0, 53], [3, 2, 52]];
    const tribute = gifts.map(([from, to, card]) => ({ from, to, card, back: false }));
    const order = people > 4 ? [0, 1, 2, 4, 3, 5] : [0, 3, 2, 1];
    const finished = order.slice(0, people > 4 ? 4 : 3);
    const over = { round, phase: 2, leads, finished, left: order.map((_, i) => (finished.includes(i) ? 0 : people > 4 ? 15 : 9)), result: { order, team: 0, gain: 2, over: false, passed: false, reset: false, before: [4, 6], after: [6, 6] } };
    const rest = order.map((_, i) => (finished.includes(i) ? [] : Array.from({ length: over.left[i] }, (_, k) => 50 - k * 3)));
    const acts = [
      ['tricks', steps.map((s) => [s, 0.55])],
      ['quick tricks', steps.map((s) => [{ ...s, look: { ...s.look, round: round + 1 } }, 0.2])],
      ['tribute', [[scene(people, [], { round: round + 2, leads: [], phase: 0, tribute }), 4], [scene(people, [], { round: round + 2, leads: [], tribute: [...tribute, ...gifts.map(([to, from], i) => ({ from, to, card: 4 + i, back: true }))] }), 4], [scene(people, [log[0]], { round: round + 2, leads: [0], tribute }), 1.5]]],
      ['no tribute', [[scene(people, [], { round: round + 3, leads: [], anti: true }), 4.5]]],
      ['the end of a round', [[steps.at(-1), 1.5], [scene(people, log, { ...over, rest }), 4.5]]],
    ];
    for (const [name, all] of acts) {
      const where = `${people} people, ${width}x${height}, ${name}`;
      const r = await page.evaluate(([all, name]) => {
        lie.still(false);
        lie.shape('auto', false);
        const now = new Map(), longest = new Map();
        let [n, worst] = [0, null];
        all.forEach(([x, seconds], i) => {
          lie.show(x);
          if (!i) lie.hand(name.startsWith('the end') ? 0 : 20);
          lie.go(seconds, () => {
            n++;
            const bad = new Map(lie.over({ moving: true, hand: true, ids: true }).filter((f) => f.steps < 1).map((f) => [f.pair, f]));
            for (const k of now.keys()) if (!bad.has(k)) now.delete(k);
            for (const [k, f] of bad) {
              now.set(k, (now.get(k) ?? 0) + 1);
              if (now.get(k) > (longest.get(k)?.n ?? 0)) longest.set(k, { n: now.get(k), act: i, name: f.names, how: f.how, px: `${f.wide}x${f.high}` });
            }
          });
        });
        return { n, pile: lie.pile(), longest: [...longest.values()].sort((a, b) => b.n - a.n) };
      }, [all, name]);
      const long = r.longest.filter((x) => x.n > LONG);
      console.log(`${where}: ${r.n} pictures, heap ${r.pile}, ${r.longest.length} pairs pass each other, ${long.length} stay`);
      must(!long.length, `${where}: at one height for ${long.slice(0, 6).map((x) => `${x.n} pictures in act ${x.act} (${x.name}, ${x.px}${process.env.TABLE ? `, ${x.how}` : ''})`).join(', ')}`);
    }
  }
}

/** The window gets another shape while cards lie there and others are still on their way. */
async function resized(page) {
  for (const people of [4, 6]) for (const [name, of] of Object.entries(TRICKS)) {
    const log = Array.from({ length: people }, (_, i) => ({ p: (i + 1) % people, m: of(people, (i + 1) % people) }));
    const round = Math.random();
    for (const [i, [width, height]] of [[1728, 1050], [844, 390], [820, 1180], [1920, 1080], [568, 320], [1100, 1000]].entries()) {
      await page.evaluate(([x, first, moving]) => { lie.still(!moving); if (first) lie.shape('columns', false); lie.show(x); if (first) lie.hand(21); lie.go(0.2); }, [scene(people, log.slice(0, Math.min(people, i + 1)), { round }), !i, i > 0]);
      await page.setViewportSize({ width, height });
      await page.waitForFunction(([w, h]) => { const { size } = document.querySelector('canvas.world').stage; return size.w === w && size.h === h; }, [width, height]);
      const r = await page.evaluate(() => { lie.go(3); return { found: lie.over(), hidden: lie.hidden() }; });
      const where = `${people} people, ${name}, made ${width}x${height} in the middle of a trick`;
      must(!clear(r.found, where).length, `${where}: plays of two seats lie over each other`);
      must(r.hidden < 0.1, `${where}: the hand hides ${(r.hidden * 100).toFixed()}% of one's own play`);
    }
  }
}

/** The biggest bomb of a match, shown once more beside the title. */
async function prize(page) {
  for (const n of [4, 5, 6, 8, 10]) for (const [width, height] of [[568, 320], [844, 390], [1728, 1050], [820, 1180]]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(([w, h]) => { const { size } = document.querySelector('canvas.world').stage; return size.w === w && size.h === h; }, [width, height]);
    const r = await page.evaluate((m) => lie.prize(m), play.bomb(5, n));
    const where = `the prize of ${n} cards, ${width}x${height}`;
    must(r.n === n, `${where}: ${r.n} cards are there`);
    clear(r.found, where);
  }
}

for (const counter of [false, true]) {
  const page = await open(b, url, { pace: 50, deviceScaleFactor: 1, prefs: { counter, sound: 0, music: 0, voice: 0 } });
  await page.evaluate((label) => [...document.querySelectorAll('button')].find((x) => x.textContent.includes(label)).click(), say('人机对战'));
  await start(page);
  await page.waitForFunction(() => document.querySelector('canvas.world')?.stage.hand.size === 27);
  await page.evaluate(take);
  if (!counter) console.log(`depth bits ${await page.evaluate(() => lie.bits)}`);
  const sizes = counter ? SIZES.filter((_, i) => i % 5 === 1) : SIZES;
  for (const people of [4, 6]) for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    const [w, h] = height > width && width < 500 ? [height, width] : [width, height];
    await page.waitForFunction(([w, h]) => { const { size } = document.querySelector('canvas.world').stage; return size.w === w && size.h === h; }, [w, h]);
    await page.evaluate(() => lie.still(true));
    for (const [shape, big] of HANDS) for (const [name, of] of Object.entries(TRICKS)) {
      const log = Array.from({ length: people }, (_, i) => (i + 1) % people).map((p) => ({ p, m: of(people, p) }));
      const where = `${people} people, ${width}x${height}, ${shape}${big ? ' big' : ''}, ${name}${counter ? ', counter' : ''}`;
      const r = await page.evaluate(([a, z, shape, big]) => {
        lie.shape(shape, big);
        lie.show(a);
        lie.hand(name_(z));
        function name_(z) { return z.look.log.at(-1).m.cards.length === 1 ? 26 : 21; }
        lie.go(0.1);
        lie.show(z);
        lie.go(3);
        lie.settle();
        return { found: lie.over(), hidden: lie.hidden(), ...lie.facts() };
      }, [scene(people, [], { round: Math.random() }), null, shape, big].map((x, i, all) => (i === 1 ? { ...all[0], look: { ...all[0].look, ...scene(people, log).look, round: all[0].look.round } } : x)));
      const two = clear(r.found, where);
      if (process.env.TABLE) console.log(`${where}: mine ${r.mine.toFixed(1)} size ${r.size?.toFixed(2)} ${Math.round(r.px)} px wide, sc ${r.sc?.toFixed(2)} lack ${r.lack?.toFixed(1)} x ${r.own?.toFixed(1)}, hidden ${(r.hidden * 100).toFixed()}%, over each other ${[...new Set(two.map((f) => f.pair.split(' ').map(seatOf).sort().join('-')))].join(' ') || 'none'}`);
      must(!two.length, `${where}: plays of two seats lie over each other: ${[...new Set(two.map((f) => f.pair.split(' ').map(seatOf).sort().join('-')))].join(' ')}`);
      must(r.hidden < 0.1, `${where}: the hand hides ${(r.hidden * 100).toFixed()}% of one's own play`);
    }
  }
  if (!counter) await resized(page), await prize(page), await moving(page);
  await page.context().close();
}
await b.close();
console.log(`${errors.length} bad`);
done('cards on the table lie clear of each other');
