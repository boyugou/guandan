// Every occasion at which the faces of cards are seen in a match, made by the engine, and how much is seen of them then.
import { E, engine } from './fingers.mjs';
import { open } from './player.mjs';

const NAMES = ['我', '阿庄', '小丁', '大伟', '小雨', '安安'];
/** What somebody would do who throws off whatever they can, long plays first. */
const long = (g) => g.legal().filter((m) => m.kind !== E.Kind.Pass).sort((a, b) => b.cards.length - a.cards.length)[0] ?? g.legal()[0];
/** Plays on until `is` says so, or null. */
const until = (g, is, how = long, most = 400) => {
  for (let i = 0; i < most; i++) {
    const at = g.look(0);
    if (is(at)) return at;
    if (at.phase >= E.Phase.RoundOver) { if (at.phase === E.Phase.MatchOver) return null; g.next(); } else if (!g.play(at.current, how(g))) return null;
  }
  return null;
};

/** For four or six people: name of the occasion, the scene, and what is done then. */
export function occasions(people) {
  const out = [];
  const rules = { ...E.RULES, people };
  const add = (name, look, more = {}) => out.push({ name, look, people, rules, ...more });
  const first = (what, is, how, make) => {
    for (let seed = 1; seed < 300; seed++) {
      const g = engine.open(rules, [seed * 7, 77]);
      const at = until(g, (l) => is(l, g), how);
      const made = at && make(g, at);
      g.close();
      if (made !== null && at) return;
    }
    throw new Error(`no deal with ${what}`);
  };
  // whoever got a tribute gives one back: seen by them, by the one who waits for it, and after it has come
  first('giving back', (l) => l.phase === E.Phase.Return, long, (g, at) => {
    const me = at.current, mine = g.look(me);
    if (!mine.give || mine.give.length < 4) return null;
    add('giving back', mine);
    add('giving back, one chosen', mine, { give: true });
    add('waiting for what is given back', g.look(mine.tribute.find((t) => t.to === me).from));
    while (g.look(0).phase === E.Phase.Return) g.play(g.look(0).current, g.legal().at(-1));
    add('tribute over, one leads', g.look(g.look(0).current));
    add('tribute over, another leads', g.look(me === g.look(0).current ? (me + 1) % people : me));
  });
  const trick = (name, kinds, most = 99) => first(name, (l) => l.log.length === people && l.log.every(({ m }) => kinds.includes(m.kind)), (g) => {
    const all = g.legal().filter((m) => kinds.includes(m.kind) && m.cards.length <= most).sort((a, b) => b.cards.length - a.cards.length || a.key - b.key);
    return all[0] ?? g.legal()[0];
  }, (g, at) => {
    add(name, g.look(at.current));
    if (kinds[0] !== E.Kind.Bomb) add(`${name}, hint`, g.look(at.current), { press: '提示' });
  });
  const K = E.Kind;
  trick('single cards', [K.Single]);
  trick('full houses', [K.FullHouse]);
  first('a trick while all talk', (l) => l.log.length === people, long, (g, at) => add('all talk', g.look(at.current), { talk: true }));
  // the longest there are come so seldom that they are put into the trick
  first('a trick with the longest plays', (l) => l.log.length === people, long, (g, at) => {
    const look = structuredClone(g.look(at.current));
    const flush = [30, 34, 38, 42, 46], nine = [20, 20, 20, 21, 21, 22, 22, 23, 23].slice(0, people > 4 ? 9 : 8);
    const plays = [[E.Kind.Straight, 10, [33, 35, 36, 40, 46]], [E.Kind.StraightFlush, 11, flush], [E.Kind.Tube, 8, [24, 25, 29, 31, 32, 35]], [E.Kind.Bomb, 5, nine], [E.Kind.FullHouse, 8, [33, 34, 35, 2, 3]], [E.Kind.Bomb, 8, [32, 33, 34, 35, 35, 32]]];
    look.log = look.log.map(({ p }, i) => { const [kind, key, cards] = plays[i]; return { p, m: { kind, key, cards } }; });
    look.last = look.log.at(-1).m;
    add('the longest plays', look);
  });
  trick('straights', [K.Straight, K.StraightFlush]);
  trick('tubes', [K.Tube]);
  first('bombs', (l) => l.log.filter(({ m }) => m.kind === K.Bomb).length >= 2 && l.last && l.log.at(-1).m.kind === K.Bomb && l.last.cards.length >= (people > 4 ? 7 : 6), (g) => {
    const all = g.legal().filter((m) => m.kind === K.Bomb).sort((a, b) => a.cards.length - b.cards.length);
    return all[0] ?? g.legal()[0];
  }, (g, at) => add('bombs', g.look(at.current)));
  first('few cards left', (l) => l.phase === E.Phase.Play && l.left.every((n) => n === null || n < 14) && l.last, (g) => g.legal()[1] ?? g.legal()[0], (g, at) => add('few cards left', g.look(at.current)));
  first('the past', (l) => l.leads.length > 3 && l.log.slice(l.leads[2], l.leads[3]).some(({ m }) => m.cards.length > 5), long, (g, at) => add('an earlier trick', g.look(at.current), { past: true }));
  first('the end of a round', (l) => l.phase === E.Phase.RoundOver, (g) => g.legal()[1] ?? g.legal()[0], (g) => add('the end of a round', g.look(0), { press: '看剩下的牌' }));
  return out;
}

