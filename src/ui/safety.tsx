import type { Seat } from '../engine/engine';
import { t } from '../lang';
import { block, blocked, excluded } from '../mutes';
import type { Scene } from '../table/protocol';
import { Go, Group, Sheet, Switch } from './kit';
import { session } from './state';

/** The local block follows a badge, never a display name or a chair. Only a host may refuse a seat. */
export function Safety({ scene, onClose }: { scene: Scene; onClose: () => void }) {
  const s = session.value;
  const table = s?.table;
  const people = scene.seats.flatMap((p, i) => p.kind === 'person' && i !== scene.me ? [p] : []);
  const remove = (id: string) => {
    // Re-read the current seats. A swap or departure can race a button press.
    if (!table || s !== session.peek() || !blocked.peek().has(id)) return;
    const at = s.link.scene.peek()?.seats.findIndex((p) => p.kind === 'person' && !p.host && p.id === id);
    if (at === undefined || at < 0) return;
    excluded.value = new Set([...excluded.peek(), id]);
    table.dismiss(at as Seat);
  };

  return (
    <Sheet class="safety" title={t('屏蔽玩家')} onClose={onClose}>
      <p>{t('屏蔽后，本机不再显示对方的消息和提醒，也不播放对方的语音。与对方共用麦克风的人也会一起静音。')}</p>
      {people.length ? <Group>
        {people.map(({ name, id }) => (
          <Switch key={id} label={name} value={blocked.value.has(id)} onChange={(on) => block(id, on)} />
        ))}
      </Group> : <p>{t('没有其他玩家入座')}</p>}
      <p>{t('更换座位或重新连接后仍然有效，关闭本页后清除。')}</p>
      {table && people.filter((p) => blocked.value.has(p.id)).map(({ name, id }) => (
        <Group key={id}><Go leaves onClick={() => remove(id)} note={t('对方不能再加入这个房间。如果换一台设备，仍然可能加入。')}>{t('移出{name}，不再允许加入', { name })}</Go></Group>
      ))}
      {table && excluded.value.size > 0 && <Group><Go onClick={() => (excluded.value = new Set())}>{t('允许已移出的玩家加入')}</Go></Group>}
    </Sheet>
  );
}
