import { dice, Studio, type Material } from './studio';

export type Sound = 'deal' | 'pick' | 'drop' | 'play' | 'play-many' | 'pass' | 'straight' | 'plate' | 'bomb' | 'flush' | 'kings' | 'turn' | 'tick' | 'out' | 'win' | 'lose' | 'levelup' | 'match' | 'tap' | 'say' | 'join' | 'leave' | 'sort';

/** The table under the felt. */
const TABLE: Material = { swings: 13, longest: 0.11, modes: [[118, 0.9], [176, 1], [265, 0.75], [390, 0.45], [560, 0.25]] };
/** A hollow piece of hardwood. */
const WOOD: Material = { swings: 24, longest: 0.1, modes: [[410, 0.9], [655, 1], [1010, 0.5], [1630, 0.25], [2500, 0.1]] };
/** A wooden bar over a tube, tuned to 1 Hz. */
const BAR: Material = { swings: 420, longest: 0.95, modes: [[1, 1], [3.93, 0.16], [9.2, 0.03]] };
/** A thick iron plate lying on cloth. */
const IRON: Material = { swings: 150, longest: 0.3, modes: [[212, 0.8], [347, 1], [583, 0.7], [868, 0.45], [1290, 0.25], [1910, 0.1]] };
/** A large gong, warm rather than splashing. */
const GONG: Material = { swings: 420, longest: 1.9, modes: [[98, 0.8], [147, 0.7], [196, 1], [263, 0.7], [331, 0.6], [418, 0.45], [527, 0.35], [689, 0.22], [905, 0.12]] };

// D E F# A B, from D4 on
const gong = (step: number) => 293.66 * 2 ** (Math.floor(step / 5) + [0, 2, 4, 7, 9][((step % 5) + 5) % 5] / 12);
// B D E F# A, the same notes around the B, from B3 on: darker
const yu = (step: number) => gong(step - 1);

/** One card, or several, meeting the felt: the slap of the paper, the air pressed out, the table under it. */
function land(s: Studio, at: number, force: number, weight = 1) {
  const b = s.about(0.1);
  s.air(at, 0.03, 2500 * b, 1400 * b, 1.35 * force, { q: 0.6 });
  s.air(at, 0.055, 750 * b, 380, 0.9 * force, { q: 0.7 });
  s.tone(at, 210 * b, 0.13, 0.5 * force * weight, { to: 105, glide: 0.04 });
  s.ring(at, TABLE, 0.3 * force * weight, { pitch: s.about(0.06) });
}
/** A card sliding over others. */
function slide(s: Studio, at: number, seconds: number, from: number, to: number, gain: number) {
  const b = s.about(0.12);
  s.air(at, seconds, from * b, to * b, gain, { q: 0.9, swell: 0.35 });
  for (let k = 0; k < 4; k++) s.air(at + s.rand(0, seconds), 0.006, from * 1.3 * s.about(0.3), from, gain * s.rand(0.1, 0.4), { q: 1.5 });
}
/** The body of a bomb: a drumhead as large as the table, and what falls down after it. */
function blast(s: Studio, at: number, size: number, tail: number) {
  s.tone(at, 165 * s.about(0.05), tail * 0.8, 0.42, { to: 46 / size ** 0.3, glide: 0.16, attack: 0.002, hot: true });
  s.tone(at, 410, 0.3, 0.4, { to: 125, glide: 0.12, hot: true });
  s.air(at, 0.09, 1500, 420, 0.5, { q: 0.5, hot: true });
  s.air(at + 0.01, tail * 0.85, 900, 150, 1.5, { type: 'lowpass', q: 0.4, swell: 0.04 });
  for (let k = 0; k < 7 * size; k++) s.air(at + s.rand(0.06, tail * 0.55), s.rand(0.03, 0.08), s.rand(300, 1000), 220, s.rand(0.1, 0.4), { q: 1 });
  s.ring(at, TABLE, 0.5, { pitch: 0.8, damp: 1.6 });
}
const bell = (s: Studio, at: number, hz: number, gain: number, damp = 1) => s.ring(at, { ...BAR, swings: BAR.swings * damp, modes: BAR.modes.map(([m, g]) => [m * hz, g]) }, gain, { attack: 0.004 });
const drum = (s: Studio, at: number, gain: number) => {
  s.tone(at, 150, 0.5, gain, { to: 78, glide: 0.06, hot: true });
  s.ring(at, TABLE, gain * 0.4, { damp: 1.5 });
  s.air(at, 0.025, 900, 500, gain * 0.5);
};
const phrase = (s: Studio, notes: readonly (readonly [at: number, hz: number, gain: number])[], ring: number, soft: number) =>
  notes.forEach(([at, hz, g]) => s.pluck(Math.max(0, at + s.rand(-0.008, 0.008)), hz, g * s.about(0.08), { ring: ring * (293 / hz) ** 0.4, soft }));

