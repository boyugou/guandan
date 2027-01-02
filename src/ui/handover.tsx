// The host gives the room to a friend, whose device then deals: src/table/handover.ts says what the two tell each other.
// The link stays. The other friends see a line that breaks and is there again.

import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { Seat } from '../engine/engine';
import { markIn, type Kept, nameAt, fromText } from '../net/seal';
import { t } from '../lang';
import { BACK, type Given, OPENS, rekeyed } from '../table/handover';
import type { Ask, Scene, Tell } from '../table/protocol';
import { type Gone, type Saved, Table } from '../table/table';
import { play } from '../audio';
import { say } from './comings';
import { withFriends } from './kept';
import { Avatar, Button, Group, Sheet, tagOf } from './kit';
import { adopt, canDealHere, engine, get, giveAway, hooks, leaveOff, lookInto, matches, myKey, put, robots, type Session, session, sheet } from './state';
import './replace.css';

type Told = Extract<Tell, { at: 'handover' }>;
type Step = Extract<Ask, { do: 'handover' }>['step'];

// ---- whoever gives it ----

/** ms in which a friend has to answer, and in which their page has to read what it was sent. */
const ANSWERS = 40_000, READS = 15_000;
interface Giving { key: string; seat: Seat; name: string; table: Table; step: 'asks' | 'sends' | Failed }
type Failed = 'no' | 'busy' | 'late' | 'gone';
export const giving = signal<Giving | null>(null);
let patience: ReturnType<typeof setTimeout> | undefined;

/** Only a room on the web has a key that can go to another device. */
export const canGive = () => {
  const s = session.value;
  return !!s?.table && !s.practice && !!s.door?.web.value && !window.guandanLan;
};
function give(table: Table, { key, seat }: { key: string; seat: Seat }, name: string) {
  giving.value = { key, seat, name, table, step: 'asks' };
  table.hold(true);
  table.onhandover = answered;
  if (!table.hand(key, { at: 'handover', step: 'offer' })) return fail('gone');
  wait(ANSWERS);
}
const wait = (ms: number) => {
  clearTimeout(patience);
  patience = setTimeout(() => fail('late'), ms);
};
/** It comes to nothing, and the match goes on here. */
function fail(step: Failed | null) {
  const g = giving.peek();
  clearTimeout(patience);
  if (!g) return;
  if (g.step === 'asks' || g.step === 'sends') {
    if (step !== 'no' && step !== 'busy') g.table.hand(g.key, { at: 'handover', step: 'off' });
    g.table.hold(false);
  }
  giving.value = step && { ...g, step };
}
async function answered(key: string, step: Step) {
  const g = giving.peek();
  if (!g || key !== g.key) return;
  if (g.step === 'asks') {
    if (step === 'no' || step === 'busy') return fail(step);
    if (step !== 'yes') return;
    giving.value = { ...g, step: 'sends' };
    wait(READS);
    const room = get<Kept>('room'), mark = room && (await markIn(room));
    const saved = g.table.given();
    if (!mark || !saved) return fail('late');
    // the key of this device stays here: at the new table it is known by what it is called in this room, as every guest
    const own = await nameAt(myKey, fromText(mark)!);
    if (giving.peek()?.step !== 'sends') return;
    const given: Given = { saved: rekeyed(saved, (k) => (k === myKey ? own : k), null), room, out: g.table.removed().slice(0, 100) };
    if (!g.table.hand(key, { at: 'handover', step: 'state', given })) fail('gone');
  } else if (g.step === 'sends' && step === 'ready') {
    const s = session.peek();
    const room = get<Kept>('room'), mark = room && (await markIn(room));
    if (giving.peek()?.step !== 'sends') return;
    if (!mark || s?.table !== g.table) return fail('late');
    clearTimeout(patience);
    giving.value = null;
    const handed: Handed = { mark, name: g.name, at: Date.now(), saved: g.table.saved(), room, out: g.table.removed() };
    put('handed', handed);
    g.table.hand(key, { at: 'handover', step: 'go' });
    giveAway(mark);
  }
}

