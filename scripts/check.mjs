// Everything that should be right before a change goes out, side by side: npm run check [-- quick] [-- only=panels,web]
// quick: types, unit tests, the build and the short browser tests in Chromium. Without it also WebKit, a whole match and all rooms.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { slot } from './slots.mjs';

const quick = process.argv.includes('quick');
/** Only the browser tests whose names begin so, for a small change. */
const only = process.argv.find((a) => a.startsWith('only='))?.slice(5).split(',');
const dist = await mkdtemp(join(tmpdir(), 'check-'));
const bad = [];
const run = (name, command, args, env = {}) => new Promise((done) => {
  const began = Date.now();
  let out = '';
  const p = spawn(command, args, { env: { ...process.env, ...env } });
  p.stdout.on('data', (d) => (out += d));
  p.stderr.on('data', (d) => (out += d));
  p.on('close', (code) => {
    console.log(`${code ? 'FAIL' : 'ok  '} ${name}  ${Math.round((Date.now() - began) / 1000)} s`);
    if (code) bad.push(name), console.log(out.split('\n').filter((l) => l.trim() && !/^\s+(at |ok )/.test(l)).slice(-25).join('\n'));
    done(!code);
  });
});
// by their files: Windows cannot start npx like this
const VITE = 'node_modules/vite/bin/vite.js';
const built = run('build', 'node', [VITE, 'build', '--logLevel', 'error', '--outDir', dist, '--emptyOutDir']);
const plain = [run('types', 'node', ['node_modules/typescript/bin/tsc', '--noEmit']), run('unit tests', 'node', ['node_modules/vitest/vitest.mjs', 'run'])];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (q, a) => {
  const path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname));
  const file = join(dist, path.endsWith('/') ? `${path}index.html` : path);
  await readFile(file).then((b) => a.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(b), () => a.writeHead(404).end());
}).listen(0);
if (await built) {
  // six at a time on this machine, from whichever copy of the project: more at once only make each other late and wrong
  const free = await slot('check', 6);
  const url = `http://localhost:${server.address().port}/`;
  const job = (label, ...rest) => Object.assign(() => run(label, ...rest), { label });
  const page = (name, browser = 'chromium') => job(`${name} ${browser}`, 'node', [`tests/browser/${name}.mjs`, url], { BROWSER: browser });
  const room = (...only) => job(`room ${only.join(' ')}`, 'node', ['tests/browser/room.mjs', dist, ...only]);
  const jobs = [
    page('again'),
    page('front'),
    page('words'),
    page('after'),
    page('slip'),
    page('end'),
    page('way'),
    page('lost'),
    page('early'),
    page('settings'),
    page('panels'),
    page('plays'),
    page('lie'),
    job('solid', 'node', ['tests/browser/solid.mjs', url, quick ? 'only=round' : 'only=round,final,places,reach,chances,seeds,flat,hats']),
    page('suits'),
    page('plain'),
    page('sort'),
    page('play'),
    page('six'),
    page('fold'),
    page('wardrobe'),
    page('options'),
    page('picture'),
    page('practice'),
    job('fresh', 'node', ['tests/browser/fresh.mjs', dist]),
    job('fresh webkit', 'node', ['tests/browser/fresh.mjs', dist], { BROWSER: 'webkit' }),
    job('sizes', 'node', ['tests/browser/sizes.mjs', dist]),
    job('styles', 'node', ['tests/browser/styles.mjs', dist], quick ? { WIDTH: '568' } : {}),
    job('newer', 'node', ['tests/browser/newer.mjs', dist]),
    job('offline', 'node', ['tests/browser/offline.mjs', dist]),
    job('invite', 'node', ['tests/browser/invite.mjs', dist], quick ? { WIDTH: '844' } : {}),
    job('web rooms', 'node', ['tests/browser/web.mjs', dist], { PORT: '0' }),
    room('alone', 'two'),
    job('talk', 'node', ['tests/browser/talk.mjs', dist], quick ? { WIDTH: '568' } : {}),
    ...(quick ? [] : [
      ...['settings', 'again', 'end', 'way', 'lost', 'panels', 'plays', 'lie', 'suits', 'plain', 'sort', 'play', 'six', 'fold', 'wardrobe', 'options', 'picture', 'practice'].map((name) => page(name, 'webkit')),
      page('touch'),
      page('match', 'webkit'),
      job('talk webkit', 'node', ['tests/browser/talk.mjs', dist], { BROWSER: 'webkit' }),
      room(),
    ]),
  ];
  // a name that fits nothing would pass for a test that went well
  for (const o of only ?? []) if (!jobs.some((j) => j.label.startsWith(o))) bad.push(o), console.log(`FAIL no browser test is called ${o}`);
  if (only) jobs.splice(0, jobs.length, ...jobs.filter((j) => only.some((o) => j.label.startsWith(o))));
  // more at a time only make each other late
  const next = async () => { for (let j; (j = jobs.shift()); ) await j(); };
  await Promise.all([next(), next(), next(), next(), next()]);
  free();
}
await Promise.all(plain);
server.close();
await rm(dist, { recursive: true, force: true });
console.log(bad.length ? `not right: ${bad.join(', ')}` : 'all right');
process.exit(bad.length ? 1 : 0);
