// The page's end of the line to the app; Game.swift has the other. It runs before anything of the page does.
// `app` is what Swift knows at this moment.
(app) => {
  const tell = (name, ...what) => webkit.messageHandlers.app.postMessage([name, ...what]);

  // The app keeps the match and the settings (Store.swift). The page finds them where it always does.
  const ours = (key) => key.startsWith('guandan.');
  const mine = () => Object.fromEntries(Object.entries(localStorage).filter(([key]) => ours(key)));
  if (app.kept) {
    for (const key of Object.keys(mine())) localStorage.removeItem(key);
    for (const [key, value] of Object.entries(app.kept)) localStorage.setItem(key, value);
  } else tell('all', mine());
  const { setItem, removeItem, clear } = Storage.prototype;
  Storage.prototype.setItem = function (key, value) {
    setItem.call(this, key, value);
    if (this === localStorage && ours(`${key}`)) tell('set', `${key}`, `${value}`);
  };
  Storage.prototype.removeItem = function (key) {
    removeItem.call(this, key);
    if (this === localStorage && ours(`${key}`)) tell('set', `${key}`, null);
  };
  Storage.prototype.clear = function () {
    clear.call(this);
    if (this === localStorage) tell('all', {});
  };

  // ---- the room on the local network, `Lan` in src/table/protocol.ts ----

  const lan = {
    open: () => tell('open').then((links) => ({ links })),
    close: () => void tell('close'),
    send: (guest, text) => void tell('send', guest, text),
    drop: (guest) => void tell('drop', guest),
    onguest() {},
  };
  window.guandanLan = lan;
  if (app.spatial) window.guandanTable = (state) => void tell('table', state);
  // Called by the app. A page that fails over one message still gets the next.
  Object.defineProperty(window, 'guandanApp', {
    value: {
      erase: () => tell('erase'),
      guest: (guest, event, text) => lan.onguest(guest, event, event === 'text' ? text : undefined),
      links: (links) => lan.onlinks?.(links),
      /** Keeps the screen on, and the app at work, while a game runs. */
      awake: (on) => void tell('awake', !!on),
      /** What the system offers to send a text with. It opens where the page was touched last. */
      share: (text) => void tell('share', text, ...last),
    },
  });

  let last = [innerWidth / 2, innerHeight / 2];
  addEventListener('pointerup', (e) => (last = [e.clientX, e.clientY]), true);

  // How far the title bar of a Mac window reaches into the page.
  document.documentElement.style.setProperty('--app-top', `${app.top}px`);

  // Nothing here behaves like a page in a browser: pictures are not dragged out, and two fingers do not enlarge it.
  addEventListener('dragstart', (e) => e.preventDefault());
  addEventListener('contextmenu', (e) => e.target.closest?.('input, textarea') || e.preventDefault());
  addEventListener('DOMContentLoaded', () => {
    const view = document.querySelector('meta[name=viewport]');
    if (view) view.content += ', maximum-scale=1, user-scalable=no';
    requestAnimationFrame(() => requestAnimationFrame(() => tell('painted')));
    // Behind other windows nothing is painted, and still the page must be there when it is looked at.
    setTimeout(tell, 2000, 'painted');
  });
}
