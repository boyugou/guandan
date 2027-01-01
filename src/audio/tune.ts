// The background music: a quiet piece for guqin, zheng and xiao that never comes to an end. Its melodies are written
// here, and who plays them, over what, and how they are embellished is decided anew every time.

import type { Desk } from './desk';
import { dice, noise, Studio, type Random } from './studio';
import { RATE } from './sounds';

/** Semitones above C2. D E F♯ A B, the notes that the sounds of the game are tuned to as well. */
const STEPS = { 1: 14, 2: 16, 3: 18, 5: 21, 6: 23 } as const;
type Step = keyof typeof STEPS;
const HZ = 65.41;
/** Seconds. */
export const BEAT = 60 / 66;

export type Player = 'qin' | 'zheng' | 'xiao' | 'bass' | 'flute' | 'air';
export interface Note {
  by: Player;
  /** beats from the first one of the theme */
  at: number;
  /** semitones above C2 */
  pitch: number;
  /** beats until the next one */
  long: number;
  gain: number;
  /** semitones from which a finger slides into it */
  from?: number;
  /** the finger trembles on it */
  sway?: boolean;
}

/** Four beats a bar: a step, ' above or , below, and how many beats. `0` is a rest. The roots are what lies under each bar. */
const THEMES = {
  gate: { roots: '1166 1651', tune: "5:1.5 6:.5 1':1 6:1 | 5:1 3:.5 5:.5 6:2 | 1':1 2':.5 3':.5 2':1 1':1 | 6:1 5:1 6:2 | 5:1.5 6:.5 1':1 2':1 | 3':1 2':.5 1':.5 6:2 | 5:1 6:.5 1':.5 5:1 3:1 | 2:1 3:.5 2:.5 1:2" },
  tree: { roots: '6521 6125', tune: "3':2 2':1 1':1 | 2':1.5 3':.5 5':2 | 3':1 2':.5 1':.5 2':1 6:1 | 1':3 0:1 | 6:1 1':.5 6:.5 5:1 3:1 | 5:1.5 6:.5 1':2 | 6:1 5:.5 3:.5 2:1 3:1 | 5:3 0:1" },
  well: { roots: '1625 6125', tune: "1:1 2:.5 3:.5 5:2 | 6:1 5:1 3:2 | 2:1 3:.5 5:.5 3:1 2:1 | 1:1 6,:1 5,:2 | 6,:1 1:.5 2:.5 3:2 | 5:1 3:.5 2:.5 1:2 | 2:1.5 3:.5 5:1 6:1 | 5:4" },
  birds: { roots: '1265 6521', tune: "5':1 3':.5 2':.5 3':1 1':1 | 2':1 1':.5 6:.5 1':2 | 6:.5 1':.5 2':1 3':1 5':1 | 6':1 5':.5 3':.5 5':2 | 3':1.5 2':.5 1':1 6:1 | 5:1 6:.5 1':.5 2':2 | 3':.5 2':.5 1':1 6:.5 5:.5 6:1 | 1':4" },
  rain: { roots: '6633 2215', tune: "6:.5 1':.5 6:.5 5:.5 6:2 | 3:1 5:1 6:2 | 5:.5 6:.5 5:.5 3:.5 5:2 | 2:1 3:1 5:2 | 2':1.5 1':.5 6:1 5:1 | 6:1 5:.5 6:.5 3:2 | 5:1 3:1 2:1 1:1 | 2:3 0:1" },
  lamp: { roots: '1561 2651', tune: "3':1 5':1 3':1 2':1 | 1':1 2':1 5:2 | 6:1 1':1 3':1.5 2':.5 | 1':4 | 2':1 3':1 2':1 6:1 | 1':1.5 6:.5 5:2 | 3:1 5:1 6:.5 5:.5 2:1 | 1:4" },
} as const;
export type Theme = keyof typeof THEMES;
export const NAMES = Object.keys(THEMES) as Theme[];

