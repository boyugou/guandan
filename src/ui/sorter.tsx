// The ways to arrange one's own cards, to be chosen while one looks at them: the panel leaves the hand free.

import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { play } from '../audio';
import { Kind, Taste } from '../engine/engine';
import { each, t } from '../lang';
import { cardOf, type Column, type Gap, type Habits, type Shape, type Way } from './arrange';
import { canUndo, columns, habit, otherwise, sorting, undo } from './hand';
import { Button, Choice, Icon, IconButton } from './kit';
import { engine, prefer, prefs } from './state';
import { insets, unit } from './stage';
import './sorter.css';

const NAMES = each(() => ({ rank: t('按点数'), type: t('按牌型'), suit: t('按花色') }));
const ways = (): [Way, string][] => [['rank', NAMES.rank], ['type', NAMES.type], ['suit', NAMES.suit]];
const TASTES = each(() => [t('均衡'), t('手数少'), t('单张少'), t('炸弹不拆'), t('同花顺')]);

/** What the cards were just arranged by. */
export const tellWay = () => NAMES[prefs.peek().arrange];

export function openSorter() {
  play('tap');
  sorting.value = !sorting.peek();
}

/** How many plays a hand takes, and how many of them are single cards. */
function gist(cols: Column[]) {
  return { n: cols.length, one: cols.filter((c) => c.ids.length === 1).length };
}

function Tastes({ level }: { level: number }) {
  const { taste } = prefs.value;
  const shape = (cols: Column[]) => cols.map((c) => c.ids.map(cardOf).sort().join()).join('|');
  const now = shape(otherwise({ arrange: 'type' }));
  const bombs = (cols: Column[]) => cols.filter((c) => c.ids.length > 3 && engine.read(c.ids.map(cardOf), level, null).some((m) => m.kind === Kind.Bomb || m.kind === Kind.StraightFlush || m.kind === Kind.JokerBomb)).length;
  return (
    <div class="tastes" role="radiogroup" aria-label={t('按牌型')}>
      {TASTES.map((name, i) => {
        const cols = otherwise({ arrange: 'type', taste: i as Taste });
        const { n, one } = gist(cols);
        return (
          <button type="button" role="radio" aria-checked={taste === i} class={taste === i ? 'on' : ''} onClick={() => habit({ taste: i as Taste })}>
            <b>{name}</b>{taste !== i && shape(cols) === now ? <small>{t('一样')}</small>
              : <><small>{t('{n} 手', { n })}</small><small>{t('{n} 单', { n: one })} {t('{n} 炸', { n: bombs(cols) })}</small></>}
          </button>
        );
      })}
    </div>
  );
}

const shapes = (): [Shape, string][] => [['auto', t('自动')], ['fan', t('一排')], ['rows', t('两排')], ['columns', t('竖排')]];
const gaps = (): [Gap, string][] => [[0, t('紧')], [1, t('正常')], [2, t('宽')]];
/** In the panel. */
function Common() {
  const p = prefs.value;
  const set = (h: Partial<Habits>) => habit(h);
  return (
    <>
      <Choice label={t('摆法')} value={p.shape} options={shapes()} onChange={(shape) => (play('sort'), prefer({ shape }))} />
      <Choice label={t('间距')} value={p.gap} options={gaps()} onChange={(gap) => prefer({ gap })} />
      <Choice label={t('大牌')} value={p.rising} options={[[false, t('在左')], [true, t('在右')]]} onChange={(rising) => set({ rising })} />
      <Choice label={t('级牌')} value={p.levels} options={[['strength', t('按大小')], ['place', t('按点数')], ['apart', t('配牌单放')]] as [Habits['levels'], string][]} onChange={(levels) => set({ levels })} />
      <Choice label={t('炸弹和成组')} value={p.front} options={[['left', t('在左')], ['right', t('在右')]] as [Habits['front'], string][]} onChange={(front) => set({ front })} />
    </>
  );
}

