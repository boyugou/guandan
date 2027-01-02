// Runs of three pairs all the way around the table. Check the printed corners after the last
// throw lands and when the browser changes the room it gives the table. node tests/browser/plays.mjs [address]
import assert from 'node:assert/strict';
import { E, engine, fingers, save, sit } from './fingers.mjs';
import { browser, done, errors, open } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const b = await browser();
const message = '这一手你别急着出，等他们把大王打掉以后，你再把那副顺子和对子全都跑出去。';

// Deal a nine-card bomb into each row. After two or three passes it lies behind
// the previous play in the middle or on the right. After four it sits below a pass.
const bombDeal = 10984;
for (const [people, seed, lefty, shape, passes = 0] of [
  [4, 1, false, 'auto'], [4, 257, true, 'rows'], [6, 7, false, 'auto'], [6, 99, true, 'rows'],
  [6, bombDeal, false, 'columns'], [6, bombDeal, true, 'rows', 2],
  [6, bombDeal, false, 'auto', 3], [6, bombDeal, true, 'columns', 4],
]) {
  const rules = { ...E.RULES, people };
  const g = engine.open(rules, [seed, 77]);
  const me = (g.look(0).current + people - 1 + passes) % people;
  const moves = [];
  const bombs = seed === bombDeal;
  const chat = lefty && !bombs;
  for (let i = 1; i < people; i++) {
    const plays = g.legal().filter((m) => m.kind === (bombs ? E.Kind.Bomb : E.Kind.Tube)).sort((a, b) => a.cards.length - b.cards.length || a.key - b.key);
    const move = bombs && i === people - 1 ? plays.at(-1) : plays[0];
    if (!move || !g.play(g.look(0).current, move)) throw new Error(`missing play in deal ${seed}`);
    moves.push(g.look(me));
  }
  for (let i = 0; i < passes; i++) {
    assert.ok(g.play(g.look(0).current, E.PASS));
    moves.push(g.look(me));
  }
  g.close();
  const seats = Array.from({ length: people }, (_, i) => ({ kind: 'person', id: `p${i}`, name: ['我', '阿庄', '小丁', '大伟', '小雨', '安安'][i], face: i, here: true, host: i === 1, auto: false, place: i, loud: true }));
  let line;
  const tell = (look) => line.send(JSON.stringify({ at: 'scene', scene: {
    seats, settings: { rules, clock: 0, recall: 'all', chat: true }, me, host: false, left: null,
    turn: 100 + look.log.length, ready: [], story: { rounds: [], bomb: null }, look,
  } }));
  const join = async (flat) => {
    const page = await open(b, `${url}#join`, {
      viewport: { width: 402, height: 714 }, hasTouch: true,
      reducedMotion: passes ? 'reduce' : 'no-preference',
      prefs: { flat, name: '我', voice: 0, sound: 0, counter: true, big: lefty || bombs, lefty, shape },
    });
    await page.routeWebSocket(/\/ws$/, (ws) => {
      line = ws;
      ws.onMessage((m) => JSON.parse(m).do === 'hello' && tell(moves.at(flat ? -1 : -2)));
    });
    await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.includes('进房间')).click());
    return page;
  };
  const page = await join(false);
  const settled = (n) => page.waitForFunction((n) => {
    const s = document.querySelector('canvas.world')?.stage;
    return s?.spots.size === n && !s.dealing && !s.busy && [...s.spots.values()].every(({ cards }) => cards.every((c) => !c.flight && c.now.at.distanceTo(c.goal.at) < 0.02));
  }, n);
  const showing = (look) => [...new Map(look.log.map(({ p, m }) => [p, m])).values()].filter((m) => m.kind !== E.Kind.Pass).length;
  const count = showing(moves.at(-1));
  await settled(showing(moves.at(-2)));
  tell(moves.at(-1));
  await settled(count);
  if (lefty) await page.getByText('没有能压过的牌', { exact: true }).waitFor();
  for (const [width, height, inset = 0] of [[402, 714], [844, 390, 47], [568, 320], [834, 1194]]) {
    const style = await page.addStyleTag({ content: `#stage { --left: ${inset}px; --right: ${inset}px; --bottom: ${inset ? 21 : 0}px }` });
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(700);
    await settled(count);
    if (width === 568 && chat) await speak(page);
    const wrong = await page.evaluate(() => {
      const s = document.querySelector('canvas.world').stage;
      const notes = [...document.querySelectorAll('.speaks p, .counter, .tag, .says, .remark, .comings')].map((e) => e.getBoundingClientRect());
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
    for (const w of wrong) errors.push(`${width}x${height} deal ${seed} after ${passes} passes: ${w}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/play-${seed}${passes ? '-pass' + passes : ''}-${width}.png`, scale: 'css' });
    if (width === 568 && chat) await read(page);
    await style.evaluate((s) => s.remove());
  }
  await page.context().close();

  if (chat) {
    const plain = await join(true);
    await plain.waitForSelector('.deep0 .fan');
    await plain.setViewportSize({ width: 568, height: 320 });
    await speak(plain);
    const separate = await plain.evaluate(() => {
      const r = document.querySelector('.deep0 .fan').getBoundingClientRect();
      return [...document.querySelectorAll('.bubble, .says, .remark')].every((e) => e.getBoundingClientRect().bottom <= r.top);
    });
    assert.ok(separate, 'chat above the latest play');
    await read(plain);
    await plain.context().close();
  }

  // Two people speak while the cards stay put. The newest message can be opened to read both.
  async function speak(p) {
    line.send(JSON.stringify({ at: 'write', seat: (me + people / 2) % people, text: '打得好！' }));
    line.send(JSON.stringify({ at: 'write', seat: (me + 1) % people, text: message }));
    await p.getByText(message, { exact: true }).waitFor();
    await p.waitForTimeout(550);
  }
  async function read(p) {
    const { hand, tap } = await fingers(p);
    const cards = await hand();
    await tap(cards[Math.floor(cards.length / 2)].p);
    const chosen = p.locator('.hand .card.chosen');
    await chosen.first().waitFor({ state: 'attached', timeout: 3000 });
    const selection = () => chosen.evaluateAll((all) => all.map((e) => e.dataset.id));
    const before = await selection();
    const note = p.getByRole('button').filter({ hasText: message });
    assert.equal(await note.locator('b').textContent(), seats[(me + 1) % people].name);
    await note.tap({ timeout: 3000 });
    await p.waitForSelector('.lately-list');
    assert.deepEqual(await p.locator('.lately-list li span').allTextContents(), ['打得好！', message]);
    await p.locator('.talk-button').tap({ timeout: 3000 });
    await p.locator('.talk').waitFor({ state: 'hidden', timeout: 3000 });
    assert.deepEqual(await selection(), before, 'reading a message keeps the same cards selected');

    // A guest takes over the same cards while the previous speaker's words are still on screen.
    if (await p.locator('main.table').count()) await p.setViewportSize({ width: 480, height: 320 });
    const seat = (me + 1) % people, was = seats[seat];
    assert.equal(await note.count(), 1);
    seats[seat] = { ...was, id: 'new', name: '新来的' };
    tell(moves.at(-1));
    await p.getByText('新来的', { exact: true }).first().waitFor({ timeout: 3000 });
    assert.equal(await note.count(), 0, 'a replacement never inherits a message');
    const arrival = p.locator('.comings').filter({ hasText: '新来的' });
    await arrival.waitFor({ timeout: 3000 });
    const apart = () => arrival.evaluate((el) => {
      const a = el.getBoundingClientRect();
      return [...document.querySelectorAll('.remark, .speaks.above p, .scores, .levels, .tools, .deep0 .fan')].every((other) => {
        const b = other.getBoundingClientRect();
        return a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
      });
    });
    assert.ok(await apart(), 'the arrival leaves the play hint visible');
    line.send(JSON.stringify({ at: 'write', seat, text: '我来了' }));
    const fresh = p.locator('.remark').filter({ hasText: '我来了' });
    assert.equal(await fresh.locator('b').textContent({ timeout: 3000 }), '新来的');
    assert.ok(await apart(), 'the arrival leaves the new message visible');
    assert.ok(await fresh.locator('.says').isVisible(), 'the preview has room for text');
    await fresh.tap({ timeout: 3000 });
    await p.waitForSelector('.lately-list');
    const names = await p.locator('.lately-list li b').allTextContents();
    assert.deepEqual(names.slice(-2), [was.name, '新来的']);
    await p.locator('.talk-button').tap({ timeout: 3000 });
    seats[seat] = was;
    tell(moves.at(-1));
  }
}
// Lead with four 4s. After two passes and four jacks, a tall column at the edge of
// the first play used to make those 4s move back and forth on every frame.
{
  const g = engine.open(E.RULES, [1, 77]);
  const me = g.look(0).current;
  for (const key of [2, null, null, 9]) {
    const move = key === null ? E.PASS : g.legal().find((m) => m.kind === E.Kind.Bomb && m.key === key && m.cards.length === 4);
    assert.ok(move && g.play(g.look(0).current, move));
  }
  const page = await sit(b, url, { game: save(g), me, size: [402, 714], prefs: { big: true, shape: 'columns', lefty: true, counter: true } });
  g.close();
  await page.waitForFunction(() => {
    const s = document.querySelector('canvas.world')?.stage;
    return s?.spots.get(0)?.cards.length === 4 && s.clock > s.dealt + 1;
  });
  const drift = await page.evaluate(async () => {
    const card = document.querySelector('canvas.world').stage.spots.get(0).cards[0];
    const depths = [];
    for (let i = 0; i < 20; i++) {
      await new Promise(requestAnimationFrame);
      depths.push(card.now.at.z);
    }
    return Math.max(...depths) - Math.min(...depths);
  });
  assert.ok(drift < 0.1, `four 4s moved ${drift} cm after landing`);
  await page.context().close();
}

await b.close();
done('plays');
