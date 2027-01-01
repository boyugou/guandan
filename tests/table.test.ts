import { afterEach, expect, test } from 'vitest';
import { Phase, RULES, type Look } from '../src/engine/engine';
import { parseAsk } from '../src/table/parse';
import type { Settings } from '../src/table/protocol';
import { cleanName, Table, type Saved } from '../src/table/table';
import { engine, FAST, Guest, quick, until } from './kit';

const SETTINGS: Settings = { rules: RULES, clock: 0 };
let table: Table;
const open = (settings = SETTINGS, pace = FAST) => (table = new Table(engine, quick, settings, [1, 1, 1, 1], pace));
afterEach(() => table?.close());

/** Plays the first legal move at each turn, and says ready after each round. */
function plays(g: Guest) {
  let done = -1;
  g.on = () => {
    const { look, me, turn, ready } = g.scene;
    if (!look || me === null) return;
    if (look.phase === Phase.RoundOver && !ready.includes(me)) return g.say({ do: 'ready' });
    if (look.phase > Phase.Play || look.current !== me || done === turn) return;
    done = turn;
    const m = table.game?.legal();
    if (!m) return;
    g.say({ do: 'play', turn, move: m[Math.min(1, m.length - 1)] });
  };
  g.on(g);
}

for (const people of [1, 2, 3, 4]) {
  test(`${people} people and ${4 - people} robots play a whole match`, async () => {
    open();
    const guests = Array.from({ length: people }, (_, i) => new Guest(table, `人${i}`, i === 0));
    expect(guests.map((g) => g.scene.me)).toEqual([0, 2, 1, 3].slice(0, people));
    table.begin();
    guests.forEach(plays);
    await until(() => guests[0].scene.look?.phase === Phase.MatchOver, 60_000);
    for (const g of guests) {
      expect(g.no).toEqual([]);
      expect(g.scene.look!.winner).toBe(guests[0].scene.look!.winner);
      expect(g.scene.look!.result!.over).toBe(true);
    }
    expect(guests[0].scene.look!.round).toBeGreaterThan(3);
  }, 90_000);
}

test('no scene ever holds what its seat may not know', async () => {
  open();
  const guests = ['甲', '乙', '丙', '丁'].map((n, i) => new Guest(table, n, i === 0));
  table.begin();
  guests.forEach(plays);
  let looked = 0;
  let apart = 0;
  for (const g of guests) {
    const on = g.on;
    g.on = () => {
      const { look, me } = g.scene;
      if (look && look.phase <= Phase.Play && look.current === me && table.game!.look(me).current === me) {
        // The hands of the others dealt anew: if the scene is the same, it says nothing about them.
        const other = engine.load(table.game!.blind(looked))!;
        const mine = table.game!.look(me);
        expect(other.look(me)).toEqual(mine);
        for (const s of [0, 1, 2, 3]) {
          const n = look.left[s];
          expect(s === me || n === null || n <= 6).toBe(true);
        }
        expect(look.rest).toBeUndefined();
        other.close();
        looked++;
        // each sees a hand of their own; a whole match may pass between two looks from outside
        const next = guests[(guests.indexOf(g) + 1) % 4].scene.look;
        if (next?.hand.length && look.hand.length && JSON.stringify(next.hand) !== JSON.stringify(look.hand)) apart++;
      }
      on(g);
    };
  }
  await until(() => looked > 400, 30_000);
  expect(apart).toBeGreaterThan(100);
}, 40_000);

