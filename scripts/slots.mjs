// What is heavy takes turns on this machine, whichever copy of the project it comes from. On 2027-01-01 eleven lines of
// work at once filled 128 GB and all of the swap, and the machine went down.
//   browser tests: `await slot('browser', 7)`, done by tests/browser/player.mjs
//   anything else: node scripts/slots.mjs blender -b -P art/places.py …
//     one at a time, with the lowest priority, and stopped when the machine runs short of memory
//   node scripts/slots.mjs --cpu ./arena …: what needs neither graphics nor much memory has a queue of its own
import { execFile, spawn } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { freemem, platform, tmpdir, totalmem } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const ask = (command, ...args) => promisify(execFile)(command, args).then((r) => r.stdout, () => '');
/** Percent of the memory that is free, and GB that are swapped out. What a process says of itself leaves out its graphics memory. */
export async function room() {
  if (platform() !== 'darwin') return { free: (100 * freemem()) / totalmem(), swapped: 0 };
  const [pressure, swap] = await Promise.all([ask('memory_pressure', '-Q'), ask('sysctl', '-n', 'vm.swapusage')]);
  return { free: Number(/(\d+)%/.exec(pressure)?.[1] ?? 100), swapped: Number(/used = ([\d.]+)M/.exec(swap)?.[1] ?? 0) / 1024 };
}
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};
const held = new Set();
process.on('exit', () => held.forEach((f) => rmSync(f, { force: true })));
for (const [s, code] of [['SIGINT', 130], ['SIGTERM', 143]]) process.once(s, () => process.exit(code));

/** Waits for one of `count` places, and for a quarter of the memory to be free. Kept until the process ends, or until the returned function is called. */
export async function slot(name, count = 1) {
  if (process.env.CI) return () => {};
  // FIRST=1 for what a release waits for: it asks more often than the others and so gets the next place
  const pace = process.env.FIRST ? 250 : 1000;
  for (let told = false; ; await new Promise((r) => setTimeout(r, pace + Math.random() * pace))) {
    if ((await room()).free > 25) {
      for (let i = 0; i < count; i++) {
        const file = join(tmpdir(), `guandan-${name}-${i}`);
        try {
          const pid = Number(readFileSync(file, 'utf8'));
          if (pid && !alive(pid)) rmSync(file, { force: true });
        } catch { /* nobody has it */ }
        try {
          writeFileSync(file, `${process.pid}`, { flag: 'wx' });
        } catch {
          continue;
        }
        held.add(file);
        return () => (held.delete(file), rmSync(file, { force: true }));
      }
    }
    if (!told) console.error(`waits for a place (${name}) or for memory`);
    told = true;
  }
}

if (import.meta.filename === process.argv[1]) {
  const light = process.argv[2] === '--cpu';
  const [command, ...args] = process.argv.slice(light ? 3 : 2);
  await slot(light ? 'cpu' : 'graphics');
  const began = (await room()).swapped;
  const child = spawn('nice', ['-n', '15', command, ...args], { stdio: 'inherit', detached: true });
  const stop = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* it has ended */ } };
  process.on('exit', stop);
  const watch = setInterval(async () => {
    const { free, swapped } = await room();
    if (free > 15 && swapped - began < 8) return;
    clearInterval(watch);
    console.error(`stopped: ${free}% of the memory free, ${swapped.toFixed(1)} GB swapped out`);
    stop();
  }, 2000);
  child.on('close', (code) => process.exit(code ?? 1));
}
