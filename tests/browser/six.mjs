// A whole match of six at the plain table, or with REAL=1 at the real one, played with the mouse: the table is dealt
// here, five play from here, and the page is the sixth. Then whoever goes is waited for: node tests/browser/six.mjs [address]
import { createServer } from 'vite';
import { browser, done, errors, open, play } from './player.mjs';

const url = process.argv[2] ?? 'http://localhost:5199/';
const shots = process.env.SHOTS;
const flat = !process.env.REAL;
const [width, height] = (process.env.SIZE ?? '568x320').split('x').map(Number);
const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
const { engine, Guest, FAST, quick } = await vite.ssrLoadModule('/tests/kit.ts');
const { Table } = await vite.ssrLoadModule('/src/table/table.ts');
const { SETTINGS } = await vite.ssrLoadModule('/src/table/settings.ts');
const { RULES, Kind, Phase } = await vite.ssrLoadModule('/src/engine/engine.ts');
const { hints } = await vite.ssrLoadModule('/src/ui/arrange.ts');

const mind = { answers: (h, l, m) => engine.answers(h, l, m, 6), sort: (h, l) => engine.sort(h, l, 0, 6) };
const must = (what, ok) => { if (!ok) throw new Error(what); };
const table = new Table(engine, quick, { ...SETTINGS, rules: { ...RULES, people: 6, bunched: !!process.env.BUNCHED } }, undefined, { ...FAST, trick: 60 });
const others = ['房主', '安娜', '老伯', '小丽', '朵朵'].map((name, i) => new Guest(table, name, !i, `guest${i}`.padEnd(16, 'x')));
let busy = true;
for (const g of others) g.on = () => {
  const { look, me, turn } = g.scene;
  if (!busy || !look || look.me !== me) return;
  if (look.phase >= Phase.RoundOver) { if (look.phase === Phase.RoundOver && !g.scene.ready.includes(me)) g.say({ do: 'ready' }); return; }
  if (look.current !== me) return;
  // partners do not beat one another without need
  const ours = look.last && look.lastPlayer % 2 === me % 2;
  const move = look.phase === Phase.Return ? { kind: Kind.Tribute, key: 0, cards: [look.give[0]] } : ours ? { kind: Kind.Pass, key: 0, cards: [] } : hints(look.hand, look.level, look.last, mind)[0] ?? { kind: Kind.Pass, key: 0, cards: [] };
  setTimeout(() => g.say({ do: 'play', turn, move }), 5);
};

const b = await browser();
const page = await open(b, `${url}#join`, { viewport: { width, height }, deviceScaleFactor: 1, prefs: { flat, name: '我', sound: 0, counter: true, ...(process.env.LEFTY && { lefty: true }) } });
// The Vision Pro window can play this match, but the native table only knows four seats.
await page.evaluate(() => {
  window.guandanTable = json => { if (json) window.sentSix = true; };
});
let line;
await page.routeWebSocket(/\/ws$/, (ws) => {
  const say = (line = table.enter((t) => ws.send(JSON.stringify(t)), false));
  ws.onMessage((m) => say(JSON.parse(m)));
  ws.onClose(() => say(null));
});
await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.includes('进房间')).click());
for (let i = 0; i < 400 && table.sitters().some((s) => s.kind === 'empty'); i++) await page.waitForTimeout(50);
must('everybody sits', table.sitters().every((s) => s.kind === 'person'));
if (shots) await page.screenshot({ path: `${shots}/six-room.png` });
must('the match begins', table.begin());
await page.waitForSelector(flat ? '.player.six' : '.who.six', { state: 'attached', timeout: 60000 });
must('six at the table', flat ? (await page.locator('.plain .player').count()) === 6 : !(await page.locator('.plain').count()) && (await page.locator('.who').count()) === 6);

const seen = new Set();
/** What is on the page now, for the first time. */
const look = async () => {
  const now = await page.evaluate(() => {
    const out = [];
    const q = (s) => document.querySelector(s);
    if (q('.tribute:not(.anti):not(.taken)')) out.push(`tribute of ${document.querySelectorAll('.tribute figure').length}`);
    if (q('.tribute.anti')) out.push('no tribute');
    if (q('.giving')) out.push('giving');
    if (q('.smash')) out.push('bomb');
    if (q('.verdict:not(.final) .o5')) out.push('round over');
    if (q('.laid.deep0') && q('.laid.deep1') && q('.pass')) out.push('trick');
    if (q('.wind')) out.push('relay');
    if (q('.player.out')) out.push('somebody is out');
    if (q('.live')) {
      if (q('.says.short')) out.push('trick');
      if (q('.who.six .p0')) out.push('somebody is out');
      if (q('.live.over')) out.push('round over');
    }
    return out;
  });
  for (const what of now) if (!seen.has(what)) {
    seen.add(what);
    if (shots) await page.waitForTimeout(900), await page.screenshot({ path: `${shots}/six-${what.replaceAll(' ', '-')}.png` });
  }
  return false;
};
const did = await play(page, { until: look, minutes: 12 });
must('six stays out of the four-seat spatial table', await page.evaluate(() => !window.sentSix && !window.guandanInput));
await page.waitForTimeout(3000);
if (shots) await page.screenshot({ path: `${shots}/six-match.png` });
console.log(JSON.stringify(did), [...seen].join(', '), `${table.game.look(0).round} rounds`);
if (flat) must('six places', (await page.locator('.verdict.final .order li').count()) === 6);
must('something was played', did.play > 10 && did.next > 0 && seen.has('trick'));

// another match, and whoever goes in it is waited for
busy = false;
others.forEach((g) => g.say({ do: 'ready' }));
await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.includes('再来')).click());
await page.waitForSelector('.verdict, .live.over', { state: 'detached' });
await page.waitForTimeout(800);
const turn = () => table.game.look(0).current;
// until it is the turn of somebody else than the page and the host
const host = others[0].scene.me, me = [0, 1, 2, 3, 4, 5].find((seat) => !others.some((g) => g.scene.me === seat));
for (let i = 0; i < 6 && (turn() === host || turn() === me); i++) {
  const move = { do: 'play', turn: others[0].scene.turn, move: table.game.legal()[0] };
  if (turn() === host) others[0].say(move);
  else line(move);
  await page.waitForTimeout(400);
}
const before = turn();
const gone = others.find((g) => g.scene.me === before);
must('it is the turn of one of the others', gone && gone !== others[0]);
gone.say(null);
await page.waitForSelector('.waits');
const text = await page.locator('.waits').textContent();
must(`it is said who is waited for: ${text}`, text.includes(gone.name) && text.includes('等'));
await page.waitForTimeout(600);
if (shots) await page.screenshot({ path: `${shots}/six-gone.png` });
must('the match stands still', turn() === before);
table.stand(before, true);
await page.waitForFunction(() => !document.querySelector('.waits'), null, { timeout: 8000 });
for (let i = 0; i < 60 && turn() === before; i++) await page.waitForTimeout(50);
must('it goes on without them', turn() !== before);
must(`errors: ${errors.join('\n')}`, !errors.length);
table.close();
done('a match of six');
await b.close();
await vite.close();
process.exit(0);
