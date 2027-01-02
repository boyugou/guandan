// What can be counted about two plays, in words. Nothing here guesses at reasons: the network gives none.

import { Kind, type Engine, type Look, type Move, type Seat } from '../engine/engine';
import { t } from '../lang';
import { isBomb, nameOf, team } from '../ui/words';

const strength = (rank: number, level: number) => (rank > 12 ? rank + 1 : rank === level ? 13 : rank);

/** At most three, the plainest first. */
export function facts(engine: Engine, look: Look, mine: Move, best: Move): string[] {
  const { hand, level, me, last, lastPlayer } = look;
  const groups = (m?: Move) => {
    const left = [...hand];
    m?.cards.forEach((c) => left.splice(left.indexOf(c), 1));
    return left.length ? engine.sort(left, level) : [];
  };
  const pass = (m: Move) => m.kind === Kind.Pass;
  const bombs = (all: Move[]) => all.filter(isBomb).length;
  /** Bombs that are in the hand before, and after it neither there nor played. */
  const broken = (m: Move) => bombs(groups()) - bombs(groups(m)) - +isBomb(m);
  const wild = (m: Move) => m.cards.filter((c) => c === level * 4 + 1).length;
  const out: string[] = [];
  if (mine.kind === Kind.Tribute) return out;

  if (last && lastPlayer !== me && team(lastPlayer) === team(me) && !pass(mine)) out.push(t('这一圈已经是对家最大'));
  if (isBomb(mine) && !isBomb(best)) out.push(t('你用了一个炸弹，它没有用'));
  else if (broken(mine) > Math.max(0, broken(best))) out.push(t('你这一手拆了一个炸弹'));
  if (wild(mine) > wild(best)) out.push(t('你多用了一张逢人配'));
  const [a, b] = [groups(mine).length, groups(best).length];
  if (a > b) out.push(t('出完理一理，你还剩 {a} 手，它还剩 {b} 手', { a, b }));
  if (mine.kind === best.kind && mine.key > best.key && mine.cards.length === best.cards.length && !isBomb(mine)) out.push(t('同样是{kind}，它出得更小', { kind: nameOf(mine) }));
  const need = { [Kind.Single]: 1, [Kind.Pair]: 2 }[best.kind as number];
  // a wild card helps a pair up; a joker it cannot be
  const wilds = look.out?.[level] ? 1 : 0;
  if (need && look.out?.every((n, rank) => strength(rank, level) <= best.key || n + (need > 1 && rank < 13 && n ? wilds : 0) < need)) out.push(t('外面没有比它更大的{kind}了', { kind: nameOf(best) }));
  for (const [by, name] of [[1, t('下家')], [3, t('上家')]] as const) {
    const n = look.left[(me + by) % 4 as Seat];
    if (n && n <= 6) out.push(t('{name}这时只剩 {n} 张', { name, n }));
  }
  return out.slice(0, 3);
}
