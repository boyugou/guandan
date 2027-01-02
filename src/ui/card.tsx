import type { ComponentProps } from 'preact';
import type { Card } from '../engine/engine';
import { each, jokers, say, t, zh } from '../lang';
import { RANKS } from './words';
import court from '../assets/plain/court.webp?url';

export const PATHS = [
  'M50 6C38 28 10 40 10 62c0 14 11 23 23 23 6 0 10-2 13-6-1 8-4 13-9 17h26c-5-4-8-9-9-17 3 4 7 6 13 6 12 0 23-9 23-23C90 40 62 28 50 6Z',
  'M50 93C39 78 8 58 8 33 8 18 19 8 31 8c9 0 16 5 19 13C53 13 60 8 69 8c12 0 23 10 23 25 0 25-31 45-42 60Z',
  'M50 6c-12 0-21 9-21 20 0 6 3 12 7 15-3-1-5-2-9-2C15 39 6 48 6 60s9 21 21 21c8 0 15-4 18-10-1 11-4 19-10 25h30c-6-6-9-14-10-25 3 6 10 10 18 10 12 0 21-9 21-21s-9-21-21-21c-4 0-6 1-9 2 4-3 7-9 7-15 0-11-9-20-21-20Z',
  'M50 4c8 17 20 32 34 46-14 14-26 29-34 46-8-17-20-32-34-46C30 36 42 21 50 4Z',
];

export const Suit = ({ s, ...rest }: { s: number } & ComponentProps<'svg'>) => (
  <svg viewBox="0 0 100 100" aria-hidden="true" {...rest}>
    <path d={PATHS[s]} fill="currentColor" />
  </svg>
);

/** What is drawn on the guards, queens, kings, aces and jokers: a cell of art/plain.mjs. */
const figure = (n: number) => ({ backgroundImage: `url(${court})`, backgroundPosition: `${(n % 6) * 20}% ${((n / 6) | 0) * 50}%` });
/** The egg with a heart of yolk, on the card that stands for any other. */
const Heart = () => (
  <svg viewBox="0 0 76 100" aria-hidden="true">
    <path d="M38 0c23 0 38 35 38 62 0 23-16 38-38 38S0 85 0 62C0 35 15 0 38 0Z" fill="#f8f3e6" />
    <path d="M38 84C32 74 15 64 15 48c0-9 6-14 12-14 6 0 10 4 11 9 1-5 5-9 11-9 6 0 12 5 12 14 0 16-17 26-23 36Z" fill="#eba62b" />
  </svg>
);

const SPOKEN = each(() => [t('黑桃'), t('红桃'), t('梅花'), t('方块')]);
export const nameOfCard = (c: Card) => (c === 52 ? t('小王') : c === 53 ? t('大王') : t('{suit}{rank}', { suit: SPOKEN[c & 3], rank: RANKS[c >> 2] }));

/** The face of a card. Its size comes from `--cw`, the width, in the styles around it. */
export function Face({ card, level, class: more = '', ...rest }: { card: Card; level: number } & ComponentProps<'div'> & { [data: `data-${string}`]: unknown }) {
  const joker = card >= 52;
  const red = joker ? card === 53 : (card & 3) % 2 === 1;
  const lead = !joker && card >> 2 === level;
  const wild = lead && (card & 3) === 1;
  return (
    <div class={`card ${red ? 'red' : 'black'} ${joker ? 'joker' : `s${card & 3}`} ${lead ? 'lead' : ''} ${wild ? 'wild' : ''} ${!joker && card >> 2 === 8 ? 'ten' : ''} ${more}`} {...rest}>
      <span class="index">
        {joker ? <b class="king">{card === 53 ? say(jokers.value, zh('大王|牌角')) : say(jokers.value, zh('小王|牌角'))}</b> : <><b>{RANKS[card >> 2]}</b><Suit s={card & 3} /></>}
      </span>
      {wild ? <span class="pip"><Heart /></span> : card >= 36 ? <span class="figure" style={figure(card - 36)} /> : <span class="pip"><Suit s={card & 3} /></span>}
      {wild && <span class="seal">{t('配')}</span>}
    </div>
  );
}