/** The end of a round after which `many` cards are paid, and what follows until all have been given back, as the `n`th seat sees it. */
export function tribute(people, many, n) {
  for (let seed = 1 + n * 40; seed < 4000; seed++) {
    const g = engine.open({ ...E.RULES, people }, [seed, 77]), me = n % people;
    try {
      const before = until(g, (l) => l.phase >= E.Phase.RoundOver, seed % 2 ? long : () => g.legal()[0]) && g.look(me);
      if (before?.phase !== E.Phase.RoundOver) continue;
      g.next();
      const after = [g.look(me)];
      if (after[0].tribute.length !== many) continue;
      while (g.look(0).phase === E.Phase.Return) g.play(g.look(0).current, g.legal().at(-1)), after.push(g.look(me));
      return { before, after };
    } finally { g.close(); }
  }
  throw new Error(`no round after which ${many} are paid`);
}

/** A page at which these are seen, one after the other. */
export async function guest(b, url, prefs, options = {}) {
  let line, turn = 100, last;
  const scene = ({ look, people, rules }) => ({
    seats: NAMES.slice(0, people).map((name, i) => ({ kind: 'person', id: `p${i}`, name, face: i, here: true, host: i === 1, auto: false, place: i, loud: true })),
    settings: { rules, clock: 0, recall: 'all', chat: true }, me: look.me, host: false, left: null, turn: ++turn, ready: [], story: { rounds: [], bomb: null }, look,
  });
  const send = (o) => line.send(JSON.stringify({ at: 'scene', scene: scene(o) }));
  const page = await open(b, `${url}#join`, { hasTouch: true, ...options, prefs: { name: '我', sound: 0, music: 0, voice: 0, counter: false, ...prefs } });
  await page.routeWebSocket(/\/ws$/, (ws) => { line = ws; ws.onMessage((m) => JSON.parse(m).do === 'hello' && send(last)); });
  const still = () => page.waitForFunction(() => {
    const s = document.querySelector('canvas.world')?.stage;
    if (!s) return document.querySelector('.hand, .table') && !document.getAnimations().some((a) => a.playState === 'running' && a.effect.getComputedTiming().iterations < 9);
    return !s.dealing && !s.busy && [...s.deck.cards].every((c) => !c.flight && c.now.at.distanceTo(c.goal.at) < 0.03);
  }, null, { timeout: 25000 }).catch(() => {});
  return { page, still, tell: send, async show(o) {
    const joined = !!last;
    last = o;
    // each is another round for the page
    o.look = { ...o.look, round: o.look.round + turn };
    if (!joined) await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.includes('进房间')).click());
    else await page.evaluate(() => document.querySelector('.sheet [aria-label="关闭"], .sheet .close')?.click()), send(o);
    await page.waitForTimeout(600);
    await still();
    await page.waitForTimeout(500);
    if (o.give) await page.evaluate((cards) => [...document.querySelectorAll('.hand [data-id], button[data-id]')].find((c) => cards.includes(c.dataset.id < 108 ? c.dataset.id >> 1 : c.dataset.id - 108))?.click(), o.look.give.slice(1));
    if (o.press) await page.evaluate((t) => [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === t)?.click(), o.press);
    if (o.talk) for (let seat = 0; seat < o.people; seat++) line.send(JSON.stringify({ at: 'write', seat, text: '这把牌打得可真是漂亮，佩服佩服' }));
    if (o.past) await page.evaluate(() => document.querySelector('.look-back button').click());
    await page.waitForTimeout(700);
    await still();
  } };
}

