// Choosing and playing, from fixed hands and with real touches, at both tables: as few touches as it takes, and never
// another card than one means. Also how an order made by hand lives through a tribute and through a play out of a group.
//   node tests/browser/play.mjs [address]
import { browser, done, errors } from './player.mjs';
import { arranging, E, engine, fingers, save, sit } from './fingers.mjs';

const { Kind, Phase } = E;
const url = process.argv[2] ?? 'http://localhost:5199/';
const rank = (id) => id >> 3;
const idsOf = (hand) => hand.map((c, i) => c * 2 + (hand.indexOf(c) === i ? 0 : 1));
const wildOf = (look) => look.level * 4 + 1;

/** The first match in which `want` finds something: it is asked before every move of the first round. */
function find(what, want) {
  for (let seed = 1; seed < 3000; seed++) {
    const game = engine.open(E.RULES, [seed, 77]);
    for (let n = 0; n < 24 && game.look(0).phase === Phase.Play; n++) {
      const me = game.look(0).current;
      const look = game.look(me);
      const got = want(look, game);
      if (got) {
        const found = { me, game: save(game), look, ...got };
        game.close();
        return found;
      }
      // what is wanted on the table is led as soon as somebody can
      const kind = what.leads;
      const lead = look.last === null && kind !== undefined && game.legal().find((m) => m.kind === kind);
      if (!game.play(me, lead || game.think(1, 0, seed + n))) break;
    }
    game.close();
  }
  throw new Error(`no hand for: ${what.name}`);
}
/** The fewest taps after which everything else has come along, and the cards that are chosen then. */
function shortest(look, size, kind) {
  const ids = idsOf(look.hand);
  const answers = engine.answers(look.hand, look.level, look.last);
  const after = (taps) => taps.reduce((sel, id) => (sel.includes(id) ? sel : ((s) => [...s, ...arranging.certain(s, ids, look.level, answers, new Set())])([...sel, id])), []);
  const good = (sel) => {
    const all = sel.length === size ? engine.read(sel.map(arranging.cardOf), look.level, look.last) : [];
    return all.length === 1 && all[0].kind === kind;
  };
  for (const a of ids) if (good(after([a]))) return { taps: [a], n: size };
  for (const a of ids) for (const c of ids) if (good(after([a, c]))) return { taps: [a, c], n: size };
  return null;
}
const answers = (name, kind, size, more = () => true) => ({ name, ...find({ name, leads: kind }, (look) => {
  if (look.last?.kind !== kind || look.hand.length < 20) return null;
  const s = shortest(look, size, size === 4 ? Kind.Bomb : kind);
  return s && more(look, s) ? s : null;
}) });
const PLAYS = [
  answers('a pair', Kind.Pair, 2),
  answers('a triple', Kind.Triple, 3),
  answers('three with two', Kind.FullHouse, 5),
  answers('a straight', Kind.Straight, 5),
  // the wild card stands in the middle of it
  answers('a straight with the wild card', Kind.Straight, 5, (look, s) => look.hand.includes(wildOf(look)) && (() => {
    const ids = idsOf(look.hand);
    const all = [...s.taps, ...arranging.certain(s.taps, ids, look.level, engine.answers(look.hand, look.level, look.last), new Set())];
    return all.some((id) => arranging.cardOf(id) === wildOf(look));
  })()),
  answers('a bomb', Kind.Pair, 4),
];

