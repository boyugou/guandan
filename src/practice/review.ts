// Looking back at a round: what the strongest network would have played, and what the difference came to. It is an
// opinion, and only given where playing on over many likely deals says so clearly.

import { signal } from '@preact/signals';
import type { Engine, Judgement, Look, Move, Seat } from '../engine/engine';
import { text, type Played } from '../table/table';
import { decisions, moveOf, replay, type Round, type Verdict } from './record';

/** What the network has to see at a glance before a move is tried out, in levels. */
export const ENOUGH = 0.12;
/** Times that a move is tried out, and ms for each. */
const STEPS = 4, STEP = 400;
/** From what on a loss is told. */
export const WORTH = 0.5;
/** How many standard errors it has to be. */
const SURE = 3;

/** Adds up what several calls found. */
export function weigh(all: Judgement[]): Verdict {
  const [n, n2, d, dd] = [0, 1, 2, 3].map((i) => all.reduce((a, j) => a + j.sums[i], 0));
  const cost = n ? d / n : 0;
  // a little spread is assumed from the start, so that a few equal results are not taken for certainty
  const error = n ? Math.sqrt((Math.max(0, dd - (d * d) / n + 0.25) / n) * n2) / n : 0;
  return { best: all[0].best, gap: all[0].gap, cost, error, sure: n >= 16 && cost >= WORTH && cost > SURE * error };
}

type Judge = (game: Uint8Array, move: Move, enough: number, budget: number) => Promise<Judgement>;

export class Review {
  /** The game before each play, and after the last. */
  readonly positions: Uint8Array[];
  /** Where one decided something. */
  readonly steps: number[];
  /** What is known so far, by the number of the play. */
  readonly verdicts = signal<Record<number, Verdict>>({});
  /** 1: everything has been looked at; -1: the network is not there. */
  readonly done = signal(0);
  private stopped = false;
  private running = false;

  private constructor(private readonly engine: Engine, readonly round: Round, positions: Uint8Array[]) {
    this.positions = positions;
    this.steps = decisions(engine, round, positions);
    this.verdicts.value = round.verdicts ?? {};
    if (round.verdicts) this.done.value = 1;
  }
  static of(engine: Engine, round: Round): Review | null {
    const positions = replay(engine, round);
    return positions && new Review(engine, round, positions);
  }

  get end() {
    return this.round.moves.length;
  }
  look(at: number, seat: Seat = this.round.seat): Look {
    const game = this.engine.load(this.positions[at])!;
    const look = game.look(seat);
    game.close();
    return look;
  }
  played(at: number): Move {
    return moveOf(this.round.moves[at]);
  }
  /**
   * Where playing on from `at` begins: the game, and the round as it is written down from there. While the round still goes
   * on in the match, the hands that one cannot know are dealt anew, or practising would be a way to look at them.
   */
  from(at: number): { game: Uint8Array; round: Played } {
    const { start, moves, outcome, seat } = this.round;
    if (outcome) return { game: this.positions[at], round: { start, moves: moves.slice(0, at) } };
    // what is not one's own turn nobody may choose: the blind game keeps the hand of the one to move
    while (at < this.end && moves[at][0] !== seat) at++;
    const own = this.look(at).current === seat ? at : (this.steps[this.steps.length - 1] ?? 0);
    const game = this.blind(own);
    return { game, round: { start: text(game), moves: [] } };
  }
  /** As the one to move knew it. The thread that thinks is never told more. */
  private blind(at: number): Uint8Array {
    const game = this.engine.load(this.positions[at])!;
    const b = game.blind(Math.floor(Math.random() * 2 ** 32));
    game.close();
    return b;
  }

  /** A glance at every move, and then a closer look where something seems wrong, the worst first. */
  async run(judge: Judge): Promise<void> {
    if (this.running || this.done.peek() === 1) return;
    this.running = true;
    this.stopped = false;
    this.done.value = 0;
    try {
      const first: Record<number, Judgement> = {};
      for (const at of this.steps) {
        first[at] = await judge(this.blind(at), this.played(at), ENOUGH, 0);
        if (this.stopped) return;
      }
      const put = (at: number, v: Verdict) => (this.verdicts.value = { ...this.verdicts.peek(), [at]: v });
      const close = this.steps.filter((at) => first[at].gap > ENOUGH).sort((a, b) => first[b].gap - first[a].gap);
      this.verdicts.value = Object.fromEntries(this.steps.filter((at) => !close.includes(at)).map((at) => [at, weigh([first[at]])]));
      for (const [i, at] of close.entries()) {
        const all: Judgement[] = [];
        while (all.length < STEPS) {
          const j = await judge(this.blind(at), this.played(at), ENOUGH, STEP);
          if (this.stopped) return;
          // the hands of the others were another guess: at a glance nothing changes
          all.push(j);
        }
        put(at, weigh(all));
        this.done.value = (i + 1) / (close.length + 1);
      }
      this.done.value = 1;
    } catch (e) {
      console.warn(e);
      if (!this.stopped) this.done.value = -1;
    } finally {
      this.running = false;
    }
  }
  stop() {
    this.stopped = true;
  }
}
