// Keeps the whole game on the device, so that it opens without a connection. A new version is fetched while the old
// one is being played, and waits until no window uses that any more or until the player asks for it.
// scripts/web.mjs puts the four constants in front.
declare const VERSION: string;
declare const FILES: string[];
/** Other places and the voices: they come after the first match can begin without a connection. */
declare const LATER: string[];
/** Those of them that come only when somebody asks for them, the places. Then they are kept as well. */
declare const ASKED: string[];
declare const self: ServiceWorkerGlobalScope;
export {};

const root = self.registration.scope;
// Two copies of the game may live on one server.
const PREFIX = `guandan ${root} `;
const NAME = PREFIX + VERSION;
/** Servers that answer with Vary mean other headers, not other files. */
const ANY = { ignoreVary: true };

self.addEventListener('install', (e) => e.waitUntil(fetchAll()));
self.addEventListener('activate', (e) => e.waitUntil(takeOver()));
self.addEventListener('message', (e) => {
  if (e.data === 'take over') void self.skipWaiting();
  if (e.data?.rest) e.waitUntil((resting ??= rest(e.data.rest)));
});
self.addEventListener('fetch', (e) => {
  const { method, url } = e.request;
  if (method !== 'GET' || !url.startsWith(root)) return;
  const name = url.slice(root.length).replace(/[?#].*/, '').replace(/^(index\.html)?$/, './');
  const what = name === './' ? name : e.request;
  e.respondWith(
    find(what).then((kept) => {
      // Something has emptied the store since. While there is a connection, it is filled again.
      if (!kept && FILES.includes(name)) e.waitUntil((filling ??= refill()));
      if (kept || !LATER.includes(name)) return kept ?? fetch(what);
      return fetch(what).then((came) => {
        const copy = came.ok && came.clone();
        if (copy) e.waitUntil(caches.open(NAME).then((cache) => cache.put(name, copy)));
        return came;
      });
    }),
  );
});
let resting: Promise<void> | null = null;
let filling: Promise<void> | null = null;

async function fetchAll() {
  const cache = await caches.open(NAME);
  // One after the other, for the game may be fetching something it needs sooner.
  for (const file of FILES) {
    // The name of a built file changes with its content, so any copy of it will do, also that of the version before.
    const built = file.startsWith('assets/');
    const copy = built && (await caches.match(file, ANY));
    if (copy) await cache.put(file, copy);
    else await cache.add(new Request(file, { cache: built ? 'force-cache' : 'reload' }));
  }
  // What is there of the rest would go with the version before.
  for (const file of LATER) {
    const copy = await caches.match(file, ANY);
    if (copy) await cache.put(file, copy);
  }
  // A server may hand out the page of the version before for a while. With that one kept, the game would never start again.
  const page = await (await cache.match('./', ANY))!.text();
  if (page.match(/assets\/[\w.-]+/g)?.every((file) => FILES.includes(file))) return;
  await cache.delete('./');
  throw new Error('This page belongs to another version');
}

/** One after the other, and again the next time if the connection breaks. Of what belongs to a language, only what belongs to this one. */
async function rest(lang: string) {
  const cache = await caches.open(NAME);
  try {
    for (const file of LATER) if (!ASKED.includes(file) && (/\/words-([a-z]+)-/.exec(file)?.[1] ?? lang) === lang && !(await find(file))) await cache.add(file);
  } catch {
    // no connection, or no room
  }
  resting = null;
}

async function refill() {
  await fetchAll().catch(() => {});
  filling = null;
}

async function takeOver() {
  // Another window may be in the middle of a game with the version before, and ask for more of it.
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (windows.length < 2) for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== NAME) await caches.delete(name);
  await self.clients.claim();
}

const find = async (what: Request | string) => (await (await caches.open(NAME)).match(what, ANY)) ?? (await caches.match(what, ANY));