/** A hand that leads, with five ranks in a row of which one has more than one card, and no bomb among them. */
const SLIDE = find({ name: 'five ranks in a row' }, (look) => {
  if (look.last || look.hand.length !== 27) return null;
  const by = (r) => look.hand.filter((c) => c < 52 && c >> 2 === r);
  for (let r = 1; r < 8; r++) {
    const ranks = [0, 1, 2, 3, 4].map((i) => by(r + i));
    if (r <= look.level && look.level <= r + 4) continue;
    if (ranks.every((g) => g.length > 0 && g.length < 4) && ranks.flat().length > 7) return { low: r };
  }
  return null;
});
/** One that leads and holds a triple and a pair, which are no bombs. */
const GROUP = find({ name: 'a triple and a pair' }, (look) => {
  if (look.last || look.hand.length !== 27) return null;
  const of = (n) => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].find((r) => r !== look.level && look.hand.filter((c) => c < 52 && c >> 2 === r).length === n);
  const [three, two] = [of(3), of(2)];
  return three && two ? { three, two } : null;
});
const USUAL = { arrange: 'rank', taste: 0, rising: false, levels: 'strength', front: 'left' };
/** What is chosen when these cards are tapped one after the other; the same twice in a row means two quick taps. */
const tapped = (look, ids, way = 'rank') => {
  const cols = arranging.arrange(idsOf(look.hand), [], look.level, { ...USUAL, arrange: way }, engine);
  const h = { cols, level: look.level, beats: !!look.last, answers: engine.answers(look.hand, look.level, look.last), plays: (c) => engine.read(c.map(arranging.cardOf), look.level, look.last).length > 0, flush: null };
  return [...ids.reduce(([now, was], id) => [arranging.tap(now, id, id === was, h), id], [arranging.NONE, -1])[0].chosen];
};
const is = (look, ids, kind) => { const all = engine.read(ids.map(arranging.cardOf), look.level, look.last); return all.length === 1 && all[0].kind === kind; };
/** Leads in which something comes along: a straight by its two ends, three with two by the triple and one card. */
const LEADS = [
  { name: 'leading a straight', kind: Kind.Straight, ...find({ name: 'a straight to lead' }, (look) => {
    if (look.last || look.hand.length !== 27) return null;
    const ids = idsOf(look.hand);
    for (const a of ids) for (const c of ids) if (rank(c) === rank(a) + 4 && is(look, tapped(look, [a, c]), Kind.Straight)) return { taps: [a, c] };
  }) },
  { name: 'leading three with two', kind: Kind.FullHouse, ...find({ name: 'three with two to lead' }, (look) => {
    if (look.last || look.hand.length !== 27) return null;
    const ids = idsOf(look.hand);
    for (const a of ids) if (tapped(look, [a, a]).length === 3) for (const c of ids) if (rank(c) !== rank(a) && is(look, tapped(look, [a, a, c]), Kind.FullHouse)) return { taps: [a, a, c] };
  }) },
];
/** A card of a straight that stands together, on top of a single one and for whoever leads. */
const five = (look) => look.hand.length > 20 && arranging.arrange(idsOf(look.hand), [], look.level, { ...USUAL, arrange: 'type' }, engine).find((c) => is({ ...look, last: null }, c.ids, Kind.Straight))?.ids;
const PART = find({ name: 'a card out of a straight', leads: Kind.Single }, (look) => {
  const id = look.last?.kind === Kind.Single && five(look)?.find((id) => tapped(look, [id], 'type').length === 1 && is(look, [id], Kind.Single));
  return id !== undefined && id !== false ? { id } : null;
});
const WHOLE = find({ name: 'a straight that stands together' }, (look) => {
  const ids = !look.last && five(look);
  return ids ? { id: ids[2] } : null;
});
const PAIR = find({ name: 'a pair out of a triple that stands together' }, (look) => {
  const three = !look.last && look.hand.length > 20 && arranging.arrange(idsOf(look.hand), [], look.level, { ...USUAL, arrange: 'type' }, engine).find((c) => is(look, c.ids, Kind.Triple));
  return three ? { ids: three.ids } : null;
});
/** After a round: whoever gives a tribute, and whoever has got one. */
const TRIBUTE = (() => {
  for (let seed = 1; ; seed++) {
    const game = engine.open(E.RULES, [seed, 77]);
    for (let n = 0; game.look(0).phase === Phase.Play; n++) game.play(game.look(0).current, game.think(1, 0, seed + n));
    game.next();
    const { tribute, phase } = game.look(0);
    const found = tribute.length === 1 && phase === Phase.Return && { game: save(game), ...tribute[0] };
    game.close();
    if (found) return found;
  }
})();

const b = await browser();