/** The two notes over a root that go with it, in steps of the scale. */
const OVER: Record<Step, [Step, Step]> = { 1: [5, 3], 2: [6, 5], 3: [6, 5], 5: [2, 6], 6: [3, 1] };
/** Who leads, and what the others do. */
const SCORES: { lead: Player; chords: 0 | 1 | 2; air: boolean }[] = [
  { lead: 'qin', chords: 1, air: false },
  { lead: 'xiao', chords: 2, air: true },
  { lead: 'zheng', chords: 1, air: true },
  { lead: 'xiao', chords: 1, air: false },
  { lead: 'qin', chords: 2, air: true },
  { lead: 'zheng', chords: 2, air: false },
];

/** One time through a theme. Returns its notes in order, and its beats. */
export function compose(theme: Theme, r: Random, score = SCORES[Math.floor(r() * SCORES.length)]): { notes: Note[]; beats: number } {
  const notes: Note[] = [];
  const { roots, tune } = THEMES[theme];
  const { lead } = score;
  // the zheng is at home an octave higher, and a low theme lifts the xiao
  const up = lead === 'zheng' ? 12 : lead === 'xiao' && theme === 'well' ? 12 : 0;
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const scale = Object.values(STEPS).flatMap((p) => [-12, 0, 12, 24, 36].map((o) => p + o)).sort((a, b) => a - b);
  const next = (pitch: number, by: number) => scale[scale.indexOf(pitch) + by];

  let at = 0;
  let before = 0;
  for (const word of tune.replace(/\|/g, '').split(/\s+/)) {
    const [, step, octave, beats] = /^(\d)([',]?):([\d.]+)$/.exec(word)!;
    const long = +beats;
    if (step !== '0') {
      const pitch = STEPS[+step as Step] + (octave === "'" ? 12 : octave ? -12 : 0) + up;
      // a phrase of two bars swells and dies away
      const gain = (0.72 + 0.28 * Math.sin((Math.PI * ((at % 8) + 1)) / 9)) * (at % 2 ? 0.88 : 1) * (0.93 + 0.14 * r());
      const note: Note = { by: lead, at, pitch, long, gain };
      const dice = r();
      if (lead !== 'zheng' && before && pitch !== before && dice < 0.3) note.from = Math.sign(before - pitch) * 2;
      if (long >= 1.5 && r() < 0.6) note.sway = true;
      if (long === 1 && dice > 0.84) {
        // the note above is touched on the way
        notes.push({ ...note, from: undefined, long: 0.5 }, { ...note, from: undefined, at: at + 0.5, long: 0.25, pitch: next(pitch, 1), gain: gain * 0.6 }, { ...note, from: undefined, at: at + 0.75, long: 0.25, gain: gain * 0.7 });
      } else notes.push(note);
      // two strings at once where a phrase comes to rest
      if (lead === 'zheng' && long >= 2) notes.push({ ...note, at: at + 0.04, pitch: pitch - 12, gain: gain * 0.6 });
      before = pitch;
    }
    at += long;
  }
  [...roots.replace(' ', '')].forEach((c, bar) => {
    const root = +c as Step, low = STEPS[root] - (root >= 5 ? 12 : 0);
    const from = bar * 4;
    notes.push({ by: 'bass', at: from, pitch: low, long: 4, gain: 0.8 });
    const [a, b] = OVER[root].map((s) => STEPS[s] + (STEPS[s] < low ? 12 : 0));
    const open = [low + 12, a + 12, b + 12].sort((x, y) => x - y);
    if (score.chords === 1) {
      const where = pick([[1, 2, 3], [1.5, 2, 3], [2, 3], [1, 2.5, 3]]);
      where.forEach((w, k) => notes.push({ by: 'qin', at: from + w, pitch: open[k % 3], long: 1, gain: 0.34 * (0.85 + 0.3 * r()) }));
    } else if (score.chords === 2) {
      const order = pick([[0, 1, 2, 3, 2, 1], [0, 2, 1, 3, 1, 2], [0, 1, 3, 2, 1, 2]]);
      const four = [...open, open[0] + 12];
      order.forEach((k, i) => notes.push({ by: 'zheng', at: from + 0.5 + i * 0.5, pitch: four[k], long: 1, gain: (i % 2 ? 0.24 : 0.3) * (0.85 + 0.3 * r()) }));
    }
    if (score.air && bar % 2 === 0) for (const p of [low + 12, a]) notes.push({ by: 'air', at: from, pitch: p, long: 8, gain: 0.5 });
  });
  return { notes: notes.sort((x, y) => x.at - y.at), beats: at };
}

/** Between two themes: a few harmonics, clear as bells, with time around them. */
export function pause(r: Random): { notes: Note[]; beats: number } {
  const from = Math.floor(r() * 3);
  const row = [26, 33, 38, 35, 30, 38, 33].slice(from, from + 3 + Math.floor(r() * 2));
  return { notes: row.map((pitch, k) => ({ by: 'flute', at: 1 + k * 1.5, pitch, long: 2, gain: 0.8 - 0.1 * k })), beats: 9 };
}

/** What comes after what: no theme until two others have been heard, and the same players never twice running. */
export function* program(r: Random): Generator<{ theme: Theme | null; notes: Note[]; beats: number }> {
  const heard: Theme[] = [];
  let last = SCORES[0];
  for (let n = 0; ; n++) {
    const theme = n ? NAMES.filter((x) => !heard.slice(-3).includes(x))[Math.floor(r() * (NAMES.length - Math.min(3, heard.length)))] : 'gate';
    const others = SCORES.filter((s) => s.lead !== last.lead);
    if (n) last = others[Math.floor(r() * others.length)];
    heard.push(theme);
    yield { theme, ...compose(theme, r, last) };
    if (n % 2) yield { theme: null, ...pause(r) };
  }
}

/** The pitches that are worked out; what lies between is played a little faster or slower. */
const STRINGS = { qin: [2, 7, 12, 17, 22, 27, 32, 38], zheng: [14, 18, 23, 28, 33, 38, 43, 48], flute: [26, 33, 38] } as const;
/** How loud each is against the others. */
const LOUD = { qin: 1, zheng: 0.8, bass: 0.65, flute: 0.75, xiao: 0.125, air: 0.045 };
/** And all of them against the rest of the game. */
const BEHIND = 0.4;

async function string(by: keyof typeof STRINGS, pitch: number): Promise<AudioBuffer> {
  const hz = HZ * 2 ** (pitch / 12);
  const s = new Studio(RATE, 5, dice(pitch * 31 + by.length), 0.2);
  if (by === 'flute') [1, 2, 3, 4].forEach((h) => s.tone(0, hz * h, 2.6 / h ** 0.6, 0.5 / h ** 2, { attack: 0.005 }));
  else if (by === 'qin') s.pluck(0, hz, 0.8, { ring: 4.6 * (110 / hz) ** 0.35, soft: 0.5, seconds: 4.9 });
  else s.pluck(0, hz, 0.8, { ring: 3.4 * (220 / hz) ** 0.4, soft: 0.05, seconds: 4.2 });
  return s.finish(-20);
}

const halls = new Map<number, AudioBuffer>();
/** A yard with walls: two and a half seconds, darker as it dies away. */
function hall(rate: number): AudioBuffer {
  let b = halls.get(rate);
  if (b) return b;
  const r = dice(23), n = Math.round(2.5 * rate);
  b = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: rate });
  for (const c of [0, 1]) {
    const d = b.getChannelData(c);
    let dull = 0, low = 0, energy = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      dull += (1 - Math.exp((-2 * Math.PI * (700 + 4300 * Math.exp(-t / 0.5))) / rate)) * (r() * 2 - 1 - dull);
      low += 0.02 * (dull - low);
      d[i] = (dull - low) * 10 ** (-3 * (t / 2.5)) * Math.min(1, t / 0.03);
      energy += d[i] * d[i];
    }
    for (let i = 0; i < n; i++) d[i] /= Math.sqrt(energy);
  }
  halls.set(rate, b);
  return b;
}

