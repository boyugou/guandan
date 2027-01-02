// Keeps the web edition for times without a connection, and tells when there is a new version of it. Importing this is
// enough. The apps and the single file have everything with them, and guests on the local network come over plain http.
import { effect, signal, type Signal } from '@preact/signals';
import { jokers, lang } from './lang';
import { SMALLER } from './scene/sized';
import { live } from './ui/live';

/** Changes to the new version, which loads the page again. null while there is none. */
export const update: Signal<(() => void) | null> = signal(null);

let ask = () => {};
/** Asks whether there is a new version, unless it has just been asked. */
export const askAgain = () => ask();
const EVERY = 10 * 60e3;

/** Once there is something to see: before that, it would only take the line away from it. */
const seen = () => new Promise<void>((done) => {
  const stop = live.subscribe((on) => on !== null && (done(), queueMicrotask(() => stop())));
});

async function keep() {
  await seen();
  const here = navigator.serviceWorker;
  const reg = await here.register('./sw.js');
  const offer = (w: ServiceWorker) => () => {
    // It may have taken over already, at the wish of another window.
    if (w.state === 'activated') return location.reload();
    here.addEventListener('controllerchange', () => location.reload(), { once: true });
    w.postMessage('take over');
  };
  const look = () => {
    reg.installing?.addEventListener('statechange', look);
    // Without a controller this is the first visit, and nothing is newer than anything.
    if (here.controller && reg.waiting) update.value = offer(reg.waiting);
  };
  reg.addEventListener('updatefound', look);
  look();
  void here.ready.then(({ active }) => active?.postMessage({ size: SMALLER ? 'phone' : 'large' }));
  void here.ready.then(({ active }) => effect(() => active?.postMessage({ spoken: [lang.value, jokers.value] })));
  // What the first match did without comes when it is quiet.
  void here.ready.then(({ active }) => setTimeout(() => active?.postMessage({ rest: lang.peek() }), 20_000));
  // An installed game can stay open for days.
  let asked = Date.now();
  ask = () => {
    if (document.hidden || update.peek() || Date.now() - asked < EVERY) return;
    asked = Date.now();
    reg.update().catch(() => {});
  };
  document.addEventListener('visibilitychange', ask);
}

if (import.meta.env.PROD && import.meta.env.MODE !== 'single' && !window.guandanApp && location.protocol === 'https:' && 'serviceWorker' in navigator) keep().catch(() => {});
