// A match with friends and one alone do not take each other's place.
import { expect, test } from 'vitest';
import { keep, loses, moved, withFriends, type Kept } from '../src/ui/kept';

const match = (at: number, friends: boolean) => ({ v: 1, at, friends, chairs: [] }) as unknown as Kept;
const F = match(1, true), A = match(2, false);

test('one of each kind is kept', () => {
  expect(keep([F, null], A, false)).toEqual([A, F]);
  expect(keep([A, F], match(3, true), false)).toEqual([match(3, true), A]);
  expect(keep([A, F], match(3, false), false)).toEqual([match(3, false), F]);
});
test('a match that goes on leaves the other one alone', () => {
  expect(keep([A, F], match(3, false), true)).toEqual([match(3, false), F]);
  // a friend has come into a match that was begun alone
  expect(keep([A, null], match(3, true), true)).toEqual([match(3, true), null]);
});
test('one that is over is gone, and the next one at that table keeps the other', () => {
  const after = keep([A, F], null, true);
  expect(after).toEqual([null, F]);
  expect(keep(after, match(4, false), false)).toEqual([match(4, false), F]);
  expect(keep(after, match(4, true), false)).toEqual([match(4, true), null]);
});
test('what an older version kept is known by who sits there', () => {
  const old = (host: boolean) => ({ v: 1, chairs: [{ person: { host: true } }, { person: { host } }] }) as unknown as Kept;
  expect([withFriends(old(false)), withFriends(old(true))]).toEqual([true, false]);
});
test('a match knows that its room was closed, or has another link, and no other match does', () => {
  const at = (d: string) => ({ ...F, room: { kty: 'EC', d } });
  expect(moved([at('a'), A], { d: 'a', kty: 'EC' }, null)).toEqual([{ ...F, room: null }, A]);
  expect(moved([A, at('a')], { d: 'a' }, { kty: 'EC', d: 'b' })).toEqual([A, at('b')]);
  expect(moved([A, at('b')], { d: 'a' }, null)).toEqual([A, at('b')]);
  expect(moved([at('a'), null], null, null)).toEqual([at('a'), null]);
});
test('a match that would be lost by another one is known before it begins', () => {
  const F2 = match(4, true);
  // a friend came to the match alone: now there are two with friends
  const both = keep([A, F], F2, true);
  expect(both).toEqual([F2, F]);
  // one of them goes when one alone is begun
  expect(loses(both, false)).toEqual([F]);
  expect(loses([A, F], false)).toEqual([A]);
  expect(loses([A, null], true)).toEqual([]);
});
