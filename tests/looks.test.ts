// What an egg wears: the text that says it, what may come over the line, and the files of every part.
import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { change, COLLECTIONS, colours, COMPOSE, cleanLook, company, LAST, lookOf, outfit, partsOf, put, SETS, setOf, SLOTS, spell, surprise, tidy, VOICE, type Slot } from '../src/looks';
import { RULES } from '../src/engine/engine';
import type { Settings } from '../src/table/protocol';
import { parseAsk, parseTell } from '../src/table/parse';
import { Table } from '../src/table/table';
import { engine, FAST, Guest, quick, until } from './kit';

const SETTINGS: Settings = { rules: RULES, clock: 0, recall: 'all', counter: true, hint: true, chat: true };
const KEY = 'k'.repeat(16);
const hello = (more: object) => parseAsk(JSON.stringify({ do: 'hello', v: 1, key: KEY, name: '甲', face: 1, ...more }));
const assets = new URL('../src/assets/', import.meta.url);

test('a look is written and read again', () => {
  for (const [face, look] of SETS.entries()) {
    expect(spell(outfit({ face }))).toBe(look);
    expect(setOf({ face })).toBe(face);
    expect(cleanLook(look)).toBe(look);
  }
  const o = outfit({ face: 0, look: 's18h20b20g2f5n8e6' });
  expect(SLOTS.map((k) => o[k])).toEqual(SLOTS.map((k) => LAST[k]));
  expect(VOICE.length).toBe(LAST.s + 1);
});

test('one thing is changed and the rest stays; the voice follows the shell until it has been chosen', () => {
  const a = change({ face: 0 }, 'h', 9);
  expect(a).toEqual({ face: 0, look: 's0h9b1g1f1' });
  expect(change(a, 'h', 1)).toEqual({ face: 0 });
  expect(change(a, 's', 10).face).toBe(VOICE[10]);
  expect(change({ ...a, face: 5 }, 's', 10).face).toBe(5);
  expect(change(a, 'g', 0).look).toBe('s0h9b1f1');
  // one of the eight with the voice of another is not that other
  expect(tidy({ face: 3, look: SETS[1] })).toEqual({ face: 3, look: SETS[1] });
});

test('an outfit of a collection is worn whole, and the numbers of all collections follow one another', () => {
  const next: Partial<Record<Slot, number>> = {};
  for (const { looks, parts } of COLLECTIONS) {
    for (const look of looks) {
      expect(cleanLook(look)).toBe(look);
      expect(spell(outfit({ face: 0, look }))).toBe(look);
      expect(put({ face: 2 }, look)).toEqual({ face: VOICE[outfit({ face: 0, look }).s], look });
      // who has chosen a voice keeps it
      expect(put({ face: 2, look: SETS[1] }, look)).toEqual({ face: 2, look });
    }
    for (const [slot, [first, last]] of Object.entries(parts) as [Slot, [number, number]][]) {
      if (next[slot]) expect(first).toBe(next[slot]);
      next[slot] = last + 1;
    }
  }
  for (const slot of SLOTS) if (next[slot]) expect(next[slot]).toBe(LAST[slot] + 1);
});

test('what nobody here knows is left off, and the egg still has a shell', () => {
  const o = outfit({ face: 3, look: 's99h200b2z7' });
  expect([o.s, o.h, o.b]).toEqual([3, 0, 2]);
});

test('a look that makes no sense is dropped, and the guest comes in all the same', () => {
  expect(hello({ look: 's9h11b9' })).toMatchObject({ face: 1, look: 's9h11b9' });
  // from a later version
  expect(hello({ look: 's40h77q3', face: 11 })).toMatchObject({ face: 3, look: 's40h77q3' });
  for (const look of ['', 'h1', 's1h1h2', 's1s2', 'S1', 's1 h2', 's1h', 's1234', 's1<img>', `s1${'h1'.repeat(40)}`, 7, null, {}, ['s1'], '__proto__']) expect(hello({ look }), String(look)).toEqual(hello({}));
  for (const face of [-1, 1.5, '1', null, 1e9]) expect(hello({ face })).toBe(null);
});

test('the look of others is checked by the guest too', async () => {
  const table = new Table(engine, quick, SETTINGS, [3, 3, 3, 3], FAST);
  const a = new Guest(table, '甲', true);
  a.say({ do: 'hello', v: 1, key: a.key, name: '甲', face: 7, look: 's9h11b9' });
  const told = { at: 'scene', scene: a.scene } as const;
  const seats = (look: unknown) => {
    const t = JSON.parse(JSON.stringify(told));
    t.scene.seats[0].look = look;
    const back = parseTell(JSON.stringify(t));
    return back?.at === 'scene' && (back.scene.seats[0] as { look?: string }).look;
  };
  expect(seats('s9h11b9')).toBe('s9h11b9');
  expect(seats('"><script>')).toBe(undefined);
  expect(seats({ length: 3 })).toBe(undefined);
  table.close();
});

