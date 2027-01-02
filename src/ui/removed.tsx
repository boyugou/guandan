// Whom the host has removed from this room, and lets in again.

import { t } from '../lang';
import { GUEST } from '../table/protocol';
import { play } from '../audio';
import { Avatar, Button, Group, Sheet } from './kit';
import { session } from './state';
import './replace.css';

export function Removed({ onClose }: { onClose: () => void }) {
  const table = session.value?.table;
  // the seats are told whenever this list changes
  void session.value?.link.scene.value;
  const gone = table?.removed() ?? [];
  return (
    <Sheet title={t('已移出的人')} onClose={onClose} class="replace">
      {gone.length ? <Group>
        {gone.map((p) => (
          <div class="whom out" key={p.key}>
            <Avatar who={{ kind: 'person', id: '', here: true, host: false, auto: false, place: 0, loud: false, ...p }} />
            <span class="label">{p.name === GUEST ? t(GUEST) : p.name}</span>
            <Button onClick={() => (play('tap'), table!.readmit(p.key))}>{t('允许加入')}</Button>
          </div>
        ))}
      </Group> : null}
      <p class="hint">{t('允许后，对方打开原来的链接就能加入。')}{!!gone.length && !!session.value?.door?.web.value && t('如果对方换了设备或清除了浏览器数据，仍然可以用这个链接加入。想彻底阻止，请关闭房间再重新开，然后只把新链接发给其他人。')}</p>
    </Sheet>
  );
}
