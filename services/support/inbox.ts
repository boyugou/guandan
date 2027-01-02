import { includesPrivateData } from './public/guard.js';

// The only persistent service. No email, automatic attachment, account, lookup by player or public read API.
export const lifetime = 14 * 24 * 60 * 60;
const categories = ['conduct', 'voice', 'name', 'privacy', 'connection', 'other'];
const code = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const limit = 4096;

interface Inbox {
  put(key: string, body: string, options: { expiration: number }): Promise<void>;
  get(key: string): Promise<string | null>;
  delete(key: string): Promise<void>;
}
type Rate = { limit(input: { key: string }): Promise<{ success: boolean }> };
export interface Bindings { INBOX: Inbox; SUBMIT: Rate; RECEIPTS: Rate }

function result(status: number, data: Record<string, unknown> = {}) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' } });
}

async function read(request: Request): Promise<Record<string, unknown> | null> {
  if (!request.body || Number(request.headers.get('Content-Length')) > limit) return null;
  const buffer = new Uint8Array(limit);
  const reader = request.body.getReader();
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value.length + length > limit) {
      void reader.cancel().catch(() => {});
      return null;
    }
    buffer.set(value, length);
    length += value.length;
  }
  try {
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, length)));
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch { return null; }
}

export async function handle(request: Request, env: Bindings): Promise<Response> {
  const url = new URL(request.url);
  const action = url.pathname;
  if (url.search || !['/submit', '/status', '/erase'].includes(action)) return result(404);
  if (request.method !== 'POST') return result(405);
  if (request.headers.get('Origin') !== url.origin || request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') return result(403);
  const address = request.headers.get('CF-Connecting-IP');
  const rate = action === '/submit' ? env.SUBMIT : env.RECEIPTS;
  if (address && !(await rate.limit({ key: address })).success) return result(429);
  const data = await read(request);
  if (!data) return result(400);
  if (action === '/submit') {
    const { kind, lang, message } = data;
    if (Object.keys(data).length !== 3 || typeof kind !== 'string' || !categories.includes(kind)
      || (lang !== 'zh' && lang !== 'en') || typeof message !== 'string' || !message.trim() || [...message].length > 500) return result(400);
    if (includesPrivateData(message)) return result(422);
    const receipt = crypto.randomUUID();
    const created = Math.floor(Date.now() / 1000);
    const expiration = created + lifetime;
    await env.INBOX.put('case:' + receipt, JSON.stringify({ kind, lang, message, created, expiration }), { expiration });
    return result(201, { receipt, expiration });
  }

  const { receipt } = data;
  if (Object.keys(data).length !== 1 || typeof receipt !== 'string' || !code.test(receipt)) return result(400);
  const key = 'case:' + receipt;
  const answer = 'reply:' + receipt;
  if (action === '/erase') {
    await Promise.all([env.INBOX.delete(key), env.INBOX.delete(answer)]);
    return result(200, { erased: true });
  }
  const record = await env.INBOX.get(key);
  if (!record) return result(404);
  const { expiration } = JSON.parse(record);
  if (!Number.isFinite(expiration) || expiration * 1000 <= Date.now()) return result(404);
  const reply = await env.INBOX.get(answer);
  return result(200, { expiration, reply });
}