interface Recipe {
  /** of the loudest tenth of a second */
  db: number;
  /** seconds at most */
  long: number;
  /** how many different ones are kept */
  kinds: number;
  echo?: number;
  /** has a pitch that must not wander from one time to the next */
  tuned?: boolean;
  make(s: Studio): void;
}

export const SOUNDS: Record<Sound, Recipe> = {
  deal: { db: -33, long: 0.3, kinds: 6, make(s) { slide(s, 0, 0.055, 2600, 1500, 0.5); land(s, 0.045, 0.45, 0.6); } },
  pick: { db: -36, long: 0.25, kinds: 4, make(s) { slide(s, 0, 0.05, 1300, 2500, 0.5); s.tone(0.002, 480 * s.about(0.05), 0.04, 0.12); } },
  drop: { db: -36, long: 0.25, kinds: 4, make(s) { slide(s, 0, 0.04, 1900, 1000, 0.45); land(s, 0.03, 0.3, 0.8); } },
  play: { db: -26, long: 0.4, kinds: 5, make(s) { slide(s, 0, 0.03, 1100, 1900, 0.2); land(s, 0.012, 1, 1.2); } },
  'play-many': {
    db: -24, long: 0.5, kinds: 4,
    make(s) {
      for (let k = 0; k < 4; k++) land(s, k * 0.021 * s.about(0.2), 0.45 + k * 0.1, 0.7);
      land(s, 0.095, 1, 1.5);
    },
  },
  // two knuckles on the edge of the table, as players do
  pass: {
    db: -31, long: 0.4, kinds: 3,
    make(s) { for (const [at, g] of [[0, 1], [0.12 * s.about(0.08), 0.7]]) { s.ring(at, WOOD, 0.5 * g, { pitch: 0.62 * s.about(0.02) }); s.ring(at, TABLE, 0.6 * g); } },
  },
  straight: {
    db: -24, long: 0.9, kinds: 3, tuned: true,
    make(s) {
      for (let k = 0; k < 5; k++) {
        const at = k * 0.066;
        land(s, at, 0.55 + 0.1 * k, 0.8 + 0.1 * k);
        bell(s, at, gong(k), 0.2 + 0.03 * k, 0.5);
      }
    },
  },
  plate: {
    db: -21, long: 0.8, kinds: 3,
    make(s) { for (const [at, g] of [[0, 0.8], [0.13, 1]]) { land(s, at, g, 2); land(s, at + 0.012, g * 0.5, 1); s.ring(at, IRON, 0.45 * g, { pitch: at ? 1 : 1.12, attack: 0.002 }); } },
  },
  bomb: { db: -18.5, long: 1.15, kinds: 3, echo: 0.24, make(s) { blast(s, 0, 1, 1); } },
  flush: {
    db: -17, long: 1.6, kinds: 2, echo: 0.24, tuned: true,
    make(s) {
      s.air(0, 0.42, 320, 2600, 1.7, { q: 1.1, swell: 0.85 });
      s.tone(0, 110, 0.9, 0.25, { to: 220, glide: 0.4, attack: 0.3, hot: true });
      for (let k = 0; k < 5; k++) { land(s, k * 0.072, 0.35 + 0.08 * k, 0.8); s.pluck(k * 0.072, gong(k), 0.55 + 0.08 * k, { ring: 1.1, soft: 0.35 }); }
      blast(s, 0.4, 0.8, 0.8);
      for (const k of [0, 2, 5]) bell(s, 0.4, gong(k), 0.25);
    },
  },
  kings: {
    db: -14.5, long: 2.9, kinds: 1, echo: 0.3, tuned: true,
    make(s) {
      for (let k = 0; k < 4; k++) drum(s, k * 0.15, 0.35 + k * 0.12);
      s.air(0, 0.6, 200, 1300, 0.4, { q: 0.8, swell: 0.9 });
      blast(s, 0.62, 1.5, 1.3);
      s.ring(0.62, GONG, 0.4, { attack: 0.012 });
      // a gong grows brighter after the blow, before it fades
      s.ring(0.66, GONG, 0.13, { attack: 0.14, pitch: 2.01, damp: 0.8 });
      for (const k of [0, 3, 5]) s.pluck(0.64, gong(k) / 2, 0.5, { ring: 1.9, soft: 0.5 });
    },
  },
  turn: { db: -26, long: 0.9, kinds: 2, tuned: true, make(s) { bell(s, 0, gong(3), 0.5); bell(s, 0.14, gong(5), 0.6); s.ring(0, WOOD, 0.08); s.ring(0.14, WOOD, 0.08); } },
  tick: { db: -32, long: 0.2, kinds: 3, make(s) { s.ring(0, WOOD, 0.6, { pitch: 1.25 * s.about(0.01), damp: 0.7 }); } },
  out: {
    db: -22, long: 1.5, kinds: 2, tuned: true,
    make(s) { land(s, 0, 0.55, 1.4); phrase(s, [[0.07, gong(0), 0.7], [0.17, gong(2), 0.75], [0.27, gong(3), 0.8], [0.4, gong(5), 1]], 1, 0.4); },
  },
  win: {
    db: -20, long: 3, kinds: 2, echo: 0.24, tuned: true,
    make(s) {
      phrase(s, [[0, gong(0), 0.8], [0.16, gong(2), 0.75], [0.32, gong(3), 0.85], [0.56, gong(4), 0.8], [0.72, gong(3), 0.75], [0.88, gong(5), 1], [0.9, gong(-2), 0.6], [0.94, gong(0), 0.5]], 1.9, 0.4);
      drum(s, 0, 0.25); drum(s, 0.88, 0.35);
    },
  },
  lose: {
    db: -24, long: 2.8, kinds: 2, echo: 0.24, tuned: true,
    make(s) { phrase(s, [[0, yu(3), 0.8], [0.3, yu(2), 0.7], [0.6, yu(1), 0.7], [1, yu(0), 0.85], [1.03, yu(-5), 0.6]], 1.7, 0.85); },
  },
  levelup: {
    db: -21, long: 1.9, kinds: 2, echo: 0.22, tuned: true,
    make(s) { [0, 2, 3, 5].forEach((k, i) => { bell(s, i * 0.11, gong(k), 0.35 + 0.05 * i); s.pluck(i * 0.11, gong(k), 0.6, { ring: 1.3, soft: 0.4 }); }); bell(s, 0.44, gong(7), 0.18); },
  },
  match: {
    db: -19.5, long: 5.2, kinds: 1, echo: 0.3, tuned: true,
    make(s) {
      phrase(s, [
        [0, gong(0), 0.8], [0.18, gong(2), 0.75], [0.36, gong(3), 0.85], [0.54, gong(5), 0.9], [0.9, gong(4), 0.8], [1.08, gong(3), 0.8], [1.26, gong(2), 0.75], [1.44, gong(3), 0.9],
        [1.8, gong(5), 0.85], [1.98, gong(6), 0.85], [2.16, gong(7), 0.9], [2.52, gong(5), 1], [2.54, gong(3), 0.7], [2.56, gong(0), 0.8], [2.58, gong(-5), 0.8],
      ], 2.2, 0.35);
      for (const [at, g] of [[0, 0.4], [0.9, 0.35], [1.8, 0.4], [2.16, 0.3], [2.34, 0.35], [2.52, 0.6]]) drum(s, at, g);
      s.ring(2.52, GONG, 0.12, { attack: 0.015 });
    },
  },
  tap: { db: -37, long: 0.12, kinds: 3, make(s) { s.ring(0, WOOD, 0.5, { pitch: 0.9 * s.about(0.03), damp: 0.45 }); s.air(0, 0.012, 1800, 1100, 0.25); } },
  say: { db: -31, long: 0.35, kinds: 2, tuned: true, make(s) { s.tone(0, 330, 0.09, 0.5, { to: 440, glide: 0.04, attack: 0.004 }); s.tone(0.075, 440, 0.13, 0.5, { to: 587, glide: 0.04, attack: 0.004 }); s.ring(0, WOOD, 0.06); } },
  join: { db: -29, long: 1, kinds: 1, tuned: true, make(s) { bell(s, 0, gong(0), 0.5); bell(s, 0.11, gong(2), 0.5); bell(s, 0.22, gong(3), 0.55); } },
  leave: { db: -31, long: 1, kinds: 1, tuned: true, make(s) { bell(s, 0, gong(3), 0.5); bell(s, 0.14, gong(0), 0.5); } },
  sort: {
    db: -31, long: 0.5, kinds: 3,
    make(s) {
      for (let k = 0; k < 13; k++) slide(s, k * 0.019 * s.about(0.15), 0.02, 1700 + 45 * k, 1400, 0.3 + 0.25 * Math.sin((Math.PI * k) / 12));
      land(s, 0.27, 0.6, 1);
    },
  },
};

export const RATE = 44100;

export function make(sound: Sound, seed = (Math.random() * 2 ** 32) | 0, rate = RATE): Promise<AudioBuffer> {
  const { db, long, echo, make } = SOUNDS[sound];
  const s = new Studio(rate, long, dice(seed), echo);
  make(s);
  return s.finish(db);
}
