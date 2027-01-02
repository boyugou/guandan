// Nothing may ever bring a table to a standstill: whole matches of four and of six on a clock that is made up, while
// people leave, come back, sleep, are replaced, say things twice and too late, and the page that deals is loaded anew.
// As long as somebody is there who would play, the match has to go on. `STILL=2000` plays that many, `SEED=17` only that one.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Kind, PASS, Phase, RULES, type Look, type Move, type People, type Seat } from '../src/engine/engine';
import { far, near, type Link } from '../src/net/link';
import type { WebWay } from '../src/net/web';
import { rekeyed } from '../src/table/handover';
import { parseAsk, parseTell } from '../src/table/parse';
import type { Ask, Level, Scene } from '../src/table/protocol';
import { SETTINGS, wanted } from '../src/table/settings';
import { Table, type Saved, type Thinker } from '../src/table/table';
import { engine, Guest, quick } from './kit';

/** ms on the made-up clock without anything being played, while nobody is away for longer than `AWAY`: then it stands still. */
const STILL = 240_000, AWAY = 70_000;
/** The same while whoever is to play sits before a page that is awake and has a line: nobody here thinks for longer than 15 s. */
const SHORT = 45_000;
const MATCHES = Number(process.env.STILL ?? 24);

const dice = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.stubGlobal('WebSocket', { OPEN: 1 });
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('removeEventListener', () => {});
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} });
});
afterEach(() => (vi.unstubAllGlobals(), vi.restoreAllMocks(), vi.useRealTimers()));