test('seats can be changed before the match and between two rounds only', async () => {
  open();
  const [a, b] = [new Guest(table, '甲', true), new Guest(table, '乙')];
  b.say({ do: 'sit', seat: 1 });
  expect([a.scene.me, b.scene.me]).toEqual([0, 1]);
  b.say({ do: 'sit', seat: 0 });
  expect(b.scene.me).toBe(1);
  table.swap(0, 3);
  expect([a.scene.me, b.scene.me]).toEqual([3, 1]);
  table.begin();
  b.say({ do: 'sit', seat: 2 });
  table.swap(0, 3);
  expect([a.scene.me, b.scene.me]).toEqual([3, 1]);
  plays(a);
  plays(b);
  a.on = ((on) => (g: Guest) => void (g.scene.look?.phase === Phase.RoundOver || on(g)))(a.on);
  await until(() => a.scene.look!.phase >= Phase.RoundOver);
  b.say({ do: 'sit', seat: 0 });
  expect(b.scene.me).toBe(0);
});

test('a robot plays for whoever is cut off, until they are back in the same seat', async () => {
  open();
  const [a, b] = [new Guest(table, '甲', true), new Guest(table, '乙')];
  table.begin();
  plays(a);
  plays(b);
  await until(() => a.scene.turn > 10);
  b.on = () => {};
  b.say(null);
  const { turn } = a.scene;
  expect(a.scene.seats[2]).toMatchObject({ kind: 'person', name: '乙', here: false });
  await until(() => a.scene.turn > turn + 12);
  const again = new Guest(table, '乙', false, b.key);
  expect(again.scene.me).toBe(2);
  expect(again.scene.look!.me).toBe(2);
  expect(a.scene.seats[2]).toMatchObject({ here: true });
  // the old line says nothing any more
  const before = a.scene.turn;
  b.say({ do: 'bye' });
  expect(a.scene.seats[2].kind).toBe('person');
  plays(again);
  await until(() => a.scene.turn > before + 20);
});

test('whoever leaves a match is replaced, and somebody new can take a seat', async () => {
  open();
  const [a, b] = [new Guest(table, '甲', true), new Guest(table, '乙')];
  table.begin();
  plays(a);
  b.say({ do: 'bye' });
  expect(a.scene.seats[2].kind).toBe('robot');
  const c = new Guest(table, '丙');
  expect(c.scene.me).toBe(2);
  table.dismiss(2);
  expect(c.no).toEqual(['closed']);
  expect(a.scene.seats[2].kind).toBe('robot');
  table.dismiss(0);
  expect(a.scene.seats[0].kind).toBe('person');
});

test('a fifth person, another version and a stolen key are turned away', () => {
  open();
  const four = ['甲', '乙', '丙', '丁'].map((n, i) => new Guest(table, n, i === 0));
  expect(new Guest(table, '戊').no).toEqual(['full']);
  const heard: unknown[] = [];
  table.enter((t) => heard.push(t))({ do: 'hello', v: 2 as 1, key: 'x'.repeat(16), name: '', face: 0 });
  expect(heard).toEqual([{ at: 'no', why: 'version' }]);
  const thief = new Guest(table, '贼', false, four[0].key);
  expect(thief.scene).toBeUndefined();
  expect(four[0].no).toEqual([]);
});

test('moves out of turn, twice, or against the rules change nothing', async () => {
  open({ rules: RULES, clock: 0 }, { ...FAST, robot: 20 });
  const a = new Guest(table, '甲', true);
  table.begin();
  await until(() => a.scene.look!.current === 0);
  const { turn } = a.scene;
  const hand = a.scene.look!.hand;
  a.say({ do: 'play', turn: turn - 1, move: table.game!.legal()[0] });
  a.say({ do: 'play', turn, move: { kind: 1, key: 15, cards: [hand[0], hand[1]] } });
  a.say({ do: 'play', turn, move: { kind: 8, key: 3, cards: [1, 1, 1, 1] } });
  expect(a.no).toEqual(['turn', 'move', 'move']);
  expect(a.scene.turn).toBe(turn);
  const m = table.game!.legal();
  a.say({ do: 'play', turn, move: m.at(-1)! });
  a.say({ do: 'play', turn, move: m.at(-1)! });
  expect(a.no).toHaveLength(4);
  expect(a.scene.turn).toBe(turn + 1);
});

