// The host lends the room to a friend, whose device then deals: src/table/handover.ts says what the two tell each other.
// The link stays and is still the host's: the friend has its key until they close the room or leave it, and can give it
// back before. The other friends see a line that breaks and is there again. What is seen of it: handover.tsx.

import { effect, signal } from '@preact/signals';
import { every, once, stop } from '../beat';
import type { Seat } from '../engine/engine';
import { markIn, type Kept, nameAt, fromText, sealOf } from '../net/seal';
import { t } from '../lang';
import { BACK, type Given, type Loan, OPENS, rekeyed, SPENT } from '../table/handover';
import { GUEST, type Ask, type Tell } from '../table/protocol';
import { cleanName, type Gone, type Saved, Table } from '../table/table';
import { say } from './comings';
import { adopt, backToRoom, borrowed, canDealHere, decline, engine, get, giveAway, hooks, leave, leaveOff, lent, type Lent, myKey, openRoom, ownRoom, put, rescue, robots, prefs, roomKey, type Session, session, sheet } from './state';

type Told = Extract<Tell, { at: 'handover' }>;
type Step = Extract<Ask, { do: 'handover' }>['step'];

// ---- whoever gives it ----

/** ms in which a friend has to answer, and in which their page has to read what it was sent. */
const ANSWERS = 40_000, READS = 15_000;
interface Giving { /** by what the friend's page will know that the room is taken back */ word: string; key: string; seat: Seat; name: string; table: Table; step: 'asks' | 'sends' | Failed }
type Failed = 'no' | 'busy' | 'late' | 'gone';
export const giving = signal<Giving | null>(null);
let patience: number | undefined;

/** Only a room on the web has a key that can go to another device. */
export const canGive = () => {
  const s = session.value;
  return !!s?.table && !s.practice && !!s.door?.web.value && !window.guandanLan;
};
export function give(table: Table, { key, seat }: { key: string; seat: Seat }, name: string) {
  const word = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');
  giving.value = { word, key, seat, name, table, step: 'asks' };
  table.hold(true);
  table.onhandover = answered;
  if (!table.hand(key, { at: 'handover', step: 'offer' })) return fail('gone');
  wait(ANSWERS);
}
const wait = (ms: number) => {
  stop(patience);
  patience = once(() => fail('late'), ms);
};
/** It comes to nothing, and the match goes on here. */
export function fail(step: Failed | null) {
  const g = giving.peek();
  stop(patience);
  if (!g) return;
  if (g.step === 'asks' || g.step === 'sends') {
    if (step !== 'no' && step !== 'busy') g.table.hand(g.key, { at: 'handover', step: 'off' });
    g.table.hold(false);
  }
  giving.value = step && { ...g, step };
}
/** The words of the loans before. A page that has slept since then wakes up while another friend deals, and has to hear that its own is over. */
const spentAt = (mark: string) => {
  const l = lent();
  return l?.mark === mark ? [...(l.spent ?? []), l.word].slice(-SPENT) : [];
};
async function answered(key: string, step: Step) {
  const g = giving.peek();
  if (!g || key !== g.key) return;
  if (g.step === 'asks') {
    if (step === 'no' || step === 'busy') return fail(step);
    if (step !== 'yes') return;
    giving.value = { ...g, step: 'sends' };
    wait(READS);
    const room = roomKey(), mark = room && (await markIn(room));
    const saved = g.table.given();
    if (!mark || !saved) return fail('late');
    // the key of this device stays here: at the new table it is known by what it is called in this room, as every guest
    const own = await nameAt(myKey, fromText(mark)!);
    const mine = cleanName(prefs.peek().name) || GUEST;
    // it is lent once: a friend gives it back, and to nobody else
    const loan = borrowed.peek() ? null : { owner: own, name: mine, seal: await sealOf(g.word), spent: spentAt(mark) };
    if (giving.peek()?.step !== 'sends') return;
    const given: Given = { loan, saved: rekeyed(saved, (k) => (k === myKey ? own : k), null), room, out: g.table.removed().slice(0, 100) };
    if (!g.table.hand(key, { at: 'handover', step: 'state', given })) fail('gone');
  } else if (g.step === 'sends' && step === 'ready') {
    const s = session.peek();
    const room = roomKey(), mark = room && (await markIn(room));
    if (giving.peek()?.step !== 'sends') return;
    if (!mark || s?.table !== g.table) return fail('late');
    stop(patience);
    giving.value = null;
    const handed: Handed = { mark, name: g.name, at: Date.now(), saved: g.table.saved(), room, out: g.table.removed(), loan: borrowed.peek() };
    put('handed', handed);
    if (!borrowed.peek()) put('lent', { mark, name: g.name, word: g.word, spent: spentAt(mark) } satisfies Lent);
    g.table.hand(key, { at: 'handover', step: 'go' });
    giveAway(mark);
  }
}

