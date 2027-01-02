// The engine in WebAssembly. It alone knows the rules; engine/src/wasm.rs is the other half.

/** 0 to 51: rank × 4 + suit, ranks from the 2 to the ace, suits ♠ ♥ ♣ ♦. 52 is the small joker, 53 the big one. */
export type Card = number;
/** In order of play. The team is seat % 2. With four people there are no 4 and 5. */
export type Seat = 0 | 1 | 2 | 3 | 4 | 5;
/** Four with two decks, or six with three. Everybody gets 27 cards. */
export type People = 4 | 6;
/** What a message can hold at most, with six: a bomb of twelve and three wild cards; a hand before a card is given back. */
export const MOST = { play: 15, key: 15, hand: 28, tribute: 6 };

export enum Kind { Pass, Single, Pair, Triple, FullHouse, Straight, Tube, Plate, Bomb, StraightFlush, JokerBomb, Tribute }
export interface Move { kind: Kind; key: number; cards: Card[] }
/** What somebody likes best in a hand put together: see engine/src/arrange.rs. */
export enum Taste { Even, Short, Paired, Bombs, Flushes }
export const PASS: Move = { kind: Kind.Pass, key: 0, cards: [] };

export enum Phase { Return, Play, RoundOver, MatchOver }

/** What tables differ in. docs/rules.md says what each option means. */
export interface Rules {
  people: People;
  /** After failing at the ace: back to the 2 after three times, nothing, back to the king after three times. */
  ace: 0 | 1 | 2;
  /** Only failures in rounds directly after one another add up. */
  streak: boolean;
  /** From how many cards on the others are told how many are left. 27: always. */
  report: 6 | 10 | 27;
  /** Levels for the first and the second place. Without meaning for six. */
  double: 3 | 4;
  /** Level cards may be given back. */
  giveLevel: boolean;
  /** Without it nobody pays, and whoever was first leads the next round. */
  tribute: boolean;
  /** The ace is passed only by taking the first and the second place. Without meaning for six. */
  aceDouble: boolean;
  /** After so many rounds the higher level wins. 0: until somebody passes the ace. Chosen as 0, 4 or 8; another number where the host has ended the match early. */
  rounds: number;
  /** Hardly mixed: more bombs. */
  bunched: boolean;
}
export const RULES: Rules = { people: 4, ace: 0, streak: false, report: 6, double: 3, giveLevel: false, tribute: true, aceDouble: false, rounds: 0, bunched: false };
/** A match that goes on from elsewhere: the ranks of both teams, and the team whose level is played first. */
export interface Start { levels: [number, number]; banker: 0 | 1 }
/** Options that are not to be offered to six people: the engine does not look at them then. */
export const ONLY_FOUR: (keyof Rules)[] = ['double', 'aceDouble'];

export interface Result {
  /** Everybody, from the first to the last. */
  order: Seat[];
  /** That of the first one. */
  team: 0 | 1;
  /** 0 to 4. 0 only with six. */
  gain: number;
  over: boolean;
  /** Over because the ace was passed, and not because all rounds were played. */
  passed: boolean;
  reset: boolean;
  before: [number, number];
  after: [number, number];
}

/** The game as one seat may see it. */
export interface Look {
  me: Seat;
  rules: number[];
  /** Ranks, 0 for the 2 to 12 for the ace, of the teams of seats 0 and 2, and 1 and 3. */
  levels: [number, number];
  fails: [number, number];
  /** The team whose level is played, -1 in the first round. */
  banker: -1 | 0 | 1;
  level: number;
  round: number;
  phase: Phase;
  current: Seat;
  hand: Card[];
  /** Cards left, null for those that need not be told yet. As many entries as there are people. */
  left: (number | null)[];
  finished: Seat[];
  last: Move | null;
  lastPlayer: Seat;
  /** Those who would have paid tribute have both big jokers, or all three. */
  anti: boolean;
  /** 接风: the partner of somebody who is out leads. */
  relay: boolean;
  winner: -1 | 0 | 1;
  log: { p: Seat; m: Move }[];
  /** Where in `log` each trick begins. */
  leads: number[];
  /** One entry for each who pays, then one for each card that came back: up to six. */
  tribute: { from: Seat; to: Seat; card: Card; back: boolean }[];
  /** How many of each rank this seat has not seen: 2 to A, small joker, big joker. Only where everything can be looked up. */
  out?: number[];
  /** So many plays, and tricks, came before `log` and are not told any more: src/table/settings.ts. */
  gone?: number;
  goneTricks?: number;
  /** Only for the one to move: whether there is anything to play, and which cards may be given back. */
  can?: boolean;
  give?: Card[];
  /** Only once the round is over. */
  result?: Result;
  rest?: Card[][];
}

