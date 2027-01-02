// The room goes to another device: what is sent, what of it is believed, and that the match goes on there.
import { expect, test } from 'vitest';
import { Phase, RULES, type Seat } from '../src/engine/engine';
import { parseGiven, rekeyed, type Given } from '../src/table/handover';
import { parseAsk, parseTell } from '../src/table/parse';
import { SETTINGS } from '../src/table/settings';
import { Table, type Saved } from '../src/table/table';
import { badge } from '../src/table/say';
import { engine, FAST, Guest, quick, until } from './kit';

const b64 = 'x'.repeat(43);
const ROOM = { kty: 'EC', crv: 'P-256', x: b64, y: b64, d: b64 };
const HOST = 'host-secret-key-of-the-device', ROOMKEY = 'known-in-this-room-as';
const plays = (g: Guest) => {
  const look = g.scene.look;
  if (look && look.phase < Phase.RoundOver && look.current === g.scene.me && !(g.scene.seats[look.me] as { auto?: boolean }).auto) g.say({ do: 'auto', on: true });
};
function at(n: 4 | 6) {
  const table = new Table(engine, quick, { ...SETTINGS, rules: { ...RULES, people: n } }, undefined, FAST);
  table.invite(false);
  const all = [new Guest(table, 'host', true, HOST), ...Array.from({ length: n - 1 }, (_, i) => new Guest(table, `p${i}`))];
  return { table, all };
}
async function over(n: 4 | 6) {
  const { table, all } = at(n);
  expect(table.begin()).toBe(true);
  table.hold(true);
  for (const g of all) (g.on = plays), plays(g);
  await until(() => all[0].scene.look!.phase >= Phase.RoundOver, 60_000);
  return { table, all };
}
const send = (table: Table, out = table.removed()): Given => ({ saved: rekeyed(table.given()!, (k) => (k === HOST ? ROOMKEY : k), null), room: ROOM, out, loan: { owner: ROOMKEY, name: 'A', seal: 'ab'.repeat(32) } });
const line = (given: unknown) => {
  const t = parseTell(JSON.stringify({ at: 'handover', step: 'state', given }));
  return t?.at === 'handover' && t.step === 'state' ? t.given : null;
};

test.each([4, 6] as const)('among %i the match goes on at the other device, with everybody on their seats', async (n) => {
  const { table, all } = await over(n);
  const before = all.map((g) => g.scene);
  const got = line(send(table))!;
  expect(got).not.toBeNull();
  const heir = all[1];
  const s = rekeyed(got.saved, (k) => (k === heir.key ? 'raw-key-of-the-heir' : k), 'raw-key-of-the-heir');
  const next = Table.restore(s, engine, quick, FAST)!;
  next.taken(heir.key);
  table.halt();
  const now = [new Guest(next, 'host', false, ROOMKEY), new Guest(next, 'p0', true, 'raw-key-of-the-heir'), ...all.slice(2).map((g) => new Guest(next, g.name))];
  now.forEach((g, i) => {
    expect(g.scene.me).toBe(before[i].me);
    expect(g.scene.host).toBe(i === 1);
    expect(g.scene.look!.levels).toEqual(before[i].look!.levels);
    expect(g.scene.look!.result).toEqual(before[i].look!.result);
    expect(g.scene.rounds).toEqual(before[i].rounds);
  });
  // others still know the friend by the same mark
  expect(now[2].scene.seats[now[0].scene.me!]).toMatchObject({ id: before[0].seats[before[0].me!].kind === 'person' && (before[0].seats[before[0].me!] as { id: string }).id, host: false });
  expect(now[2].scene.seats[now[1].scene.me!]).toMatchObject({ id: badge(heir.key), host: true });
  expect(next.saved().hostBadge).toBe(badge(heir.key));
  for (const g of now) g.say({ do: 'ready' });
  await until(() => now[0].scene.look!.round === 2);
  expect(now.every((g) => g.scene.look!.hand.length >= 26)).toBe(true);
  next.close();
});

test('the robots of six go along, each as well as it played, and play there', async () => {
  const table = new Table(engine, quick, { ...SETTINGS, rules: { ...RULES, people: 6 } }, [3, 1, 3, 6, 3, 1], FAST);
  table.invite(false);
  const all = [new Guest(table, 'host', true, HOST), new Guest(table, 'p0')];
  table.begin();
  table.hold(true);
  for (const g of all) (g.on = plays), plays(g);
  await until(() => all[0].scene.look!.phase >= Phase.RoundOver, 60_000);
  const robots = (g: Guest) => g.scene.seats.map((s) => (s.kind === 'robot' ? [s.level, s.name] : s.kind));
  const before = robots(all[0]);
  expect(before.filter(Array.isArray).map((x) => x[0])).toEqual([1, 6, 3, 1]);
  const got = line(send(table))!;
  const next = Table.restore(rekeyed(got.saved, (k) => (k === all[1].key ? 'raw-key-of-the-heir' : k), 'raw-key-of-the-heir'), engine, quick, FAST)!;
  next.taken(all[1].key);
  table.halt();
  const now = [new Guest(next, 'host', false, ROOMKEY), new Guest(next, 'p0', true, 'raw-key-of-the-heir')];
  expect(now.map(robots)).toEqual([before, before]);
  for (const g of now) (g.on = plays), g.say({ do: 'ready' });
  await until(() => now[0].scene.look!.round === 2 && now[0].scene.look!.phase >= Phase.RoundOver, 60_000);
  expect(now.map(robots)).toEqual([before, before]);
  next.close();
});

