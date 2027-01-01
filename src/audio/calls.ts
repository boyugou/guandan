import { Kind, type Move } from '../engine/engine';

/** 2 to A, small joker, big joker, in signs that a Chinese voice reads well. */
const RANKS = ['二', '三', '四', '五', '六', '七', '八', '九', '十', 'J', 'Q', 'K', 'A', '小王', '大王'];
const COUNT = ['', '一', '两', '三', '四', '五', '六', '七', '八', '九', '十'];

/** `key` is a strength: 13 stands for the level, wherever that is, and the jokers come after it. */
const rank = (key: number, level: number) => RANKS[key === 13 ? level : key > 13 ? key - 1 : key];

/** What a player says when playing this. */
export function callOf(m: Move, level: number): string {
  switch (m.kind) {
    case Kind.Pass: return Math.random() < 0.6 ? '不要' : '过';
    case Kind.Single: return rank(m.key, level);
    case Kind.Pair: return `对${rank(m.key, level)}`;
    case Kind.Triple: return `三个${rank(m.key, level)}`;
    case Kind.FullHouse: return '三带二';
    case Kind.Straight: return '顺子';
    case Kind.Tube: return '三连对';
    case Kind.Plate: return '钢板';
    case Kind.Bomb: return `${COUNT[m.cards.length]}个${rank(m.key, level)} 炸弹`;
    case Kind.StraightFlush: return '同花顺';
    case Kind.JokerBomb: return '四大天王';
    case Kind.Tribute: return '还贡';
  }
}
