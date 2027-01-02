import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import index from '../src/assets/voices/index.json';
import { lineOf } from '../src/audio/calls';
import type { Desk } from '../src/audio/desk';
import { dice } from '../src/audio/studio';
import { RECORDED } from '../src/audio/sounds';
import { findBlip, type Cut } from '../src/audio/sprite';
import { compose, NAMES, program } from '../src/audio/tune';
import { cut, Voices, type Clips } from '../src/audio/voice';
import { Kind, PASS, type Move } from '../src/engine/engine';
import { zh } from '../src/lang/zh.phrases';

const lineFor = (kind: Kind, key: number, n: number, level = 0) => lineOf({ kind, key, cards: Array(n).fill(0) } as Move, level);

describe('lineOf', () => {
  it('knows every rank', () => {
    // with the ace as level, no lower rank is taken out of its place
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15].map((k) => lineFor(Kind.Single, k, 1, 12)).join(' ')).toBe('s2 s3 s4 s5 s6 s7 s8 s9 s10 sJ sQ sK sA sx sX');
  });
  it('calls a level card by what is printed on it', () => {
    for (const [level, name] of [[0, '2'], [6, '8'], [8, '10'], [9, 'J'], [12, 'A']] as const) {
      expect(lineFor(Kind.Single, 13, 1, level)).toBe(`s${name}`);
      expect(lineFor(Kind.Pair, 13, 2, level)).toBe(`p${name}`);
      expect(lineFor(Kind.Triple, 13, 3, level)).toBe(`t${name}`);
    }
  });
  it('calls a bomb by its size', () => {
    for (let n = 4; n <= 10; n++) expect(lineFor(Kind.Bomb, 7, n)).toBe(`b${n}`);
  });
});

/** Every move that can be called. */
const MOVES: [Kind, number, number][] = [
  ...Array.from({ length: 16 }, (_, k): [Kind, number, number][] => [[Kind.Single, k, 1], [Kind.Pair, k, 2]]).flat(),
  ...Array.from({ length: 14 }, (_, k): [Kind, number, number] => [Kind.Triple, k, 3]),
  ...Array.from({ length: 7 }, (_, n): [Kind, number, number] => [Kind.Bomb, 3, n + 4]),
  [Kind.FullHouse, 6, 5], [Kind.Straight, 0, 5], [Kind.Tube, 3, 6], [Kind.Plate, 3, 6], [Kind.StraightFlush, 9, 5], [Kind.JokerBomb, 0, 4], [Kind.Tribute, 3, 1], [Kind.Pass, 0, 0],
];
const FACES = index as unknown as Record<string, Cut>[];

describe('the clips', () => {
  it('are there for every call, count and phrase, in all eight voices', () => {
    expect(FACES).toHaveLength(8);
    const wanted = new Set(['wind', 'resist', 'won', 'lost', 'ally', 'cross', 'think', ...Object.keys(zh.says).map((i) => `say${i}`), ...Array.from({ length: 10 }, (_, n) => `left${n + 1}`)]);
    for (const level of [0, 8, 12]) for (const [kind, key, n] of MOVES) wanted.add(lineFor(kind, key, n, level));
    for (const mine of FACES) expect([...wanted].filter((id) => !(id in mine))).toEqual([]);
  });
  it('do not overlap and are short', () => {
    for (const cuts of [...FACES.map((f) => Object.values(f)), Object.values(RECORDED).flat()]) {
      let end = 0;
      for (const [start, length] of [...cuts].sort((a, b) => a[0] - b[0])) {
        expect(start).toBeGreaterThan(end);
        expect(length).toBeGreaterThan(0.05);
        expect(length).toBeLessThan(4);
        end = start + length;
      }
    }
  });
  it('say what the bubbles show', () => {
    const script = readFileSync(new URL('../art/voices.py', import.meta.url), 'utf8');
    for (const p of Object.values(zh.says)) expect(script).toContain(`("${p}", `);
  });
  it('are measured from the blip, wherever the decoder puts it', () => {
    const d = new Float32Array(32000).map((_, i) => (i >= 5000 && i < 5064 ? 0.8 : i < 5000 ? 0.001 : 0.5 * +(i > 20000)));
    expect(findBlip(d, 32000)).toBeCloseTo(5000 / 32000, 5);
  });
});

describe('the music', () => {
  it('has only notes of its scale, within reach of the instruments, in bars of four', () => {
    for (const theme of NAMES) for (let seed = 0; seed < 60; seed++) {
      const { notes, beats } = compose(theme, dice(seed));
      expect(beats).toBe(32);
      for (const n of notes) {
        // D E F# A B, counted from C
        expect([2, 4, 6, 9, 11]).toContain(n.pitch % 12);
        expect(n.pitch).toBeGreaterThanOrEqual(2);
        expect(n.pitch).toBeLessThanOrEqual(50);
        expect(n.at).toBeGreaterThanOrEqual(0);
        expect(n.at).toBeLessThan(beats);
      }
    }
  });
  it('does not repeat itself soon', () => {
    for (let seed = 0; seed < 50; seed++) {
      const themes: string[] = [], leads: string[] = [];
      for (const { theme, notes } of program(dice(seed))) {
        if (!theme) continue;
        expect(themes.slice(-3)).not.toContain(theme);
        themes.push(theme);
        leads.push(JSON.stringify(notes));
        if (themes.length === 30) break;
      }
      expect(new Set(leads).size).toBe(30);
      expect(new Set(themes).size).toBe(NAMES.length);
    }
  });
});

