import { expect, test } from 'vitest';
import type { Scene, Sitter } from '../src/table/protocol';
import { asSeated, changes } from '../src/comings';

const person = (name: string, id = name): Sitter => ({ kind: 'person', id, name, face: 0, here: true, host: name === '甲', auto: false, place: 0, loud: false });
const robot = (name: string): Sitter => ({ kind: 'robot', level: 3, name, face: 1 });
const scene = (seats: Sitter[], playing = true) => ({ seats, me: 0, look: playing ? {} : null }) as unknown as Scene;

test('who comes and who goes is said by name, and who changes the seat or the name is not', () => {
  const [a, b, c, d] = ['甲', '乙', '丙', '丁'].map((n) => person(n));
  const all = scene([a, b, c, d]);
  expect(changes(all, scene([a, b, c, robot('小周')]))).toBe('丁离开了，由机器人小周（普通）接替');
  expect(changes(scene([a, b, c, d], false), scene([a, b, c, robot('小周')], false))).toBe('丁离开了');
  expect(changes(all, scene([a, b, c, person('戊')]))).toBe('丁离开了，戊加入了');
  expect(changes(all, scene([a, b, robot('小周'), robot('九爷')]))).toBe('丙、丁离开了');
  expect(changes(scene([a, b, c, robot('小周')]), all)).toBe('丁加入了');
  expect(changes(all, scene([a, d, c, b]))).toBe('');
  expect(changes(all, scene([a, person('小乙', '乙'), c, d]))).toBe('');
});

test('the result of a round keeps whoever played it, also robots that get another name when somebody goes', () => {
  const then = [person('甲'), robot('小满'), person('乙'), robot('豆豆')];
  const now = [person('阿甲', '甲'), robot('小周'), robot('小满'), person('戊')];
  expect(asSeated(then, now).map((s) => s.name)).toEqual(['阿甲', '小满', '乙', '豆豆']);
});
