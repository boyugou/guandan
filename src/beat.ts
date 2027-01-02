// Timers for whatever must go on while nobody looks at the page: the table, its robots and the lines to the others.
// Browsers hold back the timers of a hidden page, after some minutes to one a minute, but not those of a worker, nor what
// it says to the page (docs/status.md has the sources). So these are timers of the page as ever, and while it is hidden
// a worker calls as well when one is due. Whichever comes first counts. A page that is stopped altogether stays stopped.

interface Due { f: () => void; at: number; /** for one that comes again and again */ each: number | null; page: ReturnType<typeof setTimeout> }

const all = new Map<number, Due>();
let count = 0;
let worker: Worker | null = null;
/** When the worker calls next. */
let next = Infinity;
let broken = false;

const WORKER = 'let t; onmessage = (e) => { clearTimeout(t); t = setTimeout(() => postMessage(0), e.data); };';

/** Like `setTimeout`. */
export function once(f: () => void, ms: number): number {
  const id = ++count;
  return add(id, { f, at: performance.now() + ms, each: null, page: setTimeout(() => run(id), ms) });
}
/** Like `setInterval`. */
export function every(f: () => void, ms: number): number {
  const id = ++count;
  // where the worker calls too, the page's own call may come right after it
  const own = () => (worker && performance.now() < (all.get(id)?.at ?? 0) - ms / 2 ? undefined : run(id));
  return add(id, { f, at: performance.now() + ms, each: ms, page: setInterval(own, ms) });
}
export function stop(id: number | undefined) {
  const d = all.get(id!);
  if (!d) return;
  (d.each === null ? clearTimeout : clearInterval)(d.page);
  all.delete(id!);
}

function add(id: number, d: Due): number {
  all.set(id, d);
  look();
  plan();
  return id;
}
function run(id: number) {
  const d = all.get(id);
  if (!d) return;
  if (d.each === null) stop(id);
  else d.at = performance.now() + d.each;
  d.f();
}

/** Has the worker for as long as the page is hidden and something is due. */
function look() {
  if (typeof document === 'undefined' || document.hidden === !!worker || broken) return;
  if (!document.hidden) return end();
  if (!all.size) return;
  try {
    const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }));
    worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = beat;
    worker.onerror = () => ((broken = true), end());
  } catch {
    // without it there are still the timers of the page
    broken = true;
  }
}
function end() {
  worker?.terminate();
  worker = null;
  next = Infinity;
}
function plan() {
  if (!worker) return;
  const at = Math.min(...[...all.values()].map((d) => d.at));
  // a call too early does no harm
  if (at >= next) return;
  next = at;
  worker.postMessage(Math.max(0, at - performance.now()));
}
function beat() {
  next = Infinity;
  const now = performance.now();
  for (const [id] of [...all].filter(([, d]) => d.at <= now + 1).sort(([, a], [, b]) => a.at - b.at)) {
    try {
      run(id);
    } catch (e) {
      console.error(e);
    }
  }
  plan();
}

if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => (look(), plan()));