// ---- the panels, for either hand: what has to be beaten stays in sight where there is room, and the buttons always ----
for (const flat of [true, false]) for (const lefty of [false, true]) for (const size of [[568, 320], [844, 390], [1024, 768], [1180, 820], [820, 1180], [678, 466], [951, 669], [900, 600], [669, 951], [466, 678]]) {
  const name = `panels ${flat ? 'plain' : 'real'} ${lefty ? 'left' : 'right'} ${size.join('x')}`;
  const play = PLAYS[3], phone = Math.min(...size) < 500;
  const page = await sit(b, url, { ...play, size, prefs: { flat, lefty } });
  const { tap, at } = await fingers(page, name);
  await page.waitForTimeout(flat ? 1200 : 3500);
  const covered = (panel) => page.evaluate(([panel, phone]) => {
    const r = document.querySelector(panel).getBoundingClientRect(), stage = document.querySelector('canvas.world')?.stage;
    // on a phone held upright the table lies on its side
    const turned = !!document.querySelector('.turned'), to = ([x, y]) => (turned ? [innerWidth - y, x] : [x, y]);
    const on = ([x, y]) => x > r.left && x < r.right && y > r.top && y < r.bottom;
    const corners = (q) => [[q.left, q.top], [q.right, q.bottom], [q.left, q.bottom], [q.right, q.top]];
    const ends = r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight ? 1 : 0;
    if (!stage) return ends + [...document.querySelectorAll(phone ? '.acts button' : '.deep0 .card, .acts button')].flatMap((c) => corners(c.getBoundingClientRect())).filter(on).length;
    const seen = phone ? [] : [...stage.spots.values()].flatMap((s) => s.cards).map((c) => c.now.at.clone().project(stage.camera)).map((v) => to([((v.x + 1) / 2) * stage.size.w, ((1 - v.y) / 2) * stage.size.h]));
    return ends + [...seen, ...['play', 'pass', 'hint', 'sort'].map((d) => to([stage.discs[d].seen.x, stage.discs[d].seen.y]))].filter(on).length;
  }, [panel, phone]);
  const look = async (panel) => {
    await page.waitForSelector(panel);
    await page.waitForTimeout(700);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name.replaceAll(' ', '-')}-${panel.slice(1)}.png` });
    const n = await covered(panel);
    if (n) console.log(`  BAD ${name}: ${panel} covers ${n}`), errors.push(`${name}: ${panel} covers ${n} things that matter`);
  };
  if (flat) await tap(await at('ways', '.sort-button .icon-button'));
  else {
    const p = await at('sort');
    await page.mouse.move(...p), await page.mouse.down(), await page.waitForTimeout(600), await page.mouse.up();
  }
  await look('.sorter');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await page.click('.talk-button');
  await look('.talk');
  await page.context().close();
  console.log(name);
}

for (const flat of [true, false]) for (const size of [[568, 320], [1180, 820], [951, 669]]) {
  const name = `${flat ? 'plain' : 'real'} ${size.join('x')}`;
  const must = (ok, what) => ok || (console.log(`  BAD ${what}`), errors.push(`${name}: ${what}`));
  const start = async (o, prefs = {}) => {
    const page = await sit(b, url, { ...o, size, prefs: { flat, ...prefs } });
    const f = await fingers(page, name);
    await page.waitForTimeout(flat ? 1200 : 3500);
    const point = async (id) => (await f.hand()).find((c) => c.id === id).p;
    const sel = async () => (await page.waitForTimeout(450), page.$$eval('.hand .card.chosen', (all) => all.map((c) => +c.dataset.id)));
    const left = (n) => page.waitForFunction((n) => document.querySelectorAll('.hand .card').length === n, n, { timeout: 6000 }).then(() => true, () => false);
    return { page, ...f, point, sel, left };
  };
  const shot = (page, what) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/play-${name.replace(' ', '-')}-${what}.png` });

  // ---- an answer with as few taps as it takes ----
  for (const play of PLAYS) {
    const { page, point, sel, left, tap, at } = await start(play);
    for (const id of play.taps) await tap(await point(id)), await page.waitForTimeout(400);
    const got = await sel();
    must(got.length === play.n && play.taps.every((id) => got.includes(id)), `${play.name}: ${play.taps.length} taps choose ${got.length} cards, not ${play.n}`);
    must(engine.read(got.map(arranging.cardOf), play.look.level, play.look.last).length === 1, `${play.name}: what is chosen is no answer`);
    await shot(page, play.name.replaceAll(' ', '-'));
    if (play === PLAYS[0]) {
      // the same tap again takes back what it has brought
      await tap(await point(play.taps[0]));
      must(!(await sel()).length, 'the second tap does not take it all back');
      // whoever taps every card, as ever, has both
      for (const id of got) await tap(await point(id)), await page.waitForTimeout(400);
      must((await sel()).sort().join() === [...got].sort().join(), 'tapping both cards of a pair does not choose both');
      await page.keyboard.press('Escape');
      // with the keyboard: the rank and Enter
      const key = ['2', '3', '4', '5', '6', '7', '8', '9', '0', 'j', 'q', 'k', 'a'][rank(play.taps[0])];
      if (key) await page.keyboard.press(key), must((await sel()).length === play.n, `the key ${key} does not bring the other card: ${await sel()}`);
      if (key) await page.keyboard.press('Enter');
      else await tap(await point(play.taps[0])), await tap(await at('play', '.playing .main'));
    } else if (play === PLAYS[1]) await page.mouse.click(size[0] / 2, size[1] / 2, { button: 'right' });
    else await tap(await at('play', '.playing .main'));
    must(await left(play.look.hand.length - play.n), `${play.name} is not played`);
    await page.context().close();
  }

  // ---- a lead in which the rest goes without saying ----
  for (const play of LEADS) {
    const { page, point, sel, left, tap, at } = await start(play);
    for (const [i, id] of play.taps.entries()) {
      const p = i && id === play.taps[i - 1] ? null : await point(id);
      if (play.taps[i + 1] === id) await tap(p), await tap(p);
      else if (p) await tap(p);
      if (p) await page.waitForTimeout(450);
    }
    const got = await sel();
    must(is(play.look, got, play.kind), `${play.name}: ${play.taps.length} taps choose ${got.length} cards, and not what is meant`);
    await shot(page, play.name.replaceAll(' ', '-'));
    await tap(await at('play', '.playing .main'));
    must(await left(22), `${play.name} is not played`);
    await page.context().close();
  }

  // ---- combinations that stand together: whole for whoever leads, and a single card on top of a single card ----
  for (const lefty of [false, true]) {
    const hand = lefty ? ', with the left hand' : '';
    const a = await start(PART, { arrange: 'type', lefty });
    await a.tap(await a.point(PART.id));
    must((await a.sel()).join() === `${PART.id}`, `a card out of a straight does not come alone on top of a single card${hand}`);
    await a.tap(await a.at('play', '.playing .main'));
    must(await a.left(PART.look.hand.length - 1), `the card out of the straight is not played${hand}`);
    await a.page.context().close();
    const w = await start(WHOLE, { arrange: 'type', lefty });
    for (const n of [5, 1, 0, 5, 1]) {
      await w.tap(await w.point(WHOLE.id));
      const got = (await w.sel()).length;
      must(got === n, `tapped again and again, a straight that stands together has ${got} cards chosen, not ${n}${hand}`);
    }
    await shot(w.page, `one-of-five${lefty ? '-left' : ''}`);
    await w.tap(await w.at('play', '.playing .main'));
    must(await w.left(WHOLE.look.hand.length - 1), `one card out of a straight is not led${hand}`);
    await w.page.context().close();
    const p = await start(PAIR, { arrange: 'type', lefty });
    for (const [i, id] of PAIR.ids.entries()) {
      await p.tap(await p.point(id));
      const got = (await p.sel()).length;
      must(got === [3, 2, 3][i], `${i + 1} cards of a triple tapped: ${got} are chosen${hand}`);
    }
    await p.page.context().close();
  }

  // ---- sliding over five ranks, in one row ----
  {
    const { page, hand, drag, sel, tap } = await start(SLIDE, { shape: 'fan' });
    const cards = await hand();
    const over = (lo, hi) => cards.filter((c) => rank(c.id) >= lo && rank(c.id) <= hi && c.id < 104);
    const slide = async (list) => {
      await drag(list[0].p, list.at(-1).p, 0);
      return sel();
    };
    const five = await slide(over(SLIDE.low, SLIDE.low + 4));
    must(five.length === 5 && new Set(five.map(rank)).size === 5, `sliding over five ranks chooses ${five.length} cards`);
    must(five.every((id) => over(SLIDE.low, SLIDE.low + 4).some((c) => c.id === id)), 'sliding chooses a card that the finger did not pass');
    await page.keyboard.press('Escape');
    // four ranks are no straight: just what the finger went over, as ever
    const four = over(SLIDE.low, SLIDE.low + 3);
    const got = await slide(four);
    const passed = new Set(got);
    must(got.length === four.length && four.every((c) => passed.has(c.id)) || engine.read(got.map(arranging.cardOf), SLIDE.look.level, null).length, `sliding over four ranks chooses ${got.length} of ${four.length}`);
    // and with something chosen before, nothing is left out either
    await page.keyboard.press('Escape');
    await tap(cards.at(-1).p);
    await page.waitForTimeout(400);
    const all = over(SLIDE.low, SLIDE.low + 4);
    const more = await slide(all);
    must(all.every((c) => more.includes(c.id)), 'sliding leaves cards out though others were chosen before');
    await page.context().close();
  }

  // ---- part of a group is played out of an order made by hand ----
  {
    const { page, hand, drag, tap, sel, at, point, order, left } = await start(GROUP);
    const before = await hand();
    await drag(before.at(-1).p, [before[0].p[0] - 4, before[0].p[1]]);
    const of = (r) => before.filter((c) => c.id < 104 && rank(c.id) === r).map((c) => c.id);
    for (const id of [...of(GROUP.three), ...of(GROUP.two)]) await tap(await point(id)), await page.waitForTimeout(420);
    await tap(await at('group', '.sorting .quiet:last-child'));
    await page.waitForTimeout(700);
    const made = await order();
    must(made.fixed?.some((c) => c.own && c.ids.length === 5), 'five cards are not put together');
    const pair = of(GROUP.two);
    // two quick taps take one card out of it, one more the other
    const one = await point(pair[0]);
    await tap(one);
    await tap(one);
    must((await sel()).join() === `${pair[0]}`, 'two quick taps do not choose the one card');
    await tap(await point(pair[1]));
    must((await sel()).length === 2, 'the other one does not come with a tap');
    await tap(await at('play', '.playing .main'));
    must(await left(25), 'the pair is not played');
    await page.waitForTimeout(600);
    const now = await order();
    const line = (cols) => cols.flatMap((c) => c.ids).filter((id) => !pair.includes(id)).join();
    must(now.fixed && line(now.fixed) === line(made.fixed), 'the other cards move when a part of a group is played');
    must(now.fixed?.some((c) => c.own && c.ids.length === 3), 'the triple is no group any more');
    await page.context().close();
  }

  // ---- a tribute, and the card for it ----
  for (const [who, me] of [['giver', TRIBUTE.from], ['taker', TRIBUTE.to]]) {
    const { page, hand, drag, tap, at, order, left, point } = await start({ game: TRIBUTE.game, me, pace: who === 'giver' ? 5 : 300 });
    const n = (await hand()).length;
    const cards = await hand();
    await drag(cards.at(-1).p, [cards[0].p[0] - 4, cards[0].p[1]]);
    const made = (await order()).fixed;
    must(made, `${who}: the card was not moved`);
    if (who === 'taker') {
      const id = await page.$$eval('.hand .card:not(.barred)', (all) => +all.at(-1).dataset.id);
      await tap(await point(id));
      await page.waitForTimeout(400);
      await tap(await at('play', '.playing .main'));
    }
    must(await page.waitForFunction((n) => document.querySelectorAll('.hand .card').length !== n, n, { timeout: 25000 }).then(() => true, () => false), `${who}: no card comes or goes`);
    await page.waitForTimeout(900);
    const now = (await order()).fixed;
    const both = (cols, other) => cols.flatMap((c) => c.ids).filter((id) => other.some((c) => c.ids.includes(id))).join();
    must(now && both(now, made) === both(made, now), `${who}: the order made by hand is lost`);
    must(Math.abs(now.flatMap((c) => c.ids).length - n) === 1, `${who}: ${now.flatMap((c) => c.ids).length} cards after ${n}`);
    await shot(page, who);
    await page.context().close();
  }
  console.log(name);
}
await b.close();
console.log([...PLAYS, ...LEADS].map((p) => `${p.name} in ${p.taps.length + 1}`).join(', '));
done('play');