test('during a round nothing can be had, and no answer begins one meanwhile', async () => {
  const { table, all } = at(4);
  table.begin();
  expect(table.between).toBe(false);
  expect(table.given()).toBeNull();
  table.hold(true);
  for (const g of all) (g.on = plays), plays(g);
  await until(() => all[0].scene.look!.phase >= Phase.RoundOver, 60_000);
  for (const g of all) g.on = () => {}, g.say({ do: 'auto', on: false }), g.say({ do: 'ready' });
  table.goOn();
  await new Promise((r) => setTimeout(r, 60));
  expect(all[0].scene.look!.round).toBe(1);
  table.hold(false);
  await until(() => all[0].scene.look!.round === 2);
  table.close();
});

test('what is sent has no hand that is not open, nothing of the next deals, and not the key of the device', async () => {
  const { table, all } = await over(4);
  const whole = table.saved(), sent = send(table);
  expect(JSON.stringify(sent)).not.toContain(HOST);
  expect(sent.saved.round).toBeNull();
  expect(whole.round).not.toBeNull();
  const tail = (s: Saved) => Buffer.from(s.game!, 'base64').subarray(-32);
  const own = Buffer.from(whole.game!, 'base64').subarray(0, -32), theirs = Buffer.from(sent.saved.game!, 'base64').subarray(0, -32);
  expect(theirs.equals(own)).toBe(true);
  expect(tail(sent.saved).equals(tail(whole))).toBe(false);
  // the same for every match, so that it says nothing
  const another = await over(4);
  expect(tail(send(another.table).saved)).toEqual(tail(sent.saved));
  // two devices that take over the same do not deal the same
  const deals = [0, 1].map(() => {
    const t = Table.restore(rekeyed(sent.saved, (k) => k, ROOMKEY), engine, quick, FAST)!;
    t.taken('a');
    const g = new Guest(t, 'host', true, ROOMKEY);
    t.goOn();
    const { hand } = g.scene.look!;
    t.close();
    return JSON.stringify(hand);
  });
  expect(deals[0]).not.toBe(deals[1]);
  void all;
  table.close();
  another.table.close();
});

test('who can take it over says so, and only they are asked', () => {
  const { table, all } = at(4);
  expect(table.takers()).toEqual([]);
  all[2].say({ do: 'hello', v: 1, key: all[2].key, name: 'p1', face: 1, seats: 6, takes: true });
  expect(table.takers()).toEqual([{ key: all[2].key, seat: all[2].scene.me as Seat }]);
  const heard: unknown[] = [];
  table.onhandover = (...x) => heard.push(x);
  all[2].say({ do: 'handover', step: 'yes' });
  expect(heard).toEqual([[all[2].key, 'yes']]);
  expect(table.hand('nobody-of-that-name', { at: 'handover', step: 'offer' })).toBe(false);
  // nobody changes seats meanwhile
  table.hold(true);
  const seat = all[2].scene.me!;
  table.swap(0, seat);
  expect(all[2].scene.me).toBe(seat);
  expect(table.begin()).toBe(false);
  table.close();
});

test('of what comes over the line only what is right is taken', async () => {
  const { table } = await over(4);
  const good = JSON.parse(JSON.stringify(send(table, [{ key: 'somebody-who-was-removed', name: 'X', face: 2 }]))) as Given;
  expect(line(good)).toMatchObject({ out: [{ name: 'X' }] });
  const bad = (change: (g: any) => void) => {
    const g = structuredClone(good);
    change(g);
    return line(g);
  };
  for (const change of [
    (g: any) => (g.room.d = 'short'), (g: any) => delete g.room, (g: any) => (g.saved.chairs = []), (g: any) => (g.saved.chairs[0].robot = 9), (g: any) => (g.saved.chairs[1].person.key = '<b>'),
    (g: any) => (g.saved.settings.clock = 1), (g: any) => (g.saved.settings.rules.people = 5), (g: any) => (g.saved.game = 7), (g: any) => (g.saved.sat = [{ key: 'x' }]), (g: any) => (g.out = [{}]), (g: any) => (g.out = Array(101).fill(good.out[0])),
  ]) expect(bad(change)).toBeNull();
  // a host nobody has named, and words that are not known
  expect(bad((g) => (g.loan = null))!.loan).toBeNull();
  for (const change of [(g: any) => delete g.loan, (g: any) => (g.loan.seal = 'x'), (g: any) => (g.loan.owner = '')]) expect(bad(change)).toBeNull();
  const odd = bad((g) => ((g.saved.chairs[0].person.host = true), (g.saved.more = 1), (g.room.k = 'x')))!;
  expect(odd.saved.chairs.some((c) => c.person?.host)).toBe(false);
  expect(odd.saved).not.toHaveProperty('more');
  expect(odd.room).not.toHaveProperty('k');
  expect(parseGiven(null)).toBeNull();
  expect(parseAsk('{"do":"handover","step":"go"}')).toBeNull();
  expect(parseTell('{"at":"handover","step":"what"}')).toEqual({ at: 'handover', step: 'off' });
  table.close();
});

