// All sound of the game. Nothing in here may ever disturb the game: whatever fails stays silent.

import courtyardUrl from '../assets/courtyard.m4a?url';
import soundsUrl from '../assets/sounds.m4a?url';
import type { Move } from '../engine/engine';
import { lineOf, type Line } from './calls';
import { Desk } from './desk';
import { COURTYARD, make, RECORDED, SOUNDS, type Sound } from './sounds';
import { unwrap, type Cut, type Sprite } from './sprite';
import { Tune } from './tune';
import { Voices, type Say } from './voice';

export type { Line, Sound };

/** One for each place, made by art/air.py; the courtyard's is older. */
const airs = import.meta.glob<string>('../assets/air/*.m4a', { eager: true, query: '?url', import: 'default' });

const quietly = <A extends unknown[]>(f: (...a: A) => void) => (...a: A): void => {
  try { f(...a); } catch { /* silence */ }
};

const volume = { effects: 0.8, music: 0, voice: 0.8 };
/** What is left of the voices of robots, the music and the rest while people talk. */
let low = { voice: 1, rest: 1 };
/** Another device in the same room plays what everybody hears. What is left here is what only one person needs. */
let apart = false;
const OWN: readonly Sound[] = ['tap', 'pick', 'sort', 'tick', 'hop', 'turn'];
let ctx: AudioContext | null = null;
let desk: Desk | null = null;
/** When a resume was asked for that has not come about. */
let asked = 0;
const tune = new Tune(() => desk);
const voices = new Voices(() => desk);

const shelf = new Map<Sound, AudioBuffer[]>();
const last = new Map<Sound, AudioBuffer>();
/** What is being made, and who waits for it. */
const making = new Map<Sound, Promise<void>>();

/** The recordings, all in one. */
let reel: Sprite | null = null;
let fetching: Promise<void> | null = null;
const record = () => (fetching ??= unwrap(soundsUrl, 2, 44100).then((r) => void (reel = r)).catch(() => {
  setTimeout(() => (fetching = null), 5000);
}));

/** Short cues that have no lead-in delay and should have a first copy ready; long fanfares and extra variants are made on demand. */
const EAGER: Sound[] = ['turn', 'straight', 'out', 'say', 'heart', 'gift', 'join', 'leave'];

const nap = (ms: number) => new Promise((done) => setTimeout(done, ms));

function provide(sound: Sound): Promise<void> {
  let p = making.get(sound);
  if (!p) {
    p = make(sound).then((b) => void shelf.set(sound, [...(shelf.get(sound) ?? []), b])).catch(() => {}).finally(() => making.delete(sound));
    making.set(sound, p);
  }
  return p;
}

let stocking = false;
async function stock() {
  if (stocking) return;
  stocking = true;
  await record();
  for (const s of EAGER)
    if (!(shelf.get(s)?.length)) {
      await provide(s);
      await nap(12);
    }
}

const quiet = () => !volume.effects && !volume.voice && !volume.music;

function open() {
  ctx = new AudioContext({ latencyHint: 'interactive' });
  desk = new Desk(ctx);
  desk.effects.gain.value = volume.effects ** 2;
  desk.music.gain.value = apart ? 0 : volume.music ** 2;
  desk.voice.gain.value = volume.voice ** 2;
  air = null;
  outside();
}

let ready = false;
export const wake = quietly(() => {
  if (typeof AudioContext === 'undefined' || quiet()) return;
  if (!ready) {
    ready = true;
    // On iPhones: play along with music that is already on, and obey the mute switch.
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'ambient';
    for (const e of ['pointerup', 'keydown']) addEventListener(e, wake, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) resume(); });
  }
  if (!ctx) open();
  // After a call or a long sleep an iPhone may never let the old one run again.
  else if (ctx.state !== 'running' && asked && performance.now() - asked > 3000) {
    void ctx.close().catch(() => {});
    asked = 0;
    open();
  }
  resume();
  if (volume.effects) void stock();
  if (volume.voice && !apart && seated.length) voices.prepare(seated);
});

function resume() {
  if (!ctx || ctx.state === 'running' || quiet()) return;
  const c = ctx;
  asked ||= performance.now();
  c.resume().then(() => { if (c === ctx && c.state === 'running') asked = 0; }).catch(() => {});
}

interface How { /** -1 left … 1 right */ pan?: number; gain?: number; /** seconds */ delay?: number }

export const play = quietly((sound: Sound, o: How = {}) => {
  if (!ctx || !volume.effects || (apart && !OWN.includes(sound))) return;
  // While the page sleeps sounds would pile up and burst out together. Just woken, it is about to run.
  if (ctx.state !== 'running' && !(asked && performance.now() - asked < 500)) return;
  const at = ctx.currentTime + Math.max(0, o.delay ?? 0);
  // late is better than never for a fanfare, not for a card
  const soon = (then: Promise<void>, long: number, start: () => void) => void then.then(quietly(() => { if (ctx && ctx.currentTime - at < (long > 0.7 ? 1 : 0.25)) start(); }));
  const cuts = RECORDED[sound], recipe = SOUNDS[sound];
  if (cuts) {
    const go = () => void (reel && strike(sound, reel, cuts, at, o));
    if (reel) go();
    else soon(record(), cuts[0][1], go);
  }
  if (recipe) {
    const go = () => ring(sound, at, o);
    if (shelf.has(sound)) go();
    else soon(provide(sound), recipe.long, go);
  }
});