/**
 * In the page: of every face that is seen, how much of its rank and suit is hidden and how large the suit is, in px of the
 * page. One of the two corners is enough. On the real table the cards are followed from the eye; whatever the page paints over
 * them counts as well.
 */
export const faces = () => {
  const out = [];
  const style = document.createElement('style');
  style.textContent = '* { pointer-events: auto !important }';
  document.head.append(style);
  const canvas = document.querySelector('canvas.world');
  const s = canvas?.stage;
  const paints = new Map();
  /** Whether an element of the page paints something at its place that hides what is behind it. */
  const solid = (e) => {
    if (!paints.has(e)) {
      const c = getComputedStyle(e);
      const a = /rgba\(.*, ([\d.]+)\)/.exec(c.backgroundColor);
      const filled = c.backgroundColor !== 'transparent' && (!a || +a[1] > 0.15) || c.backgroundImage !== 'none' || e instanceof SVGElement;
      paints.set(e, filled && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && +c.opacity > 0.2);
    }
    return paints.get(e);
  };
  const turned = !!document.querySelector('.turned');
  const grid = [-0.92, -0.5, 0, 0.5, 0.92];
  // ---- faces of the page ----
  for (const card of document.querySelectorAll('.card')) {
    if (!card.querySelector('.index') || !card.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const row = { name: card.ariaLabel || card.className.replace(/card|red|black/g, '').trim() + card.querySelector('.index').textContent, where: card.closest('.hand') ? 'hand' : card.closest('.sheet') ? 'sheet' : card.closest('.tribute') ? 'tribute' : card.closest('.rest, .open-hand') ? 'rest' : 'play', rank: 0, suit: 0, size: null };
    for (const part of card.querySelectorAll('.index b, .index svg')) {
      const r = part.getBoundingClientRect();
      const svg = part.tagName !== 'B';
      let n = 0;
      // letters do not fill their line
      for (const x of grid) for (const y of grid) {
        const top = document.elementsFromPoint(r.left + r.width * (0.5 + x * 0.42), r.top + r.height * (0.5 + y * (svg ? 0.42 : 0.3))).find((e) => card.contains(e) || solid(e));
        if (!top || !(card.contains(top))) n++;
      }
      row[svg ? 'suit' : 'rank'] = n / 25;
      if (svg) row.size = (turned ? r.height : r.width) * 0.92;
    }
    out.push(row);
  }
  // ---- cards of the real table ----
  if (s && s.view === 'table' && !canvas.hidden) {
    const v3 = s.camera.position.constructor;
    s.camera.updateMatrixWorld();
    const all = [...s.deck.cards].filter((c) => c.fade > 0.3 && c.now.size > 0.05);
    const of = new Map();
    for (const [, c] of s.hand) of.set(c, 'hand');
    for (const [at, { cards }] of s.spots) for (const c of cards) of.set(c, `play ${at}`);
    for (const c of all) c.inv_ = c.now.turn.clone().invert(), c.eye_ = s.camera.position.clone().sub(c.now.at).applyQuaternion(c.inv_).divideScalar(c.now.size);
    const box = canvas.getBoundingClientRect();
    for (const c of all) {
      // face up: the eye is before it
      if (c.cell === 54 || c.eye_.z < 0) continue;
      if (c.cell > 54 && c.cell < 63) continue;
      // nor do the cards of the path to the ace say anything by their suits
      if (!of.has(c) && (s.pile.includes(c) || s.over_)) continue;
      const joker = c.cell === 52 || c.cell === 53, wild = c.cell >= 63;
      const print = c.besideTo ? c.next ?? c.corner : null;
      // the large corner of what lies on the table: see `large` in card.ts
      const tall = print?.[2] >= 1000 ? print[2] - 1000 : 0;
      const side = tall ? null : print;
      const k = side && Math.min(side[1], 44 / (wild ? 50.5 : 39.5));
      const mid = tall && 9 + 35 * Math.max(print[0], print[1]);
      const r0 = tall && (wild ? 41 * 1.1 : 56) * print[0] * tall;
      const t = tall && (wild ? [Math.min(print[1], 1.45), Math.min(print[1], 1.45) * Math.min(tall, 1.15)] : [print[1], print[1] * tall]);
      const parts = tall ? (joker ? [[mid, 12 + 88 * print[0] * tall, 30 * print[0], 80 * print[0] * tall]]
        : [[mid, 12 + r0, 31 * print[0], r0 * 0.93], wild ? [mid, 12 + 2 * r0 + 3 + 23 * t[1], 19 * t[0], 19 * t[1]] : [mid, 12 + 2 * r0 + 3 + 39.5 * t[1], 32 * t[0], 34 * t[1]]])
        : joker ? (side ? [[11 + 33 * side[0], 54, 30 * side[0], 40 * side[0]]] : [[43, 100, 30, 78]])
        : side ? [[11 + 32.5 * side[0], 54, 31 * side[0], 52 * side[0]], [side[2], wild ? 54 - 27 * k : 54, (wild ? 19 : 32) * k, (wild ? 19 : 34) * k]]
        : wild ? [[42, 49, 30, 36], [43, 112, 19, 19]] : [[42, 69, 31, 52], [43, 162, 32, 34]];
      const see = (u, v, turn) => {
        const p = new v3(((turn ? 384 - u : u) / 384 - 0.5) * 5.8, (0.5 - (turn ? 556 - v : v) / 556) * 8.4, 0.03).applyQuaternion(c.now.turn).multiplyScalar(c.now.size).add(c.now.at);
        const q = p.clone().project(s.camera);
        const [x, y] = [(1 + q.x) / 2 * s.size.w, (1 - q.y) / 2 * s.size.h];
        return { p, x, y };
      };
      const hidden = ([u, v, a, h], turn) => {
        let n = 0;
        for (const x of grid) for (const y of grid) {
          const { p, x: px, y: py } = see(u + x * a, v + y * h, turn);
          let bad = px < 0 || py < 0 || px > s.size.w || py > s.size.h || Object.values(s.discs).some((d) => d.shown && d.size > 0.3 && Math.hypot(d.seen.x - px, d.seen.y - py) < d.seen.r);
          for (const o of all) if (!bad && o !== c) {
            const here = p.clone().sub(o.now.at).applyQuaternion(o.inv_).divideScalar(o.now.size);
            if (here.z * o.eye_.z >= 0) continue;
            here.lerp(o.eye_, here.z / (here.z - o.eye_.z));
            bad = Math.abs(here.x) < 2.88 && Math.abs(here.y) < 4.18;
          }
          if (!bad) {
            const [l, t] = turned ? [box.right - py, box.top + px] : [box.left + px, box.top + py];
            for (const e of document.elementsFromPoint(l, t)) {
              if (e === canvas) break;
              if (solid(e)) { bad = true; break; }
            }
          }
          if (bad) n++;
        }
        return n / 25;
      };
      const [rank, suit] = parts;
      // the other corner only counts where it can be read: it stands on its head
      const r = Math.min(hidden(rank), side ? 1 : hidden(rank, true));
      const h = suit ? Math.min(hidden(suit), side ? 1 : hidden(suit, true)) : 0;
      let size = null;
      if (suit) { // wide and high: aslant it is flatter than it is printed
        const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
        size = Math.sqrt(far(see(suit[0] - suit[2], suit[1]), see(suit[0] + suit[2], suit[1])) * far(see(suit[0], suit[1] - suit[3]), see(suit[0], suit[1] + suit[3]))); }
      out.push({ id: [...s.deck.cards].indexOf(c), name: `${wild ? 'wild' : joker ? 'joker' : '♠♥♣♦'[c.cell & 3] + ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'][c.cell >> 2]}`, where: of.get(c) ?? 'shown', many: s.spots.get(Number(of.get(c)?.slice(5)))?.cards.length ?? 1, rank: r, /* the heart of the wild card tells nothing new, and what it stands for is written there */ suit: wild ? 0 : h, size: wild ? null : size });
    }
  }
  style.remove();
  return out;
};