/** What was played against what the network would have played. */
export interface Judgement {
  best: Move;
  /** How much better the network finds it at a glance, in levels; 0 where the same was played. */
  gap: number;
  /** Over likely deals: weights, their squares, weighted differences in levels, their squares. Several can be added up. */
  sums: [number, number, number, number];
}
/** What a round would bring if it ended in a certain way. */
export interface Ahead { levels: [number, number]; fails: [number, number]; winner: -1 | 0 | 1; passed: boolean; /** sent back from the ace */ reset: boolean }

interface Exports {
  memory: WebAssembly.Memory;
  gd_room(n: number): number;
  gd_answer(): number;
  gd_open(low: number, high: number): number;
  gd_open_at(low: number, high: number, level0: number, level1: number, banker: number): number;
  gd_change(id: number): number;
  gd_load(): number;
  gd_close(id: number): void;
  gd_save(id: number): number;
  gd_save_blind(id: number, seed: number): number;
  gd_save_open(id: number): number;
  gd_reseed(id: number, low: number, high: number): void;
  gd_look(id: number, seat: number): number;
  gd_next(id: number): void;
  gd_ahead(level0: number, level1: number, fails0: number, fails1: number, banker: number, round: number): number;
  gd_legal(id: number): number;
  gd_play(id: number, seat: number, kind: number, key: number): number;
  gd_read(level: number, kind: number, key: number, count: number, people: number): number;
  gd_answers(level: number, kind: number, key: number, count: number, people: number): number;
  gd_sort(level: number, taste: number, people: number): number;
  gd_learn(): number;
  gd_think(id: number, level: number, budget: number, seed: number): number;
  gd_hint(id: number, seed: number): number;
  gd_judge(id: number, kind: number, key: number, enough: number, budget: number, seed: number): number;
  gd_pose(): number;
  gd_solve(id: number): number;
  gd_reply(id: number): number;
}

export class Engine {
  private constructor(private readonly x: Exports) {}

  static async start(wasm: BufferSource): Promise<Engine> {
    const { instance } = await WebAssembly.instantiate(wasm, { env: { now: () => performance.now() } });
    return new Engine(instance.exports as unknown as Exports);
  }

  private put(bytes: ArrayLike<number>) {
    const at = this.x.gd_room(bytes.length);
    new Uint8Array(this.x.memory.buffer, at, bytes.length).set(bytes);
  }
  private bytes(n: number): Uint8Array {
    return new Uint8Array(this.x.memory.buffer, this.x.gd_answer(), n).slice();
  }
  private json<T>(n: number): T {
    return JSON.parse(new TextDecoder().decode(this.bytes(n)));
  }

  /** What `cards` can be played as on top of `last`, or by whoever leads. */
  read(cards: Card[], level: number, last: Move | null, people: People = 4): Move[] {
    this.put(cards);
    return this.json(this.x.gd_read(level, last?.kind ?? 0, last?.key ?? 0, last?.cards.length ?? 0, people));
  }
  /** Everything that a hand can play on top of `last`, or lead, but for passing. Each play with as few wild cards as it takes. */
  answers(hand: Card[], level: number, last: Move | null, people: People = 4): Move[] {
    this.put(hand);
    return this.json(this.x.gd_answers(level, last?.kind ?? 0, last?.key ?? 0, last?.cards.length ?? 0, people));
  }
  /** A hand in combinations, bombs first, put together by taste. */
  sort(hand: Card[], level: number, taste: Taste = Taste.Even, people: People = 4): Move[] {
    this.put(hand);
    return this.json(this.x.gd_sort(level, taste, people));
  }

  /** For each team, if one of it goes out first: of four with the partner second, third or last; of six one way to each number of levels, from 3 to 0. Empty for a look that makes no sense. */
  ahead(look: Pick<Look, 'rules' | 'levels' | 'fails' | 'banker' | 'round'>): Ahead[][] {
    this.put(look.rules);
    return this.json(this.x.gd_ahead(...look.levels, ...look.fails, look.banker, look.round));
  }