test('with a clock a robot helps out, and after the second time it stays', async () => {
  open({ rules: RULES, clock: 0.02 as 15 });
  const a = new Guest(table, '甲', true);
  table.begin();
  await until(() => a.scene.seats[0].kind === 'person' && a.scene.seats[0].auto);
  await until(() => a.scene.look!.phase >= Phase.RoundOver);
  a.say({ do: 'auto', on: false });
  a.say({ do: 'ready' });
  await until(() => a.scene.look!.round === 2);
});

test('a match that was put away goes on', async () => {
  open();
  let saved: Saved | null = null;
  const a = new Guest(table, '甲', true);
  table.onsave = (s) => (saved = JSON.parse(JSON.stringify(s)));
  table.begin();
  plays(a);
  await until(() => a.scene.turn > 30);
  a.on = () => {};
  const look: Look = a.scene.look!;
  const last = saved!;
  table.close();
  table = Table.restore(last, engine, quick, FAST)!;
  const b = new Guest(table, '甲', true);
  expect(b.scene.look!.log.length).toBeGreaterThanOrEqual(look.log.length);
  expect(b.scene.look!.level).toBe(look.level);
  plays(b);
  await until(() => b.scene.look!.round > look.round);
  expect(Table.restore({ ...last, game: 'AAAA' }, engine, quick)).toBeNull();
  expect(Table.restore({} as Saved, engine, quick)).toBeNull();
});

test('only what is exactly right gets through the door', () => {
  const key = 'k'.repeat(20);
  expect(parseAsk(JSON.stringify({ do: 'hello', v: 1, key, name: 'x', face: 3, host: true }))).toEqual({ do: 'hello', v: 1, key, name: 'x', face: 3 });
  expect(parseAsk('{"do":"play","turn":3,"move":{"kind":1,"key":2,"cards":[4],"x":1}}')).toEqual({ do: 'play', turn: 3, move: { kind: 1, key: 2, cards: [4] } });
  for (const bad of [
    '', 'null', '[]', '1', '{"do":"begin"}', '{"do":"sit","seat":4}', '{"do":"sit","seat":"0"}', '{"do":"say","what":-1}', '{"do":"play","turn":1}',
    '{"do":"play","turn":1,"move":{"kind":1,"key":2,"cards":[54]}}', '{"do":"play","turn":1,"move":{"kind":99,"key":2,"cards":[]}}',
    '{"do":"play","turn":1,"move":{"kind":1,"key":2,"cards":{"length":1,"0":1}}}', '{"do":"hello","v":1,"key":"short","name":"","face":0}', `{"do":"say","what":1,"x":"${'y'.repeat(3000)}"}`,
  ]) expect(parseAsk(bad), bad).toBeNull();
  expect(cleanName('  小\u200b明<b>\n ')).toBe('小 明 b');
  expect(cleanName('一二三四五六七八九十')).toBe('一二三四五六七八');
  expect(cleanName('Christopher Montgomery')).toBe('Christopher Mont');
});

test('a line is one person, who asks one thing at a time', async () => {
  let asked = 0;
  table = new Table(engine, { ...quick, hint: (g) => (asked++, quick.hint(g)) }, SETTINGS, [1, 1, 1, 1], FAST);
  const host = new Guest(table, '甲', true);
  const b = new Guest(table, '乙');
  for (const key of ['c', 'd', 'e']) b.say({ do: 'hello', v: 1, key: key.repeat(16), name: key, face: 0 });
  expect(host.scene.seats.filter((s) => s.kind === 'person')).toHaveLength(2);
  table.begin();
  plays(b);
  await until(() => host.scene.look?.current === 0 && host.scene.look.phase === Phase.Play);
  for (let i = 0; i < 50; i++) host.say({ do: 'hint' });
  await until(() => host.heard.some((t) => t.at === 'hint'));
  expect(asked).toBe(1);
});

