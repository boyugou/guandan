import { Kind, Phase, type Card, type Move, type Seat } from '../engine/engine';
import { each, t } from '../lang';
import type { Level, Recall, Scene } from '../table/protocol';

export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const LEVELS: Record<Level, string> = each(() => ({ 1: t('入门'), 2: t('新手'), 3: t('普通'), 4: t('熟练'), 5: t('资深'), 6: t('高手'), 7: t('大师') }));
const ABOUT: Record<Level, string> = each(() => ({
  1: t('最容易。常漏看能出的牌，过早用炸弹'),
  2: t('会组合牌型，不记牌，有时出错'),
  3: t('记得最近两轮的牌，偶尔出错'),
  4: t('记得最近两轮的牌，很少出错'),
  5: t('记得最近八轮的牌，更早的只记大牌'),
  6: t('记得所有出过的牌'),
  7: t('最强。记得所有出过的牌，还会推算后面的出法'),
}));
/** With six at the table there are three, and they play in another way than those of four by the same names. */
const SIX: Partial<Record<Level, string>> = each(() => ({
  1: t('最容易。常漏看能出的牌，不留意别人剩几张'),
  3: t('会组合牌型，配合队友，记得出过的牌'),
  6: t('最强。算牌更准，配合更好'),
}));
/** The levels among which one chooses, for so many people. */
export const levelsFor = (n: number): Level[] => (n > 4 ? [1, 3, 6] : [1, 2, 3, 4, 5, 6, 7]);
/** What a level comes to there. */
export const levelOf = (level: Level, n: number): Level => (n > 4 ? (level < 3 ? 1 : level < 6 ? 3 : 6) : level);
export const levelName = (level: Level, n: number) => LEVELS[levelOf(level, n)];
export const aboutLevel = (level: Level, n: number) => (n > 4 ? SIX[levelOf(level, n)]! : ABOUT[level]);
const PLACES = each(() => [t('头游'), t('二游'), t('三游'), t('四游'), t('五游')]);
/** What the place is called in which somebody went out, 0 for the first, among `n` people. */
export const placeOf = (place: number, n: number) => (place === n - 1 ? t('末游') : PLACES[place]);

const NAMES: Record<Kind, string> = each(() => ({
  [Kind.Pass]: t('不出'), [Kind.Single]: t('单张'), [Kind.Pair]: t('对子'), [Kind.Triple]: t('三张'), [Kind.FullHouse]: t('三带二'), [Kind.Straight]: t('顺子'),
  [Kind.Tube]: t('三连对'), [Kind.Plate]: t('钢板'), [Kind.Bomb]: t('炸弹'), [Kind.StraightFlush]: t('同花顺'), [Kind.JokerBomb]: t('四大天王'), [Kind.Tribute]: t('还贡'),
}));
const BOMBS = each(() => ['', '', '', '', t('四张炸'), t('五张炸'), t('六张炸'), t('七张炸'), t('八张炸'), t('九张炸'), t('十张炸'), t('十一张炸'), t('十二张炸'), t('十三张炸'), t('十四张炸'), t('十五张炸')]);

export const nameOf = (m: Move) => (m.kind === Kind.Bomb ? BOMBS[m.cards.length] : m.kind === Kind.JokerBomb && m.cards.length > 4 ? t('六大天王') : NAMES[m.kind]);

/** On the band around cards that are held together: how many there are of a bomb one sees. */
export const bandOf = (m: Move) => (m.kind === Kind.Bomb ? NAMES[m.kind] : nameOf(m));

/** With its rank, to choose between two readings of the same cards. */
export function fullName(m: Move, level: number): string {
  const at = (p: number) => RANKS[(p + 12) % 13];
  const width = m.kind === Kind.Tube ? 3 : m.kind === Kind.Plate ? 2 : 5;
  switch (m.kind) {
    case Kind.Straight: case Kind.Tube: case Kind.Plate: case Kind.StraightFlush:
      return t('{name} {from} 到 {to}', { name: NAMES[m.kind], from: at(m.key), to: at(m.key + width - 1) });
    case Kind.FullHouse: case Kind.Bomb: case Kind.Triple: case Kind.Pair: case Kind.Single:
      return t('{name} {rank}', { name: nameOf(m), rank: m.key === 13 ? RANKS[level] : m.key > 13 ? [t('小王'), t('大王')][m.key - 14] : RANKS[m.key] });
    default: return nameOf(m);
  }
}
export const isBomb = (m: Move) => m.kind === Kind.Bomb || m.kind === Kind.StraightFlush || m.kind === Kind.JokerBomb;

/** In the order of `FIRST` in src/table/say.ts. */
export const FACES = ['👍', '😂', '😭', '😡', '🤔', '😴', '🎉', '🥚'];

/** So many cards left are few. */
const FEW = 6;
/** What one would say just now. It goes only by what the whole table sees: by one's own cards it would tell what they are. */
export function fitting({ look, me }: Pick<Scene, 'look' | 'me'>): number[] {
  if (!look) return [0, 36, 15];
  if (look.phase >= Phase.RoundOver) return [10, 11, 34];
  if (look.last && isBomb(look.last) && look.lastPlayer !== me) return [23, 9, 24];
  const mine = look.current === me;
  if (look.left.some((n, s) => s !== me && n && n <= FEW)) return [mine ? 14 : 12, 16, 20];
  if (mine) return [14, 15, 16];
  return look.log.filter((x) => x.p === me).at(-1)?.m.kind === Kind.Pass ? [12, 17, 18] : [12, 1, 13];
}

export const team = (s: number) => (s & 1) as 0 | 1;
/** Whether somebody is called 你. Whoever looks on sees the table from a seat that is not theirs. */
export const isMe = ({ me, look }: Scene, seat: number) => me !== null && seat === look?.me;
/** Where a seat is seen from another one: 0 oneself at the bottom, then to the right, as the turn goes. */
export const around = (seat: number, me: number, n: number) => ((seat - me + n) % n) as Seat;
/** From which side the sound of somebody comes, counted as by `around`: -0.6 for the left one. */
export const panOf = (at: number, n: number) => (at ? Math.round(Math.sin((at / n) * 2 * Math.PI) * 60) / 100 : 0);
/** All seats of a table for `n`. */
export const seatsOf = (n: number) => Array.from({ length: n }, (_, i) => i as Seat);

/** Whether these cards take a bomb in the hand apart. Cards that stand for others do not count. */
export function breaks(cards: readonly Card[], hand: readonly Card[], level: number): boolean {
  const real = (c: Card) => c !== level * 4 + 1;
  const many = (of: readonly Card[], rank: number) => of.filter((c) => real(c) && c < 52 && c >> 2 === rank).length;
  return cards.some((c) => {
    if (c >= 52 || !real(c)) return false;
    const had = many(hand, c >> 2);
    const left = had - many(cards, c >> 2);
    return had >= 4 && left > 0 && left < 4;
  });
}

/** What the host allows, in a few words: on the card of the rules, and when it is changed. */
export const mayCount = (on: boolean) => (on ? t('有记牌器') : t('没有记牌器'));
export const mayHint = (on: boolean) => (on ? t('可以用提示') : t('不能用提示'));
export const mayRecall = (r: Recall) => ({ all: t('能回看每一轮'), last: t('只能回看上一轮'), none: t('不能回看出牌') })[r];
/** By which cards lie in order: the level above the aces, the jokers above that. */
export const strength = (c: Card, level: number) => (c >= 52 ? c * 4 : c >> 2 === level ? 200 - (c & 3) : (c >> 2) * 4 + 3 - (c & 3));
