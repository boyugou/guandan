import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const root = new URL('../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');

test('the display font has every Chinese character of the game', () => {
  const have = new Set(read('src/assets/fonts/letters.txt'));
  const files = readdirSync(new URL('src', root), { recursive: true }).map(String).filter((f) => /\.(tsx?|css)$/.test(f));
  const missing = new Set<string>();
  for (const text of [read('index.html'), ...files.map((f) => read('src/' + f))]) for (const c of text.match(/[\p{Script=Han}，。、；：？！“”（）《》…—]/gu) ?? []) if (!have.has(c)) missing.add(c);
  expect([...missing].join(''), 'run `npm run fonts`').toBe('');
});
