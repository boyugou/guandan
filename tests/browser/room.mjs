// A room on the local network with one to six people, in real browsers over scripts/relay.mjs: who sits where, lines
// that break, strangers, whole rounds, and whether anybody is ever sent what they must not see.
//   node tests/browser/room.mjs [the folder of a build] [alone two three four six resume clock solid webkit …]
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { hostScript, start } from '../../scripts/relay.mjs';
import { act, browser, done, errors } from './player.mjs';

const [root = 'dist', ...only] = process.argv.slice(2);
const LONG = 90_000;
/** The pages of everybody who ever came, for the report when something does not come. */
const everybody = [];
const say = (ok, what) => {
  console.log(`${ok ? '  ok  ' : '  BAD '}${what}`);
  if (!ok) errors.push(what);
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, name, ms = LONG) {
  for (const end = Date.now() + ms; Date.now() < end; await pause(50)) {
    const got = await what();
    if (got) return got;
  }
  // what was on the pages when it did not come
  for (const p of everybody) console.log(p.name, await p.page.evaluate(() => JSON.stringify({ text: document.body.innerText.slice(0, 400), saved: window.out?.findLast((o) => o.saved)?.saved.slice(0, 600) })).catch((e) => e.message));
  throw new Error(`never: ${name}`);
}

// ---- the engine, to look into what the host keeps ----

const wasm = readFileSync(join(root, 'assets', readdirSync(join(root, 'assets')).find((f) => /^rules.*\.wasm$/.test(f))));
const { exports: x } = (await WebAssembly.instantiate(wasm, { env: { now: () => performance.now() } })).instance;
/** What each seat sees of a kept match: all hands. */
function looks(saved) {
  const bytes = Buffer.from(JSON.parse(saved).game, 'base64');
  // the memory may grow, and is then another one
  const at = x.gd_room(bytes.length);
  new Uint8Array(x.memory.buffer, at, bytes.length).set(bytes);
  const id = x.gd_load();
  const all = Array.from({ length: JSON.parse(saved).settings.rules.people ?? 4 }, (_, s) => {
    const n = x.gd_look(id, s);
    const at = x.gd_answer();
    return JSON.parse(Buffer.from(x.memory.buffer, at, n).toString());
  });
  x.gd_close(id);
  return all;
}

// ---- people ----

const fast = await browser('chromium');
let other = null;
/** Somebody with a browser. Keeps every frame that comes over their lines. */
async function person(name, url, { scripts = [], flat = true, where = fast, setup, face = 0 } = {}) {
  const context = await where.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, locale: 'zh-CN' });
  for (const s of scripts) await context.addInitScript(s);
  await context.addInitScript(([prefs, setup]) => {
    if (location.protocol === 'about:') return;
    if (!localStorage.getItem('guandan.prefs')) localStorage.setItem('guandan.prefs', JSON.stringify(prefs));
    if (setup && !localStorage.getItem('guandan.setup')) localStorage.setItem('guandan.setup', JSON.stringify(setup));
  }, [{ name, face, flat, tempo: 0.05, sound: 0, voice: 0 }, setup]);
  const page = await context.newPage();
  const p = { name, page, context, lines: [], url };
  everybody.push(p);
  page.on('pageerror', (e) => errors.push(`${name}: ${e.stack ?? e.message}`));
  page.on('console', (m) => m.type() === 'error' && !/WebSocket|ERR_/.test(m.text()) && errors.push(`${name}: ${m.text()}`));
  page.on('websocket', (ws) => {
    if (!ws.url().endsWith('/ws')) return;
    const line = [];
    p.lines.push(line);
    ws.on('framereceived', (f) => line.push(String(f.payload)));
  });
  await page.goto(url);
  return p;
}
const press = (p, text, q = 'button') => until(() => p.page.evaluate(([q, text]) => {
  const b = [...document.querySelectorAll(q)].filter((x) => !x.disabled && (x.textContent.includes(text) || x.ariaLabel?.includes(text))).sort((a, b) => (b.textContent === text || b.ariaLabel === text) - (a.textContent === text || a.ariaLabel === text))[0];
  return b ? (b.click(), true) : false;
}, [q, text]), `${p.name} presses ${text}`);
const sees = (p, text, ms) => until(() => p.page.evaluate((text) => document.body.innerText.includes(text), text), `${p.name} sees ${text}`, ms);
/** Where each name sits, as somebody sees it: 0 oneself, then to the right. */
const seats = (p) => p.page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.places .seat')].map((s) => [s.querySelector('b').textContent.replace('（你）', ''), +/at(\d)/.exec(s.className)[1]])));
const scene = (p) => p.lines.flat().map((t) => JSON.parse(t)).findLast((t) => t.at === 'scene')?.scene;

