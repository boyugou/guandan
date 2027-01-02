import { expect, test } from 'vitest';
import { routeOf } from '../src/net/direct';

const host = (address?: string) => ({ type: 'host', address });

test('one network is said only where the addresses show it', () => {
  expect(routeOf(host('192.168.1.5'), host('192.168.1.9'))).toBe('near');
  expect(routeOf(host(), host('0f3a.local'))).toBe('near');
  expect(routeOf(host('2001:db8:1:2::5'), host('2001:db8:1:2:aaaa:bbbb:cccc:dddd'))).toBe('near');
  expect(routeOf(host('fd00::5'), host('fd00:0:0:0:1::9'))).toBe('near');
  expect(routeOf(host('2001:db8:1:2::5'), host('2001:db8:1:3::5'))).toBe('direct');
  // Tailscale, and what a browser does not tell
  expect(routeOf(host('100.64.0.1'), host('100.64.0.2'))).toBe('direct');
  expect(routeOf(host(), host())).toBe('direct');
  expect(routeOf(host('192.168.1.5'), { type: 'prflx', address: '192.168.1.9' })).toBe('direct');
  expect(routeOf({ type: 'srflx', address: '1.2.3.4' }, host('192.168.1.9'))).toBe('direct');
  expect(routeOf({ type: 'relay' }, host('192.168.1.9'))).toBe('relay');
});
