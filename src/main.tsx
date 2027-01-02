import stillUrl from './assets/still.mp4?url';
import { effect } from '@preact/signals';
import { render } from 'preact';
import './fonts.css';
import './fonts-more.css';
import './ui/style.css';
import './pwa';
import { learnt, t } from './lang';
import { Missed } from './load';
import { App } from './ui/app';
import { watchBack } from './ui/back';
import { left } from './arrive';
import { early, live } from './ui/live';
import { fetchSoon } from './ui/later-on';
import { watchStage } from './ui/stage';
import { prefs, session, start } from './ui/state';

const veil = document.getElementById('veil');
/** Asks once more when something did not come, as often as one likes. */
async function begin() {
  for (;;) {
    try {
      return await start();
    } catch (e) {
      if (!(e instanceof Missed)) throw e;
      console.warn(e);
      await new Promise<void>((again) => {
        const box = document.createElement('div');
        const button = document.createElement('button');
        // what did not come may be the words themselves
        const here = learnt(prefs.peek().lang);
        box.append(Object.assign(document.createElement('p'), { textContent: here ? t('下载没有完成。请检查网络，然后重试。') : 'The download did not finish. Check your connection and try again.' }), button);
        button.textContent = here ? t('重试') : 'Try again';
        const go = () => (removeEventListener('online', go), box.remove(), again());
        button.onclick = go;
        addEventListener('online', go);
        veil?.append(box);
        button.focus();
      });
    }
  }
}
// Not waiting at the top of the file: what is imported meanwhile would be handed out by Safari before it has run.
async function open() {
  // without its style it does not begin: index.html says so, and offers to try again
  if ((await window.guandanBoot?.came()) === false) return;
  try {
    await begin();
    watchStage();
    render(<App />, document.getElementById('app')!);
    watchBack();
    // who would wait long can begin before the place is there
    const slow = setInterval(() => {
      if (performance.now() < 4000 || left() < 6) return;
      clearInterval(slow);
      const box = document.createElement('div');
      const button = Object.assign(document.createElement('button'), { textContent: t('先用简洁牌桌打牌'), onclick: () => (early.value = true) });
      box.append(Object.assign(document.createElement('p'), { textContent: t('网络较慢，画面仍在下载。') }), button);
      veil?.append(box);
    }, 500);
    // the veil stays until the place behind it is there
    const stop = effect(() => {
      if (live.value === null) return;
      clearInterval(slow);
      fetchSoon();
      veil?.classList.add('gone');
      setTimeout(() => (veil?.remove(), stop()), 700);
    });
  } catch (e) {
    console.error(e);
    veil?.insertAdjacentHTML('beforeend', `<p>${t('游戏无法打开。浏览器版本可能过旧，请更新浏览器或换一个浏览器。')}</p>`);
  }
}
void open();

// While cards are on the table the screen stays on, where the system lets us ask.
let lock: WakeLockSentinel | null = null;
/** The film for guests, see below. */
let still: HTMLVideoElement | null = null;
const awake = async () => {
  const on = !!session.peek();
  window.guandanApp?.awake?.(on);
  if (!on) {
    still?.pause();
    lock?.release().catch(() => {});
    return void (lock = null);
  }
  if (document.visibilityState !== 'visible' || (lock && !lock.released)) return;
  const got = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null;
  // meanwhile the game may be over, or a second one have come
  if (!session.peek() || (lock && !lock.released)) got?.release().catch(() => {});
  else lock = got;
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
    guandanApp?: { erase?: () => Promise<void>; awake?: (on: boolean) => void; share?: (link: string) => void };
  }
}
