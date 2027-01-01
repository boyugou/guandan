// Drive the actual extracted app on a disposable Windows CI runner.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { act, ready } from './player.mjs';

const exe = resolve(process.argv[2]);
const home = mkdtempSync(join(tmpdir(), 'guandan-test-'));
const reservation = createServer();
await new Promise((resolve) => reservation.listen(0, '127.0.0.1', resolve));
const { port } = reservation.address();
await new Promise((resolve) => reservation.close(resolve));
const url = 'http://127.0.0.1:' + port;
const app = spawn(exe, [], {
  env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=' + port, WEBVIEW2_USER_DATA_FOLDER: home },
});
try {
  console.log('Starting the extracted app');
  const end = Date.now() + 60_000;
  while (true) {
    if (app.exitCode !== null) throw Error('Guandan.exe exited with code ' + app.exitCode);
    if (Date.now() > end) {
      // Surface native error dialogs from this process when the browser never starts.
      execFileSync('powershell.exe', ['-NoProfile', '-Command', `
        Add-Type -AssemblyName UIAutomationClient
        $root = [Windows.Automation.AutomationElement]::RootElement
        $id = [Windows.Automation.AutomationElement]::ProcessIdProperty
        $process = [Windows.Automation.PropertyCondition]::new($id, ${app.pid})
        $root.FindAll([Windows.Automation.TreeScope]::Descendants, $process) |
          Select-Object -First 12 | ForEach-Object { $_.Current.Name }
      `], { stdio: 'inherit', timeout: 15000 });
      throw Error('Guandan.exe did not create a WebView2 window');
    }
    try {
      if ((await fetch(url + '/json/version')).ok) break;
    } catch {}
    await pause(250);
  }
  const browser = await chromium.connectOverCDP(url, { timeout: 15_000 });
  console.log('Connected to WebView2', browser.version());
  let p;
  while (!p) {
    p = browser.contexts().flatMap((c) => c.pages()).find((q) => q.url().startsWith('https://guandan.example/'));
    if (Date.now() > end) throw Error('The local page did not open');
    await pause(150);
  }
  console.log('Local game loaded');
  const errors = [];
  p.on('console', (m) => { if (m.type() === 'error') console.error(m.text().slice(0, 250)); });
  p.on('pageerror', (e) => errors.push(e.message));
  await p.waitForSelector('.front,.home');
  await ready(p);
  assert(await p.evaluate(() => !!window.guandanApp && window.isSecureContext));
  await p.screenshot({ path: 'windows/build/start.png' });
  await p.evaluate(() => localStorage.setItem('guandan.prefs', JSON.stringify({ lang: 'zh', tempo: 0.04, sound: 0, voice: 0 })));
  console.log('Testing offline play');
  await p.context().setOffline(true);
  await p.reload();
  await ready(p);
  const press = (name) => p.evaluate((name) => [...document.querySelectorAll('.home button,.unseen button')].find((b) => b.textContent.includes(name)).click(), name);
  await press('挑对手');
  await p.waitForSelector('.begin', { state: 'attached' });
  await p.evaluate(() => document.querySelector('.begin').click());
  await p.waitForFunction(() => document.querySelectorAll('.hand .card').length === 27);
  await pause(1800);
  await p.screenshot({ path: 'windows/build/hand.png' });
  let moved = false;
  for (let i = 0; i < 300 && !moved; i++) {
    moved = await act(p) === 'play';
    await pause(100);
  }
  assert(moved, 'play from the hand');
  await p.waitForFunction(() => {
    const n = document.querySelectorAll('.hand .card').length;
    return n > 0 && n < 27 && !!localStorage.getItem('guandan.table');
  });
  const count = await p.locator('.hand .card').count();
  await p.reload();
  await ready(p);
  await press('接着上回打');
  await p.waitForFunction((n) => document.querySelectorAll('.hand .card').length === n, count);
  assert.deepEqual(errors, []);
  console.log('Extracted Windows app dealt 27 cards, played and restored ' + count + ' cards offline.');
  await browser.close();
} finally {
  if (app.exitCode === null) {
    app.kill();
    await Promise.race([once(app, 'exit'), pause(2500)]);
  }
}
