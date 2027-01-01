import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import index from '../src/assets/voices/index.json';
import { callOf, lineFor, lineOf } from '../src/audio/calls';
import type { Desk } from '../src/audio/desk';
import { phrase } from '../src/audio/qin';
import { dice } from '../src/audio/studio';
import { RECORDED } from '../src/audio/sounds';
import { findBlip, type Cut, type Sprite } from '../src/audio/sprite';
import { Voices } from '../src/audio/voice';
import { Kind, PASS, type Move } from '../src/engine/engine';
import { PHRASES } from '../src/ui/words';

const say = (kind: Kind, key: number, n: number, level = 0) => callOf({ kind, key, cards: Array(n).fill(0) } as Move, level);

describe('callOf', () => {
  it('reads every rank', () => {
    const level = 12; // the ace, so that no lower rank is taken out of its place
    expect(Array.from({ length: 12 }, (_, k) => say(Kind.Single, k, 1, level))).toEqual(['二', '三', '四', '五', '六', '七', '八', '九', '十', 'J', 'Q', 'K']);
    expect([13, 14, 15].map((k) => say(Kind.Single, k, 1, level))).toEqual(['A', '小王', '大王']);
  });
  it('calls a level card by what is printed on it', () => {
    for (const [level, name] of [[0, '二'], [6, '八'], [8, '十'], [9, 'J'], [12, 'A']] as const) {
      expect(say(Kind.Single, 13, 1, level)).toBe(name);
      expect(say(Kind.Pair, 13, 2, level)).toBe(`对${name}`);
      expect(say(Kind.Triple, 13, 3, level)).toBe(`三个${name}`);
      expect(say(Kind.Bomb, 13, 4, level)).toBe(`四个${name} 炸弹`);
    }
  });
  it('knows all kinds', () => {
    expect(say(Kind.Pair, 1, 2)).toBe('对三');
    expect(say(Kind.Pair, 0, 2, 5)).toBe('对二');
    expect(say(Kind.Pair, 14, 2)).toBe('对小王');
    expect(say(Kind.Pair, 15, 2)).toBe('对大王');
    expect(say(Kind.Triple, 6, 3)).toBe('三个八');
    expect(say(Kind.FullHouse, 6, 5)).toBe('三带二');
    expect(say(Kind.Straight, 0, 5)).toBe('顺子');
    expect(say(Kind.Tube, 3, 6)).toBe('三连对');
    expect(say(Kind.Plate, 3, 6)).toBe('钢板');
    expect(say(Kind.Bomb, 7, 5)).toBe('五个九 炸弹');
    expect(say(Kind.Bomb, 11, 10)).toBe('十个K 炸弹');
    expect(say(Kind.StraightFlush, 9, 5)).toBe('同花顺');
    expect(say(Kind.JokerBomb, 0, 4)).toBe('四大天王');
    expect(say(Kind.Tribute, 3, 1)).toBe('还贡');
    expect(callOf(PASS, 0)).toBe('不要');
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
    const wanted = new Set(['wind', 'resist', 'won', 'lost', 'ally', 'cross', 'think', ...PHRASES.map((_, i) => `say${i}`), ...Array.from({ length: 10 }, (_, n) => `left${n + 1}`)]);
    for (const level of [0, 8, 12]) for (const [kind, key, n] of MOVES) wanted.add(lineOf({ kind, key, cards: Array(n).fill(0) } as Move, level));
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
    for (const p of PHRASES) expect(script).toContain(`("${p}", `);
  });
  it('are found again from the words', () => {
    for (const [kind, key, n] of MOVES) {
      const m = { kind, key, cards: Array(n).fill(0) } as Move;
      expect(lineFor(callOf(m, 5))).toBe(lineOf(m, 5));
    }
    expect(lineFor('小明，还剩两张')).toBe('left2');
    expect(lineFor('小明，还剩27张')).toBeUndefined();
    expect(lineFor('别的话')).toBeUndefined();
  });
  it('are measured from the blip, wherever the decoder puts it', () => {
    const d = new Float32Array(32000).map((_, i) => (i >= 5000 && i < 5064 ? 0.8 : i < 5000 ? 0.001 : 0.5 * +(i > 20000)));
    expect(findBlip(d, 32000)).toBeCloseTo(5000 / 32000, 5);
  });
});

it('plays phrases that fit the strings and come to rest', () => {
  for (let seed = 0; seed < 300; seed++) {
    const { notes, rest } = phrase(dice(seed));
    const tune = notes.filter((n) => n.gain !== 0.5);
    expect(tune.length).toBeGreaterThan(1);
    expect(rest - tune.at(-1)!.at).toBeGreaterThan(4);
    for (const n of notes) {
      expect([0, 2, 5, 7, 9]).toContain(n.pitch % 12);
      expect(n.pitch).toBeLessThanOrEqual(41);
    }
    expect([0, 5, 7]).toContain(tune.at(-1)!.pitch % 12);
  }
});

it('does nothing, quietly, where there is no sound', async () => {
  const a = await import('../src/audio/index');
  a.wake();
  a.setVolume(1, 1, 1);
  a.play('bomb');
  a.speak('对三');
  a.say(3, PASS);
  a.prepare([0, 1, 2, 3]);
  a.ambience(true);
  a.music(true);
  a.music(false);
});

describe('say', () => {
  let said: [face: number, line: string][], stopped: number, sources: { end(): void }[], fetched: number[];
  const ctx = { state: 'running', currentTime: 0 };
  const lineAt = (face: number, from: number) => Object.entries(FACES[face]).find(([, [start]]) => start === from)![0];
  const faces = new Map<AudioBuffer, number>();
  const desk = {
    ctx,
    start: (buffer: AudioBuffer, _: number, o: { from: number }) => {
      const face = faces.get(buffer)!;
      said.push([face, lineAt(face, o.from)]);
      let end = () => {};
      sources.push({ end: () => end() });
      return { src: { stop: () => { stopped++; }, addEventListener: (_: string, f: () => void) => { end = f; } }, gain: { gain: { setTargetAtTime() {} } } };
    },
  } as unknown as Desk;
  const load = async (face: number): Promise<Sprite> => {
    fetched.push(face);
    const buffer = {} as AudioBuffer;
    faces.set(buffer, face);
    return { buffer, zero: 0 };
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
