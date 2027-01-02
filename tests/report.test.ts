import { expect, test } from 'vitest';
// @ts-expect-error a script without types
import { reportTo } from '../scripts/report.mjs';

test('the address for reports comes from outside, and nothing but an address is taken', () => {
  expect(reportTo('')).toBe('');
  expect(reportTo(' report@example.org ')).toBe('report@example.org');
  for (const x of ['report', 'a@b', 'a@b.c?cc=d@e.f', '"><script>@x.org']) expect(() => reportTo(x)).toThrow();
});
