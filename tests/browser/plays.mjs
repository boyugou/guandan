// Runs of three pairs all the way around the table. Check the printed corners after the last
// throw lands and when the browser changes the room it gives the table. node tests/browser/plays.mjs [address]
import { E, engine } from './fingers.mjs';
import { browser, done, errors, open } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const b = await browser();

for (const [people, seed, lefty, shape] of [[4, 1, false, 'auto'], [4, 257, true, 'rows'], [6, 7, false, 'auto'], [6, 99, true, 'rows'], [6, 10984, false, 'columns']]) {
  const rules = { ...E.RULES, people };
  const g = engine.open(rules, [seed, 77]);
  // Leave all 27 cards in the hand nearest the camera. The two left-hand deals have no answer.
  const me = (g.look(0).current + people - 1) % people;
  const moves = [];
  const bombs = shape === 'columns';
  for (let i = 1; i < people; i++) {
    const plays = g.legal().filter((m) => m.kind === (bombs ? E.Kind.Bomb : E.Kind.Tube)).sort((a, b) => a.cards.length - b.cards.length || a.key - b.key);
    const move = bombs && i === people - 1 ? plays.at(-1) : plays[0];
    if (!move || !g.play(g.look(0).current, move)) throw new Error(`missing play in deal ${seed}`);
    moves.push(g.look(me));
  }
  g.close();
  const seats = Array.from({ length: people }, (_, i) => ({ kind: 'person', id: `p${i}`, name: ['我', '阿庄', '小丁', '大伟', '小雨', '安安'][i], face: i, here: true, host: i === 1, auto: false, place: i, loud: true }));
  let line;
  const tell = (look) => line.send(JSON.stringify({ at: 'scene', scene: {
    seats, settings: { rules, clock: 0, recall: 'all', chat: true }, me, host: false, left: null,
    turn: 100 + look.log.length, ready: [], story: { rounds: [], bomb: null }, look,
  } }));
  const page = await open(b, `${url}#join`, { viewport: { width: 402, height: 714 }, hasTouch: true, prefs: { name: '我', voice: 0, sound: 0, counter: true, big: lefty || bombs, lefty, shape } });
  await page.routeWebSocket(/\/ws$/, (ws) => {
    line = ws;
    ws.onMessage((m) => JSON.parse(m).do === 'hello' && tell(moves.at(-2)));
  });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.includes('进房间')).click());
  const settled = (n) => page.waitForFunction((n) => {
    const s = document.querySelector('canvas.world')?.stage;
    return s?.spots.size === n && !s.dealing && !s.busy && [...s.spots.values()].every(({ cards }) => cards.every((c) => !c.flight && c.now.at.distanceTo(c.goal.at) < 0.02));
  }, n);
  await settled(people - 2);
  tell(moves.at(-1));
  await settled(people - 1);
  if (lefty) await page.getByText('没有牌压得过', { exact: true }).waitFor();
  for (const [width, height, inset = 0] of [[402, 714], [844, 390, 47], [568, 320], [834, 1194]]) {
    const style = await page.addStyleTag({ content: `#stage { --left: ${inset}px; --right: ${inset}px; --bottom: ${inset ? 21 : 0}px }` });
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(700);
    await settled(people - 1);
    const wrong = await page.evaluate(() => {
      const s = document.querySelector('canvas.world').stage;
      const notes = [...document.querySelectorAll('.speaks p, .counter, .tag')].map((e) => e.getBoundingClientRect());
      const plays = [...s.spots.values()].flatMap(({ cards }) => cards);
      const others = [...plays, ...s.hand.values(), ...[...s.fans.values()].flat()];
      const lost = new Set();
      for (const [seat, { cards }] of s.spots) for (const c of cards) {
        // The left edge of the number and the right edge of the suit.
        const { at, turn, size } = c.now;
        for (const x of [-2.7, -1.84]) for (const y of [3.7, 1.8]) {
          const point = at.clone().set(x, y, 0.025 + 0.006 * x * x).applyQuaternion(turn).multiplyScalar(size).add(at);
          const p = point.clone().project(s.camera);
          const [u, v] = [(1 + p.x) * s.size.w / 2, (1 - p.y) * s.size.h / 2];
          const [a, b] = s.turned ? [innerWidth - v, u] : [u, v];
          if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || s.discAt(u, v)) lost.add(`seat ${seat} outside or under a button`);
          if (notes.some((r) => a > r.left && a < r.right && b > r.top && b < r.bottom)) lost.add(`seat ${seat} under a label`);
          // Intersect the line of sight with each other card in that card's local coordinates.
          for (const o of others) if (o !== c) {
            const inv = o.now.turn.clone().invert();
            const local = (v) => v.clone().sub(o.now.at).applyQuaternion(inv).divideScalar(o.now.size);
            const here = local(point), eye = local(s.camera.position);
            if (here.z * eye.z >= 0) continue;
            here.lerp(eye, here.z / (here.z - eye.z));
            if (Math.abs(here.x) < 2.89 && Math.abs(here.y) < 4.19) lost.add(`seat ${seat} behind another card`);
          }
        }
      }
      return [...lost];
    });
    for (const w of wrong) errors.push(`${width}x${height} deal ${seed}: ${w}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/play-${seed}-${width}.png`, scale: 'css' });
    await style.evaluate((s) => s.remove());
  }
  await page.context().close();
}
await b.close();
done('plays');
