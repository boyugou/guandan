// The eight eggs speak. Each has a file of acted clips, fetched when that egg first sits at the table.

import index from '../assets/voices/index.json';
import type { Line } from './calls';
import type { Desk } from './desk';
import { unwrap, type Cut, type Sprite } from './sprite';

const FILES = import.meta.glob<string>('../assets/voices/*.m4a', { query: '?url', import: 'default', eager: true });
const INDEX = index as unknown as Record<Line, Cut>[];
const RATE = 32000;
/** Whoever had to wait longer would be talking about another trick. */
const STALE = 4000;
/** One takes 15 MB once it is unpacked. Whoever sits at the table is kept, also when that is more. */
const KEPT = 4;
/** Seconds between two who speak one after the other. */
const BREATH = 0.05;

export interface Say { /** -1 left … 1 right */ pan?: number; /** before all others, and whoever is speaking stops */ urgent?: boolean }
interface Word extends Say { face: number; line: Line; since: number }

/** All clips of a face for a line. */
const variants = (face: number, line: Line) => {
  const mine = INDEX[face] ?? {};
  const all = [line];
  while (`${line}.${all.length}` in mine) all.push(`${line}.${all.length}`);
  return all.filter((id) => id in mine);
};

interface Packed {
  pcm: Int16Array;
  scale: number;
  rate: number;
  clips: Map<string, readonly [offset: number, length: number]>;
}
type Loaded = { sprite: Sprite; packed: Packed | null };

function packVoice(face: number, sprite: Sprite): Loaded {
  const { buffer, zero } = sprite;
  if (typeof AudioBuffer === 'undefined' || typeof buffer?.getChannelData !== 'function') return { sprite, packed: null };
  const raw = buffer.getChannelData(0);
  const rate = buffer.sampleRate;
  const entries = Object.entries(INDEX[face] ?? {});
  let total = 0;
  let peak = 1;
  const spans: [string, number, number][] = [];
  for (const [id, [start, length]] of entries) {
    const from = Math.max(0, Math.min(raw.length, Math.round((zero + start) * rate)));
    const to = Math.max(from, Math.min(raw.length, Math.round((zero + start + length) * rate)));
    const len = to - from;
    spans.push([id, from, len]);
    total += len;
    for (let i = from; i < to; i++) {
      const a = Math.abs(raw[i]);
      if (a > peak) peak = a;
    }
  }
  const pcm = new Int16Array(total);
  const clips = new Map<string, readonly [number, number]>();
  const inv = 32767 / peak;
  let at = 0;
  for (const [id, from, len] of spans) {
    clips.set(id, [at, len]);
    for (let i = 0; i < len; i++) pcm[at + i] = Math.round(raw[from + i] * inv);
    at += len;
  }
  // Drop the large Float32 AudioBuffer reference once packed into 16-bit clips.
  return { sprite: { buffer: null as unknown as AudioBuffer, zero }, packed: { pcm, scale: peak / 32767, rate, clips } };
}

export class Voices {
  private readonly files = new Map<number, Promise<Loaded | null>>();
  private readonly last = new Map<string, string>();
  private kept = KEPT;
  private waiting: Word[] = [];
  private busy: { stop(): void } | null = null;

  constructor(private readonly desk: () => Desk | null, private readonly fetch = async (face: number) => {
    const url = FILES[`../assets/voices/${face}.m4a`];
    if (!url) throw new Error('no voice');
    return unwrap(url, 1, RATE);
  }) {}

  /** Has the voices of these faces at hand before they are needed. */
  prepare(faces: readonly number[]) {
    const unique = [...new Set(faces)];
    const many = Math.max(KEPT, Math.min(6, unique.length));
    // not fewer before all of them are found, or one would push out the next
    this.kept = Math.max(this.kept, many);
    for (const f of unique) void this.file(f);
    this.kept = many;
    this.tidy();
  }

  /** The one not heard for longest is the first to go. */
  private tidy() {
    for (const old of [...this.files.keys()].slice(0, -this.kept)) this.files.delete(old);
  }

  say(face: number, line: Line, o: Say = {}) {
    if (this.desk()?.ctx.state !== 'running' || !variants(face, line).length) return;
    const word = { ...o, face, line, since: Date.now() };
    this.waiting = o.urgent ? [word] : [...this.waiting, word].slice(-2);
    if (o.urgent && this.busy) this.busy.stop();
    else if (!this.busy) this.next();
  }

  hush() {
    this.waiting = [];
    this.busy?.stop();
  }

  private file(face: number): Promise<Loaded | null> {
    let f = this.files.get(face);
    // now it is the last one heard
    this.files.delete(face);
    f ??= this.fetch(face).then((s) => packVoice(face, s)).catch(() => {
      // perhaps only the connection: the next time may do
      setTimeout(() => this.files.delete(face), 5000);
      return null;
    });
    this.files.set(face, f);
    this.tidy();
    return f;
  }

  private next() {
    this.busy = null;
    this.waiting = this.waiting.filter((w) => Date.now() - w.since < STALE);
    const word = this.waiting.shift();
    if (!word) return;
    let gone = false;
    const mine = (this.busy = { stop: () => { gone = true; this.next(); } });
    void this.file(word.face).then((loaded) => {
      if (gone || this.busy !== mine) return;
      const desk = this.desk();
      if (!loaded || !desk || Date.now() - word.since > STALE) return this.next();
      this.play(desk, loaded, word);
    }).catch(() => { if (this.busy === mine) this.next(); });
  }

  private play(desk: Desk, { sprite, packed }: Loaded, { face, line, pan }: Word) {
    const all = variants(face, line), who = `${face} ${line}`;
    const others = all.length > 1 ? all.filter((id) => id !== this.last.get(who)) : all;
    const id = others[Math.floor(Math.random() * others.length)];
    this.last.set(who, id);
    const [start, length] = INDEX[face][id];
    const { ctx } = desk;
    const at = ctx.currentTime + BREATH;
    // A hair higher or lower, so that the same clip is not quite the same again.
    const rate = 1 + 0.012 * (Math.random() * 2 - 1);
    let started: ReturnType<Desk['start']>;
    if (packed) {
      const span = packed.clips.get(id);
      if (!span || span[1] <= 0) return this.next();
      const [off, len] = span;
      const clip = new AudioBuffer({ numberOfChannels: 1, length: len, sampleRate: packed.rate });
      const out = clip.getChannelData(0);
      const { pcm, scale } = packed;
      for (let i = 0; i < len; i++) out[i] = pcm[off + i] * scale;
      started = desk.start(clip, at, { pan, rate, bus: desk.voice });
    } else {
      started = desk.start(sprite.buffer, at, { pan, rate, bus: desk.voice, from: sprite.zero + start, length });
    }
    const { src, gain } = started;
    let over = false;
    const done = () => {
      if (over) return;
      over = true;
      clearTimeout(guard);
      if (this.busy === mine) this.next();
    };
    const mine = (this.busy = {
      stop: () => {
        gain.gain.setTargetAtTime(0, ctx.currentTime, 0.015);
        src.stop(ctx.currentTime + 0.08);
        done();
      },
    });
    src.addEventListener('ended', done);
    // A page that falls asleep never hears the end.
    const guard = setTimeout(done, (length / rate + BREATH) * 1000 + 600);
  }
}
