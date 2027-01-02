import { afterEach, expect, test } from 'vitest';
import { Phase } from '../src/engine/engine';
import { blank, reads, roundOf, written, type Book } from '../src/record';
import { GUEST, named, type Scene } from '../src/table/protocol';
import { SETTINGS } from '../src/table/settings';
import { Table } from '../src/table/table';
import { engine, FAST, Guest, quick, until } from './kit';

let table: Table;
afterEach(() => table?.close());

test('the record of a whole match, as each of two people and two robots sees it', async () => {
  table = new Table(engine, quick, { ...SETTINGS, rules: { ...SETTINGS.rules, rounds: 4 } }, [1, 1, 1, 1], FAST);
  const guests = [new Guest(table, '甲', true), new Guest(table, '乙', false)];
  const books: Book[] = [blank(), blank()];
  const seen: Scene[] = [];
  const playing = ['', ''];
  guests.forEach((g, i) => {
    let done = -1;
    g.on = () => {
      const { look, me, turn, ready } = g.scene;
      // every scene comes, also those after the end of a round
      if (look && !look.result) playing[i] = roundOf(g.scene);
      books[i] = written(books[i], g.scene, 1000, playing[i]);
      if (!look || me === null) return;
      if (look.result && !i) seen.push(g.scene);
      if (look.phase === Phase.RoundOver && !ready.includes(me)) return g.say({ do: 'ready' });
      if (look.phase > Phase.Play || look.current !== me || done === turn) return;
      done = turn;
      g.say({ do: 'play', turn, move: table.game!.legal().at(1) ?? table.game!.legal()[0] });
    };
  });
  table.begin();
  await until(() => guests.every((g) => g.scene.look?.phase === Phase.MatchOver), 60_000);
  const n = guests[0].scene.look!.round;
  const [a, b] = books;
  for (const r of books) {
    expect(r.rounds[0]).toBe(n);
    expect(r.places.reduce((x, y) => x + y)).toBe(n);
    expect(r.matches[0]).toBe(1);
    expect(r.since).toBe(1000);
    // robots sit on the other side, both of them, and count once
    expect(r.robots).toEqual({ with: [0, 0], against: r.rounds });
  }
  // the two are partners, so they win the same
  expect(a.people).toEqual([{ name: '乙', with: a.rounds, against: [0, 0], at: 1000 }]);
  expect(b.people[0].name).toBe('甲');
  expect([b.rounds, b.double, b.doubled, b.matches]).toEqual([a.rounds, a.double, a.doubled, a.matches]);
  // the page is loaded anew while the result is shown
  expect(written(a, JSON.parse(JSON.stringify(seen.at(-1))), 2000, playing[0])).toBe(a);
  // a robot has played it to its end
  const auto = structuredClone(JSON.parse(JSON.stringify(seen[0]))) as Scene;
  (auto.seats[0] as { auto: boolean }).auto = true;
  expect(written(blank(), auto, 1, roundOf(auto)).rounds).toEqual([0, 0]);
  expect(reads(JSON.parse(JSON.stringify(a)))).toEqual(a);
  for (const bad of [null, {}, { ...a, rounds: 'x' }, { ...a, people: [{}] }]) expect(reads(bad as Book)).toEqual(blank());
}, 90_000);

test('two who gave no name are not one person in the record', async () => {
  table = new Table(engine, quick, { ...SETTINGS, rules: { ...SETTINGS.rules, rounds: 4 } }, [1, 1, 1, 1], FAST);
  const guests = [new Guest(table, '甲', true), new Guest(table, GUEST), new Guest(table, '乙'), new Guest(table, GUEST, false, 'another'.padEnd(16, 'x'))];
  let over: Scene | null = null;
  guests.forEach((g, i) => {
    let done = -1;
    g.on = () => {
      const { look, me, turn } = g.scene;
      if (!look || me === null) return;
      if (look.result) return void (i || (over ??= g.scene));
      if (look.phase > Phase.Play || look.current !== me || done === turn) return;
      done = turn;
      g.say({ do: 'play', turn, move: table.game!.legal().at(1) ?? table.game!.legal()[0] });
    };
  });
  table.begin();
  await until(() => !!over, 60_000);
  const scene = named(over!);
  const r = written(blank(), scene, 1, roundOf(scene));
  expect(r.rounds[0]).toBe(1);
  expect(r.people.map((p) => p.name)).toEqual(['乙']);
}, 90_000);