/** Opens a room. `levels` are those of the robots to the right, opposite and to the left. */
async function room({ levels = [1, 1, 1], flat = true, clock = 0 } = {}) {
  const relay = await start({ port: 0, root, links: ['http://192.168.1.20:8899/', 'http://100.101.102.103:8899/'] });
  const at = `http://127.0.0.1:${relay.port}/`;
  const host = await person('阿庄', at, {
    flat,
    scripts: [hostScript(relay.port), () => {
      // everything that leaves the table, and the match as it was at that moment
      window.out = [];
      const { guandanLan } = window;
      const { send } = guandanLan;
      window.unrecorded = send;
      guandanLan.send = (guest, text) => (window.out.push({ guest, text }), send(guest, text));
      const { setItem } = Storage.prototype;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'guandan.table') window.out.push({ saved: value });
        setItem.call(this, key, value);
      };
    }],
    setup: { settings: { rules: { ace: 0, streak: false, report: 6, double: 3, giveLevel: false }, clock }, levels: [3, ...levels], of: 7 },
  });
  await host.page.waitForSelector('.home, .front', { timeout: LONG });
  await press(host, '好友对战');
  await host.page.waitForSelector('.invitation', { timeout: LONG });
  const people = [host];
  return {
    relay, host, people, at: `${at}#join`,
    async join(name, o) {
      const p = await person(name, `${at}#join`, { face: people.length, ...o });
      people.push(p);
      await this.enter(p);
      return p;
    },
    async enter(p) {
      await press(p, '进房间', '.guest button');
      await until(() => scene(p), `${p.name} is in`);
    },
    out: () => host.page.evaluate(() => window.out),
    async close() {
      for (const p of people) await p.context.close();
      await relay.close();
    },
  };
}
const begin = async (r) => {
  await r.host.page.evaluate(() => document.querySelector('.begin').click());
  for (const p of r.people) await p.page.waitForSelector('.table, .live:not(.front)', { timeout: LONG });
};
const over = (p) => p.page.evaluate(() => !!document.querySelector('.result'));
/** Everybody plays until the round is over, or `stop` is true. */
async function play(people, stop = () => false) {
  let halt = false;
  const end = Date.now() + 8 * 60e3;
  await Promise.all(people.map(async (p) => {
    while (!halt && !(await over(p))) {
      if (Date.now() > end) throw new Error(`${p.name}: the round does not end`);
      const what = await act(p.page, { next: false });
      if (await stop()) halt = true;
      await pause(what ? 20 : 60);
    }
  }));
}
const roundOf = async (r) => {
  const last = (await r.out()).findLast((o) => o.saved && o.saved !== 'null');
  return last ? looks(last.saved)[0] : null;
};

// ---- nobody is told what they must not know ----

