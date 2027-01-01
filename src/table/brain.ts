// The thread in which the robots think. It is handed games without the hands of the others (`Game.blind`).

import { Engine, type Judgement, type Move } from '../engine/engine';
import type { Level } from './protocol';

export type Task =
  | { id: 0; wasm: ArrayBuffer; net: ArrayBuffer }
  | { id: number; game: Uint8Array; level: Level; budget: number; seed: number }
  | { id: number; game: Uint8Array; hint: true; seed: number }
  | { id: number; game: Uint8Array; judge: Move; enough: number; budget: number; seed: number };
export type Done = { id: number; move?: Move; moves?: Move[]; judged?: Judgement; failed?: string; ms?: number };

let engine: Engine | null = null;

self.onmessage = async (e: MessageEvent<Task>) => {
  const t = e.data;
  const answer = (d: Omit<Done, 'id'>) => (self as unknown as Worker).postMessage({ id: t.id, ...d } satisfies Done);
  try {
    if ('wasm' in t) {
      engine = await Engine.start(t.wasm);
      return answer(engine.learn(new Uint8Array(t.net)) ? {} : { failed: 'net' });
    }
    const game = engine!.load(t.game);
    if (!game) return answer({ failed: 'game' });
    const began = performance.now();
    try {
      if ('hint' in t) answer({ moves: game.hint(t.seed) });
      else if ('judge' in t) answer({ judged: game.judge(t.judge, t.enough, t.budget, t.seed) });
      else answer({ move: game.think(t.level, t.budget, t.seed), ms: performance.now() - began });
    } finally {
      game.close();
    }
  } catch (x) {
    answer({ failed: String(x) });
  }
};
