import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callOf } from '../src/audio/calls';
import { phrase } from '../src/audio/qin';
import { dice } from '../src/audio/studio';
import { merit } from '../src/audio/voice';
import { Kind, PASS, type Move } from '../src/engine/engine';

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
    for (let i = 0; i < 20; i++) expect(['不要', '过']).toContain(callOf(PASS, 0));
  });
});

it('prefers a good Mandarin voice on the device', () => {
  const v = (name: string, lang = 'zh-CN', localService = true) => ({ name, lang, localService });
  const order = [v('Lili (Premium)'), v('Tingting (Enhanced)'), v('Tingting'), v('Google 普通话', 'zh-CN', false), v('Eddy', 'zh-CN')].map(merit);
  expect(order.every((m) => m > 0)).toBe(true);
  expect(order[0]).toBeGreaterThan(order[1]);
  expect(order[1]).toBeGreaterThan(order[2]);
  expect(order[2]).toBeGreaterThan(Math.max(order[3], order[4]));
  for (const no of [v('Samantha', 'en-US'), v('Sinji', 'zh-HK'), v('Meijia', 'zh_TW'), v('Google 粤語', 'zh-HK', false)]) expect(merit(no)).toBe(-1);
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
  a.music(true);
  a.music(false);
});

describe('speak', () => {
  let said: string[], current: { onend?: () => void } | null, cancelled: number;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
    [said, current, cancelled] = [[], null, 0];
    vi.stubGlobal('SpeechSynthesisUtterance', class { onend?: () => void; constructor(public text: string) {} });
    vi.stubGlobal('speechSynthesis', {
      getVoices: () => [{ name: 'Tingting', lang: 'zh-CN', localService: true }],
      speak: (u: { text: string; onend?: () => void }) => { said.push(u.text); current = u; },
      cancel: () => { cancelled++; },
    });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('keeps no more than two waiting, the latest', async () => {
    const { speak } = await import('../src/audio/voice');
    speak('一'); vi.advanceTimersByTime(1);
    for (const t of ['二', '三', '四']) speak(t);
    for (let i = 0; i < 4; i++) current!.onend?.();
    expect(said).toEqual(['一', '三', '四']);
  });
  it('lets the urgent go first', async () => {
    const { speak } = await import('../src/audio/voice');
    speak('一'); vi.advanceTimersByTime(1);
    speak('二');
    speak('三', { urgent: true }); vi.advanceTimersByTime(100);
    expect(said).toEqual(['一', '三']);
    expect(cancelled).toBe(1);
  });
  it('goes on when a browser forgets to say that it is done, and drops what is stale', async () => {
    const { speak } = await import('../src/audio/voice');
    speak('一'); vi.advanceTimersByTime(1);
    speak('二'); vi.advanceTimersByTime(3000);
    expect(said).toEqual(['一', '二']);
    speak('三个八'); vi.setSystemTime(Date.now() + 5000);
    current!.onend?.();
    speak('四'); vi.advanceTimersByTime(1);
    expect(said).toEqual(['一', '二', '四']);
  });
  it('is silent without a Chinese voice', async () => {
    vi.stubGlobal('speechSynthesis', { getVoices: () => [{ name: 'Samantha', lang: 'en-US', localService: true }], speak: () => said.push('x') });
    const { speak } = await import('../src/audio/voice');
    speak('一'); vi.advanceTimersByTime(100);
    expect(said).toEqual([]);
  });
});