// ---- and waits until it is taken ----

/** All that is needed to take it back. */
interface Handed { mark: string; name: string; at: number; saved: Saved; room: Kept; out: Gone[]; loan: Loan | null }
/** ms after which nobody takes anything back: by then it is the room of somebody else. */
const KEPT = 600_000;
/** Nobody has answered, and it is not taken back: the match stays here with those that were put away. */
const putAway = (h: Handed) => (put('handed', null), h.loan || rescue(h.saved, h.room));
const forget = () => {
  const h = get<Handed>('handed');
  if (h && h.at < Date.now() - KEPT) putAway(h);
};
forget();
// a page may stay open for days, and the key in it may be that of a friend
setInterval(forget, 60_000);
/** The friend to whose device the room is on its way. */
export const passing = signal<string | null>(null);
hooks.entered = (s: Session, mark: string) => {
  s.link.onhandover = (x) => offered(s, x);
  let handed = get<Handed>('handed');
  if (handed && (handed.mark !== mark || !(Date.now() - handed.at < KEPT))) putAway(handed), (handed = null);
  const l = lent(), own = l?.mark === mark && !l.back ? l : null;
  if (own) {
    // the friend has closed it: then nobody has to be asked before it is opened again
    const end = effect(() => {
      const state = s.link.state.value;
      if (state === 'closed' || state === 'later') put('lent', { ...own, back: true });
      if (session.value !== s) queueMicrotask(() => end());
    });
  }
  if (!handed && !own) return;
  passing.value = handed?.name ?? null;
  let began = Date.now(), seen = began;
  const beat = every(() => {
    const now = Date.now();
    const state = s.link.state.peek(), trouble = s.link.trouble?.peek();
    const over = session.peek() !== s;
    if (over || (state !== 'joining' && state !== 'lost')) {
      stop(beat);
      passing.value = null;
      // whoever gives a friend's room back and goes away keeps nothing of it
      if (over && handed) putAway(handed);
      // somebody has answered under this key, and it was not this device
      if (!over && handed) put('handed', null), state === 'open' && say(t('房间现在由{name}管理。', { name: handed.name }));
      return;
    }
    // this device has slept, or has no line itself: nobody can be heard, and that says nothing
    if (now - seen > 3000 || trouble === 'net' || trouble === 'barred') began = now;
    seen = now;
    if (now - began < BACK || trouble !== 'nobody') return;
    stop(beat);
    passing.value = null;
    put('handed', null);
    if (handed) return void adopt(handed.saved, handed.room, handed.out, handed.loan).then(() => say(t('{name}没有接管成功，房间仍由你管理。', { name: handed!.name })));
    // the friend has gone, and whoever lent the room opens their own link
    put('lent', { ...own!, back: true });
    leave();
    // with the match that came back from there, if there is one
    void ownRoom(mark).then((mine) => (mine?.match ? backToRoom(mine) : (decline(), openRoom()))).then(() => say(t('{name}已离开，房间由你管理。', { name: own!.name })));
  }, 250);
};
hooks.back = (b) => {
  const s = session.peek();
  if (!s?.door || borrowed.peek()?.room.d !== b.room.d) return;
  void markIn(b.room).then((mark) => mark && session.peek() === s && (giveAway(mark, true), say(t('{name}已重新打开房间，现在由对方管理。', { name: b.name === GUEST ? t(GUEST) : b.name }))));
};

