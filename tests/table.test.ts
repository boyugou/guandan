import { afterEach, expect, test } from 'vitest';
import { Kind, Phase, RULES, type Look } from '../src/engine/engine';
import { phrase } from '../src/lang';
import { COUNT, FIRST, FIRST_COUNT } from '../src/lang/phrases';
import { parseAsk, parseTell } from '../src/table/parse';
import { GUEST, type Recall, type Settings } from '../src/table/protocol';
import { badge, cleanWords, LONGEST, maySpeak } from '../src/table/say';
import { chosen, played, recalled, SETS, SETTINGS as USUAL, settle, since } from '../src/table/settings';
import { cleanName, Table, type Saved } from '../src/table/table';
import { breaks, fitting } from '../src/ui/words';
import { engine, FAST, Guest, quick, until } from './kit';

const SETTINGS: Settings = { ...USUAL, rules: RULES, clock: 0 };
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

test('lots are drawn for the teams: each partner comes as often as the others, and not during a round', () => {
  open();
  const all = ['甲', '乙', '丙', '丁'].map((name, i) => new Guest(table, name, !i));
  const partner = { 乙: 0, 丙: 0, 丁: 0 } as Record<string, number>;
  for (let i = 0; i < 1200; i++) {
    table.mix();
    const { seats, me } = all[0].scene;
    expect(new Set(all.map((g) => g.scene.me)).size).toBe(4);
    partner[seats[(me! + 2) % 4].name]++;
  }
  // 400 each, and 16 is one standard deviation
  for (const n of Object.values(partner)) expect(Math.abs(n - 400)).toBeLessThan(90);
  table.begin();
  const was = all.map((g) => g.scene.me);
  for (let i = 0; i < 5; i++) table.mix();
  expect(all.map((g) => g.scene.me)).toEqual(was);
});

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
  // not where 乙 may come back to in this round, as long as there is another seat
  const c = new Guest(table, '丙');
  expect(c.scene.me).toBe(1);
  table.dismiss(1);
  expect(c.no).toEqual(['closed']);
  expect(a.scene.seats[1].kind).toBe('robot');
  table.dismiss(0);
  expect(a.scene.seats[0].kind).toBe('person');
});

