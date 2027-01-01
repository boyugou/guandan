// Cards for the pages, drawn like those of the game.
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const SUITS = {
  s: 'M50 6C38 28 10 40 10 62c0 14 11 23 23 23 6 0 10-2 13-6-1 8-4 13-9 17h26c-5-4-8-9-9-17 3 4 7 6 13 6 12 0 23-9 23-23C90 40 62 28 50 6Z',
  h: 'M50 93C39 78 8 58 8 33 8 18 19 8 31 8c9 0 16 5 19 13C53 13 60 8 69 8c12 0 23 10 23 25 0 25-31 45-42 60Z',
  c: 'M50 6c-12 0-21 9-21 20 0 6 3 12 7 15-3-1-5-2-9-2C15 39 6 48 6 60s9 21 21 21c8 0 15-4 18-10-1 11-4 19-10 25h30c-6-6-9-14-10-25 3 6 10 10 18 10 12 0 21-9 21-21s-9-21-21-21c-4 0-6 1-9 2 4-3 7-9 7-15 0-11-9-20-21-20Z',
  d: 'M50 4c8 17 20 32 34 46-14 14-26 29-34 46-8-17-20-32-34-46C30 36 42 21 50 4Z',
};
const CAP = '<path d="M14 78C12 50 4 40 4 30c0-7 9-9 13-3 5 8 11 14 18 14 8 0 12-14 15-27 3 13 7 27 15 27 7 0 13-6 18-14 4-6 13-4 13 3 0 10-8 20-10 48Z"/><path d="M14 82h72v8q-36 7-72 0Z" opacity=".72"/><g fill="#dcb56b"><circle cx="9" cy="27" r="7"/><circle cx="50" cy="13" r="7"/><circle cx="91" cy="27" r="7"/></g>';

/** Goes once into every page with cards. */
export const symbols = `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${Object.entries(SUITS).map(([k, d]) => `<symbol id="suit-${k}" viewBox="0 0 100 100"><path d="${d}"/></symbol>`).join('')}<symbol id="suit-j" viewBox="0 0 100 100">${CAP}</symbol></svg>`;

const pip = (s) => `<svg class="pip"><use href="#suit-${s}"/></svg>`;

/** "10h", "As", "J" for the big joker, "j" for the small one. `*` behind it: stands for any card. */
export function card(name, style = '') {
  const wild = name.endsWith('*');
  const what = name.replace('*', '');
  const joker = /^j$/i.test(what);
  const suit = joker ? 'j' : what.slice(-1);
  const rank = what.slice(0, -1);
  if (!joker && !(RANKS.includes(rank) && SUITS[suit])) throw new Error(`no card ${name}`);
  const red = joker ? what === 'J' : 'hd'.includes(suit);
  return `<span class="card${red ? ' red' : ''}${joker ? ' joker' : ''}"${style && ` style="${style}"`}><span class="corner">${joker ? `<b class="d">${red ? '大王' : '小王'}</b>` : `<b>${rank}</b>${pip(suit)}`}</span>${pip(suit)}${wild ? '<i class="d">配</i>' : ''}</span>`;
}

/** Cards side by side, each over the one before. */
export const row = (names, label) => `<span class="row" role="img" aria-label="${label}">${names.split(' ').map((n) => card(n)).join('')}</span>`;

/** A hand as it is held. */
export function fan(names, spread = 46) {
  const all = names.split(' ');
  const mid = (all.length - 1) / 2;
  return all.map((n, i) => card(n, `--a:${(((i - mid) / mid) * (spread / 2)).toFixed(2)}deg;--i:${i}`)).join('');
}
