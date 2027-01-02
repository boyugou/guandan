// Nothing at the real table goes through anything else where one sees it: cards in the air and in every hand, the eggs with
// their hats, what stands in the places, the discs. Whole rounds are played by the engine, and the picture goes on step by
// step under the test, which measures the real triangles against each other: how deep, for how many pictures, and how much
// of the line in which two things meet the camera sees. What is hidden is no fault, nor is what rests on the table.
//   node tests/browser/solid.mjs [address]   only=round,places   SHOTS=folder: pictures of the worst   TABLE=1: all of it
// Hops, looks and dances are left to chance, but to the same chance in every run: SEED=3 tries another one.
//   only=chances SEEDS=40   many of them, with other outfits each time, for what stands on the table alone
import { mkdirSync, writeFileSync } from 'node:fs';
import { runnerImport } from 'vite';
import { E, engine } from './fingers.mjs';
import { browser, done, errors, open, say } from './player.mjs';
import { measure } from './solids.mjs';

const { LAST, SETS } = (await runnerImport(new URL('../../src/looks.ts', import.meta.url).pathname)).module;

const args = process.argv.slice(2);
const url = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5199/';
const only = args.find((a) => a.startsWith('only='))?.slice(5).split(',');
const shots = process.env.SHOTS;
/** What is left to chance in the page, and which of them failed. */
const chance = Number(process.env.SEED ?? 0);
if (shots) mkdirSync(shots, { recursive: true });
/** In cm and px: less than this is the play of a hinge, not a cut. So many pictures, of 60 a second, are not noticed either. */
const LEAST = { depth: 0.1, seen: 4, long: 3 };

let seed = 1;
const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);

/** Every scene of a match as one seat sees it: `skip` rounds are played unseen, then `rounds` are told. */
function match({ people, from, skip = 0, rounds = 1, rules = {}, bombs = 0.25 }) {
  seed = from;
  const g = engine.open({ ...E.RULES, people, ...rules }, [from, 77]);
  const out = [];
  for (let r = 0; r < skip + rounds; r++) {
    const told = r >= skip;
    for (let look = g.look(0); ; ) {
      if (told) out.push(look);
      if (look.phase >= E.Phase.RoundOver) break;
      const all = g.legal();
      const real = all.filter((m) => m.kind !== E.Kind.Pass);
      const strong = real.filter((m) => m.kind === E.Kind.Bomb || m.kind === E.Kind.StraightFlush || m.kind === E.Kind.JokerBomb);
      const soft = real.filter((m) => !strong.includes(m));
      // what goes is played more often than not, the longer plays too, and a bomb now and then
      const from = strong.length && random() < bombs ? strong : soft.length && (look.last === null || random() < 0.75) ? soft : all.filter((m) => m.kind === E.Kind.Pass).concat(soft.length ? [] : real).slice(0, 1);
      const long = Math.max(...from.map((m) => m.cards.length));
      const pick = look.last === null && random() < 0.6 ? from.filter((m) => m.cards.length === long) : from;
      if (!g.play(look.current, pick[Math.floor(random() * Math.min(pick.length, 8))])) throw new Error('not legal');
      look = g.look(0);
    }
    if (g.look(0).phase === E.Phase.MatchOver) break;
    g.next();
  }
  g.close();
  return out;
}

