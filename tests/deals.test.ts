import { beforeEach, expect, test, vi } from 'vitest';

/** The locks of a browser that is so busy that it hands out a free one only after `late` ms. */
function browser(late: number, elsewhere: boolean) {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  vi.stubGlobal('addEventListener', () => {});
  let held = elsewhere;
  vi.stubGlobal('navigator', { locks: {
    query: async () => ({ held: held ? [{ name: 'guandan.deals' }] : [], pending: [] }),
    request: (_: string, { signal }: LockOptions, hold: () => Promise<void>) => new Promise<void>((done, fail) => {
      signal!.addEventListener('abort', () => fail(new DOMException('', 'AbortError')));
      if (!elsewhere) setTimeout(() => signal!.aborted || (held = true, void hold().then(() => (held = false, done()))), late);
    }),
  } });
}
beforeEach(() => void vi.resetModules());

test('a busy device that hands out the lock late is not taken for another page', async () => {
  browser(1200, false);
  const { claim } = await import('../src/deals');
  expect(await claim()).toBe(true);
});
test('another page that has the lock is noticed', async () => {
  browser(0, true);
  const { claim } = await import('../src/deals');
  expect(await claim()).toBe(false);
});
