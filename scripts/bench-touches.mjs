// How many touches it takes to choose what one wants to play, over hands from matches of the players, without a page:
// the taps are those of src/ui/arrange.ts. "Wants" is what a player of level 6 plays in that place.
//
//   node scripts/slots.mjs --cpu node scripts/bench-touches.mjs [matches for each set of rules] [file that keeps the hands]
//
// fewest: somebody who knows every trick (two quick taps too). longest: the most that it can take somebody who taps, in
// whatever order, cards of the play that are not chosen yet, and takes away one by one what should not have come.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { runnerImport } from 'vite';

const from = (path) => new URL(`../${path}`, import.meta.url).pathname;
const { Engine, Kind, Phase, RULES } = (await runnerImport(from('src/engine/engine.ts'))).module;
const { arrange, cardOf, meant, NONE, tap } = (await runnerImport(from('src/ui/arrange.ts'))).module;
const engine = await Engine.start(readFileSync(from('src/engine/brain.wasm')));
const [matches = '2', file] = process.argv.slice(2);

function gather() {
  if (!engine.learn(readFileSync(from('src/nets/brain.bin')))) throw new Error('no network');
  const all = [];
  for (const [n, rules] of [{}, { bunched: true }, { tribute: false }, { aceDouble: true, ace: 2 }].entries()) for (let m = 0; m < +matches; m++) {
    const game = engine.open({ ...RULES, ...rules }, [100 * n + m + 1, 2027]);
    for (let i = 0; i < 6000; i++) {
      const { phase, current } = game.look(0);
      if (phase === Phase.MatchOver) break;
      if (phase === Phase.RoundOver) { game.next(); continue; }
      const move = game.think(6, 0, i + 1);
      const look = game.look(current);
      if (phase === Phase.Play && move.kind !== Kind.Pass) all.push({ hand: look.hand, level: look.level, last: look.last, move, rules: n });
      if (!game.play(current, move)) throw new Error('not legal');
    }
    game.close();
  }
  return all;
}
const decisions = file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : gather();
if (file && !existsSync(file)) writeFileSync(file, JSON.stringify(decisions));

const name = (c) => (c > 51 ? ['joker', 'JOKER'][c - 52] : `${'23456789TJQKA'[c >> 2]}${'shcd'[c & 3]}`);
function measure({ hand, level, last, move }, way) {
  const ids = hand.map((c, i) => c * 2 + (hand.indexOf(c) === i ? 0 : 1));
  const habits = { arrange: way, taste: 0, rising: false, levels: 'strength', front: 'left' };
  const cols = arrange(ids, [], level, habits, engine);
  const h = { cols, hand: ids, level, answers: engine.answers(hand, level, last), beats: !!last, plays: (c) => engine.read(c.map(cardOf), level, last).length > 0, flush: null };
  // any card of a rank will do, but for the wild card, and in a straight flush
  const kind = (c) => (c === level * 4 + 1 || c > 51 || move.kind === Kind.StraightFlush ? c : 100 + (c >> 2));
  const need = new Map();
  for (const c of move.cards) need.set(kind(c), (need.get(kind(c)) ?? 0) + 1);
  const kinds = new Map(ids.map((id) => [id, kind(cardOf(id))]));
  const state = (sel) => {
    const left = new Map(need);
    for (const id of sel) left.set(kinds.get(id), (left.get(kinds.get(id)) ?? 0) - 1);
    return left;
  };
  const key = (c) => JSON.stringify(c, (_, v) => (v instanceof Set ? [...v].sort((a, b) => a - b) : v));
  /** What one would tap next: what is missing, or what is too much. */
  const next = (c) => {
    const left = state(c.chosen);
    return ids.filter((id) => (c.chosen.has(id) ? left.get(kinds.get(id)) < 0 : (left.get(kinds.get(id)) ?? 0) > 0));
  };
  const memo = new Map();
  const longest = (c) => {
    const k = key(c);
    if (memo.has(k)) return memo.get(k);
    memo.set(k, { n: Infinity, path: [] }); // met again on the way: it goes round in circles
    let worst = { n: 0, path: [], back: 0 };
    for (const id of next(c)) {
      const off = c.chosen.has(id);
      const w = longest(tap(c, id, false, h));
      if (w.n + 1 > worst.n) worst = { n: w.n + 1, path: [(off ? '-' : '') + name(cardOf(id)), ...w.path], back: (w.back ?? 0) + off };
    }
    memo.set(k, worst);
    return worst;
  };
  const fewest = () => {
    let now = [[NONE, -1]];
    const seen = new Set();
    for (let n = 0; n < 30; n++) {
      const then = [];
      for (const [c, by] of now) {
        const taps = next(c);
        if (!taps.length) return n;
        // where too much is chosen, also the cards that are to stay
        if (taps.some((id) => c.chosen.has(id))) taps.push(...ids.filter((id) => c.chosen.has(id) && need.has(kinds.get(id)) && id !== by));
        for (const id of by >= 0 ? [...taps, by] : taps) {
          const d = tap(c, id, id === by, h), k = `${key(d)} ${id === by ? -1 : id}`;
          if (!seen.has(k)) seen.add(k), then.push([d, id === by ? -1 : id]);
        }
      }
      now = then;
    }
    return Infinity;
  };
  /** A finger that goes over cards of ranks side by side, one of each or all of them, chooses what one wants. */
  const slide = () => way === 'rank' && cols.some((_, i) => cols.slice(i, i + 5).some((_, n) => {
    const over = cols.slice(i, i + n + 1).filter((c) => c.ids.length);
    return [over.map((c) => c.ids.slice(0, 1)), over.map((c) => c.ids)].some((some) => !next({ chosen: new Set(meant(some.flat(), h.plays)) }).length);
  }));
  /** Of six orders in which each card of the play is tapped once: how many end with other cards. */
  const pool = [...ids], these = move.cards.map((c) => pool.splice(pool.findIndex((id) => cardOf(id) === c), 1)[0]);
  const wrong = Array.from({ length: 6 }, () => these.map((id) => [Math.random(), id]).sort((a, b) => a[0] - b[0]).reduce((c, [, id]) => tap(c, id, false, h), NONE).chosen)
    .filter((c) => c.size !== these.length || these.some((id) => !c.has(id))).length;
  const taps = fewest();
  return { few: taps, slid: taps > 1 && slide() ? 1 : taps, long: longest(NONE), each: move.cards.length, wrong };
}

