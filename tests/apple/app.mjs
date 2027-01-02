// The Mac app, or the one for iPhone in a simulator, for a script: a copy of it is built that listens to commands on this
// computer only (Drive.swift) and has an id of its own, so that the matches of whoever owns this Mac are left alone.
//   node scripts/slots.mjs node tests/apple/app.mjs mac|ios [the folder of a build of the web version]
// builds it in apple/build/trial/. tests/apple/six.mjs and tests/apple/alone.mjs then play with it;
// PHONE=<the id of a simulator that runs> takes the one for iPhone.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const PHONE = process.env.PHONE, mine = import.meta.filename === process.argv[1];
const root = join(import.meta.dirname, '../..'), ID = 'com.boyugou.guandan.trial';
const tree = join(root, 'apple/build/trial', (mine ? process.argv[2] : PHONE && 'ios') ?? 'mac');
export const pause = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(what, name, ms = 60_000) {
  for (const end = Date.now() + ms; Date.now() < end; await pause(80)) {
    const got = await what();
    if (got) return got;
  }
  throw new Error(`never: ${name}`);
}

if (mine) {
  const [system = 'mac', web = join(root, 'dist')] = process.argv.slice(2);
  rmSync(tree, { recursive: true, force: true });
  // one by one: a folder is not copied into itself, even where the part with the copy is left out
  for (const f of readdirSync(join(root, 'apple'))) if (f !== 'build') cpSync(join(root, 'apple', f), join(tree, 'apple', f), { recursive: true });
  cpSync(join(root, 'scripts'), join(tree, 'scripts'), { recursive: true });
  cpSync(join(root, 'package.json'), join(tree, 'package.json'));
  /** Each of these has to be found, or the app has changed and this has to follow. */
  const change = (file, ...pairs) => {
    let text = readFileSync(join(tree, 'apple', file), 'utf8');
    for (const [from, to] of pairs) {
      if (!text.includes(from)) throw new Error(`${file} has no “${from}”`);
      text = text.replace(from, () => to);
    }
    writeFileSync(join(tree, 'apple', file), text);
  };
  change('Guandan.xcconfig', ['= com.boyugou.guandan', `= ${ID}`]);
  change('App/Game.swift', ['    web.load(URLRequest(url: URL(string: Files.home)!))\n', '    web.load(URLRequest(url: URL(string: Files.home)!))\n    Drive.begin(self)\n']);
  // behind other windows nothing is painted, and there would be nothing to look at
  change('App/Mac.swift', ['{ busy ? super', '{ busy || Drive.seen ? super']);
  change('App/bridge.js', ['(app) => {\n', `(app) => {
  window.faults = [];
  addEventListener('error', (e) => window.faults.push(\`\${e.message ?? 'not loaded: ' + (e.target.src ?? e.target.href)} \${e.error?.stack ?? ''}\`), true);
  addEventListener('unhandledrejection', (e) => window.faults.push(\`rejected: \${e.reason?.stack ?? e.reason}\`));
  addEventListener('securitypolicyviolation', (e) => window.faults.push(\`policy: \${e.violatedDirective} \${e.blockedURI}\`));
  for (const how of ['error', 'warn']) { const was = console[how]; console[how] = (...a) => (window.faults.push(\`\${how}: \${a.map((x) => x?.stack ?? x).join(' ')}\`), was(...a)); }
`]);
  const game = join(tree, 'apple/App/Game.swift');
  writeFileSync(game, readFileSync(game, 'utf8') + readFileSync(join(import.meta.dirname, 'Drive.swift'), 'utf8'));
  const names = ['APPLE_TEAM_ID', 'DEVELOPER_ID_IDENTITY', 'NOTARY_PROFILE', 'ASC_KEY_ID', 'ASC_ISSUER_ID', 'ASC_KEY_PATH'];
  const env = Object.fromEntries(Object.entries(process.env).filter(([n]) => !names.includes(n)));
  execFileSync('node', [join(tree, 'scripts/apple.mjs'), system, '--web', resolve(web)], { stdio: 'inherit', env });
}

// ---- the app that runs ----

