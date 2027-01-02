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
      <p>{t('屏蔽后，这台设备不再显示对方的消息和催牌，也不播放对方和共用话筒的人的语音。')}</p>
      {people.length ? <Group>
        {people.map(({ name, id }) => (
          <Switch key={id} label={name} value={blocked.value.has(id)} onChange={(on) => block(id, on)} />
        ))}
      </Group> : <p>{t('其他玩家还没入座')}</p>}
      <p>{t('换座或重连后仍有效，关闭页面后清除。')}</p>
      {table && people.filter((p) => blocked.value.has(p.id)).map(({ name, id }) => (
        <Group key={id}><Go leaves onClick={() => remove(id)} note={t('本房间拒绝这个玩家标识。对方换设备后仍可能进来。')}>{t('请{name}离座并禁止返回', { name })}</Go></Group>
      ))}
      {table && excluded.value.size > 0 && <Group><Go onClick={() => (excluded.value = new Set())}>{t('允许被请离的玩家返回')}</Go></Group>}
    </Sheet>
  );
}
