// How long the players think in WebAssembly, one thread, as on the page.
//
//   node scripts/bench-think.mjs [rounds] [budget ms] [level] [browser] [engine.wasm] [network.bin]
//
// browser: node (V8), webkit (what an iPhone runs), or chromium; the last two with the browsers of playwright
// (BROWSER_PATH names another one). SLOWER=4 makes chromium four times slower, which is as near to a phone as a Mac gets.
// PEOPLE=6 measures a table of six. All players of the same level play whole rounds. The last line adds up
// the moves, so that two builds can be compared.
import { slot } from './slots.mjs';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [rounds = '3', budget = 'Infinity', level = '7', where = 'node', wasm = join(root, 'src/engine/brain.wasm'), net = join(root, 'src/nets/brain.bin')] = process.argv.slice(2);

const people = +(process.env.PEOPLE ?? 4);

async function run(wasmBytes, netBytes, rounds, budget, level, people) {
  // in Node the time this process has worked, so that it matters less what else the machine does
  const now = typeof process === 'undefined' ? () => performance.now() : () => process.cpuUsage().user / 1000;
  const x = (await WebAssembly.instantiate(wasmBytes, { env: { now } })).instance.exports;
  const put = (b) => {
    const at = x.gd_room(b.length);
    new Uint8Array(x.memory.buffer, at, b.length).set(b);
  };
  const get = (n) => JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, x.gd_answer(), n)));
  let t = now();
  put(netBytes);
  if (!x.gd_learn()) throw new Error('no network');
  const load = now() - t;
  const times = [];
  let sum = 0;
  for (let r = 0; r < rounds; r++) {
    put([0, 0, 6, 3, 0, 1, 0, 0, 0, people]);
    const g = x.gd_open(1000 + r, 7);
    for (let i = 0; ; i++) {
      const legal = get(x.gd_legal(g));
      const look = legal.length ? get(x.gd_look(g, 0)) : { phase: 2 };
      if (look.phase > 1) break;
      const left = Array.from({ length: people }, (_, p) => get(x.gd_look(g, p)).hand.length).reduce((a, b) => a + b);
      t = now();
      const m = get(x.gd_think(g, level, budget, r * 1000 + i));
      if (legal.length > 1) times.push([now() - t, left]);
      sum = (sum * 31 + m.kind * 1009 + m.key * 101 + m.cards.reduce((a, b) => a * 55 + b, 0)) % 1000000007;
      put(m.cards);
      if (!x.gd_play(g, look.current, m.kind, m.key)) throw new Error('not legal');
    }
    x.gd_close(g);
  }
  return { load, times, sum, memory: x.memory.buffer.byteLength };
}

const wasmBytes = readFileSync(wasm), netBytes = readFileSync(net);
let out;
if (where === 'node') {
  out = await run(wasmBytes, netBytes, +rounds, +budget, +level, people);
} else {
  await slot('browser', 7);
  const browser = await (await import('playwright-core'))[where].launch({ executablePath: process.env.BROWSER_PATH });
  const server = createServer((q, a) => {
    a.setHeader('content-type', q.url === '/' ? 'text/html' : 'application/octet-stream');
    a.end(q.url === '/a' ? wasmBytes : q.url === '/b' ? netBytes : '<p>');
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const page = await browser.newPage();
  page.setDefaultTimeout(0);
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  if (process.env.SLOWER) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: +process.env.SLOWER });
  out = await page.evaluate(async ([f, r, b, l, n]) => {
    const get = async (u) => new Uint8Array(await (await fetch(u)).arrayBuffer());
    return (0, eval)(`(${f})`)(await get('/a'), await get('/b'), r, b === 'Infinity' ? Infinity : +b, l, n);
  }, [run.toString(), +rounds, budget, +level, people]);
  await browser.close();
  server.close();
}
const show = (name, v) => {
  if (!v.length) return;
  v.sort((a, b) => a - b);
  const at = (p) => v[Math.floor((v.length - 1) * p)].toFixed(1).padStart(8);
  const mean = v.reduce((a, b) => a + b) / v.length;
  console.log(`  ${name.padEnd(28)}${String(v.length).padStart(5)} moves  median${at(0.5)}  90%${at(0.9)}  99%${at(0.99)}  longest${at(1)}  mean ${mean.toFixed(1)} ms`);
};
console.log(`${where}, ${people} people, level ${level}, budget ${budget} ms: network loaded in ${out.load.toFixed(0)} ms, memory ${(out.memory / 1048576).toFixed(0)} MB`);
show('all with a choice', out.times.map((t) => t[0]));
show('more than 56 cards left', out.times.filter((t) => t[1] > 56).map((t) => t[0]));
show('29 to 56', out.times.filter((t) => t[1] > 28 && t[1] <= 56).map((t) => t[0]));
show('up to 28', out.times.filter((t) => t[1] <= 28).map((t) => t[0]));
console.log(`  moves ${out.sum}`);
