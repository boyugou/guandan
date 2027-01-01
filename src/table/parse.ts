// What comes over the line may be anything. Only what is exactly right gets through.

import { Kind, type Seat } from '../engine/engine';
import type { Ask } from './protocol';

const whole = (x: unknown, below: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < below;

export function parseAsk(text: string): Ask | null {
  if (text.length > 2000) return null;
  let a: Record<string, unknown>;
  try {
    a = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof a !== 'object' || a === null) return null;
  switch (a.do) {
    case 'hello':
      return whole(a.v, 1000) && typeof a.key === 'string' && /^[\w-]{16,64}$/.test(a.key) && typeof a.name === 'string' && whole(a.face, 64)
        ? { do: 'hello', v: a.v as 1, key: a.key, name: a.name.slice(0, 64), face: a.face }
        : null;
    case 'sit':
      return whole(a.seat, 4) ? { do: 'sit', seat: a.seat as Seat } : null;
    case 'play': {
      const m = a.move as Record<string, unknown> | null;
      if (typeof m !== 'object' || m === null || !whole(a.turn, 2 ** 31)) return null;
      const { kind, key, cards } = m;
      if (!whole(kind, Kind.Tribute + 1) || !whole(key, 16) || !Array.isArray(cards) || cards.length > 10 || !cards.every((c) => whole(c, 54))) return null;
      return { do: 'play', turn: a.turn, move: { kind, key, cards: [...cards] } };
    }
    case 'auto':
      return typeof a.on === 'boolean' ? { do: 'auto', on: a.on } : null;
    case 'say':
      return whole(a.what, 64) ? { do: 'say', what: a.what } : null;
    case 'write':
      return typeof a.text === 'string' && a.text.length <= 500 ? { do: 'write', text: a.text } : null;
    case 'hint':
    case 'ready':
    case 'bye':
      return { do: a.do };
    default:
      return null;
  }
}