const ask = async (path, body = '') => {
  const r = await fetch(`http://127.0.0.1:8750${path}`, { method: 'POST', body, signal: AbortSignal.timeout(30_000) });
  return Buffer.from(await r.arrayBuffer());
};
const mac = join(tree, 'apple/build/work/Guandan.app');
const sim = (...a) => execFileSync('xcrun', ['simctl', ...a], { encoding: 'utf8' });
const pids = () => {
  try {
    return execFileSync('pgrep', ['-f', `${mac}/Contents/MacOS`], { encoding: 'utf8' }).trim();
  } catch { return ''; }
};
/** Enough of a page of Playwright for act() in tests/browser/player.mjs. */
export const page = {
  async evaluate(f, arg) {
    const r = JSON.parse(await ask('/run', `return (${f})(${JSON.stringify(arg) ?? 'undefined'})`));
    if ('no' in r) throw new Error(r.no);
    return r.ok;
  },
  mouse: {
    click: (x, y) => (PHONE ? page.evaluate(([x, y]) => {
      const e = document.elementFromPoint(x, y), o = { clientX: x, clientY: y, bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, pointerType: 'touch' };
      e.dispatchEvent(new PointerEvent('pointerdown', { ...o, buttons: 1 }));
      e.dispatchEvent(new PointerEvent('pointerup', o));
      e.dispatchEvent(new MouseEvent('click', o));
    }, [x, y]) : ask(`/click?${x},${y}`)),
  },
  async waitForFunction(f, arg, { timeout = 60_000 } = {}) {
    const v = await until(() => page.evaluate(f, arg), f, timeout);
    return { jsonValue: async () => v };
  },
  waitForSelector: (q, { timeout } = {}) => page.waitForFunction((q) => !!document.querySelector(q), q, { timeout }),
  waitForTimeout: pause,
  async screenshot({ path }) { writeFileSync(path, await ask('/shot')); },
};
export const faults = () => page.evaluate(() => window.faults);
/** Until the first page can be touched. */
async function there() {
  await until(() => page.evaluate(() => !!document.querySelector('.home, .front') && !document.querySelector('#veil:not(.gone)')).catch(() => false), 'the app answers', 120_000);
  await ask('/seen');
  await pause(2500);
}
let installed = false, clean = false;
/** Starts it and returns how many ms it took. It comes up behind the other windows. */
export async function launch() {
  // one that an earlier trial has left behind may be an older copy, and is not at the first page
  if (!clean) await quit().catch(() => {});
  clean = true;
  const began = Date.now();
  if (PHONE) {
    if (!installed) sim('install', PHONE, join(tree, 'apple/build/simulator/Guandan.app'));
    installed = true;
    sim('launch', PHONE, ID);
  } else if (!pids()) execFileSync('open', ['-g', '-n', mac]);
  await until(() => page.evaluate(() => true).catch(() => false), 'the app runs', 120_000);
  await there();
  return Date.now() - began;
}
export async function quit() {
  if (PHONE) return void sim('terminate', PHONE, ID);
  if (!pids()) return;
  execFileSync('osascript', ['-e', `tell application id "${ID}" to quit`]);
  await until(() => !pids(), 'the app ends');
}
/** As on the first day, but for these settings. */
export async function fresh(prefs) {
  await page.evaluate((prefs) => {
    for (const k of Object.keys(localStorage)) if (k.startsWith('guandan.')) localStorage.removeItem(k);
    localStorage.setItem('guandan.prefs', JSON.stringify(prefs));
    window.old = true;
  }, { lang: 'zh', name: '阿庄', face: 0, sound: 0, voice: 0, tempo: 0.05, ...prefs });
  await ask('/reload');
  await until(() => page.evaluate(() => !window.old).catch(() => false), 'the page loads anew');
  await there();
}
/** What the app itself has written down. */
export const file = () => {
  const home = PHONE ? sim('get_app_container', PHONE, ID, 'data').trim() : homedir();
  const at = join(home, 'Library/Application Support', ID, 'kept.json');
  return existsSync(at) ? JSON.parse(readFileSync(at, 'utf8')) : {};
};
