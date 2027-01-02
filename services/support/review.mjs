// Operator only. Access is through the owner's authenticated CLI, never a public HTTP handler.
// Responses are plain text. A writer cannot change the original case or extend its expiry.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { includesPrivateData } from './public/guard.js';

function review() {
  const [mode, command = 'list', extra] = process.argv.slice(2);
  const write = command === 'reply';
  if (!['--remote', '--local'].includes(mode) || extra !== undefined || (!write && command !== 'list'))
    throw new Error('Use --local or --remote followed by list or reply. Supply the receipt and reply through stdin.');
  const id = process.env.GUANDAN_INBOX_ID;
  if (mode === '--remote' && !/^[a-f0-9]{32}$/.test(id ?? '')) throw new Error('Set GUANDAN_INBOX_ID to the dedicated support namespace.');
  const auth = mode === '--remote' ? ['--namespace-id', id, '--remote']
    : ['--binding', 'INBOX', '--local', ...(process.env.SUPPORT_LOCAL ? ['--persist-to', process.env.SUPPORT_LOCAL] : [])];
  const kv = (op, ...args) => {
    try {
      return execFileSync('wrangler', ['kv', 'key', op, ...args, ...auth], {
        cwd: import.meta.dirname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
        // Wrangler can copy KV results, including reports and receipts, into its own debug files.
        env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_WRITE_LOGS: 'false', WRANGLER_LOG_SANITIZE: 'true' },
      });
    } catch { throw new Error('KV unavailable. Check the account, binding and connection.'); }
  };
  const read = (name) => {
    try { return JSON.parse(kv('get', name, '--text')); }
    catch { throw new Error('Case unavailable. Refresh the inbox.'); }
  };
  if (!write) {
    const keys = JSON.parse(kv('list'));
    const names = new Set(keys.map((k) => k.name));
    const pending = keys.filter(({ name }) => name.startsWith('case:') && !names.has(name.replace(/^case:/, 'reply:')));
    console.log(pending.length + ' open');
    for (const { name } of pending) {
      const { kind, message, lang, created, expiration } = read(name);
      console.log(JSON.stringify({ receipt: name.slice(5), kind, lang, message, created: new Date(created * 1000), expires: new Date(expiration * 1000) }));
    }
    return;
  }
  const [receipt, ...lines] = readFileSync(0, 'utf8').split(/\r?\n/);
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(receipt)) throw new Error('First line must be the receipt.');
  const text = lines.join('\n').trim();
  if (!text || [...text].length > 500 || includesPrivateData(text)) throw new Error('Provide a plain reply of 1–500 characters without contact details, identifiers or links.');
  const { expiration } = read('case:' + receipt);
  if (!Number.isSafeInteger(expiration) || expiration <= Date.now() / 1000 + 65) throw new Error('Case expired or about to expire.');
  const folder = mkdtempSync(join(tmpdir(), 'guandan-reply-'));
  try {
    const file = join(folder, 'reply');
    writeFileSync(file, text, { mode: 0o600 });
    kv('put', 'reply:' + receipt, '--path', file, '--expiration', String(expiration));
    console.log('Reply saved for the original receipt.');
  } finally { rmSync(folder, { recursive: true, force: true }); }
}
try { review(); } catch (e) { console.error(e instanceof SyntaxError ? 'Could not read inbox.' : e.message); process.exitCode = 1; }
