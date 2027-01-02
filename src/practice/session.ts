// Practising alone: looking back at a round, playing on from any place in it, and endgames. Each is
// a session of its own beside the match, which is put away as it stands and taken out again afterwards.

import { computed, signal } from '@preact/signals';
import { Phase, RULES, type Game, type Move, type Seat } from '../engine/engine';
import { near, type Link } from '../net/link';
import type { Level, Scene, Settings, Sitter } from '../table/protocol';
import { ME } from '../table/protocol';
import { recalled, settle, SETTINGS } from '../table/settings';
import { NAMES, Table, text, type Saved, type Thinker } from '../table/table';
import { engine, get as kept, goOn, hooks, me, pace, prefs, put as keep, robots, saved, session } from '../ui/state';
import { t } from '../lang';
import { needed, wayFrom } from './endgame';
import PROBLEMS from './problems.json';
import { KEEP, outcome, replay, roundOf, type Outcome, type Round } from './record';
import { Review } from './review';

/** Where one goes back to. */
type Back = 'match' | 'home' | { review: Review; at: number; back: Back };

export interface Looking { kind: 'review'; n: number; back: Back; review: Review; /** Where one looks now, by the number of the play. */ at: number }
export interface Playing { kind: 'again'; n: number; back: Back; round: Round; from: number; table: Table }
export interface Solving { kind: 'problem'; n: number; back: Back; of: number; at: number; table: Table; goal: number }
export type Practice = Looking | Playing | Solving;

/** The list of what there is to practise. */
export const opened = signal(false);
/** In the look-back: the hands of all four at that moment. */
export const hands = signal(false);
let count = 0;

// ---- rounds ----

export const rounds = signal<Round[]>((kept<Round[]>('rounds') ?? []).filter((r) => r?.v === 1));
rounds.subscribe((all) => keep('rounds', all.length ? all : null));

/** Writes down a round that is over, if one person played it alone. */
function write(table: Table, save: Saved) {
  const round = table.game!.look(0).phase >= Phase.RoundOver && roundOf(table, save);
  if (round && rounds.peek()[0]?.start !== round.start) rounds.value = [round, ...rounds.peek()].slice(0, KEEP);
}
hooks.write = write;
const change = (round: Round) => {
  if (rounds.peek().some((r) => r.at === round.at)) rounds.value = rounds.peek().map((r) => (r.at === round.at ? round : r));
};

/** Whether nobody else is at a table of four and no door is open: only then may one look back or try things. */
export const alone = computed(() => {
  const s = session.value;
  return !!s?.table && !s.door && !s.way && !s.practice && s.link.scene.value?.seats.length === 4 && s.link.scene.value.seats.filter((x) => x.kind === 'person').length === 1;
});

// ---- coming and going ----

/** Ends whatever goes on; a match is put away and can be gone back to. */
function putAway(): Back {
  const s = session.peek();
  if (!s) return 'home';
  if (s.practice) return close(), 'home';
  const save = s.table!.saved();
  const over = s.table!.game?.look(0).phase === Phase.MatchOver;
  saved.value = over ? null : save;
  s.table!.close();
  s.link.close();
  return over ? 'home' : 'match';
}
function close() {
  const s = session.peek();
  const p = s?.practice;
  if (!p) return;
  if (p.kind === 'review') p.review.stop();
  s.table?.close();
  s.link.close();
}
export function back() {
  const p = session.peek()?.practice;
  if (!p) return;
  close();
  if (p.back === 'match') return goOn();
  if (p.back !== 'home') return look(p.back.review, p.back.at, p.back.back);
  session.value = null;
  opened.value = true;
}

// ---- looking back ----

/** A line to nowhere: what is shown comes from what was written down. */
const silent = (scene: Scene): Link => ({ scene: signal<Scene | null>(scene), state: signal('open'), ask() {}, onhint() {}, onsay() {}, onnudge() {}, onwrite() {}, onno() {}, meet() {}, close() {} });

export function sitters(round: Round): Scene['seats'] {
  return round.chairs.map((c, i): Sitter => (i === round.seat
    ? { kind: 'person', id: 'me', name: prefs.peek().name || t(ME), face: c.face, ...(prefs.peek().look && { look: prefs.peek().look }), here: true, host: true, auto: false, place: i, loud: false }
    : { kind: 'robot', level: c.robot, face: c.face, get name() { return t(NAMES[c.face]); } })) as Scene['seats'];
}
export const sceneAt = (review: Review, at: number): Scene => ({
  seats: sitters(review.round), settings: review.round.settings, me: review.round.seat, host: true, look: recalled(review.look(at), { recall: 'all', counter: review.round.outcome !== null || settle(review.round.settings).counter }), left: null, turn: at, ready: [], watch: true,
});