test('a round counts once for who has played in it, also after a lost line or a new page, and not for who gets a seat at its end', async () => {
  table = new Table(engine, quick, SETTINGS, [1, 1, 1, 1], FAST);
  /** What a device keeps, also when its page is loaded anew: the record, and the round it saw being played. */
  interface Device { book: Book; playing: string }
  const device = (): Device => ({ book: blank(), playing: '' });
  const sees = (d: Device, s: Scene) => {
    if (s.look && !s.look.result) d.playing = roundOf(s);
    d.book = written(d.book, s, 1, d.playing);
  };
  let at8 = () => {};
  const sits = (name: string, d: Device, host = false) => {
    const g = new Guest(table, name, host);
    let done = -1;
    g.on = () => {
      const { look, me, turn } = g.scene;
      sees(d, g.scene);
      if (!look || look.phase > Phase.Play) return;
      if (look.log.length >= 8) at8();
      if (look.current !== me || done === turn) return;
      done = turn;
      g.say({ do: 'play', turn, move: table.game!.legal()[0] });
    };
    return g;
  };
  const [a, b, c, e] = [device(), device(), device(), device()];
  const host = sits('甲', a, true);
  let [second, third] = [sits('乙', b), sits('丙', c)];
  // the page of 乙 is loaded anew in the middle of the round, the line of 丙 breaks there
  let anew = b;
  let cut = 0;
  at8 = () => {
    at8 = () => {};
    cut = table.game!.look(0).phase;
    second.say(null);
    third.say(null);
    anew = JSON.parse(JSON.stringify(b));
    second = sits('乙', anew);
  };
  table.begin();
  await until(() => !!host.scene.look!.result && !!second.scene.look?.result);
  expect(cut).toBe(Phase.Play);
  expect(c.book).toEqual(blank());
  // 丙 is back only now, and 戊 gets a seat
  third = sits('丙', c);
  const fifth = sits('戊', e);
  await until(() => !!third.scene?.look?.result && !!fifth.scene?.look?.result);
  // the result is sent again and again
  for (const g of [host, second, third, fifth]) g.on(g);
  const rounds = () => [a, anew, c, e].map((d) => d.book.rounds[0]);
  expect(rounds()).toEqual([1, 1, 1, 0]);
  expect(e.book).toEqual(blank());
  // the next one is played by all four
  table.goOn();
  await until(() => [host, second, third, fifth].every((g) => g.scene.look!.round === 2 && g.scene.look!.result));
  expect(rounds()).toEqual([2, 2, 2, 1]);
}, 60_000);

test('seats changed while the result is shown: the round is not written down a second time', async () => {
  table = new Table(engine, quick, SETTINGS, [1, 1, 1, 1], FAST);
  const guests = [new Guest(table, '甲', true), new Guest(table, '乙')];
  const [a, b] = guests;
  let book = blank(), playing = '';
  a.on = () => {
    if (a.scene.look && !a.scene.look.result) playing = roundOf(a.scene);
    book = written(book, a.scene, 1, playing);
  };
  guests.forEach((g) => g.say({ do: 'auto', on: false }));
  let done = -1;
  const plays = (g: Guest) => {
    const { look, me, turn } = g.scene;
    if (!look || look.result || look.current !== me || done === turn) return;
    done = turn;
    g.say({ do: 'play', turn, move: table.game!.legal().at(1) ?? table.game!.legal()[0] });
  };
  const noted = a.on;
  a.on = (g) => (noted(g), plays(g));
  b.on = plays;
  table.begin();
  await until(() => !!a.scene.look?.result, 60_000);
  await new Promise((r) => setTimeout(r));
  expect(book.rounds[0]).toBe(1);
  const once = book;
  table.swap(0, 1);
  await new Promise((r) => setTimeout(r));
  expect(a.scene.me).toBe(1);
  expect(book).toEqual(once);
}, 90_000);
