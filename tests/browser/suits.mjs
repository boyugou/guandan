// Of every card in the hand the rank and the whole suit are seen: in every shape and order, on both tables, also when a
// card is chosen. On the real table this is worked out from where the cards are; on the plain one the page is asked what
// lies on top. node tests/browser/suits.mjs [address]     TABLE=1 prints how large the suits are, ONLY=real, plain, seen or gifts, ALL=1: more deals
import { E, arranging, engine, save, sit } from './fingers.mjs';
import { faces, guest, occasions, tribute } from './occasions.mjs';
import { browser, done, errors, open, start } from './player.mjs';
import { measure } from './solids.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const SIZES = [[568, 320], [844, 390], [390, 844], [678, 466], [951, 669], [1440, 900], [820, 1180]];
const HABITS = { taste: 1, rising: false, levels: 'strength', front: 'left' };
const LEVEL = 0;
/** Deals of 27 cards; the last one has as many of a rank as the columns can hold, tens, jokers and the wild card. */
const deals = [[42, 77], [7, 77], [99, 1], [1234, 5]].map((seed) => {
  const g = engine.open(E.RULES, seed);
  const look = g.look(g.look(0).current);
  const made = { game: save(g), me: look.me, hand: look.hand };
  g.close();
  return made;
});
const tough = [52, 52, 53, 53, 1, 1, 32, 32, 33, 34, 35, 36, 37, 38, 39, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 50, 51];
const ids = (cards) => { const n = {}; return cards.map((c) => arranging.idOf(c, (n[c] = (n[c] ?? -1) + 1))); };

const b = await browser();
let worst = [];
const look = (where, r) => {
  if (r.hidden.length) errors.push(`${where}: hidden on ${r.hidden.length} cards, such as ${r.hidden.slice(0, 4).join(', ')}`);
  worst.push([r.suit, r.rank, where]);
  if (process.env.TABLE) console.log(`${where}: suits at least ${r.suit.toFixed(1)} px wide, ranks ${r.rank.toFixed(1)} px high, hidden on ${r.hidden.length} ${r.hidden.slice(0, 6)}`);
};

// ---- the real table ----
const page = await open(b, url, { pace: 50, prefs: { sound: 0, music: 0, voice: 0, flat: false } });
await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.includes('人机对战')).click());
await start(page);
await page.waitForFunction(() => document.querySelector('canvas.world')?.stage.hand.size === 27);
await page.evaluate(() => {
  const s = document.querySelector('canvas.world').stage;
  const P = Object.getPrototypeOf(s);
  for (const k of ['show', 'setHand', 'setShape']) s[k] = () => {};
  const v3 = s.camera.position.constructor;
  s.hold(true);
  s.renderer.render = () => {};
  s.still = true;
  let ms = performance.now();
  s.last = ms;
  window.seen = (columns, chosen, shape, gap, big) => {
    s.big = big;
    P.setShape.call(s, shape, gap);
    P.setHand.call(s, columns, new Set(chosen), 0);
    // no need to watch them being dealt
    for (const c of s.hand.values()) c.flight = null;
    for (let i = 0; i < 40; i++) s.stir(1), s.frame((ms += 1000 / 30)), i > 30 && s.layHand(true);
    if ([...s.hand.values()].some((c) => c.flight || c.now.at.distanceTo(c.goal.at) > 0.01)) throw new Error('the cards still move');
    s.camera.updateMatrixWorld();
    const all = [...s.hand];
    for (const [, c] of all) c.inv = c.now.turn.clone().invert(), c.eye = s.camera.position.clone().sub(c.now.at).applyQuaternion(c.inv).divideScalar(c.now.size);
    const hidden = new Set();
    let [suit, rank] = [1e9, 1e9];
    for (const [id, c] of all) {
      const joker = c.cell === 52 || c.cell === 53, wild = c.cell >= 63 && c.cell < 76;
      // middle and half size of both, in points of the printed face
      const side = c.besideTo ? c.corner : null;
      const parts = joker ? (side ? [[11 + 33 * side[0], 54, 30 * side[0], 40 * side[0]]] : [[43, 57, 30, 38], [43, 143, 30, 37]])
        : side ? [[11 + 32.5 * side[0], 54, 31 * side[0], 52 * side[0]], [side[2], 54, (wild ? 19 : 32) * Math.min(side[1], 44 / (wild ? 50.5 : 39.5)), 34 * Math.min(side[1], 44 / (wild ? 50.5 : 39.5))]]
        : wild ? [[42, 49, 30, 36], [43, 112, 19, 19]] : [[42, 69, 31, 52], [43, 162, 32, 34]];
      const to = ([u, v]) => c.now.at.clone().add(new v3(u / 384 * 5.8 - 2.9, 4.2 - v / 556 * 8.4, 0).applyQuaternion(c.now.turn).multiplyScalar(c.now.size));
      const on = (p) => { const q = p.clone().project(s.camera); return [(1 + q.x) / 2 * s.size.w, (1 - q.y) / 2 * s.size.h]; };
      parts.forEach(([u, v, a, h], n) => {
        for (const x of [-0.95, -0.5, 0, 0.5, 0.95]) for (const y of [-0.95, -0.5, 0, 0.5, 0.95]) {
          const p = to([u + x * a, v + y * h]);
          const [px, py] = on(p);
          let bad = px < 0 || py < 0 || px > s.size.w || py > s.size.h || s.discAt(px, py);
          for (const [, o] of all) if (o !== c && !bad) {
            const here = p.clone().sub(o.now.at).applyQuaternion(o.inv).divideScalar(o.now.size);
            if (here.z * o.eye.z >= 0) continue;
            here.lerp(o.eye, here.z / (here.z - o.eye.z));
            bad = Math.abs(here.x) < 2.88 && Math.abs(here.y) < 4.18;
          }
          if (bad) hidden.add(`${c.cell}${n ? ' suit' : ' rank'}`);
        }
        if (joker || wild) return;
        if (n) suit = Math.min(suit, Math.hypot(...on(to([u + a, v])).map((q, i) => q - on(to([u - a, v]))[i])));
        else rank = Math.min(rank, Math.hypot(...on(to([u, v + h])).map((q, i) => q - on(to([u, v - h]))[i])));
      });
    }
    return { hidden: [...hidden], suit, rank };
  };
});
for (const [width, height] of ['plain', 'seen', 'gifts'].includes(process.env.ONLY) ? [] : SIZES) {
  await page.setViewportSize({ width, height });
  const [w, h] = height > width && width < 500 ? [height, width] : [width, height];
  await page.waitForFunction(([w, h]) => { const { size } = document.querySelector('canvas.world').stage; return size.w === w && size.h === h; }, [w, h]);
  for (const shape of ['auto', 'fan', 'rows', 'columns']) for (const arrange of arranging.WAYS) for (const big of [false, true]) for (const gap of process.env.ALL ? [0, 1, 2] : [0, 2])
    for (const [n, cards] of [deals[0].hand, tough, ...(process.env.ALL ? deals.slice(1).map((d) => d.hand) : [])].entries()) {
      const cols = arranging.arrange(ids(cards), [], LEVEL, { ...HABITS, arrange }, engine);
      const flat = cols.flatMap((c) => c.ids);
      for (const chosen of n ? [[flat[9]]] : [[], [flat[1]], [cols[2].ids.at(-1)], cols[3].ids])
        look(`real ${width}x${height} ${shape} ${arrange}${big ? ' big' : ''} gap ${gap} deal ${n}${chosen.length ? ` chosen ${chosen.length}` : ''}`, await page.evaluate((a) => seen(...a), [cols, chosen, shape, gap, big]));
    }
}
await page.context().close();