  open(rules: Rules, seed: [number, number], start?: Start): Game {
    this._rules(rules);
    return new Game(start ? this.x.gd_open_at(...seed, ...start.levels, start.banker) : this.x.gd_open(...seed), this.x, this);
  }
  /** @internal */ _rules(rules: Rules) {
    this.put([rules.ace, +rules.streak, rules.report, rules.double, +rules.giveLevel, +rules.tribute, +rules.aceDouble, rules.rounds, +rules.bunched, rules.people ?? 4]);
  }
  /** null for what is not a whole game of this version or the one before. */
  load(saved: Uint8Array): Game | null {
    this.put(saved);
    return this.made(this.x.gd_load());
  }
  /** An endgame problem: see engine/src/problem.rs for what its bytes mean. */
  pose(bytes: ArrayLike<number>): Game | null {
    this.put(bytes);
    return this.made(this.x.gd_pose());
  }
  private made(id: number): Game | null {
    return id === -1 || id === 0xffffffff ? null : new Game(id, this.x, this);
  }

  // for the thread in which the players think
  learn(net: Uint8Array): boolean {
    this.put(net);
    return !!this.x.gd_learn();
  }

  /** @internal */ _put(b: ArrayLike<number>) { this.put(b); }
  /** @internal */ _json<T>(n: number): T { return this.json(n); }
  /** @internal */ _bytes(n: number): Uint8Array { return this.bytes(n); }
}

/** A match, with all hands. It exists only on the device that deals. */
export class Game {
  constructor(private readonly id: number, private readonly x: Exports, private readonly e: Engine) {}
  look(seat: Seat): Look { return this.e._json(this.x.gd_look(this.id, seat)); }
  /**
   * The first one is always the simplest: to pass if one may, else the lowest single card, or the lowest card that
   * may be given back. It is what the clock plays for somebody who is gone.
   */
  legal(): Move[] { return this.e._json(this.x.gd_legal(this.id)); }
  /** False if it is not the turn of `seat` or the move is not legal; then nothing has happened. */
  play(seat: Seat, m: Move): boolean {
    this.e._put(m.cards);
    return !!this.x.gd_play(this.id, seat, m.kind, m.key);
  }
  next() { this.x.gd_next(this.id); }
  /** Other rules from the next round on; while a round is played only after how many rounds the match ends. False if they may not be: then nothing has happened. */
  change(rules: Rules): boolean {
    this.e._rules(rules);
    return !!this.x.gd_change(this.id);
  }
  save(): Uint8Array { return this.e._bytes(this.x.gd_save(this.id)); }
  /** For another device that is to deal on: between two rounds, when all hands lie open, and without what the next deals come from. null during a round. */
  saveOpen(): Uint8Array | null { const b = this.e._bytes(this.x.gd_save_open(this.id)); return b.length ? b : null; }
  /** The next deals come from this seed. */
  reseed(seed: ArrayLike<number>) { this.x.gd_reseed(this.id, seed[0], seed[1]); }
  /** What the one to move knows, and nothing more: the hands of the others are dealt anew. Empty with six people. */
  blind(seed: number): Uint8Array { return this.e._bytes(this.x.gd_save_blind(this.id, seed)); }
  /** With six people it is always the simplest move. */
  think(level: number, budget: number, seed: number): Move { return this.e._json(this.x.gd_think(this.id, level, budget, seed)); }
  /** Good moves for the one to move, the best first. None with six people. */
  hint(seed: number): Move[] { return this.e._json(this.x.gd_hint(this.id, seed)); }
  /** What the one to move could have done better than `m`, as far as they could know. `budget` in ms, 0: only at a glance. */
  judge(m: Move, enough: number, budget: number, seed: number): Judgement {
    this.e._put(m.cards);
    return this.e._json(this.x.gd_judge(this.id, m.kind, m.key, enough, budget, seed));
  }
  /** What each move comes to for the team to move, in levels, with all hands open and no mistakes. Only for endgames. */
  solve(): { move: Move; value: number }[] { return this.e._json(this.x.gd_solve(this.id)); }
  /** The best move of an endgame, and the most trying one. */
  reply(): Move { return this.e._json(this.x.gd_reply(this.id)); }
  close() { this.x.gd_close(this.id); }
}
