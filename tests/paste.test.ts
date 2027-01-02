// The link of an invitation in the middle of what a chat copies.
import { expect, test, vi } from 'vitest';
import { invitationIn } from '../src/ui/chat';

vi.stubGlobal('window', globalThis);
const MARK = 'Abcdefghij_-0123456789';

test('an invitation is found in what a chat copies', () => {
  const hash = `#r=${MARK}`;
  expect(invitationIn(`https://boyugou.github.io/guandan/play/${hash}`)).toEqual({ hash });
  expect(invitationIn(`来打掼蛋，打开链接就能加入。https://example.org/${hash} 快来`)).toEqual({ hash });
  expect(invitationIn('http://192.168.1.20:8080/#join')).toEqual({ href: 'http://192.168.1.20:8080/#join' });
  expect(invitationIn('http://10.0.0.7:8080')).toEqual({ href: 'http://10.0.0.7:8080/#join' });
});
test('anything else is none', () => {
  for (const text of ['', '你好', 'https://example.org/', `${'#r='}${MARK}x`, '#r=short', 'http://8.8.8.8/#join', 'http://192.168.1.20.example.org/#join', 'javascript:alert(1)//#join']) expect(invitationIn(text), text).toBeNull();
});