// ---- the plain table ----
for (const [width, height] of ['real', 'seen', 'gifts'].includes(process.env.ONLY) ? [] : SIZES) for (const shape of ['auto', 'fan', 'rows', 'columns']) for (const arrange of arranging.WAYS) {
  const d = deals[(width + shape.length) % deals.length];
  const page = await sit(b, url, { ...d, size: [width, height], prefs: { flat: true, shape, arrange } });
  // until every card of the hand has come to rest, however long this machine takes for it
  const rest = () => page.evaluate(async () => {
    const next = () => new Promise((r) => requestAnimationFrame(r));
    for (let calm = 0; calm < 3; await next()) calm = document.querySelector('.hand').getAnimations({ subtree: true }).some((a) => a.playState === 'running') ? 0 : calm + 1;
  });
  await rest();
  const seen = () => page.evaluate(() => {
    const hidden = new Set();
    let [suit, rank] = [1e9, 1e9];
    for (const card of document.querySelectorAll('.hand .card')) for (const part of card.querySelectorAll('.index b, .index svg')) {
      const r = part.getBoundingClientRect();
      const [a, h] = document.querySelector('.turned') ? [r.height, r.width] : [r.width, r.height];
      if (part.tagName !== 'B') suit = Math.min(suit, a);
      else if (!card.matches('.joker')) rank = Math.min(rank, h * 0.75);
      for (const x of [0.12, 0.5, 0.88]) for (const y of [0.15, 0.5, 0.85]) if (document.elementFromPoint(r.left + x * r.width, r.top + y * r.height)?.closest('.card') !== card) hidden.add(card.ariaLabel + (part.tagName === 'B' ? ' rank' : ' suit'));
    }
    return { hidden: [...hidden], suit, rank };
  });
  const where = `plain ${width}x${height} ${shape} ${arrange}`;
  look(where, await seen());
  const p = await page.evaluate(() => { const r = document.querySelectorAll('.hand .card .index b')[12].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  await page.mouse.click(...p);
  await page.waitForSelector('.hand .card.chosen');
  await rest();
  look(`${where} chosen`, await seen());
  await page.context().close();
}

// ---- and wherever else faces are seen ----
/**
 * What is held: 10 px in the own hand, which is what one chooses from, 6.8 px for what only is looked at. On a phone 7 px are
 * 1.1 mm, or 12 minutes of arc at 33 cm: below that reading gets slow. A heart and a diamond differ in their upper half alone.
 */
const LEAST = { hand: 10, other: 6.8, /* more than six are a bomb, whose suits decide nothing */ bomb: 5.5 };
for (const people of process.env.ONLY && process.env.ONLY !== 'seen' ? [] : [4, 6]) {
  const all = occasions(people).filter((o) => !/hint|straights|another leads/.test(o.name)); // the same again
  for (const flat of [false, true]) for (const [width, height] of [[568, 320], [844, 390], ...(people === 4 ? [[390, 844], [951, 669]] : [])]) {
    const g = await guest(b, url, { flat }, { viewport: { width, height }, deviceScaleFactor: 1 });
    for (const o of all) {
      await g.show(o);
      const all = (await g.page.evaluate(faces)).filter((f) => !o.past || f.where === 'sheet');
      const bad = all.filter((f) => f.suit > 0.08 || f.rank > 0.3 || (f.size && f.size < LEAST[f.where === 'hand' ? 'hand' : f.many > 6 ? 'bomb' : 'other']));
      const where = `${flat ? 'plain' : 'real'} ${people} people ${width}x${height} ${o.name}`;
      if (!all.length && !(flat && o.name.startsWith('the end'))) errors.push(`${where}: no faces are seen`);
      if (bad.length) errors.push(`${where}: ${bad.length} cards, such as ${bad.slice(0, 4).map((f) => `${f.name} (${f.where}) ${f.size?.toFixed(1)} px, ${Math.round(f.suit * 100)} % hidden`).join(', ')}`);
      if (process.env.TABLE) console.log(`${where}: ${bad.length} of ${all.length} bad`);
    }
    await g.page.context().close();
  }
}

// ---- who gives what: while the card is in the air and when it lies ----
for (const people of process.env.ONLY && process.env.ONLY !== 'gifts' ? [] : [4, 6]) for (const many of people === 4 ? [1, 2] : [1, 3]) for (const [width, height] of [[568, 320], [390, 844], [951, 669]]) for (const n of [0, 1]) {
  const t = tribute(people, many, n), rules = { ...E.RULES, people };
  const g = await guest(b, url, { flat: false }, { viewport: { width, height }, deviceScaleFactor: 1 });
  await g.show({ look: t.before, people, rules });
  await g.page.evaluate(measure, { depth: 1, seen: 1 });
  for (const [k, look] of t.after.entries()) {
    await g.tell({ look: { ...look, round: 900 }, people, rules });
    await g.page.waitForFunction((n) => { const { rites, shown } = solid.stage; return shown?.look?.round === 900 && rites.given === n; }, look.tribute.length);
    // the words about the level go on by the clock of the page, which the test does not hold
    await g.page.waitForFunction(() => !document.querySelector('.opening'));
    const told = await g.page.evaluate(`(() => {
      const faces = ${faces}, { rites, deck } = solid.stage, id = (c) => [...deck.cards].indexOf(c), out = rites.gifts.map(({ card, to, done }) => ({ card, to, done, air: 0, lies: null }));
      for (let i = 0; i < 1200 && (rites.busy || out.some((o) => o.card.flight)); i++) {
        solid.step();
        if (i % 3) continue;
        const all = faces();
        for (const o of out) { const f = all.find((f) => f.id === id(o.card)); if (f && o.card.now.at.y > 1 && f.suit <= 0.08 && f.rank <= 0.2 && (f.size ?? 99) >= 6.8) o.air += 1 / 20; }
      }
      for (let i = 0; i < 40; i++) solid.step();
      const all = faces();
      return out.map(({ card, to, done, air }) => { const f = all.find((f) => f.id === id(card)); return { cell: card.cell, to, done, air, lies: to ? !!f && f.suit <= 0.08 && f.rank <= 0.3 : true }; });
    })()`);
    for (const o of told) {
      const where = `a gift of ${many}, ${people} people ${width}x${height}, step ${k}, cell ${o.cell} to ${o.to}`;
      if (process.env.TABLE) console.log(`${where}: seen for ${o.air.toFixed(2)} s in the air${o.lies ? '' : ', hidden where it lies'}`);
      if (!o.done && o.air < 0.7) errors.push(`${where}: rank and suit are seen for ${o.air.toFixed(2)} s only`);
      if (!o.lies) errors.push(`${where}: hidden where it lies`);
    }
  }
  await g.page.context().close();
}
await b.close();
worst.sort((a, b) => a[0] - b[0]);
console.log(`${worst.length} hands; the smallest suits: ${worst.slice(0, 3).map(([s, , w]) => `${s.toFixed(1)} px (${w})`).join(', ')}`);
if (errors.length) console.log(`${errors.length} of them hide something`);
done('every suit in the hand is seen');
