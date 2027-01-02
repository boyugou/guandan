import { signal } from '@preact/signals';
import { afterEach, expect, test, vi } from 'vitest';
import { block, HOLDS, kept } from '../src/mutes';
import { atTable, Voice } from '../src/net/voice';

afterEach(() => vi.unstubAllGlobals());

test('text and voice mutes survive a reload and a new tab independently, including a change of mind', () => {
  const tab = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => tab.get(key) ?? null,
    setItem: (key: string, value: string) => tab.set(key, value),
    removeItem: (key: string) => tab.delete(key),
  });
  block('c', true);
  expect([...kept('guandan.blocked').value]).toEqual(['c']);
  block('c', false);
  expect(tab.has('guandan.blocked')).toBe(false);
  const text = kept('guandan.blocked');
  const voice = kept('guandan.muted');
  text.value = new Set(['a']);
  voice.value = new Set(['b']);
  expect([...kept('guandan.blocked').value]).toEqual(['a']);
  expect([...kept('guandan.muted').value]).toEqual(['b']);
  voice.value = new Set();
  expect(kept('guandan.muted').value.size).toBe(0);
  expect([...kept('guandan.blocked').value]).toEqual(['a']);
  tab.set('guandan.blocked', JSON.stringify({ at: Date.now() - HOLDS - 1, ids: ['a'] }));
  expect(kept('guandan.blocked').value.size).toBe(0);
});

test('denying browser storage still allows muting and unmuting on the page', () => {
  const deny = () => { throw new Error('storage disabled'); };
  vi.stubGlobal('localStorage', { getItem: deny, setItem: deny, removeItem: deny });
  const voice = kept('guandan.muted');
  voice.value = new Set(['a']);
  expect(voice.value.has('a')).toBe(true);
  voice.value = new Set();
  expect(voice.value.size).toBe(0);
});

test('a receiver waits for a badge and the mute follows its player to another seat', () => {
  vi.stubGlobal('addEventListener', vi.fn());
  vi.stubGlobal('document', { addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal('removeEventListener', vi.fn());
  vi.stubGlobal('navigator', {});
  const seats = signal(['me', '', 'b', 'c']);
  const places = signal([0, 1, 2, 3]);
  const voice = new Voice((s) => seats.value[s], () => ({ mine() {}, ready: () => true, close() {} }), (s) => ({ place: places.value[s], loud: true }));
  try {
    expect(voice.muted.value.has(1)).toBe(true);
    seats.value = ['me', 'a', 'b', 'c'];
    expect([0, 1, 2, 3].some((s) => voice.muted.value.has(s))).toBe(false);
    voice.mute(1);
    expect([...voice.muted.value].filter((s) => s < 4)).toEqual([1]);
    seats.value = ['me', 'b', 'a', 'c'];
    expect([...voice.muted.value].filter((s) => s < 4)).toEqual([2]);
    voice.mute(2);
    expect([0, 1, 2, 3].some((s) => voice.muted.value.has(s))).toBe(false);
    voice.mute(3);
    block('a', true);
    voice.mute(2); // an ear button cannot override a block
    expect([...voice.muted.value].filter((s) => s < 4)).toEqual([2, 3]);
    seats.value = ['me', 'a', 'b', 'c'];
    expect([...voice.muted.value].filter((s) => s < 4)).toEqual([1, 3]);
    places.value = [0, 1, 1, 3];
    expect([...voice.muted.value].filter((s) => s < 4)).toEqual([1, 2, 3]);
    block('a', false);
    expect([...voice.muted.value].filter((s) => s < 4)).toEqual([3]);
    voice.mute(3);
  } finally {
    block('a', false);
    voice.close();
  }
});

test('who has lost the seat and still holds the line neither speaks nor hears', () => {
  vi.stubGlobal('addEventListener', vi.fn());
  vi.stubGlobal('removeEventListener', vi.fn());
  vi.stubGlobal('document', { addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('Audio', class { play = async () => {}; pause() {} });
  vi.stubGlobal('MediaStream', class {});
  const line = (who: string) => ({
    open: true,
    voices: [0, 1, 2].map((i) => ({ receiver: { track: `${who}${i}` }, sender: { track: null as unknown, async replaceTrack(t: unknown) { this.track = t; } } })),
  });
  const lines = new Map([[1, line('a')], [2, line('b')]]);
  const seats = new Map([[1, 1], [2, 2]]);
  const web = { direct: (no: number) => lines.get(no), numbers: () => [...lines.keys()], voice() {}, onvoice: (_: number, __: string) => {}, ondirect() {} };
  const door = { seats: () => seats, onseats() {} };
  const voice = atTable(web as never, door as never, () => 0, (s) => `p${s}`, (s) => ({ place: s, loud: true }), () => {});
  const hears = (no: number) => lines.get(no)!.voices.map((v) => v.sender.track).filter(Boolean);
  try {
    web.onvoice(1, '{"on":true}');
    web.onvoice(2, '{"on":true}');
    expect([hears(1), hears(2)]).toEqual([['b0'], ['a0']]);
    expect([...voice.open.value]).toEqual([1, 2]);
    seats.delete(2);
    door.onseats();
    expect([hears(1), hears(2)]).toEqual([[], []]);
    expect([...voice.open.value]).toEqual([1]);
  } finally {
    voice.close();
  }
});
