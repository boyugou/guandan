// During a match the host gives the seat of a guest, or an empty one, to somebody else: who waits at the door, or who comes next.

import { useSignal } from '@preact/signals';
import type { Seat } from '../engine/engine';
import { t } from '../lang';
import type { Scene, Sitter } from '../table/protocol';
import { sendable } from './invite';
import { Avatar, Button, Group, Sheet, tagOf } from './kit';
import { queue, session, sheet } from './state';
import { play } from '../audio';
import './replace.css';

const may = (s: Sitter) => s.kind === 'empty' || (s.kind === 'person' && !s.host);
export const canReplace = (scene: Scene) => scene.seats.some(may);

export function Replace({ scene, onClose }: { scene: Scene; onClose: () => void }) {
  const { table, door } = session.value!;
  /** Whom one is asked about. Somebody may leave, or another may come, while this is open. */
  const asked = useSignal<{ seat: Seat; id: string; name: string } | null>(null);
  const gone = useSignal<{ seat: Seat; name: string } | null>(null);
  const copied = useSignal(false);
  const link = door && sendable(door.links.value);
  const first = queue.value[0];
  const free = (seat: Seat, name: string) => {
    table!.replace(seat);
    asked.value = null;
    gone.value = { seat, name };
  };
  const copy = () => navigator.clipboard.writeText(link!).then(() => {
    copied.value = true;
    setTimeout(() => (copied.value = false), 1500);
  }, () => {});

  const send = (kind: 'main' | 'plain') => link ? <Button kind={kind} onClick={copy}>{copied.value ? t('复制好了') : t('复制链接')}</Button>
    : <Button kind={kind} onClick={() => (sheet.value = 'invite')}>{t('请朋友进来')}</Button>;

  if (gone.value) {
    const { seat, name } = gone.value;
    const now = scene.seats[seat];
    const came = now.kind === 'person';
    return (
      <Sheet title={came ? t('{name}坐下了', { name: now.name }) : t('位子空出来了')} onClose={onClose} class="replace">
        <p role="status">{came ? (name ? t('{name}接着{old}的牌打。', { name: now.name, old: name }) : t('{name}接着这手牌打。', { name: now.name }))
          : <>{t('下一个点开链接的朋友坐这里，接着打这手牌。')}{now.kind === 'robot' ? t('这会儿先由机器人打。') : t('牌停着等他来。')}</>}</p>
        {!came && send('main')}
        <Button kind={came ? 'main' : 'plain'} onClick={onClose}>{t('回到牌桌')}</Button>
      </Sheet>
    );
  }
  const still = asked.value && scene.seats[asked.value.seat];
  if (asked.value && still?.kind === 'person' && still.id === asked.value.id) {
    const { seat } = asked.value;
    return (
      <Sheet title={t('请{name}离座？', { name: still.name })} onClose={onClose} class="replace">
        <p>{t('他的牌留给下一位。')}{first && t('{name}在等，马上坐下。', { name: first })}</p>
        <Button kind="main" onClick={() => free(seat, still.name)}>{t('请他离座')}</Button>
        <Button onClick={() => (asked.value = null)}>{t('先不换')}</Button>
      </Sheet>
    );
  }
  return (
    <Sheet title={t('换谁？')} onClose={onClose} class="replace">
      <Group>
        {scene.seats.map((s, i) => may(s) && (
          <button type="button" class="go whom" key={i} onClick={() => (play('tap'), s.kind === 'person' ? (asked.value = { seat: i as Seat, id: s.id, name: s.name }) : free(i as Seat, ''))}>
            {s.kind === 'person' && <Avatar who={s} />}<span class="label">{s.kind === 'person' ? s.name : t('空位子')}</span><small>{s.kind === 'person' ? tagOf(s) ?? t('在') : t('等人来')}</small>
          </button>
        ))}
      </Group>
      <p class="hint">{queue.value.length ? t('{names}在等位子', { names: queue.value.join(t('、')) }) : t('先把链接发给来顶的朋友，他到了会在这儿排队。')}</p>
      {send('plain')}
    </Sheet>
  );
}
