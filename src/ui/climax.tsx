// The word over a bomb: it is stamped at the moment in which the cards come down, beside them and not upon them.

import { useEffect } from 'preact/hooks';
import { Kind } from '../engine/engine';
import type { Places } from '../scene/stage';
import { throwOf } from '../scene/throw';
import './climax.css';
import { blast } from './fx';
import { nameOf } from './words';

const KIND: Partial<Record<Kind, string>> = { [Kind.JokerBomb]: 'kings', [Kind.StraightFlush]: 'flush' };
/** How long it stands, after the last card has come down. */
const STAYS = { kings: 1.5, flush: 1.05, plain: 0.95 };

export function Climax({ at }: { at: Places }) {
  const b = blast.value;
  const way = b && throwOf(b.move);
  const kind = b ? KIND[b.move.kind] ?? 'plain' : 'plain';
  const end = way ? way.last + STAYS[kind as keyof typeof STAYS] : 0;
  useEffect(() => {
    if (!b) return;
    const timer = setTimeout(() => blast.peek() === b && (blast.value = null), end * 1000);
    return () => clearTimeout(timer);
  }, [b]);
  if (!b || !way) return null;
  const word = nameOf(b.move);
  const letters = [...word];
  const lands = way.waits.map((w) => w + way.seconds);
  // one blow for each card, however many letters there are
  const when = (i: number) => (kind === 'plain' ? way.last : lands[Math.floor((i * lands.length) / letters.length)]);
  // nearer than the cards of the partner, further than one's own, and beside those of the others towards the middle
  const spot = at.spots[b.at];
  const side = b.at === 1 || b.at === 3;
  const x = side ? at.spots[0][0] + (spot[0] - at.spots[0][0]) * 0.42 : at.spots[0][0];
  const place = b.at === 0 ? `calc(${at.spots[0][1]}px - 74px * var(--u))` : `min(calc(${spot[1]}px + ${side ? 66 : 70}px * var(--u)), calc(${at.top}px - 38px * var(--u)))`;
  return (
    <div key={b.key} class={`climax ${kind} ${b.move.cards.length > 5 ? 'large' : ''}`} style={{ left: `${x}px`, top: place, '--last': `${way.last}s`, '--end': `${end - 0.3}s` }} aria-hidden="true">
      <i />
      <b>{letters.map((c, i) => <span style={{ animationDelay: `${when(i) - 0.07}s` }}>{c === ' ' ? '\u00a0' : c}</span>)}</b>
    </div>
  );
}
