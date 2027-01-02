// What comes after the table must not be imported by what is there from the beginning, or everybody waits for it.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { parseAst } from 'vite';

const src = fileURLToPath(new URL('../src/', import.meta.url));
type Node = { type: string; importKind?: string; exportKind?: string; source?: { value: string } | null };
/** The files of ours that one file brings along at once: `import()` and types do not count. */
function brings(file: string): string[] {
  if (!/\.tsx?$/.test(file)) return [];
  const { body } = parseAst(readFileSync(file, 'utf8'), { lang: file.endsWith('x') ? 'tsx' : 'ts' }) as unknown as { body: Node[] };
  return body
    .filter((n) => /^(Import|Export(Named|All))Declaration$/.test(n.type) && n.importKind !== 'type' && n.exportKind !== 'type' && n.source?.value.startsWith('.'))
    .map((n) => join(dirname(file), n.source!.value.replace(/\?.*/, '')))
    .map((path) => [path, `${path}.ts`, `${path}.tsx`, `${path}/index.ts`].find((f) => existsSync(f) && statSync(f).isFile())!)
    .filter(Boolean);
}
const name = (file: string) => relative(src, file);

test('nothing that is there from the beginning imports what comes later', () => {
  const main = join(src, 'main.tsx');
  const from = new Map<string, string>([[main, '']]);
  for (const file of from.keys()) for (const next of brings(file)) if (!from.has(next)) from.set(next, file);
  const late = [...brings(join(src, 'ui/more.ts')), ...['ui/more.ts', 'practice/session.ts', 'audio/tune.ts', 'scene/stage.ts', 'lang/en.ts'].map((f) => join(src, f))];
  expect(late.length).toBeGreaterThan(8);
  const wrong = late.filter((f) => from.has(f)).map((f) => `${name(from.get(f)!)} imports ${name(f)}: take it from ui/later-on.tsx, or with import()`);
  expect(wrong).toEqual([]);
  expect(from.size).toBeGreaterThan(50);
  // what comes later imports from these files, and Safari hands it out before it has run while one of them still waits
  expect([...from.keys()].filter((f) => /\.tsx?$/.test(f) && /^(?:await\b|(?:if|const|let|export const)\b(?:(?!=>|function).)*\bawait\b)/m.test(readFileSync(f, 'utf8'))).map(name)).toEqual([]);
});

test('the order of the styles is written down in two places and nowhere else', () => {
  const files = readdirSync(src, { recursive: true, encoding: 'utf8' });
  const named = (f: string) => [...readFileSync(join(src, f), 'utf8').matchAll(/^import '(.+\.css)';$/gm)].map((m) => name(join(src, dirname(f), m[1]!)));
  expect(files.filter((f) => /\.tsx?$/.test(f) && named(f).length).sort()).toEqual(['ui/more.ts', 'ui/styles.ts']);
  // and every style stands in one of them, once
  expect([...named('ui/styles.ts'), ...named('ui/more.ts')].sort()).toEqual(files.filter((f) => f.endsWith('.css')).sort());
});