/** In the settings: everything about one's own hand. */
export function HandChoices() {
  const p = prefs.value;
  // whoever has changed one of them finds it at once
  const more = useSignal(p.gap !== 1 || p.levels !== 'strength' || p.front !== 'left');
  return (
    <>
      <Choice label={t('排序')} value={p.arrange} options={ways()} onChange={(arrange) => habit({ arrange })} />
      {p.arrange === 'type' && <Choice label={t('组牌')} value={p.taste} options={TASTES.map((name, i) => [i as Taste, name])} onChange={(taste) => habit({ taste })} />}
      <Choice label={t('摆法')} value={p.shape} options={shapes()} onChange={(shape) => (play('sort'), prefer({ shape }))} />
      <Choice label={t('大牌')} value={p.rising} options={[[false, t('在左')], [true, t('在右')]]} onChange={(rising) => habit({ rising })} />
      <Choice label={t('出牌以后')} value={p.stay} options={[[false, t('重新理')], [true, t('不动')]]} onChange={(stay) => prefer({ stay })} />
      <Choice label={t('新的一副')} value={p.begin ?? ''} options={[['', t('照旧')], ...ways()] as [Way | '', string][]} onChange={(begin) => prefer({ begin: begin || null })} />
      {more.value && (
        <>
          <Choice label={t('间距')} value={p.gap} options={gaps()} onChange={(gap) => prefer({ gap })} />
          <Choice label={t('级牌')} value={p.levels} options={[['strength', t('按大小')], ['place', t('按点数')], ['apart', t('配牌单放')]] as [Habits['levels'], string][]} onChange={(levels) => habit({ levels })}
            note={{ strength: t('排在王的后面'), place: t('打几就排在几的位置'), apart: t('红桃级牌放在一头，别的按大小') }[p.levels]} />
          <Choice label={t('炸弹和成组')} value={p.front} options={[['left', t('在左')], ['right', t('在右')]] as [Habits['front'], string][]} onChange={(front) => habit({ front })} />
        </>
      )}
      <Button kind="quiet" class="more" aria-expanded={more.value} onClick={() => (more.value = !more.value)}>{more.value ? t('收起') : t('更多理法')}</Button>
    </>
  );
}

/**
 * Where there is room for it, at the left: no further right than `free[0]` and with its lower edge at `free[1]`, so that it
 * covers none of the plays. Else above the buttons, whose upper edge is at `buttons`, so that one can play meanwhile, and
 * on a phone above the hand at `hand`.
 */
export function Sorter({ free: [right, low], buttons, hand, level }: { free: [number, number]; buttons: number; hand: number; level: number }) {
  const room = right - insets.value / 2 - 12 * unit() - 8;
  // two habits to a row, or one where that is too narrow and there is the height for it
  const score = 62 * unit();
  const wide = room >= 396 || (room >= 366 && low < 300 + score);
  const beside = room >= 276 && low >= (wide ? 200 : 300) + score;
  const top = Math.round(beside ? low : buttons >= 166 * Math.max(1, unit()) ? buttons : hand);
  const p = prefs.value;
  const body = useRef<HTMLDivElement>(null);
  const more = useSignal(false);
  const look = () => void (more.value = body.current!.scrollHeight - body.current!.scrollTop - body.current!.clientHeight > 4);
  useEffect(look);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.shade')) return;
      e.stopImmediatePropagation();
      sorting.value = false;
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, []);
  // the next time one sits down it is closed
  useEffect(() => () => void (sorting.value = false), []);
  return (
    <section class={`sorter ${beside ? (wide ? 'beside low' : 'beside') : top < 262 * Math.max(1, unit()) ? 'low' : ''}`} role="dialog" aria-label={t('理牌')} style={{ bottom: `calc(100% - ${top}px)`, maxHeight: `calc(${top - 4}px - var(--top))`, ...(beside && { '--w': `${Math.min(room, wide ? 500 : 380)}px`, '--u': Math.min(room / (wide ? 430 : 340), 1.15) }) }}>
      <header>
        <div class="options ways-to" role="radiogroup" aria-label={t('理牌')}>
          {ways().map(([way, name]) => <button type="button" role="radio" aria-checked={p.arrange === way} class={p.arrange === way ? 'on' : ''} onClick={() => habit({ arrange: way })}>{name}</button>)}
        </div>
        <IconButton name="undo" label={t('退一步')} disabled={!canUndo.value} onClick={undo} />
        <IconButton name="close" label={t('关闭')} onClick={() => (sorting.value = false)} />
      </header>
      <div ref={body} class={`body ${more.value ? 'more' : ''}`} onScroll={look}>
        {p.arrange === 'type' && columns.value.length > 0 && <Tastes level={level} />}
        <div class="habits"><Common /></div>
        <p class="fine">{t('按住一张牌，可以拖到别处，或者拖进一组。')}</p>
      </div>
    </section>
  );
}

/** In the plain picture: the next way, and the panel. */
export const SortButton = ({ sort }: { sort: () => void }) => (
  <span class="sort-button">
    <Button kind="quiet" onClick={sort} aria-label={t('换一种理牌')}><Icon name="sort" />{NAMES[prefs.value.arrange]}</Button>
    <IconButton name="tune" label={t('挑理法')} on={sorting.value} onClick={openSorter} />
  </span>
);
