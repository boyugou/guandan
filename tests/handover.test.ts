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
