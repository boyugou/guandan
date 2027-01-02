import { expect, test, vi } from 'vitest';
import { handle, lifetime, type Bindings } from '../services/support/inbox';
import { includesPrivateData } from '../services/support/public/guard.js';

const origin = 'https://support.invalid';
const details = { kind: 'conduct', lang: 'en', message: 'A player repeatedly insulted our team during the game.' };
const post = (path: string, body: unknown, from = origin) => new Request(origin + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json', Origin: from, 'CF-Connecting-IP': '192.0.2.42', Cookie: 'ignored=yes' }, body: JSON.stringify(body),
});

function inbox() {
  const values = new Map<string, string>();
  const expiry = new Map<string, number>();
  const allow = () => ({ limit: vi.fn(async (_: { key: string }) => ({ success: true })) });
  const env: Bindings = {
    INBOX: {
      put: async (key, data, { expiration }) => { values.set(key, data); expiry.set(key, expiration); },
      get: async (key) => values.get(key) ?? null,
      delete: async (key) => { values.delete(key); },
    },
    SUBMIT: allow(), RECEIPTS: allow(),
  };
  return { values, expiry, env, ask: (path: string, body: unknown) => handle(post(path, body), env) };
}

test('the worker stores only the previewed fields and expiry metadata, never exposes the original text, and erases the reply too', async () => {
  const { ask, values, expiry } = inbox();
  const result = await ask('/submit', details);
  expect(result.status).toBe(201);
  expect(result.headers.get('Cache-Control')).toBe('no-store');
  const { receipt, expiration } = await result.json();
  const key = 'case:' + receipt;
  expect(expiry.get(key)).toBe(expiration);
  expect(lifetime).toBe(14 * 86400);
  expect(JSON.parse(values.get(key)!)).toEqual({ ...details, created: expiration - lifetime, expiration });
  expect(await (await ask('/status', { receipt })).json()).toEqual({ expiration, reply: null });
  const reply = 'Thank you. We have reviewed your report.';
  values.set('reply:' + receipt, reply);
  expect(await (await ask('/status', { receipt })).json()).toEqual({ expiration, reply });
  expect((await ask('/erase', { receipt })).status).toBe(200);
  expect(values.size).toBe(0);
  expect((await ask('/status', { receipt })).status).toBe(404);
});

test('deny foreign forms, unapproved fields, bulk requests, admin routes and URLs with identifiers', async () => {
  const { ask, env, values } = inbox();
  expect((await handle(post('/submit', details, 'https://other.invalid'), env)).status).toBe(403);
  for (const data of [null, { ...details, room: 'secret' }, { ...details, name: 'name' }, { ...details, message: ' ' }, { ...details, message: 'a'.repeat(4100) }, { ...details, lang: 'xx' }]) {
    expect((await ask('/submit', data)).status).toBe(400);
  }
  for (const path of ['/list', '/reply', '/status?code=1', '/inbox']) expect((await ask(path, {})).status).toBe(404);
  expect((await handle(new Request(origin + '/status'), env)).status).toBe(405);
  env.SUBMIT.limit = async () => ({ success: false });
  expect((await ask('/submit', details)).status).toBe(429);
  expect(values.size).toBe(0);
});

test('both the preview and the inbox reject recognizable invite, network, credential and contact strings', async () => {
  const { ask, values } = inbox();
  for (const message of ['#r=AAAAAAAAAAAAAAAAAAAAAA', '请看 ＃ｒ＝ 房间', 'wss://test.invalid', 'ip 192.0.2.19', '2001:db8::42', 'a@example.org', '+1 (555) 012-3456', '12'.repeat(16), 'a\u202eb']) {
    expect(includesPrivateData(message)).toBe(true);
    expect((await ask('/submit', { ...details, message })).status).toBe(422);
  }
  expect(values.size).toBe(0);
  expect(includesPrivateData('我想删除旧的联机反馈。')).toBe(false);
  expect(includesPrivateData('receipt ' + crypto.randomUUID())).toBe(true);
  expect(includesPrivateData(details.message)).toBe(false);
});