const SCENE = ['host', 'left', 'look', 'me', 'ready', 'seats', 'settings', 'turn', 'rounds', 'waited', 'undo', 'plea', 'match'];
const LOOK = ['anti', 'banker', 'can', 'current', 'fails', 'finished', 'give', 'gone', 'goneTricks', 'hand', 'last', 'lastPlayer', 'leads', 'left', 'level', 'levels', 'log', 'me', 'out', 'phase', 'relay', 'rest', 'result', 'round', 'rules', 'tribute', 'winner'];
const SITTER = ['auto', 'away', 'face', 'here', 'host', 'id', 'kind', 'level', 'look', 'loud', 'name', 'place'];
const same = (a, b) => JSON.stringify([...a].sort((m, n) => m - n)) === JSON.stringify([...b].sort((m, n) => m - n));
/** What has come over each line until now. */
const arrived = (r) => r.people.slice(1).map((p) => ({ name: p.name, lines: p.lines.map((l) => [...l]) }));
/** What came over a line and was not sent to that guest, or was sent to them and is the scene of somebody else. */
function astray(came, out) {
  const sent = new Map();
  for (const o of out) if (!('saved' in o)) sent.set(o.guest, [...(sent.get(o.guest) ?? []), o.text]);
  const wrong = new Map();
  for (const { name, lines } of came) for (const line of lines) {
    // how far it goes the same way as what one of the guests was sent
    const far = Math.max(0, ...[...sent.values()].map((m) => {
      const i = line.findIndex((text, i) => text !== m[i]);
      return i < 0 ? line.length : i;
    }));
    if (far < line.length) wrong.set(`${name} got what was not meant for them`, line[far]);
    for (const text of line) {
      const { scene } = JSON.parse(text);
      if (scene?.look && scene.seats[scene.me].name !== name) wrong.set(`${name} got the scene of somebody else`, text);
    }
  }
  return wrong;
}
async function inspect(r) {
  // What arrived is read before what was sent. The other way round a frame sent in between has arrived and is in no
  // record, and looks like one that went to the wrong guest; `leak` below shows both.
  const came = arrived(r);
  const out = await r.out();
  const wrong = new Set();
  for (const [what, text] of astray(came, out)) {
    await pause(500);
    wrong.add(what);
    console.log(`  ${what}: ${text.slice(0, 160)}; ${(await r.out()).some((o) => o.text === text) ? 'it was sent, to somebody' : 'the table never sent it'}`);
  }
  const only = (o, keys, where) => Object.keys(o).forEach((k) => keys.includes(k) || wrong.add(`${where} tells “${k}”`));
  let all = null, scenes = 0, hints = 0;
  for (const o of out) {
    if ('saved' in o) {
      all = o.saved === 'null' ? null : looks(o.saved);
      continue;
    }
    const t = JSON.parse(o.text);
    if (t.at === 'hint' && all && !t.moves.every((m) => m.cards.every((c) => all[all[0].current].hand.includes(c)))) wrong.add('a hint with cards of others');
    if (t.at === 'hint') hints++;
    if (t.at === 'here') continue;
    if (t.at === 'watch') {
      // whoever waits for a seat sees what lies open, and is told of nobody's hand
      only(t, ['at', 'scene'], 'watch');
      if (!t.scene) continue;
      only(t.scene, [...SCENE, 'watch'], 'the scene of somebody who looks on');
      t.scene.seats.forEach((s) => only(s, SITTER, 'seat'));
      const { look } = t.scene;
      only(look, LOOK, 'look');
      if (t.scene.me !== null || t.scene.undo || look.hand.length || ['can', 'give'].some((k) => k in look)) wrong.add('a hand for somebody who looks on');
      if (look.phase < 2 && ('rest' in look || look.left.some((n) => n !== null && n > 6))) wrong.add('the cards of others for somebody who looks on');
      continue;
    }
    if (t.at !== 'scene') {
      only(t, { hint: ['at', 'moves', 'turn'], say: ['at', 'seat', 'what'], write: ['at', 'seat', 'text'], no: ['at', 'why'] }[t.at] ?? [], t.at);
      continue;
    }
    only(t, ['at', 'scene'], 'message');
    // who won the rounds before is known to all; the rest of the story of a match is told when it is over, and not before
    for (const r of t.scene.rounds ?? []) only(r, ['levels', 'order', 'team'], 'round');
    only(t.scene, t.scene.look?.phase === 3 ? [...SCENE, 'story', 'evening'] : SCENE, 'scene');
    // what can be taken back is one's own last play, for some seconds; who asks for it and who has not answered is known to all
    const { undo, plea, evening } = t.scene;
    if (undo !== undefined && !(typeof undo === 'number' && undo > 0 && undo <= 10_000)) wrong.add('undo is not a time');
    if (plea) only(plea, ['seat', 'waits'], 'plea');
    if (evening) only(evening, ['matches', 'people'], 'evening'), evening.people.forEach((x) => only(x, ['id', 'name', 'won'], 'evening'));
    t.scene.seats.forEach((s) => only(s, SITTER, 'seat'));
    const { look } = t.scene;
    if (!look || !all || look.round !== all[0].round) continue;
    scenes++;
    only(look, LOOK, 'look');
    if (look.me !== t.scene.me) wrong.add('the look of another seat');
    if (!same(look.hand, all[look.me].hand)) wrong.add('not their own hand');
    const others = all.map((_, s) => s).filter((s) => s !== look.me);
    if (look.phase < 2) {
      if ('rest' in look) wrong.add('the rest of the cards before the end');
      for (const s of others) {
        const n = all[s].hand.length;
        if (look.left[s] !== null && (look.left[s] !== n || n > 6)) wrong.add(`${look.left[s]} cards told of somebody with ${n}`);
      }
      if (look.give && !look.give.every((c) => look.hand.includes(c))) wrong.add('others’ cards to give back');
    }
    // what is still out is what one can count oneself: all that the others hold together
    const rank = (c) => (c < 52 ? c >> 2 : c - 39);
    const held = Array(15).fill(0);
    for (const s of others) for (const c of all[s].hand) held[rank(c)]++;
    const { recall, counter } = t.scene.settings;
    if (look.phase < 2 && (counter ? look.out?.join() !== held.join() : 'out' in look)) wrong.add('counts of something else');
    if (look.phase < 2 && recall !== 'all' && look.leads.length > (recall === 'last' ? 2 : 1)) wrong.add('tricks that may not be looked up');
  }
  return { wrong, scenes, hints, frames: came.flatMap((c) => c.lines).reduce((n, l) => n + l.length, 0) };
}
async function secrets(r) {
  const { wrong, scenes, hints, frames } = await inspect(r);
  say(!wrong.size && (r.people.length === 1 || scenes > 0), `no other hand in ${frames} frames (${scenes} scenes and ${hints} hints looked through)${wrong.size ? ': ' + [...wrong].slice(0, 6).join('; ') : ''}`);
}

