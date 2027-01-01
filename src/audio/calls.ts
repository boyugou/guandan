import { Kind, type Move } from '../engine/engine';

/** What a voice may be asked for. Where there are variants, `pass.1` and so on, one of them is taken. */
export type Line = string;

/** 2 to A, small joker, big joker, in the names of the clips. */
const KEYS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', 'x', 'X'];

/** `key` is a strength: 13 stands for the level, wherever that is, and the jokers come after it. */
const rank = (key: number, level: number) => (key === 13 ? level : key > 13 ? key - 1 : key);

/** The clip for playing this. */
export function lineOf(m: Move, level: number): Line {
  const key = KEYS[rank(m.key, level)];
  switch (m.kind) {
    case Kind.Pass: return 'pass';
    case Kind.Single: return `s${key}`;
    case Kind.Pair: return `p${key}`;
    case Kind.Triple: return `t${key}`;
    case Kind.FullHouse: return 'full';
    case Kind.Straight: return 'straight';
    case Kind.Tube: return 'tube';
    case Kind.Plate: return 'plate';
    case Kind.Bomb: return `b${m.cards.length}`;
    case Kind.StraightFlush: return 'flush';
    case Kind.JokerBomb: return 'kings';
    case Kind.Tribute: return 'tribute';
  }
}