it('does nothing, quietly, where there is no sound', async () => {
  const a = await import('../src/audio/index');
  a.wake();
  a.setVolume(1, 1, 1);
  a.play('bomb');
  a.say(3, PASS);
  a.prepare([0, 1, 2, 3]);
  a.ambience('lake');
  a.setVolume(0, 0, 0.8);
  a.setVolume(0, 0, 0);
});

describe('say', () => {
  let said: [face: number, line: string][], stopped: number, sources: { end(): void }[], fetched: number[];
  const ctx = { state: 'running', currentTime: 0 };
  const lines = FACES.map((f) => Object.keys(f));
  vi.stubGlobal('AudioBuffer', class { data: Float32Array; constructor(o: { length: number }) { this.data = new Float32Array(o.length); } getChannelData() { return this.data; } });
  const desk = {
    ctx,
    start: (buffer: AudioBuffer) => {
      const [face, line] = Array.from(buffer.getChannelData(0), (x) => Math.round(x * 32767));
      said.push([face, lines[face][line]]);
      let end = () => {};
      sources.push({ end: () => end() });
      return { src: { stop: () => { stopped++; }, addEventListener: (_: string, f: () => void) => { end = f; } }, gain: { gain: { setTargetAtTime() {} } } };
    },
  } as unknown as Desk;
  const load = async (face: number): Promise<Clips> => {
    fetched.push(face);
    return { rate: 32000, clips: new Map(lines[face].map((id, i) => [id, Int16Array.of(face, i)])) };
  };
  const settle = () => vi.advanceTimersByTimeAsync(0);
  let v: Voices;
  beforeEach(() => {
    vi.useFakeTimers();
    [said, stopped, sources, fetched] = [[], 0, [], []];
    ctx.state = 'running';
    v = new Voices(() => desk, load);
  });
  afterEach(() => vi.useRealTimers());

  it('keeps each clip as it was, without what lies between them', () => {
    const rate = 1000, all = Float32Array.from({ length: 200_000 }, (_, i) => Math.sin(i) * 1.02);
    const { clips } = cut(0, { buffer: { sampleRate: rate, getChannelData: () => all } as unknown as AudioBuffer, zero: 0.1 });
    expect([...clips.keys()]).toEqual(lines[0]);
    for (const [id, [start, length]] of Object.entries(FACES[0])) {
      const clip = clips.get(id)!, from = Math.round((0.1 + start) * rate);
      expect(Math.abs(clip.length - length * rate)).toBeLessThan(1);
      expect(clip.every((x, i) => Math.abs(x / 32767 - Math.max(-1, Math.min(1, all[from + i]))) < 1e-4)).toBe(true);
    }
  });
  it('keeps no more than two waiting, the latest', async () => {
    v.say(0, 's3'); await settle();
    for (const line of ['s4', 's5', 's6']) v.say(1, line);
    for (let i = 0; i < 4; i++) { sources.at(-1)!.end(); await settle(); }
    expect(said).toEqual([[0, 's3'], [1, 's5'], [1, 's6']]);
  });
  it('lets the urgent go first', async () => {
    v.say(0, 's3'); await settle();
    v.say(1, 's4');
    v.say(2, 'left1', { urgent: true }); await settle();
    expect(said).toEqual([[0, 's3'], [2, 'left1']]);
    expect(stopped).toBe(1);
    // the end of the one that was stopped changes nothing
    sources[0].end(); v.say(3, 's7'); await settle();
    expect(said).toHaveLength(2);
  });
  it('goes on when it is never told of the end, and drops what is stale', async () => {
    v.say(0, 's3'); await settle();
    v.say(0, 's4'); await vi.advanceTimersByTimeAsync(3000);
    expect(said).toEqual([[0, 's3'], [0, 's4']]);
    v.say(0, 's5');
    v.say(0, 't8'); await settle();
    const n = said.length;
    v.say(0, 's9'); vi.setSystemTime(Date.now() + 5000);
    sources.at(-1)!.end(); await settle();
    expect(said).toHaveLength(n);
  });
  it('takes another variant each time', async () => {
    for (let i = 0; i < 12; i++) { v.say(0, 'pass'); await settle(); sources.at(-1)!.end(); }
    expect(new Set(said.map(([, line]) => line)).size).toBeGreaterThan(1);
    for (let i = 1; i < said.length; i++) expect(said[i][1]).not.toBe(said[i - 1][1]);
  });
  it('fetches each voice once, and keeps four', async () => {
    v.prepare([0, 1, 2, 3]); v.prepare([0, 1, 2, 3]);
    expect(fetched).toEqual([0, 1, 2, 3]);
    v.prepare([4, 0]);
    expect(fetched).toEqual([0, 1, 2, 3, 4, 0]);
  });
  it('keeps the voices of all six at a table for six, and four again after it', async () => {
    const six = [0, 1, 2, 3, 4, 5];
    v.prepare(six); v.prepare(six);
    for (const f of [...six, ...six]) { v.say(f, 's3'); await settle(); sources.at(-1)!.end(); }
    expect(fetched).toEqual(six);
    v.prepare([0, 1, 2, 3]); v.prepare([4]);
    expect(fetched).toEqual([...six, 4]);
  });
  it('stays silent while the page sleeps, for unknown lines, and when a voice cannot be had', async () => {
    ctx.state = 'suspended'; v.say(0, 's3'); ctx.state = 'running';
    v.say(0, 'nothing like it'); await settle();
    expect(said).toEqual([]);
    let fail = true;
    v = new Voices(() => desk, (f) => (fail ? Promise.reject(new Error('offline')) : load(f)));
    v.say(0, 's3'); await settle();
    expect(said).toEqual([]);
    fail = false; await vi.advanceTimersByTimeAsync(5000);
    v.say(0, 's3'); await settle();
    expect(said).toEqual([[0, 's3']]);
  });
});
