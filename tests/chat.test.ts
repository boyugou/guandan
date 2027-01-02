// The browsers inside chat apps close their page when one goes back to the chat.
import { expect, test } from 'vitest';
import { inChat } from '../src/ui/chat';

test('the browsers inside chat apps are known, and those of their own are not', () => {
  expect(inChat('Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 MicroMessenger/8.0.50(0x1800323c) NetType/WIFI')).toBe(true);
  expect(inChat('Mozilla/5.0 (Linux; Android 13) MQQBrowser/6.2 TBS/046 Mobile Safari/537.36 V1_AND_SQ_9.0.8 QQ/9.0.8 NetType/WIFI')).toBe(true);
  expect(inChat('Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 Weibo (iPhone15,2__weibo__14.1.0)')).toBe(true);
  expect(inChat('Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 MQQBrowser/14.5 Mobile Safari/537.36')).toBe(false);
  expect(inChat('Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15')).toBe(false);
});