async function match(seed: number, people: People): Promise<{ plays: number; rounds: number; events: number; passed: number }> {
  const random = dice(seed);
  const chance = (p: number) => random() < p;
  const some = (a: number, b: number) => a + random() * (b - a);
  const one = <T>(all: readonly T[]) => all[Math.floor(random() * all.length)];
  vi.spyOn(crypto, 'getRandomValues').mockImplementation((a) => ((a as unknown as Uint32Array).forEach((_, i) => ((a as unknown as Uint32Array)[i] = random() * 2 ** 32)), a));
  const log: string[] = [];
  const note = (what: string) => (log.push(`${Math.round(Date.now() / 100) / 10} ${what}`), log.length > 60 && log.shift());

  // what thinks may be slow, fail, or say what cannot be played
  const thinker: Thinker = {
    async move(game) {
      const g = engine.load(game)!;
      const all = g.legal();
      g.close();
      await new Promise((r) => setTimeout(r, some(0, 1500)));
      if (chance(0.01)) throw new Error('the thread has died');
      return chance(0.01) ? { kind: Kind.Single, key: 99, cards: [] } : all[Math.min(all.length - 1, Math.floor(random() ** 3 * all.length))];
    },
    async hint() {
      await new Promise((r) => setTimeout(r, some(0, 3000)));
      return [PASS];
    },
  };

  let table: Table;
  let kept: Saved | null = null;
  /** The page that deals is open. */
  let dealing = false;
  let since = { who: '', at: 0 };
  let turns = 0, moved = Date.now(), events = 0, rounds = 0;

  let lines = 0;
  /** A line that keeps the order and loses nothing until it breaks, and then all that is on its way. */
  class Line {
    readyState = 0;
    readonly no = ++lines;
    onopen = () => {};
    onmessage = (_: { data: string }) => {};
    onclose = () => {};
    private say: ((a: Ask | null) => void) | null = null;
    private at = { in: 0, out: 0 };
    private held: string[] = [];
    readonly slow = chance(0.2) ? some(200, 1500) : some(5, 120);
    constructor(private readonly who: () => Person) {
      setTimeout(() => this.open(), this.slow);
    }
    private open() {
      if (this.readyState) return;
      if (!dealing || this.who().asleep) return void setTimeout(() => this.open(), 1000);
      this.readyState = 1;
      const { table: at } = { table };
      this.say = at.enter((t) => this.carry('in', JSON.stringify(t), (s) => {
        if (this.readyState !== 1) return;
        if (this.who().asleep) this.held.push(s);
        else this.onmessage({ data: s });
      }));
      this.onopen();
    }
    private carry(way: 'in' | 'out', text: string, f: (s: string) => void) {
      const at = (this.at[way] = Math.max(this.at[way], Date.now() + this.slow * some(0.5, 1.5)));
      setTimeout(() => (this.readyState !== 3 || (way === 'out' && this.polite)) && f(text), at - Date.now());
    }
    send(text: string) {
      this.last = text;
      this.carry('out', text, (s) => {
        const ask = parseAsk(s);
        if (ask) this.say?.(ask);
      });
    }
    last = '';
    wake() {
      for (const s of this.held.splice(0)) this.onmessage({ data: s });
    }
    /** Each side finds out when it does. */
    cut(here: number, there: number) {
      if (this.readyState === 3) return;
      this.readyState = 3;
      const { say } = this;
      setTimeout(() => say?.(null), there);
      setTimeout(() => this.onclose(), here);
    }
    /** Closed on purpose: what was said before still arrives. */
    private polite = false;
    close() {
      this.polite ||= this.readyState === 1;
      this.cut(0, Math.max(this.slow, this.at.out - Date.now() + 1));
    }
  }

  /** Somebody with a page: presses what the page offers, when they get to it. */
  class Person {
    link: Link | null = null;
    line: Line | null = null;
    asleep = false;
    /** As in `useTurn`: what was said in this turn has no answer yet. */
    private sent = -1;
    private timer: ReturnType<typeof setTimeout> | undefined;
    gone = false;
    private stuck = 0;
    /** Their line breaks with the next thing that they play. */
    trips = false;
    constructor(readonly name: string, public host: boolean) {}
    /** What others go by, and the key that never leaves the device of whoever deals. */
    get own() {
      return this.name.padEnd(16, 'x');
    }
    get raw() {
      return `raw-${this.own}`;
    }
    get me() {
      return { key: this.host ? this.raw : this.own, name: this.name, face: this.name.length % 8 };
    }
    get scene(): Scene | null {
      return this.link?.scene.value ?? null;
    }
    come() {
      this.gone = false;
      if (this.host) this.link = near(table, this.me);
      else {
        const way = { dial: () => (this.line = new Line(() => this)), close() {}, trouble: undefined, slow: undefined };
        this.link = far(way as unknown as WebWay, this.me);
      }
      this.link.onno = () => (this.sent = -1);
      this.sent = -1;
      clearTimeout(this.timer);
      this.poll();
    }
    go() {
      this.gone = true;
      clearTimeout(this.timer);
      this.link?.close();
      this.link = null;
    }
    private poll() {
      this.timer = setTimeout(() => {
        if (this.gone) return;
        if (!this.asleep && (!this.host || dealing)) this.act();
        this.poll();
      }, chance(0.03) ? some(3000, 15_000) : some(30, 900));
    }
    private act() {
      const { link, scene } = this;
      const state = link!.state.value;
      // what closes a page offers to come in again
      if (['closed', 'host', 'next', 'later', 'elsewhere', 'version'].includes(state)) {
        if (state !== 'version' && chance(0.1)) this.go(), this.come();
        return;
      }
      if (!scene?.look || scene.me === null || state !== 'open') return;
      const { look } = scene, self = scene.seats[look.me];
      const auto = self.kind === 'person' && self.auto;
      if (look.phase >= Phase.RoundOver) {
        const ready = scene.ready.includes(look.me);
        const waiting = scene.seats.some((s, i) => s.kind !== 'robot' && !s.auto && (people > 4 || (s.kind === 'person' && s.here)) && !scene.ready.includes(i as Seat));
        if (!ready) this.say({ do: 'ready' });
        else if (this.host && waiting && chance(0.02)) note('the host goes on'), table.goOn();
        return;
      }
      if (this.host && people > 4) {
        const who = scene.seats[look.current];
        if ((who.kind === 'empty' && !who.auto) || (who.kind === 'person' && !who.here && !who.auto)) {
          if (++this.stuck > 12) this.stuck = 0, note(`the host lets it go on for ${look.current}`), table.stand(look.current, true);
          return;
        }
        this.stuck = 0;
      }
      if (auto) return void (chance(0.05) && this.say({ do: 'auto', on: false }));
      // the question stands where the buttons are
      if (scene.plea?.waits.includes(look.me)) return void (chance(0.4) && this.say({ do: 'agree', yes: chance(0.85) }));
      if (look.current !== look.me || this.sent === scene.turn) return;
      this.sent = scene.turn;
      this.say({ do: 'play', move: this.move(look), turn: scene.turn });
      if (this.trips) this.trips = false, this.line?.cut(some(0, 2000), some(0, 2000));
    }
    private move(look: Look): Move {
      if (look.phase === Phase.Return) return { kind: Kind.Tribute, key: 0, cards: [one(look.give!)] };
      if (look.last && chance(0.35)) return PASS;
      const all = engine.answers(look.hand, look.level, look.last, people);
      if (!all.length) return PASS;
      return chance(0.5) ? all.reduce((a, b) => (b.cards.length > a.cards.length ? b : a)) : one(all);
    }
    say(a: Ask) {
      if (this.host ? dealing : true) this.link?.ask(a);
    }
  }

  let host = new Person('host', true);
  const guests = Array.from({ length: people === 6 ? 5 : Math.floor(random() * 4) }, (_, i) => new Person(`guest${i}`, false));
  let count = guests.length;
  const watch = (t: Table) => {
    t.onsave = (s) => (kept = structuredClone(s));
  };
  const settings = { ...SETTINGS, clock: one([0, 0, 15, 60] as const), rules: { ...RULES, people, rounds: 4 as const, bunched: chance(0.3), tribute: chance(0.9), giveLevel: chance(0.3) }, ...(chance(0.5) && { start: { levels: [0, 1].map(() => Math.floor(random() * 13)) as [number, number], banker: one([0, 1] as const) } }) };
  table = new Table(engine, thinker, settings, [1, 2, 3, 4], undefined, random);
  watch(table);
  dealing = true;
  host.come();
  for (const g of guests) g.come();
  /** The page that deals is gone for a while, with a good-bye or without. */
  const away = (ms: number, bye: boolean) => {
    if (!dealing || !kept?.game) return;
    dealing = false;
    clearTimeout(back);
    const saved = JSON.parse(JSON.stringify(kept)) as Saved;
    if (bye) table.close(true);
    else for (const g of guests) g.line?.cut(some(0, 4000), 0);
    const old = table;
    setTimeout(() => {
      if (!bye) old.close(true);
      const t = Table.restore(saved, engine, thinker);
      if (!t) throw new Error('what was kept cannot be read');
      table = t;
      watch(t);
      dealing = true;
      host.go();
      host.come();
    }, ms);
  };
  let back: ReturnType<typeof setTimeout> | undefined;

  /** The room is on its way to another device: nothing goes on until that is decided. */
  let passing = false;
  let passed = 0;
  /** What everybody knows of a match, and where they sit: the same on whichever device it is. */
  const whole = (t: Table, key: (k: string) => string) => {
    const s = t.saved();
    return JSON.stringify({
      looks: Array.from({ length: people }, (_, i) => t.game!.look(i as Seat)), settings: s.settings, story: s.story,
      chairs: s.chairs.map((c) => ({ ...c, face: people > 4 || c.person ? 0 : c.face, stand: !!c.stand, person: c.person && { ...c.person, host: false, key: key(c.person.key) } })),
      sat: (s.sat ?? []).map((x) => ({ key: key(x.key), seat: x.seat, place: x.place, round: x.round })), evening: s.evening && { ...s.evening, people: s.evening.people.map((p) => ({ ...p, key: key(p.key) })) },
    }, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
  };
  const seated = (t: Table) => t.saved().chairs.flatMap((c) => (c.person ? [c.person.key] : []));
  /** As in src/ui/lending.ts, without what the browser has to do with it. */
  const handOver = () => {
    if (!dealing || passing || !table.game) return;
    if (!table.between) {
      if (table.given()) throw new Error(say('in the middle of a round', 'hands are given away'));
      return;
    }
    const to = one(guests.filter((g) => seated(table).includes(g.own) && g.link?.state.value === 'open' && g.line?.readyState === 1));
    if (!to) return;
    const from = table, was = host;
    passing = true;
    from.hold(true);
    const stays = (why: string) => (note(`the room stays: ${why}`), (passing = false), (moved = Date.now()), from.hold(false));
    setTimeout(() => {
      if (table !== from || !dealing) return void (passing = false);
      if (!guests.includes(to) || !seated(from).includes(to.own)) return stays('the friend has gone');
      if (chance(0.3)) return stays('the friend says no');
      const mine = (k: string) => (k === was.raw ? was.own : k);
      const before = whole(from, mine), all = from.saved(), sent = from.given();
      if (!sent) throw new Error(say('between two rounds', 'nothing can be given'));
      const coordinate = 'x'.repeat(43);
      const text = JSON.stringify({ at: 'handover', step: 'state', given: { saved: rekeyed(sent, mine, null), room: { x: coordinate, y: coordinate, d: coordinate }, out: from.removed().slice(0, 100), loan: null } });
      if (text.includes('raw-')) throw new Error(say('in what is sent', 'the key of a device'));
      setTimeout(() => {
        if (table !== from || !dealing) return void (passing = false);
        if (chance(0.1)) return (passing = false), from.halt(), (kept = all), (dealing = true), away(20_000, false);
        const tell = parseTell(text);
        const got = tell?.at === 'handover' && tell.step === 'state' ? tell.given : null;
        if (!got) throw new Error(say(text, 'what is sent is not understood'));
        const next = Table.restore(rekeyed(got.saved, (k) => (k === to.own ? to.raw : k), to.raw), engine, thinker);
        if (!next?.between) throw new Error(say('at the other device', 'the match cannot be taken up'));
        next.taken(to.own);
        next.shutOut(got.out);
        const after = whole(next, (k) => (k === to.raw ? to.own : k));
        if (after !== before) {
          const at = [...before].findIndex((c, i) => c !== after[i]);
          throw new Error(say(`…${[before, after].map((x) => x.slice(Math.max(0, at - 200), at + 200)).join('\n…')}`, 'another match'));
        };
        note(`${to.name} has the room of ${was.name}`);
        from.halt();
        for (const g of [was, ...guests]) g.line?.cut(some(0, 4000), 0);
        was.go();
        to.go();
        [to.host, was.host] = [true, false];
        host = to;
        guests.splice(guests.indexOf(to), 1, was);
        table = next;
        watch(next);
        kept = structuredClone(next.saved());
        host.come();
        was.come();
        passing = false;
        passed++;
        moved = Date.now();
      }, some(0, 3000));
    }, some(200, 8000));
  };

  const happens: Record<string, (g: Person | undefined) => void> = {
    'a line breaks': (g) => g?.line?.cut(some(0, 8000), some(0, 15_000)),
    'a line breaks for a moment': (g) => g?.line?.cut(some(0, 300), some(0, 300)),
    'what is said next is lost': (g) => void (g && (g.trips = true)),
    'the guest knows late': (g) => g?.line?.cut(some(8000, 20_000), some(0, 100)),
    'the table knows late': (g) => g?.line?.cut(0, some(8000, 20_000)),
    'a page sleeps': (g) => {
      if (!g || g.asleep) return;
      g.asleep = true;
      const line = g.line;
      const held = chance(0.5);
      if (!held) setTimeout(() => line?.cut(0, 0), 15_000);
      setTimeout(() => ((g.asleep = false), g.line?.wake()), 40_000);
    },
    'somebody goes for good': (g) => {
      if (!g) return;
      if (chance(0.7)) g.say({ do: 'bye' });
      g.go();
      guests.splice(guests.indexOf(g), 1);
      setTimeout(() => {
        const n = new Person(`guest${count++}`, false);
        guests.push(n);
        n.come();
      }, some(0, AWAY));
    },
    'somebody goes and comes back': (g) => {
      if (!g) return;
      if (chance(0.5)) g.say({ do: 'bye' });
      g.go();
      setTimeout(() => guests.includes(g) && g.gone && g.come(), some(0, AWAY));
    },
    'another comes to the door': () => {
      if (guests.length > people) return;
      const n = new Person(`guest${count++}`, false);
      guests.push(n);
      n.come();
    },
    'replaced': () => table.replace(Math.floor(random() * people) as Seat),
    'dismissed': () => table.dismiss(Math.floor(random() * people) as Seat),
    'said twice': (g) => {
      const { line } = g ?? {};
      const was = line?.last;
      if (was) for (const ms of [0, some(0, 3000)]) setTimeout(() => line!.readyState === 1 && line!.send(was), ms);
    },
    'said late': (g) => {
      const { line } = g ?? {};
      const was = line?.last;
      if (was) setTimeout(() => g!.line?.readyState === 1 && g!.line.send(was), some(3000, 30_000));
    },
    'nonsense': (g) => g?.say({ do: 'play', turn: g.scene?.turn ?? 0, move: { kind: Kind.Pair, key: 3, cards: [1, 2] } }),
    'a robot is to play': (g) => (g ?? host).say({ do: 'auto', on: true }),
    'not any more': (g) => (g ?? host).say({ do: 'auto', on: false }),
    'a hint': (g) => (g ?? host).say({ do: 'hint' }),
    'another look': (g) => g?.link?.meet({ ...g.me, face: Math.floor(random() * 8) }),
    'a second page': (g) => {
      if (!g?.link) return;
      // the first one is told, and closes its line
      g.go();
      g.come();
    },
    'knocked': (g) => (g ?? host).say({ do: 'nudge' }),
    'not looking': (g) => g?.say({ do: 'away', on: chance(0.5) }),
    'another clock': () => table.set({ ...table.settings, clock: one([0, 15, 60] as const) }),
    'other lookups': () => table.set({ ...table.settings, recall: one(['all', 'last', 'none'] as const), counter: chance(0.5) }),
    'other rules': () => {
      const was = wanted(table.settings);
      const rules = { ...was.rules, rounds: one([0, 4, 8]), ace: one([0, 1, 2] as const), tribute: chance(0.5), giveLevel: chance(0.5), double: one([3, 4] as const), aceDouble: chance(0.5), bunched: chance(0.5) };
      table.set({ ...table.settings, next: { ...was, rules } });
    },
    'the end is announced': () => table.finish(true),
    'the end is taken back': () => table.finish(false),
    'changes places': (g) => (g ?? host).say({ do: 'sit', seat: Math.floor(random() * people) as Seat }),
    'the host changes places': () => table.swap(Math.floor(random() * people) as Seat, Math.floor(random() * people) as Seat),
    'taken back': () => { for (const g of [host, ...guests]) if (g.scene?.undo) g.say({ do: 'undo' }); },
    'lots are drawn': () => table.mix((n) => Math.floor(random() * n)),
    'let it go on': () => table.stand(Math.floor(random() * people) as Seat, chance(0.5)),
    'the host loads anew': () => away(some(300, 6000), false),
    'the host goes and comes back': () => away(some(5000, AWAY), true),
    'the room is handed over': handOver,
    'the host sleeps': () => {
      // no timer runs there, and then all that are due at once
      vi.setSystemTime(Date.now() + 40_000);
      moved += 40_000;
      since.at += 40_000;
    },
  };
  const names = Object.keys(happens);
  const wild = one([0.02, 0.08, 0.3]);
  /** It comes in gusts: in the quiet after one nothing else sets going again what has come to a stand. */
  let gust = 0;
  const inside = () => table as unknown as { turn: number; due: unknown; plea: unknown; busy: number; epoch: number; ready: Set<number>; chairs: { person: { name: string; host: boolean; port: unknown; auto: boolean } | null; stand: boolean }[] };
  /** What the table waits for right now. null: for nothing that could ever come. */
  const waits = (): 'time' | 'the host' | string | null => {
    const t = inside(), look = table.game!.look(0);
    // no answer to somebody who wants a play back is an answer after a while
    if (t.due || t.plea || t.busy === t.epoch) return 'time';
    const here = t.chairs.flatMap(({ person: p }, i) => (p?.port ? [{ ...p, i }] : []));
    if (look.phase >= Phase.RoundOver) return here.find((p) => !t.ready.has(p.i))?.name ?? (here.some((p) => p.host) && t.chairs.some(({ person: p, stand }, i) => !t.ready.has(i) && !p?.auto && !stand) ? 'the host' : null);
    const { person: p, stand } = t.chairs[look.current];
    if (stand || p?.auto) return null;
    return p?.port ? p.name : people > 4 ? 'the host' : null;
  };
  const say = (what: string, fault = 'it stands still') => {
    const t = inside();
    const look = table.game?.look(0);
    return `seed ${seed}, ${people} people: ${fault}, ${what}
phase ${look?.phase}, round ${look?.round}, seat ${look?.current}, turn ${t.turn}, ${t.due ? 'a timer' : 'no timer'}, ${t.busy === t.epoch ? 'a robot thinks' : 'no robot thinks'}, ready ${[...t.ready]}, dealing ${dealing}
${t.chairs.map(({ person: p, stand }, i) => `${i}: ${p ? `${p.name}${p.port ? '' : ' without a line'}${p.auto ? ' auto' : ''}` : 'nobody'}${stand ? ' stand' : ''}`).join('; ')}
${[host, ...guests].map((g) => `${g.name}: ${g.link?.state.value ?? 'gone'}, seat ${g.scene?.me}, turn ${g.scene?.turn}, line ${g.line?.readyState}${g.asleep ? ', asleep' : ''}`).join('\n')}
${log.slice(-25).join('\n')}`;
  };

  // everybody is there before it begins
  for (let i = 0; i < 60 && !(table.sitters().filter((s) => s.kind === 'person').length > guests.length); i++) await vi.advanceTimersByTimeAsync(500);
  if (!table.begin()) throw new Error(`seed ${seed}: it does not begin`);
  moved = Date.now();
  let was = '';
  for (;;) {
    await vi.advanceTimersByTimeAsync(200);
    if (dealing && table.game) {
      const look = table.game.look(0);
      const now = `${look.round} ${look.phase} ${look.log.length} ${look.tribute.length}`;
      if (now !== was) {
        [was, moved] = [now, Date.now()], turns++;
        // between two rounds there is not much time for it
        if (look.phase === Phase.RoundOver && chance(0.5)) handOver();
      }
      rounds = look.round;
      // whatever has come together: the engine plays by what everybody reads, and each sees their own cards and no others
      const { rules: r, early } = table.settings;
      const said = `${[r.ace, +r.streak, r.report, r.double, +r.giveLevel, +r.tribute, +r.aceDouble, r.rounds, +r.bunched]}`;
      if (`${look.rules.slice(0, 9)}` !== said) throw new Error(say(`the engine plays by ${look.rules}, and the settings say ${said}`, 'two rules'));
      if (r.rounds && look.round > r.rounds + 1) throw new Error(say(`the match goes on after round ${r.rounds}, announced: ${early !== undefined}`, 'no end'));
      for (const g of [host, ...guests]) {
        const { scene } = g;
        // a page without a line may still show the table as it was before the host loaded it anew, which counts its turns afresh
        if (!scene?.look || scene.turn !== inside().turn || look.result || (g.line && g.line.readyState !== 1) || g.link!.state.value !== 'open') continue;
        const own = scene.me === null ? '' : `${table.game.look(scene.me).hand}`;
        if (`${scene.look.hand}` !== own) throw new Error(say(`${g.name} in seat ${scene.me} is shown ${scene.look.hand}, and not ${own}`, 'another hand'));
      }
      if (look.phase === Phase.MatchOver) break;
    }
    // the host who is away is not waiting, and the turns of a table that is taken up again are counted anew
    if (!dealing || passing) since = { who: '', at: 0 };
    if (passing) moved = Date.now();
    if (Date.now() - moved > STILL) throw new Error(say(`nothing has been played for ${STILL / 1000} s`));
    if (dealing && table.game && !passing) {
      const who = waits();
      if (!who) throw new Error(say('and nobody can do anything'));
      const p = [host, ...guests].find((g) => g.name === who);
      const now = `${who} ${inside().turn} ${p?.line?.no}`;
      if (!p || p.asleep || (p.line && p.line.readyState !== 1)) since = { who: '', at: 0 };
      else if (since.who !== now) since = { who: now, at: Date.now() };
      else if (Date.now() - since.at > SHORT) throw new Error(say(`${who} could do something for ${SHORT / 1000} s, and the page does not know`));
    }
    if (Date.now() > gust + 90_000) gust = Date.now() + some(2000, 60_000);
    if (Date.now() < gust && chance(wild)) {
      const what = one(names);
      note(what);
      events++;
      // most can go wrong with whoever is to play
      const p = dealing && table.game && inside().chairs[table.game.look(0).current].person;
      happens[what]((chance(0.5) && guests.find((g) => p && g.name === p.name)) || one(guests));
    }
  }
  dealing = false;
  table.close();
  for (const g of [host, ...guests]) g.go();
  vi.clearAllTimers();
  return { plays: turns, rounds, events, passed };
}

const seeds = process.env.SEED ? [Number(process.env.SEED)] : Array.from({ length: MATCHES }, (_, i) => i + Number(process.env.FROM ?? 0));
test(`no match stands still: ${seeds.length} of them`, { timeout: 24 * 3600e3 }, async () => {
  const all = { plays: 0, rounds: 0, events: 0, passed: 0 };
  const bad: string[] = [];
  for (const seed of seeds) {
    const got = await match(seed, seed % 2 ? 6 : 4).catch((e: Error) => (vi.clearAllTimers(), bad.push(e.message.startsWith('seed ') ? e.message : e.stack!), null));
    if (got) for (const k of ['plays', 'rounds', 'events', 'passed'] as const) all[k] += got[k];
    if (bad.length > 4) break;
  }
  if (process.env.STILL) process.stderr.write(`${seeds.length} matches, ${all.rounds} rounds, ${all.plays} plays, ${all.events} events, ${all.passed} times to another device, ${bad.length} stood still\n`);
  expect(bad.join('\n\n')).toBe('');
});

const turnOf = (t: Table) => (t as unknown as { turn: number }).turn;
test('a page that fails while it is told', async () => {
  const table = new Table(engine, quick, SETTINGS);
  const h = new Guest(table, 'host', true);
  const told = vi.spyOn(console, 'error').mockImplementation(() => {});
  let fail = false, n = 0;
  const say = table.enter((t) => { if (fail && t.at === 'scene') throw n++, new Error('this page fails'); });
  say({ do: 'hello', v: 1, key: 'b'.repeat(16), name: 'b', face: 2, seats: 6 });
  const c = new Guest(table, 'c');
  table.begin();
  fail = true;
  let turns = 0;
  for (let i = 0; i < 40; i++) {
    const cur = table.game!.look(0).current, move = table.game!.legal()[0], turn = turnOf(table);
    if (h.scene.me === cur && h.scene.turn === turn) h.say({ do: 'play', move, turn });
    else if (c.scene.me === cur && c.scene.turn === turn) c.say({ do: 'play', move, turn });
    else if (cur === table.sitters().findIndex((x) => x.name === 'b')) say({ do: 'play', move, turn });
    await vi.advanceTimersByTimeAsync(3000);
    if (turnOf(table) !== turn) turns++;
  }
  expect([turns, n > 0, told.mock.calls.length > 0]).toEqual([40, true, true]);
});
test('the clock is set back while a robot thinks', async () => {
  const slow = { ...quick, async move(g: Uint8Array, l: Level) { await new Promise((r) => setTimeout(r, 300)); return quick.move(g, l); } };
  const table = new Table(engine, slow, SETTINGS);
  const h = new Guest(table, 'host', true);
  table.begin();
  for (let i = 0; i < 8 && table.game!.look(0).current === h.scene.me; i++) h.say({ do: 'play', move: table.game!.legal()[0], turn: h.scene.turn }), await vi.advanceTimersByTimeAsync(10);
  const turn = turnOf(table);
  await vi.advanceTimersByTimeAsync(100);
  vi.setSystemTime(Date.now() - 3600_000);
  await vi.advanceTimersByTimeAsync(20_000);
  expect(turnOf(table)).toBeGreaterThan(turn);
});
test('the clock is set back while somebody has a limit', async () => {
  const table = new Table(engine, quick, { ...SETTINGS, clock: 15 });
  new Guest(table, 'host', true);
  table.begin();
  await vi.advanceTimersByTimeAsync(3000);
  for (let i = 0; i < 60 && table.game!.look(0).current !== 0; i++) await vi.advanceTimersByTimeAsync(500);
  vi.setSystemTime(Date.now() - 3600_000);
  const s = turnOf(table);
  table.set({ ...table.settings, chat: false });
  await vi.advanceTimersByTimeAsync(40_000);
  expect(turnOf(table)).toBeGreaterThan(s);
});