test('what the host has decided goes along: the early end, which can still be taken back, other rules, and the next match', async () => {
  const { table, all } = at(4);
  table.begin();
  const undone = all[0].scene.settings;
  // during the round, and so for the next one
  table.set({ ...undone, undo: false, next: { recall: 'last', counter: false, hint: true, rules: { ...undone.rules, tribute: false, double: 4 } } });
  // a play that somebody asks to have back is decided within the round: nothing of it is left to be sent
  expect(all[0].scene.settings.next?.rules).toMatchObject({ tribute: false, double: 4 });
  table.hold(true);
  for (const g of all) (g.on = plays), plays(g);
  await until(() => all[0].scene.look!.phase >= Phase.RoundOver, 60_000);
  expect(all.some((g) => g.scene.plea || g.scene.undo)).toBe(false);
  expect(table.settings.next?.rules?.tribute).toBe(false);
  // the match ends after the next round
  table.finish(true);
  expect(table.settings).toMatchObject({ early: 0, rules: { rounds: 2 } });
  const sent = line(JSON.parse(JSON.stringify(send(table))))!;
  expect(sent.saved.settings).toEqual(table.settings);
  // what is chosen from now on would be lost, so nothing is
  const { settings } = table;
  table.finish(false);
  table.set({ ...settings, clock: 30 });
  expect(table.settings).toEqual(settings);

  const takes = () => {
    const t = Table.restore(rekeyed(sent.saved, (k) => (k === all[1].key ? 'raw-key-of-the-heir' : k), 'raw-key-of-the-heir'), engine, quick, FAST)!;
    t.taken(all[1].key);
    const now = [new Guest(t, 'host', false, ROOMKEY), new Guest(t, 'p0', true, 'raw-key-of-the-heir'), ...all.slice(2).map((g) => new Guest(t, g.name))];
    return { t, now };
  };
  // one friend lets it end: the new rules hold in the round, and it is the last one unless the levels are equal
  const a = takes();
  expect(a.now[0].scene.settings).toMatchObject({ early: 0, undo: false });
  for (const g of a.now) g.say({ do: 'ready' });
  await until(() => a.now[0].scene.look!.round === 2);
  expect(a.now[0].scene.settings).toMatchObject({ early: 0, recall: 'last', counter: false, rules: { rounds: 2, tribute: false, double: 4 } });
  expect(a.now[0].scene.settings.next).toBeUndefined();
  expect(a.now[0].scene.look!.tribute).toEqual([]);
  a.t.hold(true);
  for (const g of a.now) (g.on = plays), plays(g);
  await until(() => a.now[0].scene.look!.phase >= Phase.RoundOver, 60_000);
  const { phase, levels } = a.now[0].scene.look!;
  expect(phase === Phase.MatchOver).toBe(levels[0] !== levels[1]);
  a.t.close();
  // the other one takes it back, and the match has its old length
  const b = takes();
  b.t.finish(false);
  expect(b.t.settings.rules.rounds).toBe(0);
  expect(b.t.settings.early).toBeUndefined();
  b.t.close();
  // it came to nothing: the host decides again
  table.hold(false);
  table.finish(false);
  expect(table.settings.early).toBeUndefined();
  table.close();
  // where the next match begins; and rules that are none are not believed
  const odd = (x: object) => line({ ...sent, saved: { ...sent.saved, settings: { ...sent.saved.settings, ...x } } });
  expect(odd({ start: { levels: [3, 8], banker: 1 } })!.saved.settings.start).toEqual({ levels: [3, 8], banker: 1 });
  expect(odd({ next: { recall: 'all', counter: true, hint: true, rules: { people: 6 } } })).toBeNull();
  expect(odd({ next: { rules: 'x' } })).toBeNull();
});

test('the words of earlier loans go along, and only what can be one', async () => {
  const { table } = await over(4);
  const good = JSON.parse(JSON.stringify(send(table))) as Given, word = 'a1'.repeat(24);
  const spent = (x: unknown) => line({ ...good, loan: { ...good.loan, spent: x } });
  expect(spent([word])!.loan!.spent).toEqual([word]);
  expect(line(good)!.loan).not.toHaveProperty('spent');
  for (const x of ['x', [1], ['<b>'], Array(9).fill(word)]) expect(spent(x)).toBeNull();
  table.close();
});