const b = await browser();
const names = ['我', '阿庄', '小丁', '大伟', '小雨', '安安'];
/** A page as a guest, whose table is this test. */
async function guest({ people, looks = [], place = 'yard', size: [width, height] = [844, 390], prefs = {}, rules = {}, bare = false }) {
  let line;
  const seats = names.slice(0, people).map((name, i) => ({ kind: 'person', id: `p${i}`, name, face: (i + 3) % 8, ...(looks[i] && { look: looks[i] }), here: true, host: i === 1, auto: false, place: i, loud: true }));
  const settings = { rules: { ...E.RULES, people, ...rules }, clock: 0, recall: 'all', chat: true };
  let turn = 1;
  const tell = (look, more = {}, other) => line.send(JSON.stringify(other ?? { at: 'scene', scene: { seats, settings, me: 0, host: false, left: null, turn: ++turn, ready: [], story: { rounds: [], bomb: null }, look, ...more } }));
  const page = await open(b, `${url}#join`, { viewport: { width, height }, deviceScaleFactor: 2, prefs: { name: '我', place, voice: 0, sound: 0, music: 0, air: false, ...prefs } });
  // chance begins anew with every step of the test: what the page does by its own clock in between changes nothing
  await page.evaluate(() => { let n = 7; window.chance = (from) => (n = Math.imul(from + 1, 2654435761) >>> 0); Math.random = () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 2 ** 32); });
  let step = chance * 1e5;
  let hello;
  const met = new Promise((r) => (hello = r));
  await page.routeWebSocket(/\/ws$/, (ws) => { line = ws; ws.onMessage((m) => JSON.parse(m).do === 'hello' && hello()); });
  await page.evaluate((word) => [...document.querySelectorAll('button')].find((x) => x.textContent.includes(word)).click(), say('进房间'));
  await met;
  tell(null);
  await page.waitForFunction(() => document.querySelector('canvas.world')?.stage.view === 'room');
  if (!bare) await page.evaluate(measure, { ...LEAST, shots: !!shots });
  // the cards of the front page go by this clock as well: nobody is dealt cards while they still fade
  if (!bare) {
    await page.evaluate(() => { for (let i = 0; i < 60; i++) solid.step(); });
    await page.evaluate((from) => (chance(from), solid.begin()), step);
  } else await page.evaluate(() => {
    // what is drawn is looked at, and only the clock is the one of the test
    const s = document.querySelector('canvas.world').stage;
    s.away = true, cancelAnimationFrame(s.asked), clearTimeout(s.sleep);
    window.solid = { stage: s, go(seconds) { for (let i = 0; i < seconds * 60; i++) s.frame(s.last + 1000 / 60); } };
  });
  const t = {
    page, seats, tell,
    chance: () => ++step,
    /** The same as a run with that seed. */
    from: (seed) => (step = seed * 1e5),
    go: (seconds, every = 1) => page.evaluate(([s, every, from]) => (chance(from), solid.go(s, every)), [seconds, every, ++step]),
    async show(look, seconds, every) {
      tell(look);
      await page.waitForFunction(([n, phase, current, round]) => { const l = document.querySelector('canvas.world').stage.shown?.look; return l && l.log.length === n && l.phase === phase && l.current === current && l.round === round; }, [look.log.length, look.phase, look.current, look.round], { polling: 5 });
      await t.go(seconds, every);
    },
    async found(name) { report(name, await page.evaluate(() => solid.found())); },
    close: () => page.context().close(),
  };
  return t;
}

const total = [];
function report(where, { found, pictures }, seeded = chance) {
  const bad = found.filter((f) => f.long > LEAST.long);
  console.log(`${where}: ${pictures} pictures, ${found.length} kinds of cuts seen, ${bad.length} for longer than ${LEAST.long}`);
  for (const f of found) {
    const { shot, ...rest } = f;
    total.push({ where, ...rest });
    if (process.env.TABLE || f.long > LEAST.long) console.log(`  ${f.long > LEAST.long ? 'BAD' : '   '} ${f.name}: ${(f.depth * 10).toFixed(1)} mm deep, ${Math.round(f.seen)} px seen, ${f.long} pictures in a row, ${f.all} in all, ${f.how}`);
    if (shots && shot) writeFileSync(`${shots}/${where}-${f.name}.jpg`.replace(/[^\w\-./]+/g, '_'), Buffer.from(shot.split(',')[1], 'base64'));
  }
  if (bad.length) errors.push(`${where}, SEED=${seeded}: ${bad.map((f) => f.name).join('; ')}`);
}

/** Eggs in everything there is to wear, changed `n` times, in every mood and with all that can happen to them. */
async function wardrobe(t, n, name, feelings = true, from = 0) {
  for (let k = from; k < from + n; k++) {
    await t.page.evaluate(async ([k, LAST]) => {
      // the steps have nothing in common with the numbers of parts, so that everybody gets everything in time
      const step = { s: 5, h: 7, b: 3, g: 1, f: 1, n: 1, e: 1 }, apart = { s: 3, h: 3, b: 7, g: 1, f: 2, n: 2, e: 3 };
      const s = solid.stage, looks = s.eggs.map((_, i) => Object.keys(step).map((c) => c + (c === 'h' || c === 'b' ? ((k * step[c] + i * apart[c]) % LAST[c]) + 1 : (k * step[c] + i * apart[c]) % (LAST[c] + 1))).join(''));
      s.eggs.forEach((e, i) => e.wear(looks[i]));
      for (const l of looks) await s.workshop.fetch(l);
      await new Promise((r) => setTimeout(r, 30));
    }, [k, LAST]);
    await t.page.evaluate(([feelings, from]) => {
      chance(from);
      const { eggs } = solid.stage;
      for (const mood of ['calm', 'think', 'glad', 'sad', 'away']) {
        for (const e of eggs) e.mood = mood;
        solid.go(1.4, 4);
      }
      for (const e of eggs) e.mood = 'calm';
      if (!feelings) return;
      for (const what of ['bow', 'nod', 'startled', 'sour']) {
        for (const e of eggs) e.feel(what, 0.8);
        solid.go(0.8, 3);
      }
      for (const e of eggs) e.doze = true;
      solid.go(2.5, 8);
      for (const e of eggs) e.doze = false, e.hop(1.3);
      solid.go(0.8, 2);
    }, [feelings, t.chance()]);
  }
  if (name) await t.found(name);
}