// ---- whoever gets it ----

interface Offer { s: Session; step: 'asked' | 'loads' | 'waits'; given?: { table: Saved; room: Kept; out: Gone[]; loan: Loan | null; mark: string; /** what this device is called in the room */ own: string; at: number } }
export const offer = signal<Offer | null>(null);
const answer = (s: Session, step: Step) => s.link.ask({ do: 'handover', step });
export function drop() {
  if (!offer.peek()) return;
  offer.value = null;
  if (!session.peek()?.table) leaveOff();
}
function missed() {
  say(t('没有接管成功。房间仍由原来的房主管理。'));
  drop();
}
async function offered(s: Session, x: Told) {
  if (session.peek() !== s) return;
  const o = offer.peek();
  if (x.step === 'offer') {
    sheet.value = null;
    offer.value = { s, step: 'asked' };
  } else if (x.step === 'off') {
    if (o) say(t('房主已取消移交。'));
    drop();
  } else if (x.step === 'state') {
    if (o?.step !== 'waits' || o.given) return;
    const read = await readGiven(s, x.given);
    if (offer.peek() !== o) return;
    // without an answer the host goes on alone after a while
    if (!read) return answer(s, 'no'), drop();
    offer.value = { ...o, given: read };
    answer(s, 'ready');
  } else if (o?.given) {
    // the word may have lain here while this device slept: the host has the room again by then
    if (Date.now() - o.given.at > OPENS) return missed();
    offer.value = null;
    void takeOver(s, o.given);
  }
}
async function readGiven(s: Session, { saved, room, out, loan }: Given): Promise<Offer['given'] | null> {
  const mark = s.way!.mark;
  // the room that one sits in, and no other
  if ((await markIn(room)) !== mark) return null;
  // without a loan it is one's own that comes back
  if (!loan !== (get<Kept>('room')?.d === room.d)) return null;
  const own = await nameAt(myKey, fromText(mark)!);
  if (!saved.chairs.some((c) => c.person?.key === own)) return null;
  const table = rekeyed(saved, (k) => (k === own ? myKey : k), myKey);
  const trial = Table.restore(table, engine, robots);
  const fine = !!trial && trial.between;
  trial?.close();
  return fine ? { table, room, out, loan, mark, own, at: Date.now() } : null;
}
export async function accept() {
  const o = offer.peek();
  if (!o) return;
  const { s } = o;
  const now = (offer.value = { s, step: 'loads' });
  const may = await canDealHere();
  if (offer.peek() !== now) return may && leaveOff();
  if (!may) return answer(s, 'busy'), (offer.value = null), say(t('另一个页面正在进行牌局，无法接管房间。'));
  // the robots think where the cards are dealt. Without them a simpler player steps in
  await Promise.race([robots.call(), new Promise((ok) => setTimeout(ok, 20_000))]);
  if (offer.peek() !== now) return;
  offer.value = { s, step: 'waits' };
  answer(s, 'yes');
  // the host may have gone in the middle of it
  once(() => offer.peek()?.s === s && offer.peek()!.step === 'waits' && missed(), 30_000);
}
export function refuse() {
  answer(offer.peek()!.s, 'no');
  drop();
}
async function takeOver(s: Session, { table, room, out, loan, mark, own, at }: NonNullable<Offer['given']>) {
  s.link.close();
  await adopt(table, room, out, loan, own);
  const mine = session.peek();
  const web = mine?.door?.web.peek();
  if (!mine?.table) return;
  const beat = every(() => {
    if (session.peek() !== mine) return stop(beat);
    const late = Date.now() - at > OPENS;
    if (!late && !web?.up.peek()) return;
    stop(beat);
    if (!late) return say(t('现在由你管理房间。请保持本页面打开。'));
    // the host may have taken it back by now. Two must not deal
    const l = lent();
    if (!loan && l) put('lent', { ...l, back: false });
    giveAway(mark);
    say(t('没有接管成功。正在重新加入房间。'));
  }, 100);
}

