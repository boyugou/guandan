// A match is dealt by one page of this browser at a time. Two would play it on in two ways, and friends would sit at one
// of them while the other took them for gone. The lock of the browser says whether another page deals, also one that
// sleeps in the background. The mark in the storage is for what a page does between waking up and hearing that the lock
// is not its own any more.

/** What a page was doing that deals: in the room of friends with a match or at the seats, or alone with a match or at the seats. */
export type Doing = 'deals' | 'seats' | 'alone' | 'own';
interface Mark { id: string; doing: Doing }

const LOCK = 'guandan.deals', MARK = 'guandan.dealer';
const id = Math.random().toString(36).slice(2);
const read = (): Mark | null => {
  try { return JSON.parse(localStorage.getItem(MARK) ?? 'null'); } catch { return null; }
};
/** Gives the lock back; null while this page has none. */
let release: (() => void) | null = null;
/** Every request for the lock has a number: what comes of an old one is nobody's business any more. */
let asked = 0;

/** Called when another page has taken over. */
export const taken: { stop: () => void } = { stop: () => {} };
const lose = () => {
  release?.();
  if (release) release = null, taken.stop();
};

/** What the page does that deals, for another one that takes over. */
export function note(doing: Doing) {
  if (!release || read()?.doing === doing) return;
  try { localStorage.setItem(MARK, JSON.stringify({ id, doing })); } catch { /* then nothing is kept that two could quarrel about */ }
}
export const doing = (): Doing | null => read()?.doing ?? null;

/** Whether this page may still write down what it deals. If not, it stops here and now. */
export function still(): boolean {
  if (!release) return true;
  const mark = read();
  if (!mark || mark.id === id) return true;
  lose();
  return false;
}
for (const e of ['visibilitychange', 'pageshow', 'focus']) addEventListener(e, () => void still(), true);

/**
 * Asks for the right to deal. False: another page has it. That one may be about to close, as when this page is loaded
 * anew, so one waits for `ms`. `over`: takes it away from the other.
 */
export async function claim(ms = 300, over = false): Promise<boolean> {
  if (release && still()) return true;
  const mine = ++asked;
  // the mark first: from here on the other page writes nothing more
  const sign = () => {
    try { localStorage.setItem(MARK, JSON.stringify({ id, doing: doing() ?? 'own' })); } catch { /* as in `note` */ }
  };
  // an old browser, or a page out of a file: the mark alone has to do
  if (!navigator.locks) return sign(), (release = () => {}), true;
  return new Promise((done) => {
    let had = false;
    const hold = () => new Promise<void>((free) => {
      if (mine !== asked) return free();
      had = true;
      sign();
      release = free;
      done(true);
    });
    const ask = (how: LockOptions) => navigator.locks.request(LOCK, how, hold);
    if (over) sign();
    const patience = new AbortController();
    // A device that is busy, as while the table is being built, hands out a free lock later than this. Only when the browser
    // says that somebody has it has another page got it: were it this one, `hold` would have been called before the answer.
    const look = async () => {
      const held = (await navigator.locks.query()).held?.some((l) => l.name === LOCK);
      setTimeout(() => had || mine !== asked || (held ? patience.abort() : setTimeout(look, 50)));
    };
    if (!over) setTimeout(() => void look().catch(() => patience.abort()), ms);
    ask(over ? { steal: true } : { signal: patience.signal }).catch((e: DOMException) => {
      // some browsers have no locks for a page out of a file
      if (!had) return e.name === 'SecurityError' ? (sign(), (release = () => {}), done(true)) : done(false);
      if (mine === asked) lose();
    });
  });
}
/** Nothing is dealt here any more. */
export function leaveOff() {
  release?.();
  release = null;
}
