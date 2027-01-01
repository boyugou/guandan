// All sound of the game, computed on the device. Nothing in here may ever disturb the game: whatever fails stays silent.

import { Desk } from './desk';
import { Qin } from './qin';
import { make, SOUNDS, type Sound } from './sounds';
import { setVoice, speak as say, wakeVoice } from './voice';

export { callOf } from './calls';
export type { Sound };

const quietly = <A extends unknown[]>(f: (...a: A) => void) => (...a: A): void => {
  try { f(...a); } catch { /* silence */ }
};

const volume = { effects: 0.8, music: 0.5 };
let ctx: AudioContext | null = null;
let desk: Desk | null = null;
/** When a resume was asked for that has not come about. */
let asked = 0;
let tuneOn = false;
const qin = new Qin(() => desk);

const shelf = new Map<Sound, AudioBuffer[]>();
const last = new Map<Sound, AudioBuffer>();
/** What is being made, and who waits for it. */
const making = new Map<Sound, Promise<void>>();

/** The first of each in the order in which a game needs them, then the other kinds. */
const ORDER: Sound[] = ['tap', 'deal', 'pick', 'drop', 'play', 'pass', 'turn', 'play-many', 'sort', 'straight', 'bomb', 'plate', 'tick', 'out', 'flush', 'say', 'kings', 'levelup', 'win', 'lose', 'join', 'leave', 'match'];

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
  for (let round = 0; round < 6; round++)
    for (const s of ORDER)
      if (SOUNDS[s].kinds > round && (shelf.get(s)?.length ?? 0) <= round) {
        await provide(s);
        await nap(round ? 60 : 8);
      }
}

const quiet = () => !volume.effects && !(tuneOn && volume.music);

function open() {
  ctx = new AudioContext({ latencyHint: 'interactive' });
  desk = new Desk(ctx);
  desk.effects.gain.value = volume.effects ** 2;
  desk.music.gain.value = tuneOn ? volume.music ** 2 : 0;
}

let ready = false;
export const wake = quietly(() => {
  wakeVoice();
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
});

function resume() {
  if (!ctx || ctx.state === 'running' || quiet()) return;
  const c = ctx;
  asked ||= performance.now();
  c.resume().then(() => { if (c === ctx && c.state === 'running') asked = 0; }).catch(() => {});
}

export const play = quietly((sound: Sound, o: { pan?: number; gain?: number; delay?: number } = {}) => {
  if (!ctx || !volume.effects || !SOUNDS[sound]) return;
  // While the page sleeps sounds would pile up and burst out together. Just woken, it is about to run.
  if (ctx.state !== 'running' && !(asked && performance.now() - asked < 500)) return;
  const at = ctx.currentTime + Math.max(0, o.delay ?? 0);
  if (shelf.has(sound)) start(sound, at, o);
  else void provide(sound).then(quietly(() => {
    // late is better than never for a fanfare, not for a card
    if (ctx && ctx.currentTime - at < (SOUNDS[sound].long > 0.7 ? 1 : 0.25)) start(sound, at, o);
  }));
});

function start(sound: Sound, at: number, o: { pan?: number; gain?: number }) {
  const all = shelf.get(sound);
  if (!desk || !all) return;
  const others = all.length > 1 ? all.filter((b) => b !== last.get(sound)) : all;
  const buffer = others[Math.floor(Math.random() * others.length)];
  last.set(sound, buffer);
  const loose = SOUNDS[sound].tuned ? 0.002 : 0.045;
  desk.start(buffer, Math.max(at, desk.ctx.currentTime), { pan: o.pan, gain: (o.gain ?? 1) * (1 - 0.12 * Math.random()), rate: 1 + loose * (Math.random() * 2 - 1) });
}

/** Loudness is felt in steps, so halfway on the slider is a quarter here. */
function mix() {
  if (!ctx || !desk) return;
  const now = ctx.currentTime;
  desk.effects.gain.setTargetAtTime(volume.effects ** 2, now, 0.03);
  desk.music.gain.setTargetAtTime(tuneOn ? volume.music ** 2 : 0, now, 0.35);
}

const unit = (x: number) => Math.min(1, Math.max(0, x || 0));
export const setVolume = quietly((effects: number, voice: number, music: number) => {
  volume.effects = unit(effects);
  volume.music = unit(music);
  setVoice(unit(voice));
  settle();
});

/** With everything switched off the sound hardware may rest. */
function settle() {
  mix();
  qin.play(tuneOn && volume.music > 0);
  if (!ctx) return;
  if (quiet()) setTimeout(() => { if (quiet()) void ctx?.suspend().catch(() => {}); }, 2000);
  else {
    resume();
    if (volume.effects) void stock();
  }
}

export const speak = quietly((text: string, o?: { urgent?: boolean }) => say(text, o));

export const music = quietly((on: boolean) => {
  tuneOn = on;
  settle();
});
