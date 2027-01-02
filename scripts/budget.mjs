// Fails when players would have to download more than is reasonable: npm run budget, after npm run build and, if
// wanted, npm run build:single.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { needed } from './parts.mjs';

const dist = new URL('../dist/', import.meta.url);
/** What travels: GitHub Pages packs these with gzip (asked on 1 January 2027), and sends pictures and sound as they are. */
const sent = (f) => (/\.(html|js|css|wasm|webmanifest|bin|glb|hdr)$/.test(f) ? gzipSync(readFileSync(new URL(f, dist))).length : statSync(new URL(f, dist)).size);
const sum = (files) => files.reduce((n, f) => n + sent(f), 0);
const listed = (name) => JSON.parse(new RegExp(`${name}=(\\[.*?\\])`).exec(readFileSync(new URL('sw.js', dist), 'utf8'))[1]).map((f) => (f === './' ? 'index.html' : f));
const [kept, later, asked] = [listed('FILES'), listed('LATER'), listed('ASKED')];
const sizes = JSON.parse(/SIZES=(\{.*?\})/.exec(readFileSync(new URL('sw.js', dist), 'utf8'))[1]);
const places = new Map();
for (const f of asked) {
  const name = /([a-z]+)(-env)?-[\w-]{8}\.\w+$/.exec(f)[1];
  places.set(name, [...(places.get(name) ?? []), f]);
}
const largest = [...places].sort((a, b) => sum(b[1]) - sum(a[1]))[0];
// What has to be there before the table can be seen, in the place that one sees first.
// Four eggs stand on the front page: one's own, here the porcelain one, and three others.
const four = needed([7, 2, 4, 6]);
const parts = needed();
const part = (f) => /\/([\w-]+)-[\w-]{8}\.(?:webp|glb)$/.exec(f)?.[1];
const first = kept.filter((f) => (parts.has(part(f)) ? four.has(part(f)) : /\.(js|css|woff2|html|glb|hdr)$|\/(rules|faces|leaves)-/.test(f)));
// What the page itself names, and the engine. The rest of the program comes after the table: panels (src/ui/more.ts), what
// moves in a place, the music, the policy and the licences.
const page = readFileSync(new URL('index.html', dist), 'utf8');
const program = (f) => /\.(js|css|woff2|html|wasm)$/.test(f);
const soon = (f) => f === 'index.html' || f.endsWith('.wasm') || page.includes(f);
// Each language is a file of its own, of which one comes, and none for Chinese: the largest is counted.
const words = Object.values(JSON.parse(/WORDS=(\{.*?\})/.exec(readFileSync(new URL('sw.js', dist), 'utf8'))[1])).sort((a, b) => sum(b) - sum(a))[0] ?? [];
const code = [...first.filter((f) => program(f) && soon(f)), ...words.filter(program)];
const after = kept.filter((f) => program(f) && !soon(f));
const single = new URL('掼蛋.html', dist);

const rows = [
  ['program, style and font', sum(code), 700],
  ['panels and what else of the program comes after the table', sum(after), 130],
  ['until the table can be seen', sum([...first.filter((f) => !after.includes(f)), ...words, ...sizes.large]), 15_000],
  ['the same on a phone', sum([...first.filter((f) => !after.includes(f)), ...words, ...sizes.phone]), 7_000],
  ['everything for a match without a connection', sum([...kept, ...words, ...sizes.large]), 32_000],
  ['the voices and the other hats, shells and so on, fetched later', sum(later.filter((f) => !asked.includes(f))), 18_000],
  [`${places.size} other places, each fetched when chosen: the largest, ${largest[0]}`, sum(largest[1]), 7_000],
  ['all of them, as in the apps', sum(asked), 48_000],
  // Every picture, sound and voice is in it.
  ...(existsSync(single) ? [['single file', statSync(single).size, 50_000]] : []),
];
let over = false;
for (const [name, bytes, limit] of rows) {
  const kb = bytes / 1024;
  over ||= kb > limit;
  console.log(`${kb > limit ? 'TOO BIG' : '     ok'}  ${kb.toFixed(0).padStart(6)} of ${String(limit).padStart(6)} KB  ${name}`);
}
if (over) {
  console.error('\nWhat has grown? If it is worth the wait on a slow phone, raise the limit in scripts/budget.mjs.');
  process.exit(1);
}
