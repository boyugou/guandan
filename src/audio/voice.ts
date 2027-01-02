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
/** One takes 6 MB. Whoever sits at the table is kept, also when that is more. */
const KEPT = 4;
/** Seconds between two who speak one after the other. */
const BREATH = 0.05;

export interface Say { /** -1 left … 1 right */ pan?: number; /** before all others, and whoever is speaking stops */ urgent?: boolean }
/** The clips of a face, in 16 bits: as the browser unpacks them, in 32, a table of six would take 75 MB. */
export interface Clips { rate: number; clips: Map<string, Int16Array<ArrayBuffer>> }
/** What is not said, as the pauses between the clips, is not kept. */
export function cut(face: number, { buffer, zero }: Sprite): Clips {
  const all = buffer.getChannelData(0), rate = buffer.sampleRate;
  return { rate, clips: new Map(Object.entries(INDEX[face]).map(([id, [start, length]]) => {
    const from = Math.round((zero + start) * rate);
    // a loud place may lie a little above 1
    return [id, Int16Array.from(all.subarray(from, from + Math.round(length * rate)), (x) => Math.max(-32767, Math.min(32767, Math.round(x * 32767))))];
  })) };
}
interface Word extends Say { face: number; line: Line; since: number }

/** All clips of a face for a line. */
const variants = (face: number, line: Line) => {
  const mine = INDEX[face] ?? {};
  const all = [line];
  while (`${line}.${all.length}` in mine) all.push(`${line}.${all.length}`);
  return all.filter((id) => id in mine);
};

export class Voices {
  private readonly files = new Map<number, Promise<Clips | null>>();
  private readonly last = new Map<string, string>();
  private kept = KEPT;
  private waiting: Word[] = [];
  private busy: { stop(): void } | null = null;

  constructor(private readonly desk: () => Desk | null, private readonly fetch = async (face: number) => {
    const url = FILES[`../assets/voices/${face}.m4a`];
    if (!url) throw new Error('no voice');
    return cut(face, await unwrap(url, 1, RATE));
  }) {}

  /** Has the voices of these faces at hand before they are needed. */
  prepare(faces: readonly number[]) {
    const many = Math.max(KEPT, new Set(faces).size);
    // not fewer before all of them are found, or one would push out the next
    this.kept = Math.max(this.kept, many);
    for (const f of faces) void this.file(f);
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

  private file(face: number): Promise<Clips | null> {
    let f = this.files.get(face);
    // now it is the last one heard
    this.files.delete(face);
    f ??= this.fetch(face).catch(() => {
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
    void this.file(word.face).then((of) => {
      if (gone || this.busy !== mine) return;
      const desk = this.desk();
      if (!of || !desk || Date.now() - word.since > STALE) return this.next();
      this.play(desk, of, word);
    }).catch(() => { if (this.busy === mine) this.next(); });
  }

  private play(desk: Desk, { rate: of, clips }: Clips, { face, line, pan }: Word) {
    const all = variants(face, line), who = `${face} ${line}`;
    const others = all.length > 1 ? all.filter((id) => id !== this.last.get(who)) : all;
    const id = others[Math.floor(Math.random() * others.length)];
    this.last.set(who, id);
    const [, length] = INDEX[face][id];
    const clip = clips.get(id)!;
    const buffer = new AudioBuffer({ length: Math.max(1, clip.length), sampleRate: of });
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < clip.length; i++) samples[i] = clip[i] / 32767;
    const { ctx } = desk;
    const at = ctx.currentTime + BREATH;
    // A hair higher or lower, so that the same clip is not quite the same again.
    const rate = 1 + 0.012 * (Math.random() * 2 - 1);
    const { src, gain } = desk.start(buffer, at, { pan, rate, bus: desk.voice });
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