// ---- and waits until it is taken ----

/** All that is needed to take it back. */
interface Handed { mark: string; name: string; at: number; saved: Saved; room: Kept; out: Gone[] }
/** ms after which nobody takes anything back: by then it is the room of somebody else. */
const KEPT = 600_000;
/** The friend to whose device the room is on its way. */
if ((get<Handed>('handed')?.at ?? Infinity) < Date.now() - KEPT) put('handed', null);
export const passing = signal<string | null>(null);
hooks.entered = (s: Session, mark: string) => {
  s.link.onhandover = (x) => offered(s, x);
  const handed = get<Handed>('handed');
  if (handed?.mark !== mark || !(Date.now() - handed.at < KEPT)) return put('handed', null);
  passing.value = handed.name;
  let began = Date.now(), seen = began;
  const beat = setInterval(() => {
    const now = Date.now();
    const state = s.link.state.peek(), trouble = s.link.trouble?.peek();
    const over = session.peek() !== s;
    if (over || (state !== 'joining' && state !== 'lost')) {
      clearInterval(beat);
      passing.value = null;
      // somebody has answered under this key, and it was not this device
      if (!over) put('handed', null), state === 'open' && say(t('房间现在由{name}管理。', { name: handed.name }));
      return;
    }
    // this device has slept, or has no line itself: nobody can be heard, and that says nothing
    if (now - seen > 3000 || trouble === 'net' || trouble === 'barred') began = now;
    seen = now;
    if (now - began < BACK || trouble !== 'nobody') return;
    clearInterval(beat);
    passing.value = null;
    put('handed', null);
    void adopt(handed.saved, handed.room, handed.out).then(() => say(t('{name}没有接管成功，房间仍由你管理。', { name: handed.name })));
  }, 250);
};

// ---- whoever gets it ----

