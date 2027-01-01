// Fails when players would have to download more than is reasonable: npm run budget, after npm run build and, if
// wanted, npm run build:single.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const dist = new URL('../dist/', import.meta.url);
/** What travels: servers pack text and wasm, everything else is packed already. */
const sent = (f) => (/\.(html|js|css|wasm|svg|webmanifest)$/.test(f) ? gzipSync(readFileSync(new URL(f, dist))).length : statSync(new URL(f, dist)).size);
const sum = (files) => files.reduce((n, f) => n + sent(f), 0);
const all = readdirSync(dist, { recursive: true }).map(String).filter((f) => statSync(new URL(f, dist)).isFile() && f !== '掼蛋.html');
const net = all.filter((f) => f.endsWith('.bin'));
const icons = all.filter((f) => f.endsWith('.png'));
const single = new URL('掼蛋.html', dist);

const rows = [
  ['web edition without the network of the robots and the icons', sum(all.filter((f) => !net.includes(f) && !icons.includes(f))), 900],
  ['icons', sum(icons), 600],
  ['network of the robots', sum(net), 13_300],
  ...(existsSync(single) ? [['single file', statSync(single).size, 18_500]] : []),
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
