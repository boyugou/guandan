// What the others play, for those who hear the page instead of seeing it. The cards on the table are a picture.
import { useRef } from 'preact/hooks';
import { Kind, Phase } from '../engine/engine';
import { t } from '../lang';
import type { Scene } from '../table/protocol';
import { fullName } from './words';

/** How far a round has been told. */
export interface Told { round: number; plays: number; turn: number }
/** What is new at the table since `before`; nothing of what was there when one came. Also how far that is. */
export function spoken(before: Told | null, { look, seats, turn }: Scene): { now: Told; words: string[] } {
  if (!look) return { now: { round: 0, plays: 0, turn }, words: [] };
  const gone = look.gone ?? 0;
  const plays = gone + look.log.length;
  const now = { round: look.round, plays, turn };
  if (!before) return { now, words: [] };
  const from = before.round === look.round ? before.plays : 0;
  const words = look.log.slice(Math.max(0, from - gone)).flatMap(({ p, m }, i, all) => {
    const who = seats[p];
    // what one has played oneself one knows, unless a robot did it
    if (p === look.me && !(who.kind === 'person' && who.auto)) return [];
    const left = look.left[p];
    // how many are left now says nothing about an earlier play
    const last = !all.slice(i + 1).some((x) => x.p === p);
    return [t('{name}：{what}', { name: who.name, what: fullName(m, look.level) }) + (p !== look.me && m.kind !== Kind.Pass && last && left ? t('，') + t('剩 {n} 张', { n: left }) : '')];
  });
  if (look.phase === Phase.Play && look.current === look.me && (turn !== before.turn || before.round !== look.round)) words.push(t('轮到你出牌了'));
  return { now, words };
}

export function Spoken({ scene }: { scene: Scene }) {
  const told = useRef<Told | null>(null);
  const lines = useRef<{ n: number; text: string }[]>([]);
  const { now, words } = spoken(told.current, scene);
  told.current = now;
  for (const text of words) lines.current = [...lines.current.slice(-7), { n: (lines.current.at(-1)?.n ?? 0) + 1, text }];
  return <div class="sr" role="log" aria-live="polite" aria-relevant="additions">{lines.current.map(({ n, text }) => <p key={n}>{text}</p>)}</div>;
}
