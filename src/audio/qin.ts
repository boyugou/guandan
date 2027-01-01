import type { Desk } from './desk';
import { dice, Studio, type Random } from './studio';
import { RATE } from './sounds';

// A guqin somewhere else in the house: a few notes, then a long silence.

/** Semitones above the lowest string, C2: the open strings are 5 6 1 2 3 5 6 in F. */
const SCALE = [0, 2, 5, 7, 9, 12, 14, 17, 19, 21, 24, 26, 29];
const HZ = 65.41;

export interface Note {
  at: number;
  /** semitones above C2 */
  pitch: number;
  gain: number;
  /** semitones from which a finger slides into it */
  from?: number;
  /** the finger trembles on it */
  sway?: boolean;
  /** touched, not pressed: a clear harmonic */
  flute?: boolean;
}

/** A few notes that wander over the strings and come to rest on 1, 2 or 5. Ends with the seconds until the next. */
export function phrase(r: Random): { notes: Note[]; rest: number } {
  const notes: Note[] = [];
  const count = 2 + Math.floor(r() * 5);
  const flute = r() < 0.22;
  let i = 4 + Math.floor(r() * 5);
  let at = 0;
  for (let k = 0; k < count; k++) {
    if (k === count - 1) while (![0, 5, 7].includes(SCALE[i] % 12)) i--;
    const pitch = SCALE[i];
    notes.push({
      at, pitch: flute ? pitch + 12 : pitch, gain: (k ? 0.75 : 0.9) * (0.8 + 0.3 * r()), flute,
      ...(!flute && k > 0 && r() < 0.3 && { from: SCALE[i - 1] - pitch }),
      ...(!flute && r() < 0.35 && { sway: true }),
    });
    // an open string under the first or the last note
    if (!flute && (k === 0 || k === count - 1) && r() < 0.45) notes.push({ at: at + 0.02, pitch: pitch >= 17 ? 5 : 0, gain: 0.5 });
    at += [0.5, 0.75, 1, 1.5, 2][Math.floor(r() * 5)] * (1 + 0.1 * r());
    i = Math.max(2, Math.min(SCALE.length - 1, i + [-2, -1, -1, 1, 1, 2][Math.floor(r() * 6)]));
  }
  return { notes, rest: at + 4 + 6 * r() };
}

const STRINGS = [0, 7, 14, 21, 28];

async function string(pitch: number, flute: boolean): Promise<AudioBuffer> {
  const s = new Studio(RATE, 5, dice(pitch * 31 + 5), 0.3);
  const hz = HZ * 2 ** (pitch / 12);
  if (flute) [1, 2, 3, 4].forEach((h) => s.tone(0, hz * h, 2.6 / h ** 0.6, 0.5 / h ** 2, { attack: 0.005 }));
  else s.pluck(0, hz, 0.8, { ring: 4.6 * (110 / hz) ** 0.35, soft: 0.9, seconds: 4.9 });
  return s.finish(-27);
}

export class Qin {
  private strings = new Map<string, Promise<AudioBuffer>>();
  private sounding = new Set<AudioBufferSourceNode>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private on = false;

  constructor(private desk: () => Desk | null) {}

  /** The string that has to be pulled the least to give this note. */
  private near(n: Note) {
    const pitch = STRINGS.reduce((a, b) => (Math.abs(b - n.pitch) < Math.abs(a - n.pitch) ? b : a));
    const id = `${pitch}${n.flute ? 'f' : ''}`;
    let sound = this.strings.get(id);
    if (!sound) this.strings.set(id, (sound = string(pitch, !!n.flute)));
    return sound.then((buffer) => ({ buffer, rate: 2 ** ((n.pitch - pitch) / 12) }));
  }

  /** Puts one phrase on the desk. */
  async perform(desk: Desk, notes: Note[], start = 0.1) {
    const strings = await Promise.all(notes.map((n) => this.near(n)));
    const now = desk.ctx.currentTime + start;
    notes.forEach((n, k) => {
      const at = now + n.at;
      const { buffer, rate } = strings[k];
      const { src } = desk.start(buffer, at, { rate, gain: n.gain, pan: (n.pitch - 14) / 60, bus: desk.music });
      const p = src.playbackRate;
      if (n.from) {
        p.setValueAtTime(rate * 2 ** (n.from / 12), at + 0.09);
        p.exponentialRampToValueAtTime(rate, at + 0.26);
      }
      if (n.sway) for (let j = 0; j < 8; j++) p.linearRampToValueAtTime(rate * (1 + (j % 2 ? -1 : 1) * 0.006 * (1 - j / 8)), at + 0.45 + j * 0.11);
      this.sounding.add(src);
      src.addEventListener('ended', () => this.sounding.delete(src));
    });
  }

  play(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    clearTimeout(this.timer);
    if (on) this.timer = setTimeout(() => void this.next(), 400);
    else for (const s of this.sounding) s.stop(s.context.currentTime + 1.5);
  }

  private async next() {
    const desk = this.desk();
    let wait = 1;
    try {
      if (desk?.ctx.state === 'running' && !document.hidden) {
        const { notes, rest } = phrase(Math.random);
        await this.perform(desk, notes);
        wait = rest;
      }
    } catch { wait = 20; }
    clearTimeout(this.timer);
    if (this.on) this.timer = setTimeout(() => void this.next(), wait * 1000);
  }
}