// ---- what is tried ----

const T = {
  /** The check itself: it finds a hand that goes astray, and nothing where there is nothing. */
  async leak() {
    const r = await room();
    const b = await r.join('小丁');
    const c = await r.join('大伟');
    await begin(r);
    const mine = (p) => p.lines.at(-1);
    const last = (p) => mine(p).findLast((text) => JSON.parse(text).scene?.look);
    await until(() => last(b) && last(c), 'both have cards');
    // the table rests once it waits for a person
    for (let n = -1; n !== mine(b).length + mine(c).length; await pause(1500)) n = mine(b).length + mine(c).length;
    const found = async () => [...(await inspect(r)).wrong].join();
    say((await found()) === '', 'nothing is found while nothing is wrong');
    const guest = (await r.out()).findLast((o) => o.text === last(b)).guest;
    /** Sends something to the first guest, in the way of the table or past its record, and waits until it is there. */
    const send = async (text, way) => {
      const n = mine(b).length;
      await r.host.page.evaluate(([guest, text, way]) => (way === 'recorded' ? guandanLan.send(guest, text) : window.unrecorded(guest, text)), [guest, text, way]);
      await until(() => mine(b).length > n, 'it arrives');
    };
    // the record is read, then their own scene is sent once more, then what arrived is read
    const early = await r.out();
    await send(last(b), 'recorded');
    say([...astray(arrived(r), early).keys()].join() === '小丁 got what was not meant for them', 'a record that is read too early accuses a frame that was meant for them');
    say(!astray(arrived(r), await r.out()).size && (await found()) === '', 'the same frame is in the record a moment later, and nothing is found');
    const slipped = last(c);
    await send(slipped, 'recorded');
    say((await found()).includes('小丁 got the scene of somebody else'), 'the table sends one guest the scene of another: found');
    // just what was slipped in: the table may have said something since
    const drop = (text) => mine(b).splice(mine(b).lastIndexOf(text), 1);
    drop(slipped);
    await r.host.page.evaluate(([guest, text]) => window.out.splice(window.out.findLastIndex((o) => o.guest === guest && o.text === text), 1), [guest, slipped]);
    say((await found()) === '', 'and it was only that');
    const strayed = last(c);
    await send(strayed, 'past the record');
    say((await found()).includes('小丁 got what was not meant for them'), 'the line brings one guest what was sent to another: found');
    drop(strayed);
    return r;
  },

  async alone() {
    const r = await room({ levels: [1, 2, 7] });
    say((await r.host.page.locator('.skill').allTextContents()).sort().join() === ['入门', '新手', '大师'].sort().join(), 'three robots, each with a skill of its own');
    await r.host.page.locator('.seat.at2 .skill').click();
    await r.host.page.locator('.skills button').nth(5).click();
    await r.host.page.keyboard.press('Escape');
    say((await r.host.page.locator('.seat.at2 .skill').textContent()) === '高手', 'another skill for the one opposite');
    await begin(r);
    await play(r.people);
    say((await r.host.page.locator('.result .order li, .result .gain').count()) > 0, 'a round to its end');
    await press(r.host, '下一副', '.result button');
    await until(async () => (await roundOf(r))?.round === 2, 'the second round');
    say(true, 'alone one waits for nobody');
    return r;
  },

  async two(o = {}) {
    const r = await room({ levels: [1, 1, 1], ...o.room });
    const b = await r.join('小丁', o.guest);
    say((await seats(r.host))['小丁'] === 2, 'the first guest is the partner');
    await b.page.locator('.seat.at1 .sitter').click();
    await until(async () => (await seats(r.host))['小丁'] % 2 === 1, 'the guest sits elsewhere');
    await until(async () => (await seats(b))['阿庄'] % 2 === 1, 'the host beside the guest');
    say(true, 'the guest becomes an opponent');
    const at = (await seats(r.host))['小丁'];
    await r.host.page.locator(`.seat.at${at} .sitter`).click();
    await r.host.page.locator('.seat.at2 .sitter').click();
    await until(async () => (await seats(b))['阿庄'] === 2, 'the host swaps');
    say(true, 'the host puts them together again');
    say(await b.page.locator('.strength, .dismiss, .begin').count() === 0, 'a guest cannot begin, dismiss or change robots');
    await begin(r);
    await play(r.people);
    const [x1, x2] = await Promise.all(r.people.map((p) => p.page.evaluate(() => document.querySelector('.result h2').textContent)));
    say(x1 === x2, `partners: both read “${x1}”`);
    await secrets(r);
    if (o.short) return r;
    await r.close();

    const q = await room({ levels: [2, 3, 2] });
    const c = await q.join('小丁');
    await q.host.page.locator('.seat.at2 .sitter').click();
    await q.host.page.locator('.seat.at1 .sitter').click();
    await until(async () => (await seats(c))['阿庄'] === 3, 'opponents');
    await begin(q);
    await play(q.people);
    const [y1, y2] = await Promise.all(q.people.map((p) => p.page.evaluate(() => document.querySelector('.result h2').textContent)));
    say(y1 !== y2, `opponents: “${y1}” and “${y2}”`);
    return q;
  },

  async three() {
    const r = await room();
    const b = await r.join('小丁');
    // somebody without our page, who may say anything
    const raw = (key, hello = {}) => new Promise((ok, no) => {
      const w = Object.assign(new WebSocket(`ws://127.0.0.1:${r.relay.port}/ws`), { got: [] });
      w.on('message', (m) => w.got.push(JSON.parse(m)));
      w.on('close', (code) => (w.code = code));
      w.on('error', no);
      w.say = (o) => w.send(typeof o === 'string' ? o : JSON.stringify(o));
      w.on('open', () => (key && w.say({ do: 'hello', v: 1, key, name: '生人', face: 1, ...hello }), ok(w)));
    });
    const junk = ['', 'null', '[]', '{', '"hello"', '{"do":"hello"}', '{"do":"hello","v":1,"key":"../../etc/passwd....","name":"x","face":0}', '{"do":"play","move":{"kind":1,"key":0,"cards":[0]},"turn":1}', '{"do":"ready"}', '{"do":"bye"}', '{"do":"sit","seat":0}', '{"__proto__":{"do":"ready"}}', 'x'.repeat(60_000), '{"do":'.repeat(5000)];
    const w0 = await raw();
    junk.forEach((j) => w0.say(j));
    const w1 = await raw();
    w1.say('x'.repeat(70_000));
    await until(() => w1.code, 'the long message');
    say(w1.code === 1009, 'a message that is too long ends the line');
    await pause(500);
    say(w0.got.length === 0 && (await seats(r.host))['小丁'] === 2, 'junk before hello: no answer, and nothing happens');
    w0.close();
    const old = await raw('a'.repeat(32), { v: 9 });
    await until(() => old.got.length, 'an answer about the version');
    say(old.got[0].why === 'version', 'another version is turned away');
    old.close();

    const w = await raw('b'.repeat(32), { name: '<b>生人</b>\u202e\n很长很长很长很长的名字' });
    await until(() => w.got.length, 'the stranger sits');
    const name = w.got[0].scene.seats[w.got[0].scene.me].name;
    say([...name].reduce((n, c) => n + (c < '\u0300' ? 1 : 2), 0) <= 16 && !/[<>\n\u202e]/.test(name), `a name is made harmless: ${name}`);
    for (const c of 'cdef') w.say({ do: 'hello', v: 1, key: c.repeat(32), name: '分身', face: 1 });
    await pause(700);
    say(w.got.at(-1).scene?.seats.filter((s) => s.kind === 'person').length === 3, 'one line, one seat');
    w.say({ do: 'sit', seat: 0 });
    await pause(300);
    say(w.got.at(-1).scene?.seats[0].name === '阿庄', 'nobody takes the seat of a person');

    await begin(r);
    const now = () => w.got.findLast((t) => t.at === 'scene').scene;
    const no = async (o, why) => {
      const n = w.got.length;
      w.say(o);
      await pause(250);
      return w.got.slice(n).some((t) => t.at === 'no' && t.why === why);
    };
    // only the host and the other guest play, until it is the stranger's turn
    await until(() => now().look, 'the match');
    await play([r.host, b], () => now().look.current === now().me && now().look.phase === 1);
    await until(() => now().look.current === now().me, 'the turn of the stranger');
    const { look, turn } = now();
    const held = look.hand;
    const foreign = Array.from({ length: 54 }, (_, c) => c).filter((c) => !held.includes(c));
    const c0 = held[0];
    say(await no({ do: 'play', move: { kind: 1, key: c0 >> 2, cards: [c0] }, turn: turn - 1 }, 'turn'), 'for an older turn: refused');
    say(await no({ do: 'play', move: { kind: 1, key: foreign[0] >> 2, cards: [foreign[0]] }, turn }, 'move'), 'cards not held: refused');
    // one deal in three hundred gives them all four: then it is a play like any other, and the turn would be over
    if (held.filter((c) => c >= 52).length < 4) say(await no({ do: 'play', move: { kind: 10, key: 0, cards: [52, 52, 53, 53] }, turn }, 'move'), 'four jokers out of the sleeve: refused');
    say(await no({ do: 'play', move: { kind: 8, key: 3, cards: [c0, c0, c0, c0] }, turn }, 'move'), 'the same card four times: refused');
    say(await no({ do: 'play', move: { kind: 11, key: 0, cards: [c0] }, turn }, 'move'), 'giving back when nobody asked: refused');
    for (const j of junk.slice(0, 7).concat('{"do":"play","turn":1e99,"move":{}}', `{"do":"play","turn":${turn},"move":{"kind":1,"key":0,"cards":[${'0,'.repeat(40)}0]}}`, '{"do":"say","what":-1}', '{"do":"say","what":63}', '{"do":"sit","seat":2}')) w.say(j);
    await pause(400);
    say(same(now().look.hand, held) && now().turn === turn, 'after all that the match is where it was');

    // a line that breaks for long: a robot takes over, and the seat and the hand are kept
    w.say({ do: 'auto', on: true });
    await play([r.host, b], () => now().look.current !== now().me);
    if (now().look.phase === 1) say(await no({ do: 'play', move: { kind: 1, key: now().look.hand[0] >> 2, cards: [now().look.hand[0]] }, turn: now().turn }, 'turn'), 'out of turn: refused');
    const seat = scene(b).me;
    const hand = async () => looks((await r.out()).findLast((o) => o.saved).saved)[seat].hand;
    const moves = async () => looks((await r.out()).findLast((o) => o.saved).saved)[0].log.filter((l) => l.p === seat).length;
    await b.page.goto('about:blank');
    await sees(r.host, '掉线了');
    say(true, 'the host sees that somebody is gone');
    const before = await moves();
    await play([r.host], async () => (await moves()) > before);
    say((await moves()) > before || (await over(r.host)), 'a robot plays for whoever is gone');
    if (!(await over(r.host))) {
      await b.page.goto(r.at);
      await r.enter(b);
      await until(() => scene(b)?.look, 'the match again');
      await pause(300);
      say(scene(b).me === seat && same(scene(b).look.hand, await hand()), 'back again: the same seat and the same hand');
      // and a page that is loaded anew
      await b.page.reload();
      await r.enter(b);
      await until(() => b.lines.at(-1).length && scene(b).look, 'the match after loading anew');
      await pause(300);
      say(scene(b).me === seat && same(scene(b).look.hand, await hand()), 'loaded anew: the same seat and the same hand');
      // the line alone breaks
      const lines = b.lines.length;
      const id = (await r.out()).findLast((o) => o.guest !== undefined && JSON.parse(o.text).scene?.me === seat).guest;
      await r.host.page.evaluate((id) => guandanLan.drop(id), id);
      await until(() => b.lines.length > lines && b.lines.at(-1).length, 'a new line');
      await until(() => b.page.evaluate(() => !document.querySelector('.line')), 'the notice goes away');
      say(scene(b).me === seat, 'a broken line mends by itself');
      await play([r.host, b]);
    }
    say(await over(r.host) && await over(b), 'the round comes to its end');
    w.say({ do: 'bye' });
    await until(() => scene(b).seats.filter((s) => s.kind === 'person').length === 2, 'the stranger leaves');
    say(true, 'whoever leaves makes room for a robot');
    w.close();
    return r;
  },

  async four() {
    const r = await room();
    for (const name of ['小丁', '老魏', '燕子']) await r.join(name);
    const [host, b, c, d] = r.people;
    say(Object.values(await seats(host)).sort().join() === '0,1,2,3', 'four people at four sides');
    const e = await person('迟来的', r.at);
    await press(e, '进房间', '.guest button');
    await sees(e, '座位已满');
    say(true, 'the fifth is told that it is full');
    await e.context.close();
    await begin(r);
    // everybody hears everybody
    for (const [p, face, phrase] of [[host, '👍', '快点快点'], [b, '🎉', '快点呀'], [c, '🥚', '你在绣花'], [d, '😴', '别催']]) for (const what of [face, phrase]) {
      await p.page.locator('.talk-button').click();
      await press(p, what, '.talk button');
      await Promise.all(r.people.map((q) => sees(q, what)));
      await pause(950);
    }
    say(true, 'faces and phrases of all are seen by all');
    await play(r.people);
    const heads = await Promise.all(r.people.map((p) => p.page.evaluate(() => document.querySelector('.result h2').textContent)));
    say(new Set(heads).size === 2, `the round is over for all: ${heads.join(', ')}`);
    for (const p of [host, b, c]) {
      await press(p, '下一副', '.result button');
      await sees(p, '等 ');
    }
    await pause(2500);
    say((await roundOf(r)).round === 1 && (await over(host)), 'three are ready, and the fourth is waited for');
    say(await host.page.evaluate(() => /等 燕子/.test(document.querySelector('main').innerText)), 'and named');
    await press(d, '下一副', '.result button');
    await Promise.all(r.people.map((p) => until(async () => !(await over(p)), 'the next round')));
    say((await roundOf(r)).round === 2, 'now it goes on');
    await play(r.people);
    return r;
  },

  /** Six people, each with a browser of their own, until somebody's line breaks. */
  async six() {
    const r = await room();
    await press(r.host, '六人');
    for (const name of ['小丁', '老魏', '燕子', '阿梅']) await r.join(name);
    say(await r.host.page.evaluate(() => [...document.querySelectorAll('.begin')].some((b) => !b.disabled)) && (await r.host.page.locator('.skill').count()) === 1, 'five could begin, with one robot');
    await r.join('大刘');
    await begin(r);
    const [, b, c] = r.people;
    await until(() => r.people.slice(1).every((p) => scene(p)?.look), 'cards for all');
    say(r.people.slice(1).every((p) => scene(p).look.hand.length === 27), '27 cards for each of six');
    let n = 0;
    await play(r.people, () => ++n > 300);
    const seat = scene(b).me;
    const id = (await r.out()).findLast((o) => o.guest !== undefined && JSON.parse(o.text).scene?.me === seat).guest;
    const lines = b.lines.length;
    await r.host.page.evaluate((id) => guandanLan.drop(id), id);
    await until(() => b.lines.length > lines && scene(b)?.look, 'a new line');
    say(scene(b).me === seat, 'a broken line mends by itself');
    await play(r.people);
    say(scene(c).look.result.order.length === 6, 'the round is over for all six');
    for (const p of r.people) await press(p, '下一副', '.result button');
    await until(() => scene(c).look.round === 2, 'the second round');
    return r;
  },

  /** The page that deals ends and comes back, as an app that is quit: the room opens with the match, unless the host had closed it. */
  async resume() {
    const r = await room();
    const b = await r.join('小丁');
    await begin(r);
    let n = 0;
    await play(r.people, () => ++n > 20);
    await until(() => scene(b)?.look, 'the match');
    const seat = scene(b).me;
    // the record of what was sent goes with the page
    const home = async () => {
      await secrets(r);
      await r.host.page.reload();
      b.lines.splice(0);
      await r.host.page.waitForSelector('.home, .front', { timeout: LONG });
    };
    await home();
    await sees(b, '连接已断开');
    await press(r.host, '继续牌局');
    await until(() => b.lines.length && scene(b)?.look, 'the guest is back');
    await until(() => b.page.evaluate(() => !document.querySelector('.line')), 'the notice goes away');
    say(scene(b).me === seat, 'the match goes on, and the guest is back at their seat without doing anything');
    // at the seats the host closes the room: the match that is kept does not open it again
    const kept = () => r.host.page.evaluate(() => JSON.parse(localStorage.getItem('guandan.table')));
    say((await kept()).lan === true, 'the match knows that its room was open');
    await press(r.host, '菜单');
    await press(r.host, '牌局', '.sides-of button');
    await press(r.host, '结束牌局', '.sheet button');
    await pause(400);
    await press(r.host, '结束牌局', '.sheet button');
    await press(r.host, '关闭房间');
    await sees(b, '房间已关闭');
    await home();
    await press(r.host, '继续牌局');
    await r.host.page.waitForSelector('.hand .card');
    await pause(1500);
    say((await kept()).lan === false && !b.lines.length, 'a room that the host has closed stays closed');
    await b.context.close();
    r.people.pop();
    return r;
  },

  async clock() {
    const r = await room({ clock: 15 });
    const b = await r.join('小丁');
    const c = await r.join('老魏');
    await begin(r);
    // one of them has fallen asleep
    const seat = scene(c).me;
    await play([r.host, b], () => scene(c).seats[seat].auto);
    say(scene(c).seats[seat].auto, 'who lets the time run out twice is played for');
    await play([r.host, b]);
    await press(r.host, '下一副', '.result button');
    const t = Date.now();
    await until(async () => (await roundOf(r)).round === 2, 'the next round without the last one', 40_000);
    say(Date.now() - t > 20_000, `who is not ready is waited for, but not for ever: ${Math.round((Date.now() - t) / 1000)} s`);
    return r;
  },

  /** Real tables on both ends. */
  solid: () => T.two({ short: true, room: { flat: false }, guest: { flat: false } }),

  async webkit() {
    other = await browser('webkit');
    return T.two({ short: true, guest: { where: other } });
  },
};

for (const [name, run] of Object.entries(T)) {
  if (only.length && !only.includes(name)) continue;
  console.log(name);
  const began = Date.now();
  const r = await run();
  await secrets(r);
  if (process.env.SHOTS) for (const p of r.people) await p.page.screenshot({ path: join(process.env.SHOTS, `${name}-${r.people.indexOf(p)}.png`) });
  await r.close();
  console.log(`  ${Math.round((Date.now() - began) / 1000)} s`);
}
await fast.close();
await other?.close();
done('rooms');
