import { signal } from '@preact/signals';
import { afterEach, expect, test, vi } from 'vitest';
import { block, tabMutes } from '../src/mutes';
import { Voice } from '../src/net/voice';

afterEach(() => vi.unstubAllGlobals());

test('text and voice mutes survive a reload independently, including a change of mind', () => {
  const tab = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => tab.get(key) ?? null,
    setItem: (key: string, value: string) => tab.set(key, value),
    removeItem: (key: string) => tab.delete(key),
  });
  const text = tabMutes('guandan.silenced');
  const voice = tabMutes('guandan.muted');
  block('c', true);
  expect([...tabMutes('guandan.blocked').value]).toEqual(['c']);
  block('c', false);
  expect(tab.has('guandan.blocked')).toBe(false);
  text.value = new Set(['a']);
  voice.value = new Set(['b']);
  expect([...tabMutes('guandan.silenced').value]).toEqual(['a']);
  expect([...tabMutes('guandan.muted').value]).toEqual(['b']);
  voice.value = new Set();
  expect(tabMutes('guandan.muted').value.size).toBe(0);
  expect([...tabMutes('guandan.silenced').value]).toEqual(['a']);
});

test('denying browser storage still allows muting and unmuting on the page', () => {
  const deny = () => { throw new Error('storage disabled'); };
  vi.stubGlobal('sessionStorage', { getItem: deny, setItem: deny, removeItem: deny });
  const voice = tabMutes('guandan.muted');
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
