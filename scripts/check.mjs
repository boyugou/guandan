// Everything that should be right before a change goes out, side by side: npm run check [-- quick] [-- only=panels,web]
// quick: types, unit tests, the build and the short browser tests in Chromium. Without it also WebKit, a whole match and all rooms.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';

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
const built = run('build', 'npx', ['vite', 'build', '--logLevel', 'error', '--outDir', dist, '--emptyOutDir']);
const plain = [run('types', 'npx', ['tsc', '--noEmit']), run('unit tests', 'npx', ['vitest', 'run'])];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (q, a) => {
  const path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname));
  const file = join(dist, path.endsWith('/') ? `${path}index.html` : path);
  await readFile(file).then((b) => a.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(b), () => a.writeHead(404).end());
}).listen(0);
// one at a time on this machine, from whichever copy of the project: several at once only make each other late and wrong
const lock = join(tmpdir(), 'guandan-check');
const mine = async () => {
  for (let told = false; ; await new Promise((r) => setTimeout(r, 1000 + Math.random() * 1000))) {
    const got = await writeFile(lock, `${process.pid}`, { flag: 'wx' }).then(() => true, () => false);
    if (got) return;
    const whose = Number(await readFile(lock, 'utf8').catch(() => 0));
    try {
      if (whose) process.kill(whose, 0);
    } catch {
      // whoever held it is gone
      await rm(lock, { force: true });
      continue;
    }
    if (!told) console.log(`waits for the check of process ${whose}`);
    told = true;
  }
};
const free = () => rm(lock, { force: true });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => void free().then(() => process.exit(1)));
if (await built) {
  await mine();
  const url = `http://localhost:${server.address().port}/`;
  const job = (label, ...rest) => Object.assign(() => run(label, ...rest), { label });
  const page = (name, browser = 'chromium') => job(`${name} ${browser}`, 'node', [`tests/browser/${name}.mjs`, url], { BROWSER: browser });
  const room = (...only) => job(`room ${only.join(' ')}`, 'node', ['tests/browser/room.mjs', dist, ...only]);
  const jobs = [page('again'), page('panels'), page('wardrobe'), page('practice'), job('web rooms', 'node', ['tests/browser/web.mjs', dist], { PORT: '0' }), room('alone', 'two'), job('talk', 'node', ['tests/browser/talk.mjs', dist], quick ? { WIDTH: '568' } : {}), ...(quick ? [] : [page('again', 'webkit'), page('panels', 'webkit'), page('wardrobe', 'webkit'), page('practice', 'webkit'), page('touch'), page('match', 'webkit'), job('talk webkit', 'node', ['tests/browser/talk.mjs', dist], { BROWSER: 'webkit' }), room()])];
  if (only) jobs.splice(0, jobs.length, ...jobs.filter((j) => only.some((o) => j.label.startsWith(o))));
  // more at a time only make each other late
  const next = async () => { for (let j; (j = jobs.shift()); ) await j(); };
  await Promise.all([next(), next(), next(), next(), next()]);
  await free();
}
await Promise.all(plain);
server.close();
await rm(dist, { recursive: true, force: true });
console.log(bad.length ? `not right: ${bad.join(', ')}` : 'all right');
process.exit(bad.length ? 1 : 0);