export class Tune {
  private strings = new Map<string, Promise<AudioBuffer>>();
  private sounding = new Set<AudioScheduledSourceNode>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private on = false;
  private score: ReturnType<typeof program> | null = null;
  /** Where on the clock of the desk the next theme begins. */
  private due = 0;
  private rooms = new WeakMap<Desk, GainNode>();

  constructor(private desk: () => Desk | null, private readonly r: Random = Math.random) {}

  /** What goes in here comes out as it is, and again from the walls. */
  private room(desk: Desk): GainNode {
    let into = this.rooms.get(desk);
    if (!into) {
      const { ctx } = desk;
      into = new GainNode(ctx, { gain: BEHIND });
      into.connect(desk.music);
      into.connect(new ConvolverNode(ctx, { buffer: hall(ctx.sampleRate), disableNormalization: true })).connect(new GainNode(ctx, { gain: 0.3 })).connect(desk.music);
      this.rooms.set(desk, into);
    }
    return into;
  }

  /** The string that has to be pulled the least to give this note. */
  private near(by: keyof typeof STRINGS, want: number) {
    const pitch = (STRINGS[by] as readonly number[]).reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));
    const id = `${by} ${pitch}`;
    let sound = this.strings.get(id);
    if (!sound) this.strings.set(id, (sound = string(by, pitch)));
    return sound.then((buffer) => ({ buffer, rate: 2 ** ((want - pitch) / 12) }));
  }

  /** The strings that these notes need, worked out if they are not yet. */
  ready(notes: readonly Note[]) {
    return Promise.all(notes.map((n) => (n.by === 'xiao' || n.by === 'air' ? null : this.near(n.by === 'bass' ? 'qin' : n.by, n.pitch))));
  }

  /** Puts a theme on the desk, to begin at a time of its clock. */
  perform(desk: Desk, notes: readonly Note[], plucked: Awaited<ReturnType<Tune['ready']>>, start: number) {
    const bus = this.room(desk);
    notes.forEach((n, k) => {
      // nobody plays like a clock
      const at = Math.max(desk.ctx.currentTime, start + n.at * BEAT + 0.022 * this.r());
      const string = plucked[k];
      if (!string) return this.blow(desk, bus, n, at);
      const { buffer, rate } = string;
      const { src } = desk.start(buffer, at, { rate, gain: n.gain * LOUD[n.by], pan: n.by === 'zheng' ? 0.45 : n.by === 'bass' ? 0 : -0.3, bus });
      this.bend(src.playbackRate, n, rate, at);
      this.keep(src);
    });
  }

  private bend(p: AudioParam, n: Note, rate: number, at: number) {
    if (n.from) {
      p.setValueAtTime(rate * 2 ** (n.from / 12), at + 0.07);
      p.exponentialRampToValueAtTime(rate, at + 0.24);
    }
    if (n.sway) for (let j = 0; j < 10; j++) p.linearRampToValueAtTime(rate * (1 + (j % 2 ? -1 : 1) * 0.006 * (1 - j / 10)), at + 0.45 + j * 0.1);
  }

  /** A bamboo flute, or the air that stands under everything: notes that are held. */
  private blow(desk: Desk, bus: AudioNode, n: Note, at: number) {
    const { ctx } = desk;
    const hz = HZ * 2 ** (n.pitch / 12), long = n.long * BEAT, held = n.by === 'air';
    const loud = n.gain * LOUD[n.by as 'xiao' | 'air'];
    const out = new GainNode(ctx, { gain: 0 });
    const [rise, fall] = held ? [long * 0.35, long * 0.4] : [0.09, 0.16];
    out.gain.setValueAtTime(0, at);
    out.gain.linearRampToValueAtTime(loud, at + rise);
    // a breath is strongest at its beginning
    out.gain.linearRampToValueAtTime(loud * (held ? 1 : 0.72), at + Math.max(rise + 0.01, long - fall));
    out.gain.linearRampToValueAtTime(0, at + long + (held ? fall : 0.05));
    const end = at + long + (held ? fall : 0.1);
    const pan = new StereoPannerNode(ctx, { pan: held ? 0 : 0.15 });
    out.connect(pan).connect(bus);
    const osc = new OscillatorNode(ctx, { frequency: hz, periodicWave: held ? this.wave(ctx, [1, 0.25, 0.08]) : this.wave(ctx, [1, 0.42, 0.2, 0.07, 0.03]) });
    osc.connect(out);
    if (n.from) {
      osc.frequency.setValueAtTime(hz * 2 ** (n.from / 12), at);
      osc.frequency.exponentialRampToValueAtTime(hz, at + 0.11);
    }
    const all: AudioScheduledSourceNode[] = [osc];
    if (!held) {
      // the trembling comes late in a long note, and the breath is heard beside the tone
      const sway = new OscillatorNode(ctx, { frequency: 4.9 + 0.5 * this.r() });
      const far = new GainNode(ctx, { gain: 0 });
      far.gain.setValueAtTime(0, at + Math.min(0.35, long * 0.5));
      far.gain.linearRampToValueAtTime(long > 0.8 ? hz * 0.0075 : 0, at + Math.max(0.5, long * 0.8));
      sway.connect(far).connect(osc.frequency);
      const breath = new AudioBufferSourceNode(ctx, { buffer: noise(ctx.sampleRate), loop: true });
      breath.connect(new BiquadFilterNode(ctx, { type: 'bandpass', frequency: hz * 2, Q: 2.5 })).connect(new GainNode(ctx, { gain: 0.35 })).connect(out);
      all.push(sway, breath);
    }
    for (const src of all) {
      src.start(at);
      src.stop(end);
      this.keep(src);
    }
    osc.addEventListener('ended', () => pan.disconnect());
  }

  private waves = new WeakMap<BaseAudioContext, Map<number, PeriodicWave>>();
  private wave(ctx: BaseAudioContext, parts: number[]) {
    let mine = this.waves.get(ctx);
    if (!mine) this.waves.set(ctx, (mine = new Map()));
    let w = mine.get(parts.length);
    if (!w) mine.set(parts.length, (w = new PeriodicWave(ctx, { real: [0, ...parts.map(() => 0)], imag: [0, ...parts], disableNormalization: true })));
    return w;
  }

  private keep(src: AudioScheduledSourceNode) {
    this.sounding.add(src);
    src.addEventListener('ended', () => this.sounding.delete(src));
  }

  play(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    clearTimeout(this.timer);
    if (on) {
      this.due = 0;
      this.timer = setTimeout(() => void this.next(), 300);
    } else for (const s of this.sounding) s.stop(s.context.currentTime + 1.5);
  }

  /** Puts the next part on the desk a few seconds before it is heard. */
  private async next() {
    const desk = this.desk();
    let wait = 1;
    try {
      if (desk?.ctx.state === 'running' && !document.hidden) {
        const { notes, beats } = (this.score ??= program(this.r)).next().value!;
        const plucked = await this.ready(notes);
        if (!this.on) return;
        const now = desk.ctx.currentTime;
        // the first time, late after a sleep, or on a new desk: begin from here
        if (this.due < now + 0.1 || this.due > now + 60) this.due = now + 0.3;
        this.perform(desk, notes, plucked, this.due);
        this.due += beats * BEAT;
        wait = Math.max(0.2, this.due - desk.ctx.currentTime - 3);
      }
    } catch { wait = 20; }
    clearTimeout(this.timer);
    if (this.on) this.timer = setTimeout(() => void this.next(), wait * 1000);
  }
}
