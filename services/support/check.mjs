// Only ever sends synthetic examples to a loopback Workers runtime.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { browser } from '../../tests/browser/player.mjs';

const where = await browser();
const url = 'http://127.0.0.1:' + Number(process.env.SUPPORT_PORT ?? '8787');
try {
  for (const en of [false, true]) {
    const context = await where.newContext({ viewport: en ? { width: 375, height: 780 } : { width: 390, height: 844 }, colorScheme: en ? 'dark' : 'light' });
    const page = await context.newPage();
    const errors = [], posts = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (request) => {
      if (new URL(request.url()).origin !== url) errors.push('unexpected third-party request');
      if (request.method() === 'POST') posts.push(request);
    });
    const shot = async (name) => {
      if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + (en ? 'en-' : 'zh-') + name + '.png', fullPage: true });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    };
    await page.goto(url + (en ? '/en/' : '/') + '#conduct');
    page.setDefaultTimeout(6500);
    const el = (id) => page.locator('#' + id);
    assert.equal(await el('kind').inputValue(), 'conduct');
    await shot('report');
    await page.locator('details summary').click();
    const help = await page.locator('details').innerText();
    assert.match(help, en ? /1\.1\.0.*Close room.*1\.2\.0.*New link.*waiting/ : /1\.1\.0.*关闭房间.*1\.2\.0.*换新链接.*排队/);
    await shot('safety');
    await page.locator('details summary').click();
    for (const secret of ['#r=AAAAAAAAAAAAAAAAAAAAAA', 'http://192.0.2.45:8899/#join', '192.0.2.33', 'someone@example.org']) {
      await el('message').fill(secret);
      await el('preview').click();
      assert(await el('review').isHidden());
      assert(await el('notice').textContent());
    }
    const text = en ? 'A guest kept posting insults. I blocked the player.' : '有人在聊天时多次辱骂其他玩家。我已经屏蔽对方。';
    await el('message').fill(text);
    await el('preview').click();
    await shot('preview');
    assert.equal(await el('body').textContent(), text);
    await el('edit').click();
    assert.equal(await el('message').inputValue(), text);
    await el('preview').click();
    assert.equal(posts.length, 0);
    const click = async (id, path, status) => {
      const [resp] = await Promise.all([page.waitForResponse((r) => r.url() === url + path), el(id).click()]);
      assert.equal(resp.status(), status, 'unexpected result at ' + path);
      assert.equal(resp.headers()['cache-control'], 'no-store');
      const req = posts.at(-1);
      assert(!req.headers().referer && !req.headers().cookie);
      return resp;
    };
    await click('submit', '/submit', 201);
    assert.deepEqual(posts.at(-1).postDataJSON(), { lang: en ? 'en' : 'zh', kind: 'conduct', message: text });
    await el('received').waitFor();
    const receipt = await el('receipt').textContent();
    assert.match(receipt, /^[a-f0-9-]{36}$/);
    assert(!page.url().includes(receipt));
    assert(await page.evaluate(() => localStorage.length === 0 && sessionStorage.length === 0));
    await page.reload();
    assert.equal(await el('message').inputValue(), '');
    await el('lookup').click();
    await el('code').fill(receipt);
    const status = await (await click('check', '/status', 200)).json();
    assert.deepEqual(Object.keys(status).sort(), ['expiration', 'reply']);
    assert(status.expiration - Date.now() / 1000 > 13 * 24 * 3600 && status.expiration - Date.now() / 1000 <= 14 * 24 * 3600);
    await el('answer').waitFor();
    if (process.env.SUPPORT_LOCAL) {
      const operator = (args, input = '') => {
        const logs = mkdtempSync(join(tmpdir(), 'guandan-check-'));
        try {
          const output = execFileSync(process.execPath, ['review.mjs', '--local', ...args], {
            cwd: import.meta.dirname, encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'],
            env: { ...process.env, WRANGLER_LOG_PATH: logs, WRANGLER_WRITE_LOGS: 'true' },
          });
          assert.equal(readdirSync(logs).length, 0, 'operator commands must disable Wrangler disk logs');
          return output;
        } finally { rmSync(logs, { recursive: true, force: true }); }
      };
      assert(operator(['list']).includes(text));
      const answer = en ? 'Thank you for the report.' : '收到，谢谢反馈。';
      operator(['reply'], receipt + '\n' + answer);
      await click('check', '/status', 200);
      await page.waitForFunction((s) => document.getElementById('reply').textContent === s, answer);
      assert(!operator(['list']).includes(receipt));
      await shot('reply');
    }
    const before = posts.length;
    await el('remove').click();
    await el('keep').click();
    assert.equal(posts.length, before);
    await el('remove').click();
    await click('erase', '/erase', 200);
    await el('answer').waitFor({ state: 'hidden' });
    await el('code').fill(receipt);
    await click('check', '/status', 404);
    assert.equal(posts.length, before + 2);
    assert.deepEqual(errors, []);
    console.log((en ? 'en' : 'zh') + ' preview, private delivery, expiry, status and deletion passed');
    await context.close();
  }
} finally { await where.close(); }