interface Offer { s: Session; step: 'asked' | 'loads' | 'waits'; given?: { table: Saved; room: Kept; out: Gone[]; mark: string; /** what this device is called in the room */ own: string; at: number } }
export const offer = signal<Offer | null>(null);
const answer = (s: Session, step: Step) => s.link.ask({ do: 'handover', step });
function drop() {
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
async function readGiven(s: Session, { saved, room, out }: Given): Promise<Offer['given'] | null> {
  const mark = s.way!.mark;
  // the room that one sits in, and no other
  if ((await markIn(room)) !== mark) return null;
  const own = await nameAt(myKey, fromText(mark)!);
  if (!saved.chairs.some((c) => c.person?.key === own)) return null;
  const table = rekeyed(saved, (k) => (k === own ? myKey : k), myKey);
  const trial = Table.restore(table, engine, robots);
  const fine = !!trial && trial.between;
  trial?.close();
  return fine ? { table, room, out, mark, own, at: Date.now() } : null;
}
async function accept() {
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
  setTimeout(() => offer.peek()?.s === s && offer.peek()!.step === 'waits' && missed(), 30_000);
}
function refuse() {
  answer(offer.peek()!.s, 'no');
  drop();
}
async function takeOver(s: Session, { table, room, out, mark, own, at }: NonNullable<Offer['given']>) {
  s.link.close();
  await adopt(table, room, out, own);
  const mine = session.peek();
  const web = mine?.door?.web.peek();
  if (!mine?.table) return;
  const beat = setInterval(() => {
    if (session.peek() !== mine) return clearInterval(beat);
    const late = Date.now() - at > OPENS;
    if (!late && !web?.up.peek()) return;
    clearInterval(beat);
    if (!late) return say(t('现在由你管理房间。请保持本页面打开。'));
    // the host may have taken it back by now. Two must not deal
    giveAway(mark);
    say(t('没有接管成功。正在重新加入房间。'));
  }, 100);
}

// ---- what is seen ----

/** For the host: whom to give it to, and how far it is. */
export function Give({ scene, onClose }: { scene: Scene; onClose: () => void }) {
  const table = session.value!.table!;
  const g = giving.value;
  // closed by whatever way: the friend is not left with a question
  useEffect(() => () => fail(null), []);
  if (g) {
    const { name, step } = g;
    const failed = { no: t('{name}没有同意接管。', { name }), busy: t('{name}的另一个页面正在进行牌局，暂时不能接管。', { name }), late: t('{name}没有及时回应。', { name }), gone: t('{name}不在线。', { name }) };
    return step === 'asks' || step === 'sends' ? (
      <Sheet title={step === 'asks' ? t('等待{name}同意', { name }) : t('正在移交房间')} onClose={onClose} class="replace">
        <p role="status">{step === 'asks' ? t('{name}同意后，房间就移交给对方。在此之前不会开始下一副。', { name }) : t('请稍等。')}</p>
        <i class="wait" />
        <Button onClick={onClose}>{t('取消')}</Button>
      </Sheet>
    ) : (
      <Sheet title={t('房间没有移交')} onClose={onClose} class="replace">
        <p role="status">{failed[step]}{t('房间仍由你管理。')}</p>
        <Button kind="main" onClick={onClose}>{t('知道了')}</Button>
        <Button onClick={() => (giving.value = null)}>{t('选择其他好友')}</Button>
      </Sheet>
    );
  }
  const able = new Map(table.takers().map((x) => [x.seat as number, x]));
  const all = scene.seats.flatMap((s, i) => (s.kind === 'person' && !s.host ? [{ s, i }] : []));
  return (
    <Sheet title={t('移交房间')} onClose={onClose} class="replace">
      <p>{t('选择一位好友。对方同意后，由对方管理这个房间：开始牌局、更改规则、移出好友。链接不变，你留在自己的座位上。')}</p>
      {!table.between ? <p class="hint" role="status">{t('打完这一副才能移交。')}</p> : all.length ? <Group>
        {all.map(({ s, i }) => (
          <button type="button" class="go whom" key={i} disabled={!able.has(i)} onClick={() => (play('tap'), give(table, able.get(i)!, s.name))}>
            <Avatar who={s} /><span class="label">{s.name}</span><small>{able.has(i) ? t('移交') : s.here ? t('对方的版本不支持') : tagOf(s)}</small>
          </button>
        ))}
      </Group> : <p class="hint">{t('没有其他玩家入座')}</p>}
      <p class="fine">{t('移交后，牌局在对方的设备上运行，对方也会收到已移出的人的名单。你下次开房间会使用另一个链接。')}</p>
    </Sheet>
  );
}

/** For the friend. */
export function Offered() {
  const o = offer.value!;
  const gone = session.value !== o.s;
  useEffect(() => void (gone && drop()), [gone]);
  if (gone) return null;
  const host = o.s.link.scene.value?.seats.find((x) => x.kind === 'person' && x.host)?.name ?? t('房主');
  if (o.step !== 'asked') return (
    <Sheet title={t('正在接管房间')} onClose={refuse} class="replace">
      <p role="status">{o.step === 'loads' ? t('正在加载机器人，请稍等。') : t('请稍等。')}</p>
      <i class="wait" />
      <Button onClick={refuse}>{t('取消')}</Button>
    </Sheet>
  );
  // one match with friends is kept
  const lost = matches().some((m) => withFriends(m) && (lookInto(m)?.log.length ?? 0) > 0);
  return (
    <Sheet title={t('{name}请你接管房间', { name: host })} onClose={refuse} class="replace">
      <p>{t('接管后，由你管理这个房间，牌局在你的设备上运行。你需要保持本页面打开，不要锁屏或切换到其他应用。')}</p>
      {lost && <p>{t('你保存的好友牌局会被这场牌局替换。')}</p>}
      <Button kind="main" onClick={() => void accept()}>{t('接管房间')}</Button>
      <Button onClick={refuse}>{t('不接管')}</Button>
    </Sheet>
  );
}
