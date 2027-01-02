import { readFileSync } from 'node:fs';
import { Engine, type Move } from '../src/engine/engine';
import type { Ask, Scene, Tell } from '../src/table/protocol';
import type { Pace, Table, Thinker } from '../src/table/table';

export const engine = await Engine.start(readFileSync(new URL('../src/engine/rules.wasm', import.meta.url)));

/** The hand-written player, at once. */
export const quick: Thinker = {
  async move(game): Promise<Move> {
    const g = engine.load(game)!;
    const m = g.think(1, 0, 1);
    g.close();
    return m;
  },
  async hint(game) {
    const g = engine.load(game)!;
    const m = g.hint(1);
    g.close();
    return m;
  },
};
export const FAST: Pace = { robot: 0, trick: 0, gone: 5, round: 30, hold: 0 };

export class Guest {
  scene!: Scene;
  heard: Tell[] = [];
  say: (a: Ask | null) => void;
  /** Called with each scene. */
  on: (g: Guest) => void = () => {};
  constructor(table: Table, readonly name: string, host = false, readonly key = name.padEnd(16, 'x'), seats = 6) {
    this.say = table.enter((t) => {
      this.heard.push(t);
      if (t.at === 'scene') {
        this.scene = t.scene;
        queueMicrotask(() => this.on(this));
      }
    }, host);
    this.say({ do: 'hello', v: 1, key: this.key, name, face: 1, seats });
  }
  get no() {
    return this.heard.filter((t) => t.at === 'no').map((t) => (t as { why: string }).why);
  }
}

export async function until(f: () => boolean, ms = 20_000) {
  const end = Date.now() + ms;
  while (!f()) {
    if (Date.now() > end) throw new Error('it never came to that');
    await new Promise((r) => setTimeout(r, 1));
  }
}
