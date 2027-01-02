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

  const send = (kind: 'main' | 'plain') => link ? <Button kind={kind} onClick={copy}>{copied.value ? t('已复制') : t('复制链接')}</Button>
    : <Button kind={kind} onClick={() => (sheet.value = 'invite')}>{t('邀请好友')}</Button>;

  if (gone.value) {
    const { seat, name } = gone.value;
    const now = scene.seats[seat];
    const came = now.kind === 'person';
    return (
      <Sheet title={came ? t('{name}已入座', { name: now.name }) : t('座位已空出')} onClose={onClose} class="replace">
        <p role="status">{came ? (name ? t('{name}接替{old}，继续打这手牌。', { name: now.name, old: name }) : t('{name}继续打这手牌。', { name: now.name }))
          : <>{t('下一位打开链接的好友会坐在这里，继续打这手牌。')}{now.kind === 'robot' ? t('在此之前由机器人代打。') : t('在此之前牌局暂停。')}</>}</p>
        {!came && send('main')}
        <Button kind={came ? 'main' : 'plain'} onClick={onClose}>{t('回到牌桌')}</Button>
      </Sheet>
    );
  }
  const still = asked.value && scene.seats[asked.value.seat];
  if (asked.value && still?.kind === 'person' && still.id === asked.value.id) {
    const { seat } = asked.value;
    return (
      <Sheet title={t('把{name}移出房间？', { name: still.name })} onClose={onClose} class="replace">
        <p>{t('他的手牌由下一位好友接着打。')}{t('对方不能再加入这个房间，除非你允许。')}{first && t('{name}正在排队，会立刻入座。', { name: first })}</p>
        <Button kind="main" onClick={() => free(seat, still.name)}>{t('移出房间')}</Button>
        <Button onClick={() => (asked.value = null)}>{t('取消')}</Button>
      </Sheet>
    );
  }
  return (
    <Sheet title={t('选择要换下的人')} onClose={onClose} class="replace">
      <Group>
        {scene.seats.map((s, i) => may(s) && (
          <button type="button" class="go whom" key={i} onClick={() => (play('tap'), s.kind === 'person' ? (asked.value = { seat: i as Seat, id: s.id, name: s.name }) : free(i as Seat, ''))}>
            {s.kind === 'person' && <Avatar who={s} />}<span class="label">{s.kind === 'person' ? s.name : t('空座位')}</span><small>{s.kind === 'person' ? tagOf(s) ?? t('在线') : t('等待加入')}</small>
          </button>
        ))}
      </Group>
      <p class="hint">{queue.value.length ? t('{names}正在排队', { names: queue.value.join(t('、')) }) : t('先把链接发给要接替的好友。好友加入后会显示在这里。')}</p>
      {send('plain')}
      {!!table!.removed().length && <Button onClick={() => (sheet.value = 'removed')}>{t('已移出 {n} 人', { n: table!.removed().length })}</Button>}
    </Sheet>
  );
}
