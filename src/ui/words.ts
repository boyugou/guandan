import { Kind, type Move, type Seat } from '../engine/engine';
import type { Level } from '../table/protocol';

export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export const LEVELS: Record<Level, string> = { 1: '入门', 2: '新手', 3: '常客', 4: '熟手', 5: '老手', 6: '高手', 7: '大师' };
export const ABOUT: Record<Level, string> = {
  1: '刚学会，常看漏，炸弹捏不住',
  2: '会理牌，不记牌，有时看走眼',
  3: '记得最近两圈，偶尔出错一手',
  4: '出牌稳，只记得最近两圈和大牌',
  5: '记得最近八圈，再往前只记大牌',
  6: '打过的每张牌都记得',
  7: '都记得，还会往后算',
};
export const PLACES = ['头游', '二游', '三游', '末游'];

const NAMES: Record<Kind, string> = {
  [Kind.Pass]: '不出', [Kind.Single]: '单张', [Kind.Pair]: '对子', [Kind.Triple]: '三张', [Kind.FullHouse]: '三带二', [Kind.Straight]: '顺子',
  [Kind.Tube]: '三连对', [Kind.Plate]: '钢板', [Kind.Bomb]: '炸弹', [Kind.StraightFlush]: '同花顺', [Kind.JokerBomb]: '四大天王', [Kind.Tribute]: '还贡',
};
const DIGITS = ['', '', '', '', '四', '五', '六', '七', '八', '九', '十'];

export const nameOf = (m: Move) => (m.kind === Kind.Bomb ? `${DIGITS[m.cards.length]}张炸` : NAMES[m.kind]);

/** With its rank, to choose between two readings of the same cards. */
export function fullName(m: Move, level: number): string {
  const at = (p: number) => RANKS[(p + 12) % 13];
  const width = m.kind === Kind.Tube ? 3 : m.kind === Kind.Plate ? 2 : 5;
  switch (m.kind) {
    case Kind.Straight: case Kind.Tube: case Kind.Plate: case Kind.StraightFlush:
      return `${NAMES[m.kind]} ${at(m.key)} 到 ${at(m.key + width - 1)}`;
    case Kind.FullHouse: case Kind.Bomb: case Kind.Triple: case Kind.Pair: case Kind.Single:
      return `${nameOf(m)} ${m.key === 13 ? RANKS[level] : m.key > 13 ? ['小王', '大王'][m.key - 14] : RANKS[m.key]}`;
    default: return nameOf(m);
  }
}
export const isBomb = (m: Move) => m.kind === Kind.Bomb || m.kind === Kind.StraightFlush || m.kind === Kind.JokerBomb;

/** Spoken as well, word for word: PHRASES in art/voices.py. */
export const PHRASES = ['来来来，坐下打一局', '快点呀，茶都凉了', '这牌打得漂亮！', '你先走，我来挡着', '这把可就靠你了', '哎，别拆我的台呀', '手气真好呀', '哎呀，出错了！', '等我想想', '炸得好！', '再来一局，不许走', '承让，承让'];
export const FACES = ['👍', '😂', '😭', '😡', '🤔', '😴', '🎉', '🥚'];

export const team = (s: number) => (s & 1) as 0 | 1;
/** Where a seat is seen from another one: 0 oneself at the bottom, then to the right, as the turn goes. */
export const around = (seat: number, me: number) => ((seat - me + 4) % 4) as Seat;
