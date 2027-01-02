import { expect, test } from 'vitest';
// @ts-expect-error a script without types
import { reportTo } from '../scripts/report.mjs';

test('the page for reports is given from outside, and nothing but a plain address is taken', () => {
  expect(reportTo('')).toBe('');
  expect(reportTo(' https://support.example.org/ ')).toBe('https://support.example.org/');
  for (const x of ['http://a.b/', 'https://a.b', 'https://a.b/?x', 'javascript:alert(1)//', '"><script>']) expect(() => reportTo(x)).toThrow();
});