const struck = new Map<Sound, number>();
/** One of the recordings of it, never the same twice running, and never quite the same. */
function strike(sound: Sound, { buffer, zero }: Sprite, cuts: readonly Cut[], at: number, o: How) {
  if (!desk) return;
  let k = Math.floor(Math.random() * cuts.length);
  if (k === struck.get(sound)) k = (k + 1) % cuts.length;
  struck.set(sound, k);
  const [from, length] = cuts[k];
  desk.start(buffer, Math.max(at, desk.ctx.currentTime), { pan: o.pan, gain: (o.gain ?? 1) * (1 - 0.15 * Math.random()), rate: 1 + 0.045 * (Math.random() * 2 - 1), from: zero + from, length });
}

/** One that was computed. */
function ring(sound: Sound, at: number, o: How) {
  const all = shelf.get(sound);
  if (!desk || !all?.length) return;
  let k = Math.floor(Math.random() * all.length);
  if (all.length > 1 && all[k] === last.get(sound)) k = (k + 1) % all.length;
  const buffer = all[k];
  last.set(sound, buffer);
  const recipe = SOUNDS[sound]!;
  if (all.length < recipe.kinds) void provide(sound);
  const loose = recipe.tuned ? 0.002 : 0.045;
  desk.start(buffer, Math.max(at, desk.ctx.currentTime), { pan: o.pan, gain: (o.gain ?? 1) * (1 - 0.12 * Math.random()), rate: 1 + loose * (Math.random() * 2 - 1) });
}

/** Loudness is felt in steps, so halfway on the slider is a quarter here. */
function mix() {
  if (!ctx || !desk) return;
  const now = ctx.currentTime;
  desk.effects.gain.setTargetAtTime(volume.effects ** 2 * low.rest, now, 0.03);
  desk.music.gain.setTargetAtTime(apart ? 0 : volume.music ** 2 * low.rest, now, 0.35);
  desk.voice.gain.setTargetAtTime(volume.voice ** 2 * low.voice, now, 0.06);
  outside();
}

/** People are talking, and the robots lower their voices. */
export const duck = quietly((on: boolean) => {
  if (on === low.voice < 1) return;
  low = on ? { voice: 0.15, rest: 0.45 } : { voice: 1, rest: 1 };
  mix();
});

/** The sound of the table comes from another device that stands beside this one. */
export const aside = quietly((on: boolean) => {
  if (on === apart) return;
  apart = on;
  if (on) voices.hush();
  settle();
});

const unit = (x: number) => Math.min(1, Math.max(0, x || 0));
/** Each by itself: music goes on where all the rest is off. */
export const setVolume = quietly((effects: number, voice: number, music: number) => {
  volume.effects = unit(effects);
  volume.music = unit(music);
  volume.voice = unit(voice);
  if (!volume.voice) voices.hush();
  settle();
});

/** With everything switched off the sound hardware may rest. */
function settle() {
  mix();
  tune.play(!apart && volume.music > 0);
  // what is switched on by a touch is heard at once, also as the first sound of all
  if (!ctx && !quiet() && navigator.userActivation?.isActive) return wake();
  if (!ctx) return;
  if (quiet()) setTimeout(() => { if (quiet()) void ctx?.suspend().catch(() => {}); }, 2000);
  else {
    resume();
    if (volume.effects) void stock();
    if (volume.voice && !apart && seated.length) voices.prepare(seated);
  }
}

let seated: readonly number[] = [];
/** One of the eggs says something: a line by its name, as in src/assets/voices/index.json, or the call for a move. */
export const say = quietly((face: number, line: Line | Move, o: Say & { /** the level, for a move */ level?: number } = {}) => {
  if (volume.voice && !apart) voices.say(face, typeof line === 'string' ? line : lineOf(line, o.level ?? 0), o);
});
/** Who sits at the table, so that the first word does not come late. */
export const prepare = quietly((faces: readonly number[]) => {
  seated = faces;
  if (ctx && volume.voice && !apart) voices.prepare(faces);
});

let place = '';
/** What is heard around the table, without an end, and no words in it. It goes with the volume of the effects. '' is silence. */
export const ambience = quietly((where: string) => {
  place = where;
  outside();
});
/** What is heard now or is being fetched, and how it is taken away again. */
let air: { place: string; gain: GainNode; source?: AudioBufferSourceNode } | null = null;
function outside() {
  if (!ctx || !desk) return;
  const on = !!place && !apart && volume.effects > 0;
  desk.ambience.gain.setTargetAtTime(on ? volume.effects ** 2 : 0, ctx.currentTime, 0.8);
  if (!on || air?.place === place) return;
  const old = air;
  if (old) {
    old.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.5);
    old.source?.stop(ctx.currentTime + 3);
    setTimeout(() => old.gain.disconnect(), 3200);
  }
  const url = place === 'yard' ? courtyardUrl : airs[`../assets/air/${place}.m4a`];
  const mine = { place, gain: new GainNode(ctx, { gain: 0 }) } as NonNullable<typeof air>;
  const { ambience: bus, ctx: now } = desk;
  air = mine;
  if (!url) return;
  unwrap(url, 2, 44100).then(({ buffer, zero }) => {
    if (air !== mine) return;
    const loopStart = zero + COURTYARD[0];
    mine.source = new AudioBufferSourceNode(now, { buffer, loop: true, loopStart, loopEnd: loopStart + COURTYARD[1] });
    mine.source.connect(mine.gain).connect(bus);
    mine.gain.gain.setTargetAtTime(1, now.currentTime, 0.8);
    mine.source.start(0, loopStart + Math.random() * COURTYARD[1]);
  }).catch(() => { if (air === mine) air = null; });
}