const LONG = '这一手你别急着出，我手里还有两个炸弹，等他们把大王打掉以后再出顺子';
/** In the page: which flat thing lies over what should be seen, and how much of that it covers. */
function flat() {
  const { stage } = document.querySelector('canvas.world');
  const { w, h } = stage.size;
  const turned = !!document.querySelector('.turned');
  const box = (l, t, r, b) => ({ l, t, r, b });
  const px = (v) => { const p = v.clone().project(stage.camera); return [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h]; };
  const things = [];
  // faces: the part between and round the eyes
  stage.eggs.forEach((e, i) => {
    if (!e.root.visible || !i) return;
    if (e.up > 0.5) return; // it hops, for half a second
    const eyes = e.eyes.map(({ mesh }) => mesh.getWorldPosition(stage.camera.position.clone()));
    if (eyes.length < 2) return;
    const [a, b] = eyes.slice(0, 2).map(px), d = Math.max(4, Math.hypot(a[0] - b[0], a[1] - b[1]) * 0.35);
    things.push([`face${i}`, box(Math.min(a[0], b[0]) - d, Math.min(a[1], b[1]) - d, Math.max(a[0], b[0]) + d, Math.max(a[1], b[1]) + d)]);
  });
  // the corner with the rank of every card that lies in a play
  for (const [at, { cards }] of document.querySelector('.live.over') ? [] : stage.spots) cards.forEach((c, i) => {
    const v = (x, y) => px(c.now.at.clone().set(x, y, 0.05).multiplyScalar(c.now.size).applyQuaternion(c.now.turn).add(c.now.at));
    const p = [v(-2.75, 4.05), v(-1.75, 4.05), v(-2.75, 1.9), v(-1.75, 1.9)];
    things.push([`play${at}`, box(Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1])))]);
  });
  // cards that show their backs: what others hold, and the heap
  const backs = (name, cards) => {
    const p = cards.filter((c) => c.fade > 0.5).flatMap((c) => [[-2.9, 4.2], [2.9, 4.2], [-2.9, -4.2], [2.9, -4.2]].map(([x, y]) => px(c.now.at.clone().set(x, y, 0).multiplyScalar(c.now.size).applyQuaternion(c.now.turn).add(c.now.at))));
    if (p.length) things.push([name, box(Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1])))]);
  };
  for (const [at, cards] of stage.fans) backs(`fan${at}`, cards);
  backs('heap', stage.pile);
  for (const [id, [x, y, r]] of Object.entries(stage.told?.discs ?? {})) if (stage.discs[id].mesh.visible) things.push([`disc ${id}`, box(x - r * 0.7, y - r * 0.7, x + r * 0.7, y + r * 0.7)]);
  // whatever is written, or has a ground of its own
  const labels = [];
  for (const e of document.querySelectorAll('body *')) {
    if (e.closest('canvas, svg, script, style, [hidden], .hand, .playing, .index, .seal, .sr') || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const text = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join('');
    if (!text) continue;
    let o = 1;
    for (let p = e; p; p = p.parentElement) o *= Number(getComputedStyle(p).opacity);
    if (o < 0.3) continue;
    const range = document.createRange();
    range.selectNodeContents(e);
    let r = range.getBoundingClientRect();
    if (getComputedStyle(e).overflow === 'hidden') { /* lines that are cut off are not seen */ const o = e.getBoundingClientRect(), [x, y] = [Math.max(r.left, o.left), Math.max(r.top, o.top)]; r = new DOMRect(x, y, Math.min(r.right, o.right) - x, Math.min(r.bottom, o.bottom) - y); }
    if (r.width < 3 || r.height < 3) continue;
    const b = turned ? box(r.top, innerWidth - r.right, r.bottom, innerWidth - r.left) : box(r.left, r.top, r.right, r.bottom);
    // the letters, not the height of the line; what has a ground of its own is as large as that
    const ground = e.closest('.says, .few')?.matches('.says:not(.face)'), high = parseFloat(getComputedStyle(e).fontSize) * 0.92, more = (b.b - b.t - high) / 2;
    if (more > 0 && b.b - b.t < high * 2) b.t += more, b.b -= more;
    if (ground) b.t -= high * 0.4, b.b += high * 0.4, b.l -= high * 0.6, b.r += high * 0.6;
    if (b.r < 0 || b.b < 0 || b.l > w || b.t > h) continue;
    labels.push({ e, name: `${(e.closest('[class]')?.className || e.tagName).toString().split(' ')[0]} "${text.slice(0, 10)}"`, b });
  }
  const part = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t)) / ((b.r - b.l) * (b.b - b.t));
  const found = [];
  for (const [i, a] of labels.entries()) {
    for (const [name, b] of things) { if (name.startsWith('play') && a.e.closest('.climax, .gone-out')) continue; /* a word that is stamped over the play it names, for a second */ const back = /^(fan|heap)/.test(name); if (back && a.e.closest('.tag')) continue; /* names stand on them on purpose */ const p = part(a.b, b); if (p > (back ? 0.2 : 0.08)) found.push({ a: a.name, b: name, part: p }); }
    for (const c of labels.slice(i + 1)) if (!a.e.contains(c.e) && !c.e.contains(a.e)) { const p = Math.max(part(a.b, c.b), part(c.b, a.b)); if (p > 0.08) found.push({ a: a.name, b: c.name, part: p }); }
  }
  return { found, all: [...labels.map((l) => l.name), ...things.map((x) => x[0]).filter((x, i, l) => l.indexOf(x) === i)] };
}

