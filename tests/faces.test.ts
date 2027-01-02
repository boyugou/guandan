// Whoever does not read Chinese finds none on a card: each cell with a word is in words-world.webp or written by the game.
import { expect, test, vi } from 'vitest';
import { LANGS, learn, type Lang } from '../src/lang';
import { CELL } from '../src/scene/cells';

vi.stubGlobal('screen', { width: 1440, height: 900 });
const { MENU, WORDED } = await import('../src/scene/faces');

test('every card with a word on it has another face for the other languages', async () => {
  const { back, title, wild, ...menu } = CELL;
  const all = [52, 53, ...title, ...Object.values(menu), ...Array.from({ length: 13 }, (_, i) => wild + i)];
  expect(all.filter((cell) => !WORDED.includes(cell))).toEqual([]);
  expect(back).toBe(54);
  // nothing leads to a card for joining any more
  const { join, ...shown } = menu;
  expect(join).toBe(62);
  for (const l of Object.keys(LANGS) as Lang[]) {
    await learn(l);
    const here = new Map(MENU(l));
    expect(Object.values(shown).filter((cell) => !here.get(cell))).toEqual([]);
    if (!/^(zh|ja)/.test(l)) expect([...here.values()].join('')).not.toMatch(/\p{Script=Han}/u);
  }
});
