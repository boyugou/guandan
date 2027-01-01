import { effect } from '@preact/signals';
import { render } from 'preact';
import './fonts.css';
import './ui/style.css';
import './pwa';
import { App } from './ui/app';
import { live } from './ui/live';
import { watchStage } from './ui/stage';
import { session, start } from './ui/state';

const veil = document.getElementById('veil');
try {
  await start();
  watchStage();
  render(<App />, document.getElementById('app')!);
  // the veil stays until the place behind it is there
  const stop = effect(() => {
    if (live.value === null) return;
    veil?.classList.add('gone');
    setTimeout(() => (veil?.remove(), stop()), 700);
  });
} catch (e) {
  console.error(e);
  veil?.insertAdjacentHTML('beforeend', '<p>没打开。这个浏览器可能太旧了，换个新一点的再试。</p>');
}

// While cards are on the table the screen stays on, where the system lets us ask.
let lock: WakeLockSentinel | null = null;
const awake = async () => {
  const on = !!session.peek();
  window.guandanApp?.awake?.(on);
  if (!on) return void lock?.release().catch(() => {});
  if (document.visibilityState === 'visible') lock = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null;
};
effect(() => {
  void session.value;
  void awake();
});
document.addEventListener('visibilitychange', () => void awake());
declare global {
  interface Window {
    /** Given by the app. */
    guandanApp?: { awake?: (on: boolean) => void; share?: (link: string) => void };
  }
}
