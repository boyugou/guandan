import stillUrl from './assets/still.mp4?url';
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
  if (!on) return void (lock?.release().catch(() => {}), still?.pause());
  if (document.visibilityState === 'visible') lock = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null;
};
effect(() => {
  void session.value;
  void awake();
});
document.addEventListener('visibilitychange', () => void awake());
/**
 * A guest opens the page over plain http, where browsers do not offer the lock. A film that plays keeps the screen on as
 * well: this one shows nothing and says nothing. It has to begin with a touch, and not to loop, or Safari does not count it.
 */
let still: HTMLVideoElement | null = null;
if (!navigator.wakeLock && !window.guandanApp) {
  addEventListener('pointerup', async () => {
    if (!session.peek()) return;
    if (!still) {
      still = document.createElement('video');
      still.playsInline = true;
      still.disableRemotePlayback = true;
      still.addEventListener('timeupdate', () => still!.currentTime > 9 && (still!.currentTime = 0));
      // as a blob: Safari wants a film in parts, which the small server of the app does not give
      still.src = await fetch(stillUrl).then((r) => r.blob()).then((b) => URL.createObjectURL(b.type === 'video/mp4' ? b : new Blob([b], { type: 'video/mp4' }))).catch(() => '');
    }
    if (still.paused && still.src) still.play().catch(() => {});
  }, { passive: true });
}
declare global {
  interface Window {
    /** Given by the app. */
    guandanApp?: { awake?: (on: boolean) => void; share?: (link: string) => void };
  }
}
