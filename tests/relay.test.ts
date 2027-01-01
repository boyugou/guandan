import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { WebSocket } from 'ws';
import { hostScript, start } from '../scripts/relay.mjs';
import type { Lan } from '../src/table/protocol';

const root = mkdtempSync(join(tmpdir(), 'guandan-relay-'));
let relay: Awaited<ReturnType<typeof start>>;
let lan: Lan;
let heard: [number, string, string?][] = [];

beforeAll(async () => {
  writeFileSync(join(root, 'index.html'), '<!doctype html><head></head>掼蛋');
  writeFileSync(join(root, 'a.wasm'), 'x');
  relay = await start({ port: 0, root });
  const window = {} as { guandanLan: Lan };
  new Function('window', hostScript(relay.port))(window);
  lan = window.guandanLan;
  lan.onguest = (...what) => void heard.push(what);
});
beforeEach(async () => {
  await lan.open();
  heard = [];
});
afterAll(async () => {
  await relay.close();
  rmSync(root, { recursive: true });
});

const at = (path: string) => `http://127.0.0.1:${relay.port}${path}`;
const enter = (headers = {}) =>
  new Promise<WebSocket & { got: string[] }>((done, failed) => {
    const line = Object.assign(new WebSocket(`ws://127.0.0.1:${relay.port}/ws`, { headers }), { got: [] as string[] });
    line.on('message', (text) => line.got.push(String(text)));
    line.on('open', () => done(line)).on('error', failed);
  });
const until = (what: () => unknown) => expect.poll(what, { timeout: 3000, interval: 10 }).toBeTruthy();
/** The path as it is, which fetch would tidy up. */
const raw = (path: string) =>
  new Promise<string>((done) => {
    let got = '';
    createConnection(relay.port, '127.0.0.1').on('data', (d) => (got += d)).on('close', () => done(got)).write(`GET ${path} HTTP/1.1\r\nHost: a\r\nConnection: close\r\n\r\n`);
  });

test('gives out the files and nothing else', async () => {
  expect(await (await fetch(at('/'))).text()).toContain('掼蛋');
  const wasm = await fetch(at('/a.wasm'));
  expect(wasm.headers.get('content-type')).toBe('application/wasm');
  expect((await fetch(at('/a.wasm'), { headers: { 'If-None-Match': wasm.headers.get('etag')! } })).status).toBe(304);
  for (const path of ['/../package.json', '/%2e%2e/%2e%2e/etc/passwd', '/a%00.wasm', '/nothing']) expect(await raw(path)).toMatch(/^HTTP\/1.1 404/);
  expect((await fetch(at('/'), { method: 'POST' })).status).toBe(405);
  expect(await (await fetch(at('/?host'))).text()).toContain('guandanLan');
});

test('carries messages both ways and tells guests apart', async () => {
  const [a, b] = [await enter(), await enter()];
  await until(() => heard.length === 2);
  const [one, two] = heard.map(([guest]) => guest);
  expect(two).toBeGreaterThan(one);
  b.send('"你好"');
  await until(() => heard.some(([guest, event, text]) => guest === two && event === 'text' && text === '"你好"'));
  lan.send(one, 'eins');
  lan.send(two, 'zwei');
  await until(() => a.got.length && b.got.length);
  expect([a.got, b.got]).toEqual([['eins'], ['zwei']]);
  a.close();
  await until(() => heard.some(([guest, event]) => guest === one && event === 'gone'));
  lan.send(two, 'bye');
  lan.drop(two);
  await until(() => b.readyState === WebSocket.CLOSED);
  expect(b.got.at(-1)).toBe('bye');
  await until(() => heard.some(([guest, event]) => guest === two && event === 'gone'));
});

test('keeps strangers out', async () => {
  await expect(enter({ Origin: 'http://evil.example' })).rejects.toThrow('403');
  await expect(enter({ Origin: 'http://evil.example', Host: 'evil.example' })).rejects.toThrow('403');
  const fine = await enter({ Origin: `http://127.0.0.1:${relay.port}` });
  let code = 0;
  fine.on('close', (c) => (code = c));
  fine.send('x'.repeat(65_537));
  await until(() => code);
  expect(code).toBe(1009);
});

test('has twelve chairs', async () => {
  const all = await Promise.all(Array.from({ length: 12 }, () => enter()));
  await expect(enter()).rejects.toThrow('503');
  for (const line of all) line.terminate();
  await until(() => heard.filter(([, event]) => event === 'gone').length === 12);
});

test('closes, and tells nobody of those who leave then', async () => {
  const line = await enter();
  await until(() => heard.length === 1);
  lan.close();
  await until(() => line.readyState === WebSocket.CLOSED);
  await expect(enter()).rejects.toThrow('503');
  expect(heard).toHaveLength(1);
});
