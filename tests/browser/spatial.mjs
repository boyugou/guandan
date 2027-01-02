// Exercise the same revisioned calls a Vision Pro sends, without a second engine or a headset.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import playwright from 'playwright-core';
import { runnerImport } from 'vite';
import { browser, done, open, ready, say, start } from './player.mjs';


const b = process.env.CHROMIUM ? await playwright.chromium.launch({ executablePath: process.env.CHROMIUM }) : await browser();
try {
  const page = await open(b, process.argv[2] ?? 'http://localhost:5199/', { prefs: { flat: true } });
  await page.evaluate((label) => {
    window.guandanTable = json => { window.seat = json ? JSON.parse(json) : null; };
    [...document.querySelectorAll('button')].find(b => b.textContent.includes(label)).click();
  }, say('人机对战'));
  await start(page);
  await page.waitForFunction(() => window.seat?.hand.length === 27);
  // An opponent may lead a trick that cannot be beaten. Keep passing until a playable turn.
  await page.waitForFunction(() => {
    const t = window.seat;
    if (t?.canHint) return true;
    if (t?.canPass) window.guandanInput(t.revision, 'pass', 0);
    return false;
  }, null, { polling: 180, timeout: 45000 });
  const initial = await page.evaluate(() => window.seat);
  assert.equal(new Set(initial.hand).size, 27);
  assert.ok(!('rest' in initial) && !('log' in initial));
  // Answering a trick can raise matching cards along with the one we touched.
  const first = initial.hand[0];
  await page.evaluate(id => window.guandanInput(window.seat.revision, 'card', id), first);
  await page.waitForFunction(id => window.seat?.selected.includes(id), first);
  const selected = await page.evaluate(() => window.seat.selected);
  assert.equal(new Set(selected).size, selected.length);
  assert.ok(selected.every(id => initial.hand.includes(id)));
  await page.evaluate((old) => window.guandanInput(old, 'clear', 0), initial.revision);
  assert.deepEqual(await page.evaluate(() => window.seat.selected), selected);
  await page.evaluate(() => window.guandanInput(window.seat.revision, 'clear', 0));
  await page.waitForFunction(() => window.seat?.selected.length === 0);
  await page.waitForFunction(() => {
    const t = window.seat;
    if (t?.canPlay) return true;
    if (t?.canHint) window.guandanInput(t.revision, 'hint', 0);
    return false;
  }, null, { polling: 300 });
  await page.evaluate(() => window.guandanInput(window.seat.revision, 'play', 0));
  await page.waitForFunction(() => {
    const t = window.seat;
    if (t?.choices.length) window.guandanInput(t.revision, 'choice', 0);
    return t && t.hand.length < 27;
  });
  await page.context().close();
  done('spatial selection, stale input, hints and legal play');
  await savedTurns(b);
  done('spatial tribute, waiting for a return and cancelling a reading');
} finally {
  await b.close();
}

