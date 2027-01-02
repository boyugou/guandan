// Between two rounds the host lets people change places, and with them the teams: on the result, and in the menu.
import { useSignal } from '@preact/signals';
import { play } from '../audio';
import { Phase, type Seat } from '../engine/engine';
import { t } from '../lang';
import type { Scene } from '../table/protocol';
import { Avatar, Button, Sheet } from './kit';
import { session, sheet } from './state';
import { team } from './words';
import './seats.css';

/** Two robots that change places change nothing for anybody. */
export const canMove = (scene: Scene) => !!session.value?.table && !session.value.practice && scene.look!.phase >= Phase.RoundOver && scene.seats.filter((s) => s.kind === 'person').length > 1;
export const MoveSeats = ({ scene }: { scene: Scene }) => (canMove(scene) ? <Button kind="quiet" class="review-now" onClick={() => (sheet.value = 'seats')}>{t('换座位')}</Button> : null);

export function Seats({ scene, onClose }: { scene: Scene; onClose: () => void }) {
  const table = session.value!.table!;
  const first = useSignal<Seat | null>(null);
  const me = scene.me ?? 0;
  const pick = (seat: Seat) => {
    play('tap');
    if (first.value !== null && first.value !== seat) table.swap(first.value, seat);
    first.value = first.value === null ? seat : null;
  };
  const side = (of: number) => (
    <section>
      <h3>{of === team(me) ? t('我们') : t('他们')}</h3>
      {scene.seats.map((s, i) => team(i) === of && (
        <button type="button" key={i} aria-pressed={first.value === i} class={first.value === i ? 'on' : ''} onClick={() => pick(i as Seat)}>
          {s.kind === 'empty' ? <span class="egg chair" aria-hidden="true" /> : <Avatar who={s} />}<b>{s.kind === 'empty' ? t('空座位') : s.name}</b>
        </button>
      ))}
    </section>
  );
  return (
    <Sheet title={t('换座位')} onClose={onClose} class="change-seats">
      <p class="hint" role="status">{first.value === null ? t('依次点两个人，互换座位。') : t('选择要换到的座位')}</p>
      <div class="teams-of">{side(team(me))}{side(1 - team(me))}</div>
      {scene.look!.phase === Phase.RoundOver && <p class="hint">{t('级数不变：换到哪一方，就接着打哪一方的级数。')}</p>}
      <div class="two"><Button onClick={() => (play('deal'), (first.value = null), table.mix())}>{t('随机分队')}</Button><Button kind="main" onClick={onClose}>{t('完成')}</Button></div>
    </Sheet>
  );
}