function look(review: Review, at: number, from: Back) {
  session.value = { link: silent(sceneAt(review, at)), table: null, door: null, practice: { kind: 'review', n: ++count, back: from, review, at } };
  void review.run((...x) => robots.judge(...x)).then(() => {
    if (review.done.peek() === 1 && review.round.outcome) change({ ...latest(review.round), verdicts: review.verdicts.peek() });
  });
}
/** As it is kept now, with what has been tried since. */
export const latest = (round: Round) => rounds.peek().find((r) => r.at === round.at) ?? round;

export function reviewRound(round: Round) {
  const review = Review.of(engine, latest(round));
  if (!review) return void (rounds.value = rounds.peek().filter((r) => r.at !== round.at));
  const from = putAway();
  opened.value = false;
  look(review, review.steps[0] ?? 0, from);
}
/** Stops the match that goes on, or has just ended a round, and looks back at it. */
export function reviewNow() {
  const s = session.peek();
  const round = s?.table?.game && roundOf(s.table);
  if (!round || !alone.peek()) return;
  const review = Review.of(engine, round.outcome ? (rounds.peek().find((r) => r.start === round.start) ?? round) : round);
  if (!review) return;
  const from = putAway();
  look(review, round.outcome ? (review.steps[0] ?? 0) : (review.steps[review.steps.length - 1] ?? 0), from);
}

// ---- playing it again ----

const person = () => ({ ...me(), host: true });

/** A table of one's own for a while, which writes nothing down. */
function sit(chairs: { robot: Level; face: number }[], seat: Seat, settings: Settings, game: Uint8Array, thinker: Thinker, round: Saved['round'] = null): Table {
  const at = chairs.map((c, i) => ({ ...c, ...(i === seat && { person: person() }) }));
  return Table.restore({ v: 1, settings, chairs: at, game: text(game), round }, engine, thinker, pace)!;
}

/** The same cards again from the play `from` on, at any seat. */
export function playAgain(review: Review, from: number, seat: Seat = review.round.seat) {
  const { round } = review;
  const begin = review.from(from);
  const p = session.peek()?.practice;
  const back: Back = p?.kind === 'again' ? p.back : { review, at: p?.kind === 'review' ? p.at : from, back: p?.back ?? 'home' };
  close();
  // whoever sat there takes the place that is left
  const chairs = [...round.chairs];
  [chairs[seat], chairs[round.seat]] = [chairs[round.seat], chairs[seat]];
  const table = sit(chairs, seat, { ...round.settings, clock: 0 }, begin.game, robots, begin.round);
  play(table, { kind: 'again', n: ++count, back, round, from, table });
}
function play(table: Table, practice: Practice) {
  session.value = { link: near(table, me()), table, door: null, practice };
}
/** What came of it now. */
export function noteTry(p: Playing): Outcome | null {
  const look = p.table.game!.look(0);
  const seat = p.table.saved().chairs.findIndex((c) => c.person) as Seat;
  const o = outcome(look, seat, p.from);
  if (o && p.round.outcome) {
    const round = latest(p.round);
    change({ ...round, tries: [...(round.tries ?? []), o].slice(-8) });
  }
  return o;
}
/** Once more from where this began. */
export function onceMore() {
  const p = session.peek()?.practice;
  if (p?.kind === 'again' && typeof p.back === 'object') {
    const seat = p.table.saved().chairs.findIndex((c) => c.person) as Seat;
    playAgain(p.back.review, p.from, seat);
  }
}
/** Takes back one's last move in practice, and what came after it. */
export function takeBack() {
  const s = session.peek();
  const p = s?.practice;
  if (!p || (p.kind !== 'again' && p.kind !== 'problem')) return;
  const save = p.table.saved();
  const seat = save.chairs.findIndex((c) => c.person);
  const { moves } = save.round!;
  const first = p.kind === 'again' && p.round.outcome ? p.from : 0;
  let at = moves.length;
  do at--; while (at >= first && !(moves[at][0] === seat && moves[at][3] === 0));
  if (at < first) return;
  rewind(p, at);
}
/** The same table as it was before the play `at`. */
export function rewind(p: Playing | Solving, at: number) {
  const save = p.table.saved();
  const { start, moves } = save.round!;
  const played = replay(engine, { start, moves: moves.slice(0, at) });
  const before = played?.[played.length - 1];
  if (!before) return;
  const seat = save.chairs.findIndex((c) => c.person) as Seat;
  const thinker = p.kind === 'again' ? robots : perfect();
  close();
  const table = sit(save.chairs.map((c) => ({ robot: c.robot, face: c.face! })), seat, save.settings, before, thinker, { start, moves: moves.slice(0, at) });
  perfectAt.set(thinker, table);
  if (p.kind === 'problem') miss(p);
  play(table, { ...p, n: ++count, table });
}
/** Whether there is a move of one's own to take back. */
export const canTakeBack = (p: Playing | Solving) => {
  const { chairs, round } = p.table.saved();
  const seat = chairs.findIndex((c) => c.person);
  return !!round?.moves.some((m, i) => i >= (p.kind === 'again' && p.round.outcome ? p.from : 0) && m[0] === seat && !m[3]);
};
/** Looks back at what has just been played again. */
export function reviewTry(p: Playing) {
  const round = roundOf(p.table);
  const review = round && Review.of(engine, round);
  if (!review) return;
  close();
  look(review, review.steps.find((at) => at >= p.from) ?? review.steps[0] ?? 0, p.back);
}