/** A robot that takes its time. */
const slow = { ...quick, async move(game: Uint8Array, level: 1 | 2 | 3 | 4) { await new Promise((r) => setTimeout(r, 60)); return quick.move(game, level); } };

test('nobody can keep the robots from thinking', async () => {
  table = new Table(engine, slow, SETTINGS, [1, 1, 1, 1], FAST);
  const [a, b] = [new Guest(table, '甲', true), new Guest(table, '乙')];
  table.begin();
  a.say({ do: 'auto', on: true });
  const { turn } = a.scene;
  let on = false;
  const noise = setInterval(() => {
    if (b.scene.look!.current === 2) return;
    b.say({ do: 'auto', on: (on = !on) });
    b.say({ do: 'hello', v: 1, key: b.key, name: '乙', face: 1 });
  }, 5);
  // whoever is at turn plays, so that it comes round to the robots again
  plays(b);
  await until(() => a.scene.turn > turn + 12).finally(() => clearInterval(noise));
});

test('the others wait only once for whoever is gone', async () => {
  open(SETTINGS, { ...FAST, gone: 300 });
  const [a, b] = [new Guest(table, '甲', true), new Guest(table, '乙')];
  table.begin();
  plays(a);
  b.say(null);
  const began = Date.now();
  await until(() => a.scene.look!.phase >= Phase.RoundOver);
  expect(Date.now() - began).toBeGreaterThan(290);
  expect(Date.now() - began).toBeLessThan(1500);
});

test('whoever comes back to the room finds the seat they had', () => {
  open();
  const a = new Guest(table, '甲', true);
  const b = new Guest(table, '乙');
  table.swap(2, 1);
  expect(b.scene.me).toBe(1);
  b.say(null);
  expect(a.scene.seats[1].kind).toBe('robot');
  expect(new Guest(table, '乙', false, b.key).scene.me).toBe(1);
});

test('another limit begins with a whole turn, and a device that slept has used nobody\'s time', async () => {
  open({ ...SETTINGS, clock: 15 });
  const a = new Guest(table, '甲', true);
  table.begin();
  await until(() => a.scene.look!.current === 0);
  const real = Date.now;
  try {
    let ahead = 10_000;
    Date.now = () => real() + ahead;
    table.set({ ...table.settings, clock: 60 });
    expect(a.scene.left).toBeGreaterThan(59_000);
    // the device sleeps for two minutes in the middle of it
    ahead += 120_000;
    const { turn } = a.scene;
    a.say({ do: 'auto', on: true });
    a.say({ do: 'auto', on: false });
    expect(a.scene.turn).toBe(turn);
    expect(a.scene.left).toBeGreaterThan(59_000);
  } finally {
    Date.now = real;
  }
});

test('a match put away without its settings goes on by the usual ones', () => {
  open();
  new Guest(table, '甲', true);
  table.begin();
  const { settings: _, ...rest } = table.saved();
  table.close();
  table = Table.restore(rest as Saved, engine, quick, FAST)!;
  expect(new Guest(table, '甲', true).scene.settings).toEqual(SETTINGS);
});

test('people look as they like, and no robot looks like one of them', () => {
  for (let i = 0; i < 20; i++) {
    table?.close();
    open();
    const [a, b] = [new Guest(table, '小李', true), new Guest(table, '小李', false, 'b'.repeat(16))];
    for (const [g, face] of [[a, 4], [b, 4]] as const) g.say({ do: 'hello', v: 1, key: g.key, name: '小李', face });
    const { seats } = a.scene;
    expect(seats.filter((s) => s.kind === 'person').map((s) => [s.name, s.face])).toEqual([['小李', 4], ['小李 2', 4]]);
    const robots = seats.filter((s) => s.kind === 'robot').map((s) => s.face);
    expect(new Set([...robots, 4]).size).toBe(3);
  }
});
