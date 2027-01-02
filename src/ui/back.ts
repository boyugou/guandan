// Going back in a browser: the gesture from the edge of a phone, the button, the keys. It closes what is open, then asks
// whether to leave, then leaves, one thing each time. The apps see to it themselves (android/java/Main.java), or have no such gesture.
//
// Every step back uses up one entry of the history, and those are made while the page is being touched: browsers pass over
// entries that a page made without that, and a page that could make one in answer to going back would be a trap.
import { effect } from '@preact/signals';
import { back as practiceBack } from '../practice/session';
import { writing } from './said';
import { dressing, leave, left, naming, renewed, session, sheet } from './state';

/** So many steps are ready at a table: a panel over a panel, the question, and leaving. */
const STEPS = 4;
const at = (): number => (history.state as { steps?: number } | null)?.steps ?? 0;
/** Something that going back closes. The result of a round is a part of the table. */
const panel = () => [...document.querySelectorAll('[role=dialog]')].some((x) => !x.closest('.result'));
const wanted = () => (session.peek() ? STEPS : panel() || dressing.peek() ? 1 : 0);

let last = at();
let page = location.hash;
/** The page itself goes back, over steps that nobody needs any more. */
let own = false;

function ready() {
  if (own) return;
  page = location.hash;
  const want = wanted();
  if (at() > want) {
    own = true;
    setTimeout(() => (own = false), 1000);
    return history.go(want - at());
  }
  for (let n = at() + 1; n <= want; n++) history.pushState({ steps: n }, '');
  last = at();
}

/** One step back. */
function step() {
  const s = session.peek();
  if (sheet.peek() === 'leave') return leave();
  if (naming.peek()) return void (naming.value = false);
  if (writing.peek()) return void (writing.value = false);
  if (panel() || dressing.peek()) return void dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
  if (!s) return;
  if (s.practice) return practiceBack();
  const state = s.link.state.peek();
  // nobody asks who is not in yet, or not any more; and a match alone is kept
  if (s.table ? left().length : state === 'open' || state === 'lost') sheet.value = 'leave';
  else leave();
}

export function watchBack() {
  if (window.guandanApp || window.guandanLan) return;
  addEventListener('popstate', () => {
    // the entries of before the room had another link
    const now = renewed.get(location.hash);
    if (now) page = now, history.replaceState(history.state, '', location.pathname + location.search + now);
    // another link was opened in this tab
    if (location.hash !== page) return (page = location.hash), (own = false), (last = at());
    const was = last;
    last = at();
    if (own) return (own = false), ready();
    if (last < was) step();
    soon();
  });
  // what a touch opens is there a moment later
  const soon = () => setTimeout(() => at() > wanted() && ready(), 60);
  for (const e of ['click', 'pointerup', 'keydown']) addEventListener(e, (x) => x.isTrusted && setTimeout(ready, 60), true);
  // a page that was loaded anew takes a moment to find its table again
  setTimeout(() => {
    let sat = false;
    effect(() => {
      const now = !!session.value;
      if (now !== sat || !now) setTimeout(now ? ready : () => at() > wanted() && ready());
      sat = now;
    });
  }, 2500);
}
