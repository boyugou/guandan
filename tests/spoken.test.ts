// What a screen reader is told of the plays of others.
import { expect, test } from 'vitest';
import { Kind, Phase, type Move } from '../src/engine/engine';
import type { Scene } from '../src/table/protocol';
import { spoken } from '../src/ui/spoken';

const person = (name: string, auto = false) => ({ kind: 'person', id: name, name, face: 0, here: true, host: false, auto, place: 0, loud: false });
const move = (kind: Kind, key: number, n: number): Move => ({ kind, key, cards: Array.from({ length: n }, (_, i) => key * 4 + i) }) as Move;
const PASS = move(Kind.Pass, 0, 0), PAIR = move(Kind.Pair, 5, 2), BOMB = move(Kind.Bomb, 7, 4);
const scene = (turn: number, log: [number, Move][], more: object = {}, auto = false) => ({
  turn, me: 0, seats: [person('甲', auto), person('乙'), person('丙'), person('丁')],
  look: { me: 0, level: 0, round: 1, phase: Phase.Play, current: 1, left: [20, null, null, null], log: log.map(([p, m]) => ({ p, m })), ...more },
}) as unknown as Scene;

test('each play of others is said once, and one’s own turn', () => {
  const a = spoken(null, scene(1, [[3, PAIR]]));
  expect(a.words).toEqual([]);
  const b = spoken(a.now, scene(2, [[3, PAIR], [0, PASS], [1, BOMB]], { left: [20, 3, null, null] }));
  expect(b.words).toEqual(['乙：四张炸 9，剩 3 张']);
  expect(spoken(b.now, scene(2, [[3, PAIR], [0, PASS], [1, BOMB]])).words).toEqual([]);
  const c = spoken(b.now, scene(4, [[3, PAIR], [0, PASS], [1, BOMB], [2, PASS], [3, PASS]], { current: 0 }));
  expect(c.words).toEqual(['丙：不出', '丁：不出', '轮到你出牌了']);
});
test('earlier plays may not be told any more, a robot may play for oneself, and a new round begins anew', () => {
  const now = { round: 1, plays: 4, turn: 4 };
  expect(spoken(now, scene(6, [[3, PASS], [0, PAIR]], { gone: 4 }, true)).words).toEqual(['丁：不出', '甲：对子 7']);
  expect(spoken(now, scene(9, [[1, PAIR]], { round: 2 })).words).toEqual(['乙：对子 7']);
});
test('whoever looks on hears of every seat, and is never told that it is their turn', () => {
  const on = (s: Scene): Scene => ({ ...s, me: null, watch: true });
  const now = { round: 1, plays: 1, turn: 1 };
  expect(spoken(now, on(scene(5, [[3, PAIR], [0, BOMB], [1, PASS], [2, PASS], [3, PASS]], { current: 0 }))).words).toEqual(['甲：四张炸 9，剩 20 张', '乙：不出', '丙：不出', '丁：不出']);
});