const share = (x, n) => `${((100 * x) / n).toFixed(1)}%`.padStart(6);
const spread = (v) => [1, 2, 3, 4, 5, 6].map((n) => `${n}:${share(v.filter((x) => (n < 6 ? x === n : x > 5)).length, v.length)}`).join(' ') + `  mean ${(v.reduce((a, b) => a + Math.min(b, 30), 0) / v.length).toFixed(2)}`;
console.log(`${decisions.length} plays; levels ${[...new Set(decisions.map((d) => d.level))].sort((a, b) => a - b).map((l) => '23456789TJQKA'[l]).join('')}; the wild card in hand in ${share(decisions.filter((d) => d.hand.includes(d.level * 4 + 1)).length, decisions.length)}, played in ${share(decisions.filter((d) => d.move.cards.includes(d.level * 4 + 1)).length, decisions.length)}`);
for (const way of ['rank', 'type', 'suit']) for (const leads of [false, true]) {
  const all = decisions.filter((d) => !d.last === leads).map((d) => ({ ...d, ...measure(d, way) }));
  const many = all.filter((d) => d.each > 1);
  console.log(`\n== by ${way}, ${leads ? 'leading' : 'answering'}: ${all.length} plays, ${many.length} of more than one card`);
  for (const [what, list] of [['all', all], ['more than one card', many]]) {
    console.log(` ${what}\n  one tap a card  ${spread(list.map((d) => d.each))}\n  fewest          ${spread(list.map((d) => d.few))}${way === 'rank' ? `\n  or sliding      ${spread(list.map((d) => d.slid))}` : ''}\n  longest         ${spread(list.map((d) => d.long.n))}`);
  }
  const back = all.filter((d) => d.long.back), more = all.filter((d) => d.long.n > d.each), ever = all.filter((d) => d.long.n === Infinity);
  console.log(`  something may have to be put back: ${share(back.length, all.length)}; longest is more than one tap a card: ${share(more.length, all.length)}; never ends: ${ever.length}; fewest is more: ${all.filter((d) => d.few > d.each).length}\n  each card tapped once ends with others: of several cards ${share(many.reduce((n, d) => n + d.wrong, 0), many.length * 6)}, of one ${share(all.filter((d) => d.each === 1 && d.wrong).length, all.length - many.length)}`);
  for (const k of new Set(all.map((d) => d.move.kind))) {
    const of = all.filter((d) => d.move.kind === k), mean = (f) => (of.reduce((n, d) => n + Math.min(30, f(d)), 0) / of.length).toFixed(2);
    console.log(`  ${Kind[k].padEnd(14)}${String(of.length).padStart(5)}  cards ${mean((d) => d.each)}  fewest ${mean((d) => d.few)}  longest ${mean((d) => d.long.n)}  more than cards ${share(of.filter((d) => d.long.n > d.each).length, of.length)}`);
  }
  const over = (d) => d.long.n - d.each;
  const ten = [...all].sort((a, b) => (over(b) === over(a) ? 0 : over(b) - over(a)) || b.long.n - a.long.n || b.few - a.few).slice(0, 10);
  if (way !== 'suit') for (const d of ten) console.log(`   ${d.long.n} for ${d.each}, fewest ${d.few}: level ${'23456789TJQKA'[d.level]}, ${d.last ? `on ${Kind[d.last.kind]} ${d.last.cards.map(name).join(' ')}, ` : ''}plays ${Kind[d.move.kind]} ${d.move.cards.map(name).join(' ')}, taps ${d.long.path.slice(0, 12).join(' ')}\n      from ${d.hand.map(name).join(' ')}`);
}
