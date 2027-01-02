// A whole match of six at the plain table, or with REAL=1 at the real one, played with the mouse: the table is dealt
// here, five play from here, and the page is the sixth. Then one against five robots, from the first page on: node tests/browser/six.mjs [address]
import { createServer } from 'vite';
import { browser, done, errors, open, play, ready } from './player.mjs';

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
for (let i = 0; i < 400 && table.sitters().some((s) => s.kind !== 'person'); i++) await page.waitForTimeout(50);
must('everybody sits', table.sitters().every((s) => s.kind === 'person'));
if (shots) await page.screenshot({ path: `${shots}/six-room.png` });
table.begin();
await page.waitForSelector(flat ? '.player.six' : '.who.six', { state: 'attached', timeout: 60000 });
const there = await page.evaluate(() => ({ plain: document.querySelectorAll('#stage.plain').length, who: document.querySelectorAll('.who').length, says: document.body.innerText.slice(0, 200) }));
must(`six at the table: ${JSON.stringify(there)}`, flat ? (await page.locator('.plain .player').count()) === 6 : !(await page.locator('#stage.plain').count()) && (await page.locator('.who').count()) === 6);

/** What of `names` lies under `over`, by more than a hair; `over` may be an element or what one has played oneself at the real table. */
const under = (over, names) => page.evaluate(([over, names]) => {
  const stage = document.querySelector('#stage').getBoundingClientRect();
  const el = document.querySelector(over)?.getBoundingClientRect();
  const mine = names === 'mine' ? JSON.parse(document.querySelector('canvas.world').stage.told).mine : null;
  // on a phone held upright the table lies on its side
  const own = mine && (document.querySelector('.turned') ? { left: stage.right - mine[3], top: stage.top + mine[0], right: stage.right - mine[1], bottom: stage.top + mine[2] } : { left: stage.left + mine[0], top: stage.top + mine[1], right: stage.left + mine[2], bottom: stage.top + mine[3] });
  const all = names === 'mine' ? (own ? [['one’s own play', own]] : [['nothing of one’s own is there', el]])
    : [...document.querySelectorAll(names)].map((e) => [e.textContent || e.className, e.getBoundingClientRect()]);
  return el ? all.filter(([, r]) => Math.min(r.right, el.right) - Math.max(r.left, el.left) > 2 && Math.min(r.bottom, el.bottom) - Math.max(r.top, el.top) > 2).map(([what]) => what) : ['it is not there'];
}, [over, names]);
if (flat) {
  const hidden = await under('.counter', '.player .about, .player.at1 .portrait');
  must(`the counter lies over ${hidden}`, !hidden.length);
}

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
const did = await play(page, { until: look, minutes: 12 }).catch(async (e) => {
  // it stood still once, on a busy machine, and nobody could say where
  const { look: l, turn, ready } = others[0].scene;
  console.log('the table', JSON.stringify({ turn, ready, phase: l.phase, current: l.current, last: l.last, lastPlayer: l.lastPlayer, seats: table.sitters().map((x) => [x.name, x.here, x.auto]), others: others.map((g) => [g.scene.me, g.scene.turn, g.scene.look.hand.length, g.no]) }));
  console.log('the page', JSON.stringify(await page.evaluate(() => ({ buttons: [...document.querySelectorAll('button')].map((b) => `${b.textContent.trim() || b.ariaLabel}${b.disabled ? ' (off)' : ''}`), chosen: document.querySelectorAll('.hand .chosen').length, text: document.body.innerText.slice(0, 600) }))));
  if (shots) await page.screenshot({ path: `${shots}/six-stuck.png` });
  throw e;
});
must('six stays out of the four-seat spatial table', await page.evaluate(() => !window.sentSix && !window.guandanInput));
await page.waitForTimeout(3000);
if (shots) await page.screenshot({ path: `${shots}/six-match.png` });
console.log(JSON.stringify(did), [...seen].join(', '), `${table.game.look(0).round} rounds`);
must('practice is not offered after a match of six', await page.evaluate(() => !/复盘|练牌/.test(document.body.textContent)));
if (flat) must('six places', (await page.locator('.verdict.final .order li').count()) === 6);
must('something was played', did.play > 10 && did.next > 0 && seen.has('trick'));

