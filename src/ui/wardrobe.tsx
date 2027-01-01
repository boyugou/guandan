// What one's own egg looks like. The egg stands on the table, or as a picture where there is no real place, and beside
// it is everything there is to choose.

import { useEffect, useRef } from 'preact/hooks';
import { play } from '../audio';
import { t } from '../lang';
import { Avatar, Button, IconButton } from './kit';
import { live } from './live';
import { EGGS } from './place';
import { dressing, prefs, sheet, wear } from './state';
import './wardrobe.css';

/** What the eight are, by their faces. */
export const KINDS = () => [t('茶叶蛋'), t('咸鸭蛋'), t('鹌鹑蛋'), t('红蛋'), t('白煮蛋'), t('土鸡蛋'), t('松花蛋'), t('青花蛋')];

/** The panel was called from the settings, and goes back there. */
let from: typeof sheet.value = null;
export function dress() {
  from = sheet.value;
  sheet.value = null;
  dressing.value = true;
}
const done = () => {
  dressing.value = false;
  sheet.value = from;
  from = null;
};

const own = (face: number, name: string) => ({ kind: 'person', id: '', name, face, here: true, host: false, auto: false, place: 0, loud: true }) as const;

/** One's own egg as a button. */
export const OwnEgg = () => (
  <button type="button" class="own-egg" aria-label={t('换个样子')} onClick={() => (play('tap'), dress())}>
    <Avatar who={own(prefs.value.face, prefs.value.name)} />
    <i aria-hidden="true">{t('换')}</i>
  </button>
);

/** For the keys: from one choice to the next, as in every group of radio buttons. */
function steer(e: KeyboardEvent) {
  const to = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
  if (!to) return;
  e.preventDefault();
  const all = [...(e.currentTarget as Element).querySelectorAll<HTMLElement>('[role=radio]')];
  const next = all[(all.indexOf(document.activeElement as HTMLElement) + to + all.length) % all.length];
  next?.focus();
  next?.click();
}

export function Wardrobe() {
  const { face, name } = prefs.value;
  const stage = live.value;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>('[aria-checked=true]')?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopImmediatePropagation(), done());
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, []);
  useEffect(() => {
    if (!stage) return;
    stage.touches = { egg: () => play('hop') };
    return () => void (stage.touches = {});
  }, [stage]);
  const pick = (to: number) => {
    play(stage ? 'hop' : 'tap');
    wear(to);
  };
  return (
    <main class={`wardrobe ${stage === false ? 'plain' : ''}`}>
      {stage === false && <div class="mirror" key={face}><Avatar who={own(face, name)} /></div>}
      <section class="sheet" role="dialog" aria-label={t('换个样子')} ref={box}>
        <header><h2>{t('换个样子')}</h2><IconButton name="close" label={t('关闭')} onClick={done} /></header>
        <div class="body">
          <div class="rack" role="radiogroup" aria-label={t('样子')} onKeyDown={steer}>
            {KINDS().map((kind, i) => (
              <button type="button" role="radio" key={i} aria-checked={i === face} tabIndex={i === face ? 0 : -1} class={i === face ? 'on' : ''} onClick={() => i !== face && pick(i)}>
                <img src={EGGS[i]} alt="" draggable={false} /><span>{kind}</span>
              </button>
            ))}
          </div>
        </div>
        <footer><Button kind="main" onClick={done}>{t('就它了')}</Button></footer>
      </section>
    </main>
  );
}
