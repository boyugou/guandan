// What is different about the people at the table, in words.

import { t } from './lang';
import { levelName } from './ui/words';
import type { Scene, Sitter } from './table/protocol';

const people = (s: Scene) => new Map(s.seats.flatMap((x, i) => (x.kind === 'person' && i !== s.me ? [[x.id, { name: x.name, seat: i }] as const] : [])));

export function changes(was: Scene, now: Scene): string {
  const [old, here] = [people(was), people(now)];
  const join = (names: string[]) => names.join(t('、'));
  const gone = [...old].filter(([id]) => !here.has(id) && !now.seats.some((x) => x.kind === 'person' && x.id === id)).map(([, p]) => p);
  const came = [...here].filter(([id]) => !old.has(id) && !was.seats.some((x) => x.kind === 'person' && x.id === id)).map(([, p]) => p);
  const instead = gone.length === 1 && now.look ? now.seats[gone[0].seat] : null;
  return [
    gone.length && (instead?.kind === 'robot' ? t('{name}离开了，由机器人{robot}（{level}）接替', { name: gone[0].name, robot: instead.name, level: levelName(instead.level, now.seats.length) }) : t('{names}离开了', { names: join(gone.map((p) => p.name)) })),
    came.length && t('{names}加入了', { names: join(came.map((p) => p.name)) }),
  ].filter(Boolean).join(t('，'));
}

/** The seats of a round that is over. The same person may look different by now; robots may not, and get other names when somebody goes. */
export const asSeated = (then: readonly Sitter[], now: readonly Sitter[]): Sitter[] =>
  then.map((old, i) => {
    const s = now[i];
    return old.kind === 'person' && s.kind === 'person' && s.id === old.id ? s : old;
  });