test('who is ready stays ready when people change seats between two rounds', async () => {
  open();
  const [a, b] = [new Guest(table, '甲', true), new Guest(table, '乙')];
  table.begin();
  for (const g of [a, b]) g.say({ do: 'auto', on: true });
  await until(() => a.scene.look!.phase === Phase.RoundOver);
  for (const g of [a, b]) g.say({ do: 'auto', on: false });
  b.say({ do: 'ready' });
  table.swap(0, 1);
  table.swap(2, 3);
  expect([a.scene.me, b.scene.me]).toEqual([1, 3]);
  expect(a.scene.ready).toEqual([3]);
  // somebody new on the chair of who was ready has not said anything
  b.say({ do: 'bye' });
  const c = new Guest(table, '丙');
  c.say({ do: 'sit', seat: 3 });
  expect(a.scene.ready).toEqual([]);
  c.say({ do: 'ready' });
  a.say({ do: 'ready' });
  await until(() => a.scene.look!.round === 2);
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
  open(SETTINGS, { ...FAST, robot: 20 });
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
  open({ ...SETTINGS, clock: 0.02 as 15 });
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

test('whoever came or left since the last card finds the same seat after the host has loaded the page anew', () => {
  open();
  let saved: Saved | null = null;
  new Guest(table, '甲', true);
  table.onsave = (s) => (saved = JSON.parse(JSON.stringify(s)));
  table.begin();
  const [b, c] = [new Guest(table, '乙'), new Guest(table, '丙')];
  const seat = c.scene.me;
  b.say({ do: 'bye' });
  table.close();
  table = Table.restore(saved!, engine, quick, FAST)!;
  expect(new Guest(table, '丙').scene.me).toBe(seat);
  expect(table.saved().chairs.filter((x) => x.person)).toHaveLength(2);
});

test('between two matches everybody finds the same seat too, and the host need not wait for the next round', async () => {
  open();
  let saved: Saved | null = null;
  const host = new Guest(table, '甲', true);
  const b = new Guest(table, '乙');
  table.onsave = (s) => (saved = JSON.parse(JSON.stringify(s)));
  table.begin();
  host.on = b.on = (g) => {
    const { look, me, turn } = g.scene;
    if (look && look.phase <= Phase.Play && look.current === me) g.say({ do: 'play', turn, move: table.game!.legal()[0] });
  };
  host.on(host), b.on(b);
  await until(() => b.scene.look!.phase === Phase.RoundOver);
  table.goOn();
  expect(b.scene.look!.round).toBe(2);
  table.goOn();
  expect(b.scene.look!.round).toBe(2);
  table.end();
  b.say({ do: 'sit', seat: 3 });
  table.close();
  table = Table.restore(saved!, engine, quick, FAST)!;
  table.rise();
  expect(table.saved().chairs.some((c) => c.person)).toBe(false);
  expect(new Guest(table, '乙').scene.me).toBe(3);
  expect(new Guest(table, '甲', true).scene.me).toBe(0);
});

test('another page of the same person, or the host who sends them away: each is told why', () => {
  open();
  new Guest(table, '甲', true);
  const told: unknown[] = [];
  const say = table.enter((t) => t.at === 'no' && told.push(t));
  const key = 'k'.repeat(20);
  say({ do: 'hello', v: 1, key, name: '乙', face: 1 });
  const b = new Guest(table, '乙', false, key);
  expect(told).toEqual([{ at: 'no', why: 'closed', by: 'elsewhere' }]);
  const more = table.enter((t) => t.at === 'no' && told.push(t));
  more({ do: 'hello', v: 1, key, name: '乙', face: 1 });
  expect(b.no).toEqual(['closed']);
  table.dismiss(2);
  expect(told[1]).toEqual({ at: 'no', why: 'closed', by: 'host', refused: true });
});

test('whoever left on purpose finds the same seat after the host has loaded the page anew, and nobody sees two hands', () => {
  open();
  let saved: Saved | null = null;
  new Guest(table, '甲', true);
  table.onsave = (s) => (saved = JSON.parse(JSON.stringify(s)));
  table.begin();
  const [b, c] = [new Guest(table, '乙'), new Guest(table, '丙')];
  const [sb, sc] = [b.scene.me!, c.scene.me!];
  b.say({ do: 'bye' });
  c.say({ do: 'bye' });
  table.close();
  table = Table.restore(saved!, engine, quick, FAST)!;
  // somebody new gets the seat where nobody has been
  const d = new Guest(table, '丁');
  expect([sb, sc]).not.toContain(d.scene.me);
  expect(new Guest(table, '丙', false, c.key).scene.me).toBe(sc);
  // the last seat is taken, and then one becomes free whose hand 乙 has not seen
  const e = new Guest(table, '戊');
  expect(e.scene.me).toBe(sb);
  d.say({ do: 'bye' });
  const again = new Guest(table, '乙', false, b.key);
  expect(again.scene?.look ?? null).toBeNull();
});

test('only what is exactly right gets through the door', () => {
  const key = 'k'.repeat(20);
  expect(parseAsk(JSON.stringify({ do: 'hello', v: 1, key, name: 'x', face: 3, host: true }))).toEqual({ do: 'hello', v: 1, key, name: 'x', face: 3 });
  expect(parseAsk('{"do":"play","turn":3,"move":{"kind":1,"key":2,"cards":[4],"x":1}}')).toEqual({ do: 'play', turn: 3, move: { kind: 1, key: 2, cards: [4] } });
  for (const bad of [
    '', 'null', '[]', '1', '{"do":"begin"}', '{"do":"sit","seat":6}', '{"do":"sit","seat":"0"}', '{"do":"say","what":-1}', '{"do":"play","turn":1}',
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

test('the host learns who waits for a seat, and for how long', () => {
  open();
  const seen: string[][] = [];
  table.onqueue = (names) => seen.push(names);
  const all = ['甲', '乙', '丙', '丁'].map((n, i) => new Guest(table, n, i === 0));
  const [e, f] = ['戊', '<己>'].map((n) => new Guest(table, n));
  expect(seen).toEqual([['戊'], ['戊', '己']]);
  // asking again is no news
  e.say({ do: 'hello', v: 1, key: e.key, name: '戊', face: 0 });
  expect(seen).toHaveLength(2);
  f.say(null);
  all[1].say({ do: 'bye' });
  e.say({ do: 'hello', v: 1, key: e.key, name: '戊', face: 0 });
  expect(seen.slice(2)).toEqual([['戊'], []]);
  expect(e.scene.me).toBe(2);
});

test('a host who keeps the match says so, and an older page reads a closed room', () => {
  open();
  const host = new Guest(table, '甲', true);
  const tells: unknown[] = [];
  table.enter((t) => tells.push(t))({ do: 'hello', v: 1, key: 'k'.repeat(20), name: '乙', face: 1 });
  table.begin();
  table.close(true);
  expect(tells.at(-1)).toEqual({ at: 'no', why: 'closed', by: 'later' });
  expect(host.no).toEqual([]);
});

test('who waits for a seat is told as well when the room closes or the host goes', () => {
  for (const how of ['closeDoor', 'close', 'later'] as const) {
    open();
    const all = ['甲', '乙', '丙', '丁', '戊'].map((n, i) => new Guest(table, n, i === 0));
    expect(all[4].no).toEqual(['full']);
    if (how === 'closeDoor') table.closeDoor();
    else table.close(how === 'later');
    expect(all[4].heard.at(-1)).toEqual({ at: 'no', why: 'closed', ...(how === 'later' && { by: 'later' }) });
    expect(all[0].no).toEqual([]);
  }
});

test('before the match a broken line keeps the seat for a while, leaving does not', () => {
  open();
  const a = new Guest(table, '甲', true);
  const [b, c, d] = ['乙', '丙', '丁'].map((n) => new Guest(table, n));
  const seat = b.scene.me!;
  b.say(null);
  const e = new Guest(table, '戊');
  expect(e.no).toEqual(['full']);
  // the chair is carried to another place meanwhile
  table.swap(seat, c.scene.me!);
  const again = new Guest(table, '乙', false, b.key);
  expect(again.no).toEqual([]);
  expect(c.scene.me).toBe(seat);
  again.say(null);
  const real = Date.now;
  try {
    Date.now = () => real() + 21_000;
    // on the same line as before
    e.say({ do: 'hello', v: 1, key: e.key, name: '戊', face: 1 });
    expect(e.scene.seats.filter((s) => s.kind === 'person')).toHaveLength(4);
  } finally {
    Date.now = real;
  }
  d.say({ do: 'bye' });
  expect(new Guest(table, '己').no).toEqual([]);
  expect(a.scene.seats.every((s) => s.kind === 'person')).toBe(true);
});

test('the host loads the page anew before the match: everybody has the seat and the partner they had', () => {
  open();
  new Guest(table, '甲', true);
  const [b, c] = [new Guest(table, '乙'), new Guest(table, '丙')];
  table.swap(b.scene.me!, c.scene.me!);
  const was = [b, c].map((g) => g.scene.me);
  const kept = JSON.parse(JSON.stringify(table.saved()));
  table.close();
  table = Table.restore(kept, engine, quick, FAST)!;
  new Guest(table, '甲', true);
  expect(table.saved().chairs.filter((x) => x.person)).toHaveLength(1);
  // the other one is first this time
  const [c2, b2] = [new Guest(table, '丙', false, c.key), new Guest(table, '乙', false, b.key)];
  expect([b2, c2].map((g) => g.scene.me)).toEqual(was);
});

test('a robot that stays keeps its name, whoever comes and goes', () => {
  open();
  const a = new Guest(table, '甲', true);
  table.begin();
  const robots = () => a.scene.seats.flatMap((s, i) => (s.kind === 'robot' ? [[i, s.name]] : []));
  for (let face = 0; face < 8; face++) {
    const before = robots();
    const say = table.enter(() => {});
    say({ do: 'hello', v: 1, key: `guest${face}`.padEnd(16, 'x'), name: '客', face });
    const with_ = robots();
    // only one that looks like the person who came may have to change
    expect(with_.filter(([i, n]) => before.some(([j, m]) => i === j && m !== n)).length).toBeLessThanOrEqual(1);
    say({ do: 'bye' });
    expect(robots().filter(([i, n]) => with_.some(([j, m]) => i === j && m !== n))).toEqual([]);
  }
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

for (const may of ['all', 'last', 'none'] as Recall[]) for (const counter of [true, false]) {
  test(`a seat that may look up “${may}”, ${counter ? 'with' : 'without'} the counter, is never sent more`, async () => {
    open({ ...SETTINGS, recall: may, counter });
    const a = new Guest(table, '甲', true);
    const b = new Guest(table, '乙');
    table.begin();
    plays(a);
    plays(b);
    await until(() => b.scene.look?.round === 4, 30_000);
    let [looked, over] = [0, 0];
    let before: Look | null = null;
    let heard: string[] = [];
    const words = (log: Look['log']) => log.map((x) => JSON.stringify(x));
    for (const { look } of b.heard.flatMap((t) => (t.at === 'scene' ? [t.scene] : []))) {
      if (!look) continue;
      if (!look.result) {
        looked++;
        expect('out' in look).toBe(counter);
        // the cards that all the others hold together, which one can count oneself, and nobody's in particular
        if (look.out) expect(look.out.reduce((a, b) => a + b)).toBeLessThanOrEqual(108 - look.hand.length);
        for (const k of ['rest', 'hands']) expect(Object.keys(look)).not.toContain(k);
        if (may === 'all') expect(look.goneTricks).toBeUndefined();
        else {
          expect(look.leads.length).toBeLessThanOrEqual(may === 'last' ? 2 : 1);
          if (look.log.length) expect([look.leads[0], look.tribute]).toEqual([0, []]);
        }
        // from scene to scene nothing is missed that one has to hear and see
        heard = before?.round === look.round ? [...heard, ...words(since(before, look))] : words(look.log);
        expect(heard).toHaveLength(played(look));
      } else {
        // all hands lie open, and the round may be gone through
        over++;
        expect(look.goneTricks).toBeUndefined();
        expect(words(look.log).slice(0, heard.length)).toEqual(heard);
      }
      before = look;
    }
    expect(looked).toBeGreaterThan(100);
    expect(over).toBeGreaterThan(2);
  }, 40_000);
}

test('what is told of the tricks', () => {
  const pass = { kind: Kind.Pass, key: 0, cards: [] };
  const log = Array.from({ length: 11 }, (_, i) => ({ p: (i % 4) as 0, m: { ...pass, key: i } }));
  const look = { log, leads: [0, 4, 8], out: [1], tribute: [{}] } as unknown as Look;
  const with_ = (recall: Recall, counter = false) => ({ recall, counter });
  expect(recalled(look, with_('all', true))).toBe(look);
  const { out: _, ...uncounted } = look;
  expect(recalled(look, with_('all'))).toEqual(uncounted);
  for (const recall of ['last', 'none'] as Recall[]) {
    expect(recalled(look, with_(recall, true))).toEqual({ ...recalled(look, with_(recall)), out: [1] });
    expect(recalled(look, with_(recall))).not.toHaveProperty('out');
  }
  expect(recalled(look, with_('last'))).toMatchObject({ log: log.slice(4), leads: [0, 4], gone: 4, goneTricks: 1, tribute: [] });
  expect(recalled(look, with_('none'))).toMatchObject({ log: log.slice(8), leads: [0], gone: 8, goneTricks: 2 });
  const first = { ...look, log: [], leads: [] } as Look;
  expect(recalled(first, with_('none'))).toMatchObject({ log: [], leads: [], gone: 0, tribute: [{}] });
});

test('sentences are plain text, short, and not too many', () => {
  expect(cleanWords('  你好\n\t世界\u202e\u200b\u0000 ')).toBe('你好 世界');
  expect(cleanWords('<img src=x onerror=alert(1)>')).toBe('<img src=x onerror=alert(1)>');
  expect(cleanWords('\u2800\u3164 \u200d')).toBe('');
  expect(cleanWords('e' + '\u0301'.repeat(40))).toHaveLength(3);
  expect([...cleanWords('🥚'.repeat(200))]).toHaveLength(LONGEST);
  expect(cleanWords('👍🏽 好')).toBe('👍🏽 好');
  const times: number[] = [];
  expect([0, 100, 1000, 2000, 3000, 4000, 5000, 14_000, 16_000].map((t) => maySpeak(times, t))).toEqual([true, false, true, true, true, true, false, false, true]);
  expect(parseAsk(JSON.stringify({ do: 'write', text: '好', x: 1 }))).toEqual({ do: 'write', text: '好' });
  for (const text of [1, null, ['a'], 'x'.repeat(501)]) expect(parseAsk(JSON.stringify({ do: 'write', text }))).toBeNull();
});

test('what somebody types reaches everybody, unless the host has switched it off', () => {
  open();
  const [a, b] = [new Guest(table, '甲', true), new Guest(table, '乙')];
  const got = (g: Guest) => g.heard.filter((t) => t.at === 'write');
  table.begin();
  b.say({ do: 'write', text: ' 好牌\u202e ' });
  expect(got(a)).toEqual([{ at: 'write', seat: 2, text: '好牌' }]);
  expect(got(b)).toHaveLength(1);
  b.say({ do: 'write', text: '再说' });
  expect(b.no).toEqual(['slow']);
  table.set({ ...table.settings, chat: false });
  a.say({ do: 'write', text: '你好' });
  expect(got(b)).toHaveLength(1);
  // neither of it is kept
  expect(JSON.stringify(table.saved())).not.toContain('好牌');
});

test('a page that does not know a phrase gets its words', () => {
  // also where nobody may type: it is a phrase all the same
  open({ ...SETTINGS, chat: false });
  const [a, b] = [new Guest(table, '甲', true), new Guest(table, '乙')];
  const last = (g: Guest) => g.heard.filter((t) => t.at === 'say' || t.at === 'write').at(-1);
  // the other one is a page of an older version, which says nothing about phrases
  a.say({ do: 'hello', v: 1, key: a.key, name: '甲', face: 1, seats: 6, phrases: COUNT });
  table.begin();
  a.say({ do: 'say', what: FIRST + FIRST_COUNT });
  expect(last(a)).toEqual({ at: 'say', seat: 0, what: FIRST + FIRST_COUNT });
  expect(last(b)).toEqual({ at: 'write', seat: 0, text: phrase(FIRST_COUNT) });
  b.say({ do: 'say', what: FIRST + FIRST_COUNT - 1 });
  expect([last(a), last(b)]).toEqual(Array(2).fill({ at: 'say', seat: 2, what: FIRST + FIRST_COUNT - 1 }));
});

test('the phrases that are offered first do not depend on the cards in the hand', () => {
  const at = (more: object) => fitting({ me: 0, look: { me: 0, phase: Phase.Play, current: 1, lastPlayer: 1, last: null, left: [20, 20, 20, 20], log: [], ...more } as unknown as Look });
  const scenes = [{}, { current: 0 }, { left: [20, 3, 20, 20] }, { log: [{ p: 0, m: { kind: Kind.Pass, key: 0, cards: [] } }] }, { last: { kind: Kind.Bomb, key: 3, cards: [12, 13, 14, 15] } }, { phase: Phase.RoundOver }];
  expect(new Set(scenes.map((s) => String(at(s)))).size).toBe(scenes.length);
  for (const s of scenes) for (const hand of [[], [0, 1, 2, 3, 52, 53]]) expect(at({ ...s, hand, can: !!hand.length })).toEqual(at(s));
  // a bomb of one's own is no reason to praise it
  expect(at({ ...scenes[4], lastPlayer: 0 })).toEqual(at({}));
});

test('what may be looked up is changed from one round to the next, and everybody is told before', () => {
  open({ ...SETTINGS, clock: 0 });
  const [a, b] = [new Guest(table, '甲', true), new Guest(table, '乙')];
  table.begin();
  const now = (g: Guest) => [g.scene.settings.recall, g.scene.settings.counter, g.scene.settings.next, !!g.scene.look!.out];
  table.set({ ...table.settings, recall: 'none', counter: false });
  // this round goes on as it began
  const next = { recall: 'none', counter: false, hint: true };
  for (const g of [a, b]) expect(now(g)).toEqual(['all', true, next, true]);
  // the clock changed in between takes nothing back, and a change taken back is none
  table.set({ ...table.settings, clock: 60 });
  expect(b.scene.settings).toMatchObject({ clock: 60, next });
  table.set({ ...table.settings, next: { recall: 'all', counter: true, hint: true } });
  expect(b.scene.settings).not.toHaveProperty('next');
  table.set({ ...table.settings, next: { recall: 'last', counter: false, hint: true }, clock: 0 });
  // it is kept with the match
  expect(settle(JSON.parse(JSON.stringify(table.saved().settings))).next).toEqual({ recall: 'last', counter: false, hint: true });
  // the next match, like the next round, is played by it
  table.begin();
  for (const g of [a, b]) expect(now(g)).toEqual(['last', false, undefined, false]);
  // back at the seats it holds at once
  table.end();
  table.set({ ...table.settings, counter: true });
  expect(b.scene.settings).toMatchObject({ recall: 'last', counter: true });
  expect(b.scene.settings).not.toHaveProperty('next');
});

test('where hints are not allowed the table gives none, and answers all the same', async () => {
  for (const hint of [true, false]) {
    open({ ...SETTINGS, hint });
    const a = new Guest(table, '甲', true);
    table.begin();
    for (let i = 0; i < 400 && a.scene.look!.current !== a.scene.me; i++) await new Promise((r) => setTimeout(r, 5));
    a.say({ do: 'hint' });
    for (let i = 0; i < 200 && !a.heard.some((t) => t.at === 'hint'); i++) await new Promise((r) => setTimeout(r, 5));
    const told = a.heard.filter((t) => t.at === 'hint') as { moves: unknown[] }[];
    expect(told).toHaveLength(1);
    expect(told[0].moves.length > 0).toBe(hint);
  }
  // kept by an older version, which knew no such choice
  expect([settle({}).hint, settle({ hint: false }).hint]).toEqual([true, false]);
});

test('tournament rules kept before hints could be forbidden are the tournament rules of today', () => {
  const { hint: _, ...old } = { ...SETS.contest, chat: false };
  expect(chosen(old)).toEqual({ ...SETS.contest, chat: false });
  expect(chosen({ ...old, rules: { ...old.rules, people: 6 } })).toMatchObject({ hint: false, rules: { people: 6 } });
  // other rules keep their hints, and so do those of today in which the host allows them
  expect(chosen({ ...old, clock: 60 }).hint).toBe(true);
  expect(chosen({ ...old, hint: true }).hint).toBe(true);
  expect(chosen(null).hint).toBe(true);
  // a match that was put away goes on as it was played
  expect(settle(old).hint).toBe(true);
});

test('the next round is played by what was chosen during the last one', async () => {
  open(SETTINGS);
  const [a, b] = [new Guest(table, '甲', true), new Guest(table, '乙')];
  table.begin();
  plays(a);
  plays(b);
  table.set({ ...table.settings, recall: 'none', counter: false });
  await until(() => b.scene.look?.round === 2, 30_000);
  const looks = b.heard.flatMap((t) => (t.at === 'scene' && t.scene.look && !t.scene.look.result ? [t.scene] : []));
  for (const s of looks) expect([s.look!.round, 'out' in s.look!, s.settings.recall]).toEqual(s.look!.round === 1 ? [1, true, 'all'] : [2, false, 'none']);
}, 40_000);

test('filter on the sender, at the table and on receipt from an older host, including names', () => {
  for (const text of ['去 死 吧', '操\u200b你妈', 'kill your.self', 'ＦＵＣＫ you', 'hTtps://example.invalid']) {
    expect(cleanWords(text)).toBe('');
    expect(cleanName(text)).toBe('');
    expect(parseTell(JSON.stringify({ at: 'write', seat: 1, text }))).toBeNull();
  }
  for (const words of ['大小王炸弹', 'This bomb wins the trick!', '好牌，别急', 'a class act', 'Scunthorpe']) {
    expect(cleanWords(words)).toBe(words);
  }
  open();
  const host = new Guest(table, '甲', true);
  const other = new Guest(table, '去死吧', false, 'other'.padEnd(16, 'x'));
  expect(host.scene.seats[2].name).toBe(GUEST);
  const scene = structuredClone(host.scene);
  scene.seats[2].name = '去死吧';
  const old = parseTell(JSON.stringify({ at: 'scene', scene }));
  expect(old?.at === 'scene' && old.scene.seats[2].name).toBe(GUEST);
  new Guest(table, '乙');
  new Guest(table, '丙');
  let waiting: string[] = [];
  table.onqueue = (names) => { waiting = names; };
  new Guest(table, 'ＦＵＣＫ you', false, 'queue'.padEnd(16, 'x'));
  expect(waiting).toEqual([GUEST]);
  table.begin();
  other.say({ do: 'write', text: '去 死 吧' });
  other.say({ do: 'write', text: '好牌' });
  expect(host.heard.filter((m) => m.at === 'write')).toEqual([{ at: 'write', seat: 2, text: '好牌' }]);
  const saved = table.saved();
  saved.chairs[2].person!.name = '去死吧';
  const restored = Table.restore(saved, engine, quick, FAST)!;
  try { expect(restored.saved().chairs[2].person!.name).toBe(GUEST); }
  finally { restored.close(); }
});

test('who is removed stays out of the queue too, whatever they are called, and others with the same name come in', () => {
  open();
  const host = new Guest(table, '甲', true);
  const guest = new Guest(table, '乙');
  table.dismiss(guest.scene.me!);
  const other = new Guest(table, '乙', false, 'another'.padEnd(16, 'x'));
  expect(other.scene.seats[2].name).toBe('乙');
  new Guest(table, '丙');
  new Guest(table, '丁');
  const again = new Guest(table, '改名字', false, guest.key);
  // both times it is said, also to a page of the version before, that they are not let in
  expect([guest, again].map((g) => g.heard.at(-1))).toEqual(Array(2).fill({ at: 'no', why: 'closed', by: 'host', refused: true }));
  expect(again.heard.some((t) => t.at === 'scene')).toBe(false);
  table.dismiss(2);
  expect(host.scene.seats[2].kind).not.toBe('person');
  table.readmit(guest.key);
  expect(new Guest(table, '乙').scene.me).toBe(2);
});

test('a host sends a room alias that stays through reloads and changes on the next invitation', () => {
  open();
  const host = new Guest(table, '甲', true);
  table.invite(false);
  const b = new Guest(table, '乙');
  const alias = b.scene.seats[0];
  expect(alias.kind === 'person' && alias.id).toMatch(/^h-/);
  expect(JSON.stringify(b.scene)).not.toContain(badge(host.key));
  const restored = Table.restore(table.saved(), engine, quick, FAST)!;
  try {
    restored.invite(true);
    new Guest(restored, '甲', true);
    const other = new Guest(restored, '乙');
    expect(other.scene.seats[0]).toEqual(alias);
    restored.closeDoor();
    restored.invite(false);
    const again = new Guest(restored, '乙');
    expect(again.scene.seats[0]).not.toEqual(alias);
  } finally { restored.close(); }
});

test('people are told apart without giving their keys away', () => {
  open();
  const [a, b] = [new Guest(table, '甲', true), new Guest(table, '乙')];
  const ids = a.scene.seats.flatMap((s) => (s.kind === 'person' ? [s.id] : []));
  expect(ids).toEqual([badge(a.key), badge(b.key)]);
  expect(JSON.stringify(a.scene)).not.toContain(b.key);
});

test('settings of an older version are completed', () => {
  expect(settle(undefined)).toEqual(USUAL);
  // one choice was for both
  expect(settle({ recall: 'last' })).toMatchObject({ recall: 'last', counter: false });
  expect(settle({ recall: 'all' })).toMatchObject({ recall: 'all', counter: true });
  expect(settle({ recall: 'none', counter: true })).toMatchObject({ recall: 'none', counter: true });
  expect(settle({ clock: 30, recall: 'x' as Recall, rules: { ...RULES, double: 4 } })).toEqual({ ...USUAL, clock: 30, rules: { ...RULES, double: 4 } });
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

test('one device is heard in each room, and another takes over when it goes', () => {
  open();
  const [a, b, c] = ['甲', '乙', '丙'].map((n, i) => new Guest(table, n, i === 0));
  const at = (g: Guest) => {
    const s = a.scene.seats[g.scene.me!];
    return s.kind === 'person' ? [s.place, s.loud] : null;
  };
  expect([a, b, c].map(at)).toEqual([[0, true], [2, true], [1, true]]);
  // whoever joins is the one who falls silent
  b.say({ do: 'place', with: a.scene.me });
  expect([a, b, c].map(at)).toEqual([[0, true], [0, false], [1, true]]);
  b.say({ do: 'loud' });
  expect([a, b, c].map(at)).toEqual([[0, false], [0, true], [1, true]]);
  // changing seats does not take anybody into another room
  c.say({ do: 'sit', seat: 3 });
  expect(at(c)).toEqual([3, true]);
  // a seat with a robot, or one's own, is no room
  c.say({ do: 'place', with: 1 });
  c.say({ do: 'place', with: 3 });
  expect(at(c)).toEqual([3, true]);
  c.say({ do: 'place', with: null });
  expect(at(c)).toEqual([3, true]);
  c.say({ do: 'place', with: 0 });
  expect([a, b, c].map(at)).toEqual([[0, false], [0, true], [0, false]]);
  table.begin();
  b.say(null);
  expect([a, b, c].map(at)).toEqual([[0, true], [0, false], [0, false]]);
  a.say({ do: 'place', with: null });
  expect([a, c].map(at)).toEqual([[0, true], [2, true]]);
  const back = Table.restore(JSON.parse(JSON.stringify(table.saved())), engine, quick, FAST)!;
  expect(back.sitters().map((s) => s.kind === 'person' && s.place)).toEqual([0, false, 2, 2]);
  back.close();
  expect(parseAsk('{"do":"place","with":6}')).toBeNull();
  expect(parseAsk('{"do":"place"}')).toBeNull();
  expect(parseAsk('{"do":"place","with":null,"who":1}')).toEqual({ do: 'place', with: null });
  expect(parseAsk('{"do":"loud"}')).toEqual({ do: 'loud' });
});

test('one person says for the whole table who is in one room, and whose device is heard', () => {
  open();
  const [a, b, c, d] = ['甲', '乙', '丙', '丁'].map((n, i) => new Guest(table, n, i === 0));
  const all = [a, b, c, d];
  const seat = (g: Guest) => g.scene.me!;
  /** With how many each is in a room, and whether they are heard. */
  const now = () => all.map((g) => {
    const s = a.scene.seats;
    const me = s[seat(g)];
    return me.kind === 'person' ? `${s.filter((x) => x.kind === 'person' && x.place === me.place).length}${me.loud ? '!' : ''}` : '';
  });
  expect(now()).toEqual(['1!', '1!', '1!', '1!']);
  // a guest says it for everybody: heard is the device that deals
  c.say({ do: 'place', with: seat(a), among: all.map(seat) });
  expect(now()).toEqual(['4!', '4', '4', '4']);
  // said again nothing changes, also not whose device it is
  d.say({ do: 'sound', from: seat(b) });
  expect(now()).toEqual(['4', '4!', '4', '4']);
  a.say({ do: 'place', with: seat(b), among: all.map(seat) });
  expect(now()).toEqual(['4', '4!', '4', '4']);
  // one is taken out, by somebody else, and is heard on their own; the others stay as they were
  a.say({ do: 'place', with: seat(a), among: [seat(c)] });
  expect(now()).toEqual(['3', '3!', '1!', '3']);
  // the one who was heard goes: another one of the room is
  a.say({ do: 'place', with: seat(a), among: [seat(b)] });
  expect(now()).toEqual(['2!', '1!', '1!', '2']);
  // two rooms of two, the second one made by somebody who is not in it
  a.say({ do: 'place', with: seat(a), among: [seat(b), seat(c)] });
  expect(now()).toEqual(['2!', '2!', '2', '2']);
  // a room that grows keeps the voice it had
  a.say({ do: 'sound', from: seat(d) });
  b.say({ do: 'place', with: seat(a), among: [a, b, d].map(seat) });
  expect(now()).toEqual(['3', '3', '1!', '3!']);
  b.say({ do: 'place', with: null, among: [] });
  expect(now()).toEqual(['1!', '1!', '1!', '1!']);
  // an empty chair is in no room, and has no sound
  d.say(null);
  const before = JSON.stringify(a.scene.seats);
  a.say({ do: 'place', with: seat(a), among: [seat(a), 5] });
  a.say({ do: 'sound', from: 5 });
  expect(JSON.stringify(a.scene.seats)).toBe(before);

  expect(parseAsk('{"do":"place","with":1,"among":[1,2,2]}')).toEqual({ do: 'place', with: 1, among: [1, 2] });
  for (const bad of ['[6]', '["1"]', '7', '[0,1,2,3,4,5,0]']) expect(parseAsk(`{"do":"place","with":1,"among":${bad}}`)).toEqual({ do: 'place', with: 1 });
  expect(parseAsk('{"do":"sound","from":2}')).toEqual({ do: 'sound', from: 2 });
  expect(parseAsk('{"do":"sound"}')).toBeNull();
});

test('a short match ends after its rounds, and the next one begins', async () => {
  open({ ...SETTINGS, rules: { ...RULES, rounds: 4, tribute: false, bunched: true } });
  const a = new Guest(table, '甲', true);
  table.begin();
  plays(a);
  await until(() => a.scene.look?.phase === Phase.MatchOver, 30_000);
  const { round, result, winner, levels, tribute } = a.scene.look!;
  expect(result!.passed).toBe(false);
  expect([4, 5]).toContain(round);
  if (round === 4) expect(levels[winner as 0 | 1]).toBeGreaterThan(levels[1 - (winner as number)]);
  else expect(winner).toBe(result!.team);
  expect(tribute).toEqual([]);
}, 40_000);

test('a bomb is taken apart by less than all of it', () => {
  // four fives, three of them kept: 5 is rank 3
  const hand = [12, 13, 14, 15, 0, 1];
  expect(breaks([12], hand, 8)).toBe(true);
  expect(breaks([12, 13, 14, 15], hand, 8)).toBe(false);
  expect(breaks([0, 1], hand, 8)).toBe(false);
  // five of them: one may go
  expect(breaks([12], [...hand, 12], 8)).toBe(false);
  // the wild card is no card of its rank
  expect(breaks([12], hand, 3)).toBe(false);
});

test.each([4, 6] as const)('in a new room the seats of those who are gone are free, and each finds the old one by the name: %i', (people) => {
  const table = new Table(engine, quick, { ...SETTINGS, rules: { ...SETTINGS.rules, people } }, undefined, FAST);
  const names = ['host', 'anna', 'bert', 'cleo', 'dora', 'emil'].slice(0, people);
  const all = names.map((n, i) => new Guest(table, n, !i));
  table.begin();
  const [, anna, bert, cleo] = all;
  const was = [anna, bert].map((g) => ({ seat: g.scene.me, hand: g.scene.look!.hand }));
  for (const g of [anna, bert]) g.say(null);
  // nobody gets a seat that may belong to somebody, until the room is another one
  const early = new Guest(table, 'bert', false, 'early'.padEnd(16, 'x'));
  expect(early.no).toEqual(['full']);
  early.say(null);
  table.anew();
  expect(table.sitters().filter((s) => s.kind === 'robot').length).toBe(2);
  expect(cleo.no).toEqual([]);
  // also when the page that deals was loaded anew in between
  const again = Table.restore(JSON.parse(JSON.stringify(table.saved())), engine, quick, FAST)!;
  table.close();
  new Guest(again, 'host', true);
  const back = ['bert', 'anna'].map((n) => new Guest(again, n, false, `new-${n}`.padEnd(16, 'x'))).reverse();
  expect(back.map((g) => g.scene.me)).toEqual(was.map((w) => w.seat));
  if (people === 6) expect(back.map((g) => g.scene.look!.hand)).toEqual(was.map((w) => w.hand));
  // the chair of who only looked away is still theirs
  expect(new Guest(again, 'cleo', false, 'stranger'.padEnd(16, 'x')).no).toEqual(['full']);
  again.close();
});

test('a robot that fails after its match was ended asks nothing of the closed game', async () => {
  let fail = () => {};
  const slow = { move: () => new Promise<never>((_, no) => (fail = () => no(new Error('late')))), hint: async () => [] };
  const errors: unknown[] = [];
  const error = (e: unknown) => void errors.push(e);
  process.on('unhandledRejection', error);
  table = new Table(engine, slow, SETTINGS, undefined, FAST);
  new Guest(table, '甲', true).say({ do: 'auto', on: true });
  table.begin();
  await new Promise((r) => setTimeout(r, 20));
  table.end();
  fail();
  await new Promise((r) => setTimeout(r, 20));
  process.off('unhandledRejection', error);
  expect(errors).toEqual([]);
});

/** A match whose first to play holds what `is` asks for, out of thousands of deals. */
function deal(is: (hand: number[]) => boolean, from = 0) {
  for (let seed = from; seed < from + 20_000; seed++) {
    const game = engine.open(RULES, [seed, 7]);
    const { current } = game.look(0);
    if (is(game.look(current).hand)) return { game, seat: current, seed };
    game.close();
  }
  throw new Error('no such deal');
}
const jokers = (hand: number[]) => hand.filter((c) => c >= 52).length;
/** As it comes over a line. */
const plain = (o: object) => parseAsk(JSON.stringify(o))!;

test('a card held once or twice is never played four times', () => {
  open();
  const guests = ['甲', '乙', '丙', '丁'].map((n, i) => new Guest(table, n, i === 0));
  table.begin();
  let tried = 0;
  for (let n = 0, from = 0; n < 300; n++) {
    const { game, seat, seed } = deal((hand) => jokers(hand) < 4, from);
    from = seed + 1;
    table.game!.close();
    table.game = game;
    const g = guests.find((x) => x.scene.me === seat)!;
    const { turn } = g.scene;
    const before = game.save();
    const { hand } = game.look(seat);
    for (const c of new Set(hand)) for (const key of new Set([3, c >> 2])) {
      const heard = g.heard.length;
      g.say(plain({ do: 'play', turn, move: { kind: Kind.Bomb, key, cards: [c, c, c, c] } }));
      expect(g.heard.slice(heard)).toEqual([{ at: 'no', why: 'move' }]);
      tried++;
    }
    const heard = g.heard.length;
    g.say(plain({ do: 'play', turn, move: { kind: Kind.JokerBomb, key: 0, cards: [52, 52, 53, 53] } }));
    g.say(plain({ do: 'play', turn, move: { kind: Kind.Tribute, key: 0, cards: [hand[0]] } }));
    expect(g.heard.slice(heard)).toEqual([{ at: 'no', why: 'move' }, { at: 'no', why: 'move' }]);
    expect(game.save()).toEqual(before);
  }
  expect(tried).toBeGreaterThan(5000);
});

test('who holds all four jokers may play them, and what they say for that turn afterwards is too late', () => {
  open();
  const guests = ['甲', '乙', '丙', '丁'].map((n, i) => new Guest(table, n, i === 0));
  table.begin();
  const { game, seat } = deal((hand) => jokers(hand) === 4);
  table.game!.close();
  table.game = game;
  const g = guests.find((x) => x.scene.me === seat)!;
  const { turn } = g.scene;
  const { hand } = game.look(seat);
  const say = (kind: Kind, key: number, cards: number[]) => g.say(plain({ do: 'play', turn, move: { kind, key, cards } }));
  say(Kind.JokerBomb, 0, [52, 52, 53, 53]);
  // the jokers were accepted, and nothing but the jokers has left the hand
  expect(g.no).toEqual([]);
  expect(g.scene.turn).toBe(turn + 1);
  expect(g.scene.look!.hand).toEqual(hand.filter((c) => c < 52));
  // the three answers on which tests/browser/room.mjs stumbled once: refused, but for the turn and not for the move
  say(Kind.Bomb, 3, [hand[0], hand[0], hand[0], hand[0]]);
  say(Kind.Tribute, 0, [hand[0]]);
  expect(g.no).toEqual(['turn', 'turn']);
  expect(g.scene.look!.hand).toHaveLength(23);
});

test('a robot that fails after its match was ended asks nothing of the closed game', async () => {
  let fail = () => {};
  const slow = { move: () => new Promise<never>((_, no) => (fail = () => no(new Error('late')))), hint: async () => [] };
  const errors: unknown[] = [];
  const error = (e: unknown) => void errors.push(e);
  process.on('unhandledRejection', error);
  table = new Table(engine, slow, SETTINGS, undefined, FAST);
  new Guest(table, '甲', true).say({ do: 'auto', on: true });
  table.begin();
  await new Promise((r) => setTimeout(r, 20));
  table.end();
  fail();
  await new Promise((r) => setTimeout(r, 20));
  process.off('unhandledRejection', error);
  expect(errors).toEqual([]);
});