// ---- problems ----

/** What a problem is worth, and its position in hexadecimal: three lists, the easiest first. engine/src/bin/practice.rs makes them. */
export const problems = PROBLEMS as [number, string][][];
/** 2: solved at the first try, 1: solved, 0: not yet, and the first try is over. By the position. */
export const solved = signal<Record<string, 0 | 1 | 2>>(kept('problems') ?? {});
solved.subscribe((all) => keep('problems', all));
export const problemKey = (of: number, at: number) => problems[of][at][1].slice(-16);

const perfectAt = new WeakMap<Thinker, Table>();
/** The other three in a problem. All hands are open there, so this one alone looks at the real game. */
function perfect(): Thinker {
  const best = (f: (g: Game) => Move): Move => {
    const g = engine.load(perfectAt.get(thinker)!.game!.save())!;
    try {
      return f(g);
    } finally {
      g.close();
    }
  };
  const thinker: Thinker = { move: async () => best((g) => g.reply()), hint: async () => {
    const p = session.peek()?.practice;
    if (p?.kind === 'problem') miss(p);
    return [best((g) => g.reply())];
  } };
  return thinker;
}
const pose = (hex: string) => engine.pose(hex.match(/../g)!.map((x) => parseInt(x, 16)))!;

export function solve(of: number, at: number) {
  const list = problems[of];
  const [goal, hex] = list[at];
  const game = pose(hex);
  const seat = game.look(0).current;
  const start = game.save();
  game.close();
  if (session.peek()) putAway();
  opened.value = false;
  const faces = NAMES.map((_, i) => (i + at * 3 + of) % NAMES.length).filter((f) => f !== prefs.peek().face % NAMES.length);
  const thinker = perfect();
  const table = sit([0, 1, 2, 3].map((i) => ({ robot: 7 as Level, face: faces[i] })), seat, { ...SETTINGS, rules: { ...RULES, report: 27 } }, start, thinker, { start: text(start), moves: [] });
  perfectAt.set(thinker, table);
  play(table, { kind: 'problem', n: ++count, back: 'home', of, at, table, goal });
}
/** The first move of one's own after which the goal could not be reached any more, as a number of the play, and how one's own plays would have gone on from there. */
export function slip(p: Solving): { at: number; way: Move[] } | null {
  const { chairs, round } = p.table.saved();
  const seat = chairs.findIndex((c) => c.person);
  const positions = replay(engine, round!);
  for (const [i, m] of round!.moves.entries()) {
    if (m[0] !== seat) continue;
    const g = engine.load(positions![i])!;
    const all = g.solve();
    g.close();
    const now = all.find((x) => x.move.kind === m[1] && x.move.key === m[2] && String(x.move.cards) === String(m.slice(4)))
      ?? all.find((x) => x.move.kind === m[1] && x.move.key === m[2] && x.move.cards.length === m.length - 4);
    if (now && now.value < needed(p.goal) && all.some((x) => x.value >= needed(p.goal))) return { at: i, way: wayFrom(engine, positions![i], seat as Seat) };
  }
  return null;
}
const note = (p: Solving, what: 0 | 1 | 2) => void (solved.value = { ...solved.peek(), [problemKey(p.of, p.at)]: what });
/** A goal that is out of reach, a play taken back or a hint: the first try is over. */
export const miss = (p: Solving) => void (solved.peek()[problemKey(p.of, p.at)] === undefined && note(p, 0));
export function noteSolved(p: Solving) {
  const was = solved.peek()[problemKey(p.of, p.at)];
  if (!was) note(p, was === 0 ? 1 : 2);
}
/** The next one that has not been solved: in this list, then in the harder ones, then in the easier ones. */
export function nextProblem({ of, at }: { of: number; at: number }): [number, number] | null {
  for (let k = 0; k < problems.length; k++) {
    const list = (of + k) % problems.length;
    const n = problems[list].length;
    for (let i = k ? 0 : 1; i < n; i++) {
      const to = k ? i : (at + i) % n;
      if (!solved.peek()[problemKey(list, to)]) return [list, to];
    }
  }
  return null;
}
