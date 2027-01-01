import { Kind, type Move } from '../engine/engine';

/** What a voice may be asked for. Where there are variants, `pass.1` and so on, one of them is taken. */
export type Line = string;

/** 2 to A, small joker, big joker: in the names of the clips, and as they are written. */
const KEYS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', 'x', 'X'];
const RANKS = ['二', '三', '四', '五', '六', '七', '八', '九', '十', 'J', 'Q', 'K', 'A', '小王', '大王'];
const COUNT = ['', '一', '两', '三', '四', '五', '六', '七', '八', '九', '十'];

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

/** The same in words, for those who read. */
export function callOf(m: Move, level: number): string {
  const name = RANKS[rank(m.key, level)];
  switch (m.kind) {
    case Kind.Pass: return '不要';
    case Kind.Single: return name;
    case Kind.Pair: return `对${name}`;
    case Kind.Triple: return `三个${name}`;
    case Kind.FullHouse: return '三带二';
    case Kind.Straight: return '顺子';
    case Kind.Tube: return '三连对';
    case Kind.Plate: return '钢板';
    case Kind.Bomb: return `${COUNT[m.cards.length]}个${name} 炸弹`;
    case Kind.StraightFlush: return '同花顺';
    case Kind.JokerBomb: return '四大天王';
    case Kind.Tribute: return '还贡';
  }
}

const FIXED: Record<string, Line> = { 不要: 'pass', 过: 'pass', 三带二: 'full', 顺子: 'straight', 三连对: 'tube', 钢板: 'plate', 同花顺: 'flush', 四大天王: 'kings', 还贡: 'tribute', 接风: 'wind', 抗贡: 'resist' };

/** From words back to the clip, for callers that still hand over text. */
export function lineFor(text: string): Line | undefined {
  const left = /剩(.+)张/.exec(text);
  if (left) return COUNT.includes(left[1]) ? `left${COUNT.indexOf(left[1])}` : undefined;
  const bomb = /^(.)个.+炸弹$/.exec(text);
  if (bomb) return `b${COUNT.indexOf(bomb[1])}`;
  const [, many, name] = /^(对|三个|)(.+)$/.exec(text) ?? [];
  const at = RANKS.indexOf(name);
  return FIXED[text] ?? (at < 0 ? undefined : `${many ? (many === '对' ? 'p' : 't') : 's'}${KEYS[at]}`);
}
