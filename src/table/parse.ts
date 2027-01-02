// What comes over the line may be anything. Only what is exactly right gets through.

import { Kind, MOST, type Seat } from '../engine/engine';
import { cleanLook } from '../looks';
import { parseGiven } from './handover';
import { GUEST, type Ask, type Tell } from './protocol';
import { cleanWords, objectionable } from './say';
import type { Round, Story } from './story';

/** Seats at the largest table. Whether a seat is at this one is for the table to say. */
export const SEATS = 6;
export const whole = (x: unknown, below: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < below;

export function parseAsk(text: string): Ask | null {
  if (text.length > 2000) return null;
  let a: Record<string, unknown>;
  try {
    a = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof a !== 'object' || a === null) return null;
  switch (a.do) {
    case 'hello':
      // a face or a look that is new to this table must not keep anybody out
      return whole(a.v, 1000) && typeof a.key === 'string' && /^[\w-]{16,64}$/.test(a.key) && typeof a.name === 'string' && whole(a.face, 1000)
        ? { do: 'hello', v: a.v as 1, key: a.key, name: a.name.slice(0, 64), face: a.face % 8, ...(cleanLook(a.look) && { look: cleanLook(a.look) }), ...(whole(a.seats, 100) && { seats: a.seats }), ...(whole(a.phrases, 1000) && { phrases: a.phrases }), ...(a.takes === true && { takes: true }) }
        : null;
    case 'sit':
      return whole(a.seat, SEATS) ? { do: 'sit', seat: a.seat as Seat } : null;
    case 'play': {
      const m = a.move as Record<string, unknown> | null;
      if (typeof m !== 'object' || m === null || !whole(a.turn, 2 ** 31)) return null;
      const { kind, key, cards } = m;
      if (!whole(kind, Kind.Tribute + 1) || !whole(key, MOST.key + 1) || !Array.isArray(cards) || cards.length > MOST.play || !cards.every((c) => whole(c, 54))) return null;
      return { do: 'play', turn: a.turn, move: { kind, key, cards: [...cards] } };
    }
    case 'undo':
      return { do: 'undo' };
    case 'agree':
      return typeof a.yes === 'boolean' ? { do: 'agree', yes: a.yes } : null;
    case 'auto':
      return typeof a.on === 'boolean' ? { do: 'auto', on: a.on } : null;
    case 'say':
      return whole(a.what, 64) ? { do: 'say', what: a.what } : null;
    case 'write':
      return typeof a.text === 'string' && a.text.length <= 500 ? { do: 'write', text: a.text } : null;
    case 'place':
      return a.with === null || whole(a.with, SEATS) ? { do: 'place', with: a.with as Seat | null, ...(list(a.among, SEATS, seat) && { among: [...new Set(a.among as Seat[])] }) } : null;
    case 'sound':
      return whole(a.from, SEATS) ? { do: 'sound', from: a.from as Seat } : null;
    case 'away':
      return typeof a.on === 'boolean' ? { do: 'away', on: a.on } : null;
    case 'handover':
      return a.step === 'yes' || a.step === 'no' || a.step === 'busy' || a.step === 'ready' ? { do: 'handover', step: a.step } : null;
    case 'hint':
    case 'nudge':
    case 'loud':
    case 'ready':
    case 'bye':
      return { do: a.do };
    default:
      return null;
  }
}

/** What two browsers tell each other to find a direct connection, the n-th try for it. */
export type Signal = { no: number; sdp: { type: 'offer' | 'answer'; sdp: string } } | { no: number; ice: { candidate: string; sdpMid: string | null; sdpMLineIndex: number | null } };

export const some = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

export function parseSignal(s: unknown): Signal | null {
  if (!some(s) || !whole(s.no, 1000)) return null;
  const { no, sdp, ice } = s;
  if (some(sdp) && (sdp.type === 'offer' || sdp.type === 'answer') && typeof sdp.sdp === 'string' && sdp.sdp.length < 20_000) return { no, sdp: { type: sdp.type, sdp: sdp.sdp } };
  if (!some(ice) || typeof ice.candidate !== 'string' || ice.candidate.length > 500) return null;
  const mid = typeof ice.sdpMid === 'string' && ice.sdpMid.length < 20 ? ice.sdpMid : null;
  return { no, ice: { candidate: ice.candidate, sdpMid: mid, sdpMLineIndex: whole(ice.sdpMLineIndex, 20) ? ice.sdpMLineIndex : null } };
}

export const list = (x: unknown, most: number, ok: (y: unknown) => boolean) => Array.isArray(x) && x.length <= most && x.every(ok);
const card = (x: unknown) => whole(x, 54);
const seat = (x: unknown) => whole(x, SEATS);
/** As many as sit at the table. */
const each = (x: unknown, ok: (y: unknown) => boolean) => list(x, SEATS, ok) && ((x as unknown[]).length === 4 || (x as unknown[]).length === SEATS);
const move = (m: unknown) => some(m) && whole(m.kind, Kind.Tribute + 1) && whole(m.key, MOST.key + 1) && list(m.cards, MOST.play, card);
const maybe = (ok: (x: unknown) => boolean) => (x: unknown) => x === null || x === undefined || ok(x);

/** `n` sit at the table. */
const isLook = (n: number) => (l: unknown): boolean => {
  const seat = (x: unknown) => whole(x, n);
  return (
    some(l) && seat(l.me) && seat(l.current) && whole(l.phase, 8) && whole(l.level, 13) && whole(l.round, 1e6) && list(l.hand, 54, card) &&
    each(l.left, maybe((n) => whole(n, 55))) && list(l.levels, 2, (n) => whole(n, 13)) && (l.levels as unknown[]).length === 2 &&
    list(l.fails, 2, (n) => whole(n, 100)) && list(l.finished, SEATS, seat) && maybe((o) => list(o, 15, (n) => whole(n, 13)))(l.out) && maybe((n) => whole(n, 2000))(l.gone) && maybe((n) => whole(n, 1000))(l.goneTricks) && list(l.leads, 1000, (n) => whole(n, 2000)) &&
    list(l.log, 2000, (x) => some(x) && seat(x.p) && move(x.m)) && list(l.tribute, 12, (g) => some(g) && seat(g.from) && seat(g.to) && card(g.card)) &&
    (l.left as unknown[]).length === n && Array.isArray(l.rules) && maybe(move)(l.last) && maybe((g) => list(g, 54, card))(l.give) && maybe((r) => list(r, SEATS, (h) => list(h, 54, card)))(l.rest) && maybe((r) => some(r) && list(r.order, SEATS, seat) && Array.isArray(r.before) && Array.isArray(r.after))(l.result)
  );
};

/** How a match is called. */
export const MATCH = /^[\w-]{1,32}$/;
const two = (x: unknown) => list(x, 2, (n) => whole(n, 13)) && (x as unknown[]).length === 2;
const areRounds = (r: unknown): r is Round[] => list(r, 1000, (x) => some(x) && each(x.order, seat) && two(x.levels) && maybe((n) => whole(n, 2))(x.team) && maybe(two)(x.from));
export const isStory = (s: unknown): s is Story =>
  some(s) && areRounds(s.rounds) &&
  maybe((b) => some(b) && seat(b.seat) && move(b.move) && whole(b.round, 1e6) && whole(b.level, 13))(s.bomb);

export const areRules = (x: unknown) => some(x) && Object.values(x).every((r) => typeof r === 'boolean' || whole(r, 100));
const isLookup = (x: unknown) => some(x) && ['all', 'last', 'none'].includes(x.recall as string) && typeof x.counter === 'boolean' && maybe((h) => typeof h === 'boolean')(x.hint);

/** From a table that may be anybody's, now that a link leads there. Checks what would break the page; more than that may be in it. */
export function parseTell(text: string): Tell | null {
  if (text.length > 100_000) return null;
  let t: unknown;
  try {
    t = JSON.parse(text);
  } catch {
    return null;
  }
  if (!some(t)) return null;
  if (t.at === 'watch' && t.scene === null) return { at: 'watch', scene: null };
  switch (t.at) {
    case 'watch':
    case 'scene': {
      const s = t.scene;
      // a table of an older version does not know these yet, and is played with all the same
      if (some(s) && some(s.settings)) s.settings = { recall: 'all', counter: (s.settings.recall ?? 'all') === 'all', hint: true, chat: false, ...s.settings, ...(some(s.settings.next) && { next: { hint: true, ...s.settings.next } }), ...(some(s.settings.rules) && { rules: { people: 4, ...s.settings.rules } }) };
      if (some(s) && Array.isArray(s.seats)) s.seats.forEach((x, i) => some(x) && x.kind === 'person' && (x.id ??= `seat ${i}`));
      const fine =
        some(s) && maybe((m) => typeof m === 'string' && MATCH.test(m))(s.match) && each(s.seats, (x) => some(x) && ((x.kind === 'person' && typeof x.id === 'string' && x.id.length < 40) || (x.kind === 'robot' && whole(x.level, 8)) || x.kind === 'empty') && typeof x.name === 'string' && x.name.length < 40 && whole(x.face, 64) && maybe((n) => whole(n, SEATS))(x.place) && maybe((b) => typeof b === 'boolean')(x.loud) && maybe((b) => typeof b === 'boolean')(x.away)) &&
        some(s.settings) && areRules(s.settings.rules) && whole(s.settings.clock, 3601) && isLookup(s.settings) && maybe((n) => isLookup(n) && maybe(areRules)((n as Record<string, unknown>).rules))(s.settings.next) && maybe((n) => whole(n, 100))(s.settings.early) && maybe((x) => some(x) && two(x.levels) && whole(x.banker, 2))(s.settings.start) && typeof s.settings.chat === 'boolean' && maybe(seat)(s.me) && whole(s.turn, 2 ** 31) &&
        maybe((n) => typeof n === 'number')(s.left) && list(s.ready, SEATS, seat) && maybe((w) => some(w) && typeof w.ms === 'number' && list(w.knocks, 4, (k) => typeof k === 'number'))(s.waited) && maybe(isLook((s.seats as unknown[]).length))(s.look) && [s.me, ...(s.ready as number[])].every((x) => x === null || x === undefined || (x as number) < (s.seats as unknown[]).length) && maybe(areRounds)(s.rounds) && maybe(isStory)(s.story) && maybe((n) => typeof n === 'number')(s.undo) && maybe((p) => some(p) && seat(p.seat) && list(p.waits, SEATS, seat))(s.plea)
          && maybe((e) => some(e) && Number.isSafeInteger(e.matches) && list(e.people, 200, (p) => some(p) && typeof p.id === 'string' && typeof p.name === 'string' && Number.isSafeInteger(p.won)))(s.evening);
      if (!fine) return null;
      // a look that makes no sense is left off, and the seat is still shown
      for (const x of s.seats as { name: string; look?: unknown }[]) {
        if (x.look !== undefined && !cleanLook(x.look)) delete x.look;
        if (objectionable(x.name)) x.name = GUEST;
      }
      return t as Tell;
    }
    case 'hint':
      return list(t.moves, 500, move) && whole(t.turn, 2 ** 31) ? (t as Tell) : null;
    case 'say':
    case 'nudge':
      return seat(t.seat) ? (t as Tell) : null;
    case 'write': {
      // a table that is not ours may not have cleaned it
      const words = seat(t.seat) && typeof t.text === 'string' && t.text.length <= 500 ? cleanWords(t.text) : '';
      return words ? { at: 'write', seat: t.seat as Seat, text: words } : null;
    }
    case 'handover': {
      if (t.step === 'offer' || t.step === 'off' || t.step === 'go') return { at: 'handover', step: t.step };
      const given = t.step === 'state' ? parseGiven(t.given) : null;
      // what cannot be read is as good as an end: the other side waits for an answer, and then goes on by itself
      return given ? { at: 'handover', step: 'state', given } : { at: 'handover', step: 'off' };
    }
    case 'here':
    case 'no':
      return t as Tell;
    default:
      return null;
  }
}

/** About voices: from a guest whether their microphone is open, from the table whose voice comes on which line. */
export type VoiceNote = { on: boolean } | { who: [number, boolean][] };
export function parseVoice(text: string): VoiceNote | null {
  if (text.length > 500) return null;
  try {
    const v: unknown = JSON.parse(text);
    if (!some(v)) return null;
    if (typeof v.on === 'boolean') return { on: v.on };
    return list(v.who, SEATS - 1, (x) => Array.isArray(x) && x.length === 2 && seat(x[0]) && typeof x[1] === 'boolean') ? { who: v.who as [number, boolean][] } : null;
  } catch {
    return null;
  }
}
