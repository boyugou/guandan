// Asks the thread for moves. Until it has the network, and if it ever fails, the hand-written player of the engine steps in.

import { once, stop } from '../beat';
import { signal } from '@preact/signals';
import type { Engine, Judgement, Move } from '../engine/engine';
import { brain, brainWorker } from '../load';
import type { Done, Task } from './brain';
import type { Level } from './protocol';
import type { Thinker } from './table';

/** How much of the network has arrived, 1 when the robots are there, -1 when they will not come. */
export const arrived = signal(0);

/** Milliseconds for one move of the strongest. */
const BUDGET = 1400;
/** A thread that has said nothing for so long is given up. */
const PATIENCE = 9000;

const seed = () => Math.floor(Math.random() * 2 ** 32);

export class Robots implements Thinker {
  private worker: Worker | null = null;
  private waiting = new Map<number, { done: (d: Done) => void; no: (e: Error) => void }>();
  private count = 0;
  private coming: Promise<void> | null = null;

  /** Until when a move may wait for the network. */
  private patient = 0;
  private called = 0;

  constructor(private readonly engine: Engine) {}

  /** Begins to fetch them. Can be called again after a failure. */
  call(): Promise<void> {
    return (this.coming ??= this.fetch().catch((e) => {
      console.error(e);
      arrived.value = -1;
      this.coming = null;
      this.end();
    }));
  }
  private async fetch() {
    arrived.value = 0;
    this.called = Date.now();
    const { wasm, net } = await brain((share) => (arrived.value = Math.min(0.99, share)));
    const w = (this.worker = brainWorker());
    w.onmessage = (e: MessageEvent<Done>) => {
      const q = this.waiting.get(e.data.id);
      this.waiting.delete(e.data.id);
      if (e.data.failed) q?.no(new Error(e.data.failed));
      else q?.done(e.data);
    };
    // one that cannot even begin is not started again at once: the next move asks for another
    w.onerror = () => (arrived.peek() === 1 ? this.restart() : this.end());
    await this.ask({ id: 0, wasm, net }, 60_000);
    arrived.value = 1;
  }
  private end() {
    this.worker?.terminate();
    this.worker = null;
    for (const { no } of this.waiting.values()) no(new Error('gone'));
    this.waiting.clear();
  }
  private restart() {
    this.end();
    this.coming = null;
    void this.call();
  }
  private ask(t: Task, patience = PATIENCE): Promise<Done> {
    return new Promise((done, no) => {
      const timer = once(() => {
        no(new Error('late'));
        if (t.id) this.restart();
      }, patience);
      this.waiting.set(t.id, {
        done: (d) => (stop(timer), done(d)),
        no: (e) => (stop(timer), no(e)),
      });
      // what is large is handed over, not copied
      this.worker!.postMessage(t, 'net' in t ? [t.net] : []);
    });
  }
  private async there(): Promise<boolean> {
    if (arrived.value === 1) return true;
    // the first move may wait a little for the network, but not for ever, and the others not again
    this.patient ||= Date.now() + 15_000;
    const coming = this.call();
    while (Date.now() < this.patient && arrived.peek() !== 1) {
      await Promise.race([coming, new Promise<void>((r) => once(r, 500))]);
      const [share, gone] = [arrived.peek(), Date.now() - this.called];
      // on a slow line it would be a long silence for nothing
      if (share < 0 || (gone > 1500 && gone * (1 / Math.max(0.01, share) - 1) > 6000)) break;
    }
    return arrived.peek() === 1;
  }

  async move(game: Uint8Array, level: Level): Promise<Move> {
    // the two weakest do without the network, and need not wait for it
    if (level < 3 ? arrived.value === 1 : await this.there()) {
      try {
        return (await this.ask({ id: ++this.count, game, level, budget: BUDGET, seed: seed() })).move!;
      } catch (e) {
        console.error(e);
      }
    }
    return this.plain(game, (g) => g.think(level, 0, seed()));
  }
  async hint(game: Uint8Array): Promise<Move[]> {
    if (arrived.value === 1) {
      try {
        return (await this.ask({ id: ++this.count, game, hint: true, seed: seed() })).moves!;
      } catch (e) {
        console.error(e);
      }
    }
    return this.plain(game, (g) => g.hint(seed()));
  }
  /** For looking back. Without the network there is nobody to ask. */
  async judge(game: Uint8Array, move: Move, enough: number, budget: number): Promise<Judgement> {
    if (arrived.value !== 1) {
      await this.call();
      if (arrived.peek() !== 1) throw new Error('no network');
    }
    return (await this.ask({ id: ++this.count, game, judge: move, enough, budget, seed: seed() })).judged!;
  }
  private plain<T>(game: Uint8Array, f: (g: NonNullable<ReturnType<Engine['load']>>) => T): T {
    const g = this.engine.load(game)!;
    try {
      return f(g);
    } finally {
      g.close();
    }
  }
}
