// A misclick is taken back if all opponents agree: see `undoes` in src/table/table.ts.
import type { VNode } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { play } from '../audio';
import { t } from '../lang';
import type { Scene } from '../table/protocol';
import { played } from '../table/settings';
import { session } from './state';
import './undo.css';

/** What is said of it in the place for words above the hand. `asks`: a question to whoever sits here, and it stands there instead of the buttons. */
export function useUndo(scene: Scene): { asks: boolean; words: VNode; /** taking back, where one may */ may?: () => void } | null {
  const { link, practice } = session.value!;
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
    if (back ? !asked && look.current === me : asked!.seat !== me) return;
    setTold(back ? t('{name}收回了刚才出的牌', { name: asked?.seat === me ? t('你') : asked ? seats[asked.seat].name : seats[look.current].name }) : t('对手没有同意收回'));
  }, [scene]);
  useEffect(() => {
    if (!told) return;
    const timer = setTimeout(() => setTold(''), 3000);
    return () => clearTimeout(timer);
  }, [told]);
  const say = (yes: boolean) => () => (play('tap'), link.ask({ do: 'agree', yes }));
  if (practice || scene.watch) return null;
  if (plea?.waits.includes(me)) return { asks: true, words: (
    <p class="waits undo asks" role="alertdialog" aria-label={t('{name}想收回刚才出的牌', { name: seats[plea.seat].name })}>
      {t('{name}想收回刚才出的牌', { name: seats[plea.seat].name })}<button type="button" onClick={say(true)}>{t('同意')}</button><button type="button" onClick={say(false)}>{t('不同意')}</button>
    </p>
  ) };
  if (plea?.seat === me) return { asks: false, words: <p class="waits undo" role="status">{t('等待对手同意收回')}</p> };
  if (told) return { asks: false, words: <p class="waits undo" role="status">{told}</p> };
  const may = () => (play('tap'), link.ask({ do: 'undo' }));
  return undo && late !== turn ? { asks: false, may, words: <p class="waits undo may"><button type="button" onClick={may}>{t('收回这手牌')}</button></p> } : null;
}
