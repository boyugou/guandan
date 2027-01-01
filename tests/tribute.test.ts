import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Engine, Phase, RULES } from '../src/engine/engine';

for (const name of ['rules', 'brain']) {
  test(`${name} sorts the extra card received before a return`, async () => {
    const engine = await Engine.start(readFileSync(new URL(`../src/engine/${name}.wasm`, import.meta.url)));
    const game = engine.open(RULES, [1, 77]);
    try {
      for (let n = 0; game.look(0).phase === Phase.Play; n++) {
        expect(game.play(game.look(0).current, game.think(1, 0, n + 1))).toBe(true);
      }
      game.next();
      const seat = game.look(0).current;
      const { phase, hand, level } = game.look(seat);
      expect(phase).toBe(Phase.Return);
      expect(hand).toHaveLength(28);
      const sorted = (cards: number[]) => engine.sort(cards, level).flatMap(m => m.cards).sort((a, b) => a - b);
      expect(sorted(hand)).toEqual([...hand].sort((a, b) => a - b));
      expect(sorted([...hand, hand.find(c => hand.indexOf(c) === hand.lastIndexOf(c))!])).toEqual([]);
      expect(sorted([1, 1, 1])).toEqual([]);
      expect(sorted([54])).toEqual([]);
      expect(game.play(seat, game.legal()[0])).toBe(true);
      expect(sorted(game.look(seat).hand)).toHaveLength(27);
    } finally { game.close(); }
  });
}