test('a built egg sits at the table; no robot looks like a person; the look is there after a restart', async () => {
  for (let round = 0; round < 20; round++) {
    const table = new Table(engine, quick, SETTINGS, [3, 3, 3, 3], FAST);
    let saved = null as ReturnType<Table['saved']> | null;
    table.onsave = (s) => (saved = s);
    const a = new Guest(table, '甲', true), b = new Guest(table, '乙');
    a.say({ do: 'hello', v: 1, key: a.key, name: '甲', face: 5, look: 's2h3b9' });
    b.say({ do: 'hello', v: 1, key: b.key, name: '乙', face: 1, look: 's6h7b2g1' });
    await until(() => b.scene.seats.some((s) => s.kind === 'person' && s.look === 's2h3b9'));
    const robots = b.scene.seats.filter((s) => s.kind === 'robot').map((s) => s.face);
    expect(robots).toHaveLength(2);
    // voices 5 and 1, and the shells with hats 2 and 6
    for (const f of robots) expect([5, 1, 2, 6]).not.toContain(f);
    expect(new Set(robots).size).toBe(2);
    table.begin();
    const back = Table.restore(JSON.parse(JSON.stringify(saved ?? table.saved())), engine, quick, FAST)!;
    expect(back.sitters().flatMap((s) => (s.kind === 'person' ? [s.look] : [])).sort()).toEqual(['s2h3b9', 's6h7b2g1']);
    table.close();
    back.close();
  }
});

test('two of one look and one name are told apart, two of other looks are not numbered', () => {
  const table = new Table(engine, quick, SETTINGS, [3, 3, 3, 3], FAST);
  const a = new Guest(table, '甲', true), b = new Guest(table, '甲', false, 'b'.repeat(16));
  const names = (x: string, y: string) => {
    a.say({ do: 'hello', v: 1, key: a.key, name: '甲', face: 1, look: x });
    b.say({ do: 'hello', v: 1, key: b.key, name: '甲', face: 2, look: y });
    return table.sitters().filter((s) => s.kind === 'person').map((s) => s.name).sort();
  };
  expect(names('s9h9', 's9h9')).toEqual(COMPOSE ? ['甲', '甲 2'] : ['甲', '甲']);
  // as long as only the eight are seen, it is the face that tells them apart
  expect(names('s9h9', 's9h10')).toEqual(['甲', '甲']);
  table.close();
});

test('until eggs can be put together, one of the eight is seen whatever the look says', () => {
  expect(lookOf({ face: 3, look: 's9h11b9' })).toBe(COMPOSE ? 's9h11b9' : SETS[3]);
  expect(lookOf({ face: 11 })).toBe(SETS[3]);
});

test('a surprise is always an egg that can be worn, and hardly ever the same', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 2000; i++) {
    const who = surprise();
    const o = outfit(who);
    if (who.look) expect(cleanLook(who.look)).toBe(who.look);
    expect(o.h && o.b).toBeTruthy();
    expect(SLOTS.filter((k) => 'gfne'.includes(k) && o[k]).length).toBeLessThan(3);
    seen.add(spell(o));
  }
  expect(seen.size).toBeGreaterThan(1500);
});

test('a surprise keeps to the colours of one family, and one thing at most draws the eye', () => {
  for (const slot of SLOTS) {
    const known = Array.from({ length: LAST[slot] + 1 }, (_, n) => colours(slot, n));
    expect(known.every((c) => /^[rbgen]+!?$/.test(c)), slot).toBe(true);
    expect(colours(slot, LAST[slot] + 1)).toBeUndefined();
  }
  const met = new Set<string>();
  for (let i = 0; i < 20_000; i++) {
    const o = outfit(surprise());
    const on = SLOTS.filter((k) => k === 's' || o[k]).map((k) => (met.add(k + o[k]), colours(k, o[k])));
    expect(on.filter((c) => c.includes('!')).length, spell(o)).toBeLessThan(2);
    expect([...'rbge'].some((c) => on.every((x) => x.includes(c) || x.includes('n'))), spell(o)).toBe(true);
  }
  // nothing is left out for good
  for (const slot of SLOTS) for (let n = slot === 's' ? 0 : 1; n <= LAST[slot]; n++) expect(met.has(slot + n), slot + n).toBe(true);
});

test('four different eggs on the front page, whatever one wears', () => {
  for (let s = 0; s <= LAST.s; s++) for (let h = 0; h <= LAST.h; h++) {
    const all = company(spell({ s, h, b: 1, g: 0, f: 0, n: 0, e: 0 }));
    expect(new Set(all).size).toBe(4);
  }
});

test('every part is there, with its cloth and its picture', () => {
  const there = (f: string) => expect(existsSync(new URL(f, assets)), f).toBe(true);
  // these have a colour and no picture, see MATERIALS in art/characters.py and art/wardrobe.py
  const plain = new Set(['bead', 'paint', 'matte', 'leaf', 'glaze', 'brass', 'glass', 'hair', 'petal', 'flesh', 'gilt', 'silver', 'drop', 'coin', 'horn', 'candy', 'amber', 'glowred']);
  for (const slot of SLOTS) for (let n = 1; n <= LAST[slot as Slot]; n++) {
    if (slot === 's') continue;
    const [id] = partsOf({ s: 0, h: 0, b: 0, g: 0, f: 0, n: 0, e: 0, [slot]: n });
    there(`looks/${id}.webp`);
    const glb = readFileSync(new URL(`parts/${id}.glb`, assets));
    const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
    for (const { name } of json.materials) if (!plain.has(name)) there(`parts/${name}.webp`);
    for (const node of json.nodes) if (node.extras?.shade) expect(Buffer.from(node.extras.shade, 'base64').length).toBe(48 * 25);
    expect(json.nodes.some((x: { extras?: { part?: string } }) => (x.extras?.part === 'base') === (slot === 'b'))).toBe(true);
  }
  for (let s = 0; s <= LAST.s; s++) there(`parts/shell${s}.webp`), there(`looks/s${s}.webp`);
  for (let i = 0; i < 8; i++) there(`eggs/${i}.webp`);
  for (const f of ['looks/gold.webp', 'looks/cracked.webp', 'parts/shell.glb']) there(f);
});