// another match, and a robot plays for whoever goes in it
busy = false;
others.forEach((g) => g.say({ do: 'ready' }));
await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.includes('再来')).click());
await page.waitForSelector('.verdict, .live.over', { state: 'detached' });
await page.waitForTimeout(800);
const turn = () => table.game.look(0).current;
// until it is the turn of somebody else than the page and the host
const host = others[0].scene.me, me = [0, 1, 2, 3, 4, 5].find((seat) => !others.some((g) => g.scene.me === seat));
const laid = () => table.game.look(0).log.some((x) => x.p === me && x.m.kind !== Kind.Pass);
for (let i = 0; i < 40 && (turn() === host || turn() === me || !laid()); i++) {
  const legal = table.game.legal(), at = turn();
  const move = { do: 'play', turn: others[0].scene.turn, move: at === me ? legal.find((m) => m.kind !== Kind.Pass) ?? legal[0] : legal.find((m) => m.kind === Kind.Pass) ?? legal[0] };
  if (at === me) line(move);
  else others.find((g) => g.scene.me === at).say(move);
  await page.waitForTimeout(400);
}
must('the page has played something that lies there', laid());
const before = turn();
const gone = others.find((g) => g.scene.me === before);
must('it is the turn of one of the others', gone && gone !== others[0]);
gone.say(null);
for (let i = 0; i < 60 && turn() === before; i++) await page.waitForTimeout(50);
must('a robot plays for who is gone', turn() !== before);
if (shots) await page.waitForTimeout(600), await page.screenshot({ path: `${shots}/six-gone.png` });
must(`errors: ${errors.join('\n')}`, !errors.length);
table.close();
done('a match of six');

// one person and five robots
const solo = await open(b, url, { viewport: { width, height }, deviceScaleFactor: 1, prefs: { flat, name: '我', sound: 0 } });
const press = (text, where = 'button') => solo.evaluate(([text, where]) => [...document.querySelectorAll(where)].find((x) => x.textContent.trim().startsWith(text) || x.ariaLabel?.startsWith(text)).click(), [text, where]);
const shoot = async (name) => shots && (await solo.waitForTimeout(1200), solo.screenshot({ path: `${shots}/six-alone-${name}.png` }));
await press('人机对战');
await solo.waitForSelector('.room .begin');
await press('六人');
await solo.waitForFunction(() => document.querySelectorAll('.room .seat .skill').length === 5);
await solo.waitForTimeout(2500);
await shoot('room');
// the names, the levels and the buttons do not lie over one another
const clash = await solo.evaluate(() => {
  const all = [...document.querySelectorAll('.room .seat .sitter > span:not(.egg), .room .seat .skill')].map((e) => [e.textContent, e.getBoundingClientRect()]).filter(([, r]) => r.width);
  const over = all.flatMap(([a, p], i) => all.slice(i + 1).filter(([, q]) => Math.min(p.right, q.right) - Math.max(p.left, q.left) > 2 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 2).map(([b]) => `${a} / ${b}`));
  return [...over, ...all.filter(([, r]) => r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight).map(([a]) => `${a} is cut off`)];
});
must(`at the seats: ${clash.join('; ')}`, !clash.length);
await press('', '.seat .skill');
await solo.waitForSelector('.skills');
must('three levels', (await solo.locator('.skills button').allTextContents()).map((x) => x.slice(0, 2)).join() === '入门,普通,高手');
await press('高手', '.skills button');
await shoot('levels');
await press('所有机器人都设为高手', '.alike');
await press('关闭');
must('all robots have it', (await solo.locator('.seat .skill').allTextContents()).every((x) => x.startsWith('高手')));
await press('开始', '.begin');
let shown = 0;
const alone = await play(solo, { minutes: 8, until: async (did) => {
  if (!shown++) await shoot('table');
  return did.next >= 2 && (await solo.locator('.hand .card').count()) > 0;
} });
must(`rounds are played against robots, with hints: ${JSON.stringify(alone)}`, alone.hint > 5 && alone.next >= 2);
// a robot plays for oneself, from the menu, until one takes the cards back
await press('菜单');
// what is in the menu is loaded when it is opened for the first time
await solo.waitForFunction(() => [...document.querySelectorAll('.sheet button')].some((x) => x.textContent.startsWith('托管')));
await press('托管', '.sheet button');
await solo.waitForFunction(() => [...document.querySelectorAll('button')].some((x) => /取消托管/.test(x.textContent + x.ariaLabel)));
await solo.waitForTimeout(400);
await press('取消托管');
await solo.waitForFunction(() => ![...document.querySelectorAll('button')].some((x) => /取消托管/.test(x.textContent + x.ariaLabel)));
// the match is kept, and goes on from the first page
await solo.reload();
await ready(solo);
await solo.waitForFunction(() => [...document.querySelectorAll('button')].some((x) => x.textContent.trim().startsWith('继续牌局')));
await press('继续牌局');
await solo.waitForSelector(flat ? '.player.six' : '.who.six', { state: 'attached', timeout: 60000 });
await play(solo, { minutes: 8, until: (did) => (did.play ?? 0) + (did.pass ?? 0) > 2 });
await shoot('again');
console.log(JSON.stringify(alone));
must(`errors: ${errors.join('\n')}`, !errors.length);
done('one against five robots');
await b.close();
await vite.close();
process.exit(0);