const places = process.env.PLACES?.split(',') ?? ['yard', 'lamp', 'feast', 'lake', 'train', 'stove', 'market', 'desk', 'summit'];
const jobs = {
  /** Every place with four and with six: at the table, in the room before, and after a round. */
  async places() {
    for (const place of places) for (const people of [4, 6]) {
      const t = await guest({ people, place });
      await wardrobe(t, 4, `${place} ${people} room`, false);
      const all = match({ people, from: 21 + people });
      for (const l of all.slice(0, 2)) await t.show(l, 2.5);
      await wardrobe(t, place === 'yard' ? LAST.h : 5, `${place} ${people} table`);
      // enough for the heap to be as large as it gets
      const end = all.findIndex((l) => l.phase === E.Phase.RoundOver);
      for (const l of all.slice(Math.max(2, end - 45), end)) await t.show(l, 0.5, 3);
      await t.found(`${place} ${people} heap`);
      await t.show(all[end], 5);
      await wardrobe(t, 4, `${place} ${people} over`, false);
      await t.close();
    }
  },
  /** How far eggs lean in any mood, in every hat and at every seat, without waiting for chance: none reaches what stands there, nor its cards. */
  async reach() {
    for (const place of places) for (const people of [4, 6]) {
      const t = await guest({ people, place, rules: { rounds: 4 } });
      const last = match({ people, from: 33, skip: 3, rules: { rounds: 4 } }), all = match({ people, from: 21 + people });
      await t.page.evaluate(() => solid.few(true));
      for (const [what, l] of [['room', null], ['table', all[0]], ['over', all.find((x) => x.phase === E.Phase.RoundOver)], ['final', last.at(-1)]]) {
        if (l) await t.show(l, l.phase === E.Phase.MatchOver ? 4 : 2, 1e9);
        else await t.go(1, 1e9);
        const bad = await t.page.evaluate(async (hats) => {
          const s = solid.stage, found = new Map();
          // leaning forwards and aside: startled, asleep on its side, glad, bowing, sad or asleep, sour, thinking
          const poses = [[-0.3, 0.1], [-0.3, -0.1], [-0.12, 0.42], [0.02, 0.17], [0.02, -0.17], [0.35, 0.03], [0.32, 0.14], [0.2, -0.1]];
          for (let h = 1; h <= hats; h++) {
            await s.workshop.fetch(`s0h${h}b1`);
            s.eggs.forEach((e) => e.wear(`s0h${h}b1`));
            await new Promise((r) => setTimeout(r, 20));
            solid.step();
            for (const [lean, roll] of poses) for (const yaw of [-0.77, 0, 0.77]) {
              for (const e of s.eggs) e.tilt(lean, e.home + yaw, roll);
              for (const f of solid.cuts()) {
                if (/^egg/.test(f.a.of) && /^egg/.test(f.b.of)) continue; // chance has to bring these together: see `chances`
                if (f.a.card && f.b.card) continue;
                const name = `${f.a.of}.${f.a.part} - ${f.b.of}`, was = found.get(name);
                if (!was || f.depth > was.depth) found.set(name, { depth: f.depth, px: f.px, how: `h${h} lean ${lean} roll ${roll} yaw ${yaw}` });
              }
            }
          }
          return [...found];
        }, LAST.h);
        console.log(`${place} ${people} ${what}: ${bad.length} things reached`);
        for (const [name, f] of bad) console.log(`  BAD ${name}: ${(f.depth * 10).toFixed(1)} mm deep, ${Math.round(f.px)} px seen, ${f.how}`), errors.push(`${place} ${people} ${what}: ${name}`);
      }
      await t.close();
    }
  },
  /** Everybody in all that they do, one chance after the other: in the room, at the table, after a round and at the end of a match. */
  async chances() {
    const many = Number(process.env.SEEDS ?? 6);
    for (const place of process.env.PLACES?.split(',') ?? ['yard', 'feast']) for (const people of [4, 6]) {
      const t = await guest({ people, place, rules: { rounds: 4 } });
      const last = match({ people, from: 33, skip: 3, rules: { rounds: 4 } }), all = match({ people, from: 21 + people });
      // a round in which one's own egg looks on when it ends, and goes to the others over the table
      let gone;
      for (let from = 60; !gone; from++) { const r = match({ people, from }), i = r.findIndex((l) => l.phase === E.Phase.RoundOver); if (r[i - 1].left[0] === 0) gone = r.slice(i - 1, i + 1); }
      await t.page.evaluate(() => solid.few(true));
      for (let k = 0; k < many; k++) {
        const at = chance + k, name = `${place} ${people} seed ${at}`;
        t.from(at);
        await t.page.evaluate(async ([at, from, LAST, own]) => {
          chance(from), solid.begin();
          const s = solid.stage, n = (most, none) => Math.floor(Math.random() * (most + (none ? 1 : 0))) + (none ? 0 : 1);
          // every third time in what they wear when nobody has chosen anything
          const looks = s.eggs.map((_, i) => (at % 3 ? `s${n(LAST.s, true)}h${n(LAST.h)}b${n(LAST.b)}` : own[(i + 3) % 8]));
          s.eggs.forEach((e, i) => e.wear(looks[i]));
          for (const l of looks) await s.workshop.fetch(l);
          await new Promise((r) => setTimeout(r, 30));
        }, [at, t.chance(), LAST, SETS]);
        const moods = (feelings) => t.page.evaluate(([feelings, from]) => {
          chance(from);
          const { eggs } = solid.stage, some = (a) => a[Math.floor(Math.random() * a.length)];
          for (let i = 0; i < 6; i++) {
            for (const e of eggs) e.mood = some(['calm', 'think', 'glad', 'glad', 'sad', 'away']), feelings && Math.random() < 0.5 && e.feel(some(['bow', 'nod', 'startled', 'sour', 'glad', 'fidget']), 1), Math.random() < 0.3 && e.hop(1.3);
            solid.go(1.2);
          }
        }, [feelings, t.chance()]);
        const over = all.findIndex((l) => l.phase === E.Phase.RoundOver);
        for (const [what, ls] of [['room', [null]], ['table', all.slice(0, 2)], ['over', [all[over]]], ['gone', [all[0], ...gone]], ['final', last.slice(-3)]]) {
          for (const l of ls) l ? await t.show(l, l.phase === E.Phase.MatchOver ? 9 : 2, l.phase >= E.Phase.RoundOver ? 1 : 4) : (t.tell(null), await t.page.waitForFunction(() => solid.stage.view === 'room'), await t.go(0.5));
          await moods(what === 'table');
          await wardrobe(t, 2, '', what === 'table', at * 2);
          report(`${name} ${what}`, await t.page.evaluate(() => solid.found()), at);
        }
      }
      await t.close();
    }
  },
  /** What lies loose is strewn anew again and again, and jumps: it is in nothing, whether one sees that or not. */
  async seeds() {
    for (const place of places) for (const people of [4, 6]) {
      const t = await guest({ people, place });
      const all = match({ people, from: 21 + people });
      for (const [view, look] of [['room'], ['table', all[0]], ['over', all.find((l) => l.phase === E.Phase.RoundOver)]]) {
        if (look) await t.show(look, 5, 1e9);
        const r = await t.page.evaluate(async ([LAST, from]) => {
          chance(from);
          const { stage: s } = solid, { world: w } = s, bad = new Map();
          let n = 0;
          const look = (when) => { n++; for (const f of solid.seeds()) { const k = `${f.name} ${when}`; if (f.depth > (bad.get(k)?.depth ?? 0)) bad.set(k, f); } };
          // the widest stands there are, and all others in turn
          for (let k = 0; k < 15; k++) {
            const looks = s.eggs.map((_, i) => `s${i}h${((k + i * 3) % LAST.h) + 1}b${i % 2 ? ((k + i) % LAST.b) + 1 : 14}g0f0n0e0`);
            s.eggs.forEach((e, i) => e.wear(looks[i]));
            for (const l of looks) await s.workshop.fetch(l);
            for (const x of w.seeds) x.at.y = -9;
            w.keep(w.taken);
            solid.step(), look('lies');
            for (let j = 0; j < 3; j++) { w.jolt(1.4); for (let i = 0; i < 24; i++) solid.step(), i % 3 || look('jumps'); }
            for (let i = 0; i < 90; i++) solid.step();
            look('has come down');
          }
          return { n, many: w.seeds.length, still: w.seeds.every((x) => !x.speed.lengthSq()), bad: [...bad] };
        }, [LAST, t.chance()]);
        console.log(`seeds ${place} ${people} ${view}: ${r.many} in ${r.n} pictures, in something: ${r.bad.length}`);
        if (!r.many || !r.still) errors.push(`seeds ${place} ${people} ${view}: ${r.many ? 'they never lie still' : 'there are none'}`);
        for (const [k, f] of r.bad) errors.push(`seeds ${place} ${people} ${view}: ${k}, ${(f.depth * 10).toFixed(1)} mm deep at ${f.at}`);
      }
      await t.close();
    }
  },
  /** The end of a match, with the winners in front. */
  async final() {
    for (const [people, size] of [[4, [844, 390]], [6, [844, 390]], [6, [1440, 900]]]) {
      const t = await guest({ people, size, rules: { rounds: 4 } });
      const all = match({ people, from: 33, skip: 3, rules: { rounds: 4 } });
      for (const l of all.slice(-4)) await t.show(l, l.phase === E.Phase.MatchOver ? 9 : 1);
      await t.found(`final ${people} ${size.join('x')}`);
      await t.close();
    }
  },
  /** What is written over the picture: it covers no face, no rank of a played card, no disc, and nothing else that is written. */
  async flat() {
    for (const [people, size, prefs] of [[4, [844, 390]], [6, [844, 390]], [4, [568, 320]], [4, [568, 320], { lefty: true }], [6, [568, 320], { lefty: true }], [4, [390, 844]], [6, [390, 844]], [4, [951, 669]], [6, [1440, 900]]]) {
      const t = await guest({ people, size, prefs });
      const all = match({ people, from: 51 }), last = match({ people, from: 33, skip: 3, rules: { rounds: 4 } });
      const name = `flat ${people} ${size.join('x')}${prefs?.lefty ? ' lefty' : ''}`;
      await t.page.evaluate(() => { const { stage } = solid, tell = stage.onplace; stage.onplace = (at) => { stage.told = at; tell(at); }; });
      const end = all.findIndex((l) => l.phase === E.Phase.RoundOver);
      const found = new Map();
      const look = async (when) => {
        await t.page.waitForTimeout(350);
        const r = await t.page.evaluate(flat);
        for (const f of r.found) { const k = `${f.a} over ${f.b}`; const w = found.get(k); if (!w || f.part > w.part) found.set(k, { ...f, when, n: (w?.n ?? 0) + 1 }); else w.n++; }
        if (shots && (r.found.length || when === 0 || /^over|faces|match/.test(when))) await t.page.evaluate(() => solid.draw()), await t.page.screenshot({ path: `${shots}/${name.replace(/ /g, '_')}-${when}.jpg`, type: 'jpeg', quality: 80 });
        if (when === 0) console.log(`${name}: ${r.all.join(' | ')}`);
      };
      await t.show(all[0], 2.5);
      await look(0);
      for (const [i, l] of all.slice(1, end).entries()) { await t.show(l, 0.7, 50); if (i % 12 === 7) for (let s = 1; s < people; s++) t.tell(null, {}, { at: 'say', seat: s, what: (i + s) % 6 }); if (i % 12 === 11) t.tell(null, {}, { at: 'say', seat: 1 + (i / 12 | 0) % (people - 1), what: 8 + (i / 12 | 0) % 12 }); if (i % 12 === 3) t.tell(null, {}, { at: 'write', seat: 1 + (i / 12 | 0) % (people - 1), text: LONG }); if (i % 4 === 3 || i > end - 8) await look(i + 1); }
      await t.show(all[end], 5, 50);
      await look('over');
      for (let s = 1; s < people; s++) {
        t.tell(null, {}, { at: 'write', seat: s, text: LONG });
        await look(`over${s}`);
        t.tell(null, {}, { at: 'say', seat: s, what: s });
      }
      await look('faces');
      for (const l of last.slice(-4)) await t.show(l, l.phase === E.Phase.MatchOver ? 9 : 1);
      await look('match');
      t.tell(null, {}, { at: 'write', seat: 1, text: LONG });
      await look('match-said');
      for (const [k, f] of [...found].sort((a, b) => b[1].part - a[1].part)) { /* a title or the name of a big play stands there for two seconds at most, and somebody may say something just then: told, but not a fault */ const brief = /gone-out|climax/.test(k), line = `${name}: ${k}, ${Math.round(f.part * 100)}%, ${f.n} times, worst at ${f.when}`; if (!brief) errors.push(line); console.log(`  ${brief ? 'for a moment' : 'BAD'} ${line}`); }
      await t.close();
    }
  },
  /** Cards that a finger has taken up, chosen ones, other ways to hold them, the other hand, other windows in the middle of it. */
  async fingers() {
    for (const [people, size, prefs] of [[4, [844, 390], {}], [6, [568, 320], { lefty: true }], [4, [390, 844], {}], [6, [951, 669], { shape: 'columns' }], [4, [669, 951], { shape: 'rows', lefty: true }], [6, [1440, 900], { shape: 'columns', big: true }]]) {
      const t = await guest({ people, size, prefs });
      const all = match({ people, from: 41 });
      const mine = all.findIndex((l, i) => i > people * 2 && l.current === 0 && l.can);
      for (const l of all.slice(0, mine + 1)) await t.show(l, l.log.length ? 0.4 : 2.5);
      await t.go(1.5);
      const name = `fingers ${people} ${size.join('x')}`;
      await t.page.evaluate(() => {
        const s = solid.stage, ids = s.columns.flatMap((c) => c.ids), { w, h } = s.size;
        for (const k of [1, 4, ids.length]) { s.chosen = new Set(ids.slice(0, k)); solid.go(0.5); }
        s.chosen = new Set(ids.filter((_, i) => i % 3 === 0)), solid.go(0.5);
        for (const k of [1, 5]) {
          for (let i = 0; i <= 60; i++) s.carry(ids.slice(3, 3 + k), w * (0.1 + 0.8 * (i / 60)), h * (0.9 - 0.45 * Math.sin((i / 60) * Math.PI))), solid.go(1 / 60);
          s.carried = null, solid.go(0.6);
        }
        s.chosen = new Set();
      });
      await t.found(`${name} held`);
      for (const [i, [width, height]] of [[568, 320], [1440, 900], [390, 844], [669, 951], [951, 669], [844, 390]].entries()) {
        await t.show(all[mine + 1 + i], 0.15);
        await t.page.setViewportSize({ width, height });
        await t.page.waitForFunction(([a, b]) => { const { w, h } = solid.stage.size; return Math.max(w, h) === Math.max(a, b); }, [width, height]);
        await t.go(1.5);
      }
      await t.found(`${name} resized`);
      await t.close();
    }
  },
  /** A whole round, the end of it, tribute, and the next round for a while. */
  async round() {
    for (const [people, size, from] of [[4, [844, 390], 11], [6, [844, 390], 12], [4, [1440, 900], 13], [6, [1440, 900], 14]]) {
      const t = await guest({ people, size });
      const all = match({ people, from, rounds: 2 });
      const name = `round ${people} ${size.join('x')}`;
      await t.show(all[0], 2.5);
      await t.found(`${name} dealt`);
      const end = all.findIndex((l) => l.phase === E.Phase.RoundOver);
      for (const [i, l] of all.slice(1, end).entries()) await t.show(l, i % 9 > 6 ? 0.2 : 0.62);
      await t.found(`${name} played`);
      await t.show(all[end], 5);
      await t.found(`${name} over`);
      const play = all.findIndex((l, i) => i > end && l.phase === E.Phase.Play && l.log.length > 0);
      for (const l of all.slice(end + 1, play)) await t.show(l, 3.2);
      await t.found(`${name} tribute`);
      for (const l of all.slice(play, play + 30)) await t.show(l, 0.5);
      await t.found(`${name} again`);
      await t.close();
    }
  },
  /**
   * A hat never lies in the shadow it threw a moment ago: that flickers, dark in one picture and light in the next. Every
   * picture as a screen of 60 or 120 gets it, against the same one with its own shadow, from one's last card on.
   */
  async hats() {
    for (const [hz, looks, place] of [[60, [0, 1, 5, 6], 'yard'], [120, [1, 2, 7, 4], 'yard'], [120, [7, 3, 0, 1], 'lamp']]) {
      const t = await guest({ people: 4, size: [844, 390], looks: looks.map((i) => SETS[i]), place, rules: { rounds: 1 }, bare: true });
      let all;
      // one is out before the round is
      for (let from = 1; !all; from++) all = ((m) => (m.at(-1).finished.indexOf(0) === 0 || m.at(-1).finished.indexOf(0) === 1) && m)(match({ people: 4, from, rules: { rounds: 1 } }));
      const out = all.findIndex((l) => l.finished.includes(0));
      await t.show(all[out - 1], 2.5);
      let pictures = 0, worst = 0, stutters = 0;
      for (const l of [...all.slice(out, out + 4), all.at(-1)]) {
        const over = l === all.at(-1);
        await t.show(l, 0);
        const seen = await t.page.evaluate(([hz, turns, from]) => {
          chance(from);
          const s = solid.stage, { canvas, renderer } = s, c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), N = (c.width = c.height = 64);
          const grab = ([x, y, r]) => (g.clearRect(0, 0, N, N), g.drawImage(canvas, x - r, y - r, 2 * r, 2 * r, 0, 0, N, N), g.getImageData(0, 0, N, N).data);
          let ms = s.last, worst = 0, pictures = 0, stutters = 0;
          s.tick = 1 / hz;
          for (let i = 0; i < turns; i++) {
            ms += 1000 / hz;
            const { drawn } = s;
            s.frame(ms);
            if (s.drawn === drawn) { if (s.eggs.some((e) => e.root.visible && e.up > 0)) stutters++; continue; }
            pictures++;
            const heads = s.eggs.filter((e) => e.root.visible).map((e) => {
              const V = s.camera.position.constructor, k = canvas.width / 2, h = canvas.height / 2;
              const p = new V(0, e.tall * 0.78, 0).applyMatrix4(e.body.matrixWorld), q = p.clone().project(s.camera);
              const r = new V(3.2, 0, 0).applyQuaternion(s.camera.quaternion).multiplyScalar(e.root.scale.x).add(p).project(s.camera);
              return [(q.x + 1) * k, (1 - q.y) * h, Math.abs(r.x - q.x) * k];
            });
            const now = heads.map(grab);
            renderer.shadowMap.needsUpdate = true;
            renderer.render(s.scene, s.camera);
            heads.forEach((h, j) => {
              const a = now[j], b = grab(h);
              let n = 0;
              for (let p = 0; p < a.length; p += 4) if (Math.max(Math.abs(a[p] - b[p]), Math.abs(a[p + 1] - b[p + 1]), Math.abs(a[p + 2] - b[p + 2])) > 24) n++;
              worst = Math.max(worst, n / N / N);
            });
          }
          return { pictures, worst, stutters };
        }, [hz, (over ? 9 : 1.2) * hz, t.chance()]);
        pictures += seen.pictures, worst = Math.max(worst, seen.worst), stutters += seen.stutters;
      }
      const name = `hats ${place} ${hz} Hz`;
      console.log(`${name}: ${pictures} pictures, at most ${(worst * 100).toFixed(1)} % of a head in an old shadow, ${stutters} pictures left out while somebody was in the air`);
      if (worst > 0.01) errors.push(`${name}: hats flicker`);
      if (stutters) errors.push(`${name}: hops stutter`);
      await t.close();
    }
  },
};
for (const [name, job] of Object.entries(jobs)) if (!only || only.includes(name)) await job();
await b.close();
if (shots) writeFileSync(`${shots}/all.json`, JSON.stringify(total, null, 1));
done('nothing goes through anything');
