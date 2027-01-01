// Which files the eggs need: every part of an egg is a file of its own, and most of them are fetched only when somebody wears them.
import { readFileSync } from 'node:fs';

const at = (path) => new URL('../' + path, import.meta.url);
const SETS = [...readFileSync(at('src/looks.ts'), 'utf8').match(/SETS = \[(.*?)\]/)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]);

/** The names of the materials in a part; their pictures lie beside it under the same names. */
function cloth(part) {
  const file = readFileSync(at(`src/assets/parts/${part}.glb`));
  return JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12))).materials.map((m) => m.name);
}
/** Everything in src/assets/parts that these of the eight need, without endings. Shells have normal, metal and glow pictures too. */
export function needed(sets = SETS.keys()) {
  const out = new Set(['shell', 'cracks', 'bead']);
  for (const i of sets) {
    const [shell, ...parts] = SETS[i].match(/[a-z]\d+/g);
    out.add(shell.replace('s', 'shell'));
    for (const p of parts) [p, ...cloth(p)].forEach((x) => out.add(x));
  }
  return new Set([...out].flatMap((x) => [x, `${x}-n`, `${x}-e`, `${x}-m`]));
}
