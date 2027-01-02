// A misclick is taken back if all opponents agree: see `undoes` in src/table/table.ts.
import { useEffect, useRef, useState } from 'preact/hooks';
import { play } from '../audio';
import { t } from '../lang';
import type { Scene } from '../table/protocol';
import { played } from '../table/settings';
import { session } from './state';
import './undo.css';

export function Undo({ scene }: { scene: Scene }) {
  const { link } = session.value!;
  const { plea, undo, seats, turn } = scene;
  const look = scene.look!;
  const me = look.me;
  const [late, setLate] = useState(0);
  const [told, setTold] = useState('');
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setLate(turn), undo);
    return () => clearTimeout(timer);
  }, [turn, undo]);
  // what has become of it
  const was = useRef({ round: look.round, plays: played(look), plea });
  useEffect(() => {
    const { round, plays, plea: asked } = was.current;
    was.current = { round: look.round, plays: played(look), plea };
    if (round !== look.round || !asked && played(look) >= plays || plea) return;
    const back = played(look) < plays;
    if (!back && asked!.seat !== me) return;
    setTold(back ? t('{name}收回了刚才出的牌', { name: asked?.seat === me ? t('你') : asked ? seats[asked.seat].name : seats[look.current].name }) : t('对手没有同意收回'));
  }, [scene]);
  useEffect(() => {
    if (!told) return;
    const timer = setTimeout(() => setTold(''), 3000);
    return () => clearTimeout(timer);
  }, [told]);
  const say = (yes: boolean) => () => (play('tap'), link.ask({ do: 'agree', yes }));
  if (plea?.waits.includes(me)) return (
    <div class="undo asks" role="alertdialog" aria-label={t('{name}想收回刚才出的牌', { name: seats[plea.seat].name })}>
      <span>{t('{name}想收回刚才出的牌', { name: seats[plea.seat].name })}</span><button type="button" onClick={say(true)}>{t('同意')}</button><button type="button" onClick={say(false)}>{t('不同意')}</button>
    </div>
  );
  if (plea?.seat === me) return <p class="undo" role="status">{t('等待对手同意收回')}</p>;
  if (told) return <p class="undo" role="status">{told}</p>;
  return undo && late !== turn ? <div class="undo may"><button type="button" onClick={() => (play('tap'), link.ask({ do: 'undo' }))}>{t('收回这手牌')}</button></div> : null;
}
