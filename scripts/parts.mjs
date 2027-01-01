// Which files the eggs need: every part of an egg is a file of its own, and most of them are fetched only when somebody wears them.
import { readFileSync } from 'node:fs';

const at = (path) => new URL('../' + path, import.meta.url);
const looks = readFileSync(at('src/looks.ts'), 'utf8');
/** Whether people can put together eggs of their own; without that only the parts of the eight are in the game. */
export const COMPOSE = /COMPOSE: boolean = true/.test(looks);
const SETS = [...looks.match(/SETS = \[(.*?)\]/)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]);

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

/** Leaves out what nobody can wear: its address is empty, and its file is not in the game. @returns {import('vite').Plugin} */
export const parts = () => {
  const worn = needed();
  const layers = new Set(['gold', 'cracked', ...SETS.flatMap((x) => x.match(/[a-z]\d+/g))]);
  return {
    name: 'parts',
    enforce: 'pre',
    load(id) {
      const [, folder, name] = /assets\/(parts|looks)\/([\w-]+)\.\w+\?url/.exec(id) ?? [];
      if (!COMPOSE && folder && !(folder === 'parts' ? worn : layers).has(name)) return 'export default ""';
    },
  };
};