// Save real turns with one person at the chosen seat. Let the engine supply the legal cards.
async function savedTurns(b) {
  const { module: E } = await runnerImport(resolve('src/engine/engine.ts'));
  const engine = await E.Engine.start(readFileSync('src/engine/rules.wasm'));
  const samples = [];
  const key = 'spatial-test-seat';
  async function resume(game, me) {
    const table = {
      v: 1, settings: { rules: E.RULES, clock: 0 },
      chairs: [4, 0, 5, 6].map((face, i) => ({ robot: 3, face, ...(me === i && { person: { key, name: 'Jun', face, host: true } }) })),
      game: Buffer.from(game.save()).toString('base64'),
    };
    const p = await open(b, process.argv[2] ?? 'http://localhost:5199/', { pace: 300, prefs: { flat: true, arrange: 'rank' } });
    await p.evaluate(({ key, table }) => {
      localStorage.setItem('guandan.key', JSON.stringify(key));
      localStorage.setItem('guandan.table', JSON.stringify(table));
    }, { key, table });
    await p.reload();
    await p.waitForSelector('.home, .front');
    await ready(p);
    await p.evaluate((label) => {
      window.guandanTable = json => { window.seat = json ? JSON.parse(json) : null; };
      [...document.querySelectorAll('button')].find(b => b.textContent.includes(label)).click();
    }, say('继续牌局'));
    await p.waitForFunction(() => window.seat?.hand.length);
    const read = () => p.evaluate(() => window.seat);
    const initial = await read();
    assert.equal(initial.me, me);
    samples.push(initial);
    async function input(action, id = 0) {
      await p.evaluate(([action, id]) => window.guandanInput(window.seat.revision, action, id), [action, id]);
    }
    return { p, initial, input, read };
  }

  // With a wild card, either pair can become the triple. Cancel leaves the five cards raised.
  const opening = engine.open(E.RULES, [1, 77]);
  try {
    const look = opening.look(0);
    const move = opening.legal().find(m => m.kind === E.Kind.FullHouse && engine.read(m.cards, look.level, look.last).length > 1);
    const { p, initial, input, read } = await resume(opening, 0);
    const pool = [...initial.hand], picked = [];
    for (const card of move.cards) {
      const index = pool.findIndex(id => (id >> 1) === card);
      assert.notEqual(index, -1);
      const [id] = pool.splice(index, 1);
      picked.push(id);
      await input('card', id);
      await p.waitForFunction(n => window.seat.selected.length === n, picked.length);
    }
    await input('play');
    await p.waitForFunction(() => window.seat.choices.length > 1);
    await input('cancel');
    await p.waitForFunction(() => !window.seat.choices.length);
    assert.deepEqual((await read()).selected, picked);
    await input('play');
    await p.waitForFunction(() => window.seat.choices.length > 1);
    await input('choice', 1);
    await p.waitForFunction(() => window.seat.hand.length === 22);
    samples.push(await read());
    await p.context().close();
  } finally { opening.close(); }

  // Play the first deal to find both single and double tribute, without a hand-written save.
  const seen = new Set();
  for (let seed = 1; seed <= 32 && seen.size < 2; seed++) {
    const game = engine.open(E.RULES, [seed, 77]);
    try {
      for (let n = 0; game.look(0).phase === E.Phase.Play; n++) {
        assert.ok(game.play(game.look(0).current, game.think(1, 0, seed + n)));
      }
      game.next();
      const { tribute } = game.look(0);
      if (!tribute.length || seen.has(tribute.length)) continue;
      seen.add(tribute.length);
      for (const { to, from } of tribute) {
        const look = game.look(to);
        const { p, initial, input, read } = await resume(game, to);
        assert.equal(initial.hand.length, 28);
        assert.deepEqual(initial.tribute, tribute.find(g => g.from === from));
        assert.equal(initial.giving, look.current === to);
        assert.deepEqual(initial.give, look.give);
        const barred = initial.hand.find(id => !look.give?.includes(id >> 1));
        assert.ok(barred !== undefined);
        await input('card', barred);
        await input('sort');
        await p.waitForFunction(byRank => window.seat.byRank !== byRank, initial.byRank);
        const byCombo = await read();
        assert.deepEqual(byCombo.selected, []);
        assert.deepEqual(new Set(byCombo.hand), new Set(initial.hand));
        samples.push(byCombo);
        if (initial.giving) {
          const allowed = initial.hand.filter(id => look.give.includes(id >> 1));
          for (const id of allowed.slice(0, 2)) {
            await input('card', id);
            await p.waitForFunction(id => window.seat.selected.includes(id), id);
            assert.deepEqual((await read()).selected, [id]);
          }
          assert.equal((await read()).canPlay, true);
          await input('play');
          await p.waitForFunction(() => window.seat.hand.length === 27);
          const after = await read();
          assert.equal(after.tribute, undefined);
          assert.equal(after.give, undefined);
          samples.push(after);
        }
        await p.context().close();
      }
    } finally { game.close(); }
  }
  assert.deepEqual(seen, new Set([1, 2]));

  if (process.platform === 'darwin') {
    const dir = mkdtempSync(join(tmpdir(), 'guandan-spatial-'));
    try {
      const check = join(dir, 'check');
      execFileSync('swiftc', ['apple/App/TableState.swift', 'tests/apple/SpatialTurns.swift', '-o', check]);
      execFileSync(check, { input: JSON.stringify(samples) });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
}
