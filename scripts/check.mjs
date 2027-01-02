// Everything that should be right before a change goes out, side by side: npm run check [-- quick] [-- only=panels,web]
// quick: types, unit tests, the build and the short browser tests in Chromium. Without it also WebKit, a whole match and all rooms.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { slot } from './slots.mjs';

const quick = process.argv.includes('quick');
/** Only the browser tests whose names begin so, for a small change. */
const only = process.argv.find((a) => a.startsWith('only='))?.slice(5).split(',');
const dist = await mkdtemp(join(tmpdir(), 'check-'));
const bad = [];
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const node = process.execPath;
const local = (...parts) => join(root, 'node_modules', ...parts);
const run = (name, command, args, env = {}) => new Promise((done) => {
  const began = Date.now();
  let out = '';
  let settled = false;
  const finish = (code, why = '') => {
    if (settled) return;
    settled = true;
    if (why) out += `${why}\n`;
    console.log(`${code === 0 ? 'ok  ' : 'FAIL'} ${name}  ${Math.round((Date.now() - began) / 1000)} s`);
    if (code !== 0) bad.push(name), console.log(out.split('\n').filter((l) => l.trim() && !/^\s+(at |ok )/.test(l)).slice(-25).join('\n'));
    done(code === 0);
  };
  let p;
  try {
    p = spawn(command, args, { env: { ...process.env, ...env } });
  } catch (e) {
    out += `${e.message}\n`;
    return finish(1);
  }
  p.stdout?.on('data', (d) => (out += d));
  p.stderr?.on('data', (d) => (out += d));
  p.on('error', (e) => (out += `${e.message}\n`, finish(1)));
  p.on('close', (code, signal) => finish(code ?? 1, signal ? `terminated by signal ${signal}` : ''));
});
const built = run('build', node, [local('vite', 'bin', 'vite.js'), 'build', '--logLevel', 'error', '--outDir', dist, '--emptyOutDir']);
const plain = [run('types', node, [local('typescript', 'lib', 'tsc.js'), '--noEmit']), run('unit tests', node, [local('vitest', 'vitest.mjs'), 'run'])];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (q, a) => {
  const pathname = decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/+/, '');
  const file = join(dist, normalize(pathname === '' || pathname.endsWith('/') ? `${pathname}index.html` : pathname));
  await readFile(file).then((b) => a.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(b), () => a.writeHead(404).end());
}).listen(0);
if (await built) {
  // six at a time on this machine, from whichever copy of the project: more at once only make each other late and wrong
  const free = await slot('check', 6);
  const url = `http://localhost:${server.address().port}/`;
  const job = (label, ...rest) => Object.assign(() => run(label, ...rest), { label });
  const page = (name, browser = 'chromium') => job(`${name} ${browser}`, node, [`tests/browser/${name}.mjs`, url], { BROWSER: browser });
  const room = (...only) => job(`room ${only.join(' ')}`, node, ['tests/browser/room.mjs', dist, ...only]);
  const jobs = [
    page('again'),
    page('front'),
    page('after'),
    page('slip'),
    page('end'),
    page('way'),
    page('lost'),
    page('early'),
    page('panels'),
    page('plays'),
    page('lie'),
    page('suits'),
    page('plain'),
    page('sort'),
    page('play'),
    page('six'),
    page('fold'),
    page('wardrobe'),
    page('options'),
    page('practice'),
    job('fresh', node, ['tests/browser/fresh.mjs', dist]),
    job('fresh webkit', node, ['tests/browser/fresh.mjs', dist], { BROWSER: 'webkit' }),
    job('sizes', node, ['tests/browser/sizes.mjs', dist]),
    job('newer', node, ['tests/browser/newer.mjs', dist]),
    job('invite', node, ['tests/browser/invite.mjs', dist], quick ? { WIDTH: '844' } : {}),
    job('web rooms', node, ['tests/browser/web.mjs', dist], { PORT: '0' }),
    room('alone', 'two'),
    job('talk', node, ['tests/browser/talk.mjs', dist], quick ? { WIDTH: '568' } : {}),
    ...(quick ? [] : [
      ...['again', 'end', 'way', 'lost', 'panels', 'plays', 'lie', 'suits', 'plain', 'sort', 'play', 'six', 'fold', 'wardrobe', 'options', 'practice'].map((name) => page(name, 'webkit')),
      page('touch'),
      page('match', 'webkit'),
      job('talk webkit', node, ['tests/browser/talk.mjs', dist], { BROWSER: 'webkit' }),
      room(),
    ]),
  ];
  if (only) {
    const all = jobs.map((j) => j.label);
    const unknown = only.filter((o) => !all.some((label) => label.startsWith(o)));
    if (unknown.length) {
      bad.push(`unknown browser test selection: ${unknown.join(', ')}`);
      console.log(`FAIL unknown browser test selection: ${unknown.join(', ')}`);
    }
    jobs.splice(0, jobs.length, ...jobs.filter((j) => only.some((o) => j.label.startsWith(o))));
    if (!jobs.length) {
      bad.push('no browser tests were selected');
      console.log('FAIL no browser tests were selected');
    }
  }
  console.log(`browser tests: ${jobs.length} selected${jobs.length ? ` (${jobs.map((j) => j.label).join(', ')})` : ''}`);
  // more at a time only make each other late
  const next = async () => { for (let j; (j = jobs.shift()); ) await j(); };
  await Promise.all([next(), next(), next(), next(), next()]);
  free();
}
console.log('local checks: build, types, unit tests');
await Promise.all(plain);
server.close();
await rm(dist, { recursive: true, force: true });
console.log(bad.length ? `not right: ${bad.join(', ')}` : 'all right');
process.exit(bad.length ? 1 : 0);
