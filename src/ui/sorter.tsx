// The ways to arrange one's own cards, to be chosen while one looks at them: the panel leaves the hand free.

import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { play } from '../audio';
import { Kind, Taste } from '../engine/engine';
import { each, t, zh, type Lang } from '../lang';
import { cardOf, type Column, type Gap, type Habits, type Shape, type Way } from './arrange';
import { canUndo, columns, engine, habit, otherwise, sorting, undo } from './hand';
import { Button, Choice, Icon, IconButton } from './kit';
import { prefer, prefs } from './state';
import { insets, unit } from './stage';
import './sorter.css';

const NAMES = each(() => ({ rank: t('按点数'), type: t('按牌型'), suit: t('按花色') }));
const ways = (): [Way, string][] => [['rank', NAMES.rank], ['type', NAMES.type], ['suit', NAMES.suit]];
/** What each way does, in one short line. */
const ABOUT = each(() => ({ rank: t('相同点数叠成一列'), type: t('按能出的牌型分组'), suit: t('相同花色放在一起') }));
/** Those that explain themselves; the others are for whoever looks for more. */
const MAIN = [Taste.Even, Taste.Bombs, Taste.Flushes];
const TASTES = each(() => [t('推荐'), t('手数最少'), t('单张最少'), t('炸弹不拆'), t('同花顺')]);

/** What the cards were just arranged by. */
export const tellWay = () => t('{way}：{about}', { way: NAMES[prefs.peek().arrange], about: ABOUT[prefs.peek().arrange] });

export function openSorter() {
  play('tap');
  sorting.value = !sorting.peek();
}

/** How many plays a hand takes, and how many of them are single cards. */
function gist(cols: Column[]) {
  return { n: cols.length, one: cols.filter((c) => c.ids.length === 1).length };
}

function Tastes({ level, all }: { level: number; all: boolean }) {
  const { taste } = prefs.value;
  const shape = (cols: Column[]) => cols.map((c) => c.ids.map(cardOf).sort().join()).join('|');
  const now = shape(otherwise({ arrange: 'type' }));
  const bombs = (cols: Column[]) => cols.filter((c) => c.ids.length > 3 && engine.read(c.ids.map(cardOf), level, null).some((m) => m.kind === Kind.Bomb || m.kind === Kind.StraightFlush || m.kind === Kind.JokerBomb)).length;
  return (
    <div class={`tastes ${all ? 'all' : ''}`} role="radiogroup" aria-label={t('按牌型')}>
      {TASTES.map((name, i) => {
        if (!all && !MAIN.includes(i)) return null;
        const cols = otherwise({ arrange: 'type', taste: i as Taste });
        const { n, one } = gist(cols);
        return (
          <button type="button" role="radio" aria-checked={taste === i} class={taste === i ? 'on' : ''} onClick={() => habit({ taste: i as Taste })}>
            <b>{name}</b>{taste !== i && shape(cols) === now ? <small>{t('结果相同')}</small>
              : <><small>{t('{n} 手', { n })}</small><small>{t('{n} 单', { n: one })} {t('{n} 炸', { n: bombs(cols) })}</small></>}
          </button>
        );
      })}
    </div>
  );
}

const shapes = (): [Shape, string][] => [['auto', t('自动')], ['fan', t('一排')], ['rows', t('两排')], ['columns', t('竖排')]];
const gaps = (): [Gap, string][] => [[0, t('紧')], [1, t('正常')], [2, t('宽')]];
/** Whoever has chosen something that is not in sight at first finds it at once. */
const beyond = () => {
  const p = prefs.peek();
  return p.shape !== 'auto' || p.gap !== 1 || p.levels !== 'strength' || p.front !== 'left' || !MAIN.includes(p.taste);
};
/** In the panel. */
function Common({ all }: { all: boolean }) {
  const p = prefs.value;
  const set = (h: Partial<Habits>) => habit(h);
  const high = <Choice label={t('大牌')} value={p.rising} options={[[false, t('在左')], [true, t('在右')]]} onChange={(rising) => set({ rising })} />;
  return !all ? high : (
    <>
      <Choice label={t('显示方式')} value={p.shape} options={shapes()} onChange={(shape) => (play('sort'), prefer({ shape }))} />
      <Choice label={t('间距')} value={p.gap} options={gaps()} onChange={(gap) => prefer({ gap })} />
      {high}
      <Choice label={t('级牌')} value={p.levels} options={[['strength', t('按大小')], ['place', t('按点数')], ['apart', t('逢人配单放')]] as [Habits['levels'], string][]} onChange={(levels) => set({ levels })} />
      <Choice label={t('炸弹和分组')} value={p.front} options={[['left', t('在左')], ['right', t('在右')]] as [Habits['front'], string][]} onChange={(front) => set({ front })} />
    </>
  );
}

/** In the settings: how one's own hand is arranged. What few people look for comes after `更多选项`. */
export function HandChoices() {
  const p = prefs.value;
  const more = useSignal(beyond() || p.stay || p.jokers !== null);
  return (
    <>
      <Choice label={t('排序')} value={p.arrange} options={ways()} onChange={(arrange) => habit({ arrange })} note={ABOUT[p.arrange]} />
      {p.arrange === 'type' && <Choice label={t('组牌方式')} value={p.taste} options={TASTES.map((name, i): [Taste, string] => [i, name]).filter(([i]) => MAIN.includes(i) || i === p.taste)} onChange={(taste) => habit({ taste })} />}
      <Choice label={t('大牌')} value={p.rising} options={[[false, t('在左')], [true, t('在右')]]} onChange={(rising) => habit({ rising })} />
      {/* no longer offered, but kept by whoever had chosen them */}
      {p.begin !== null && <Choice label={t('新的一副')} value={p.begin as Way | ''} options={[['', t('不改变')], ...ways()] as [Way | '', string][]} onChange={(begin) => prefer({ begin: begin || null })} />}
      {p.gap !== 1 && <Choice label={t('间距')} value={p.gap} options={gaps()} onChange={(gap) => prefer({ gap })} />}
      {more.value && (
        <>
          <Choice label={t('炸弹和分组')} value={p.front} options={[['left', t('在左')], ['right', t('在右')]] as [Habits['front'], string][]} onChange={(front) => habit({ front })} />
          <Choice label={t('级牌')} value={p.levels} options={[['strength', t('按大小')], ['place', t('按点数')], ['apart', t('逢人配单放')]] as [Habits['levels'], string][]} onChange={(levels) => habit({ levels })}
            note={{ strength: t('排在王的后面'), place: t('放在原来点数的位置'), apart: t('逢人配放在一端，其他级牌按大小') }[p.levels]} />
          {p.arrange !== 'suit' && <Choice label={t('显示方式')} value={p.shape} options={shapes()} onChange={(shape) => (play('sort'), prefer({ shape }))} />}
          {p.arrange === 'type' && <Choice label={t('出牌以后')} value={p.stay} options={[[false, t('重新排列')], [true, t('保持位置')]]} onChange={(stay) => prefer({ stay })} />}
          <Choice label={t('大小王')} value={p.jokers ?? p.lang} options={[['zh' as Lang, zh('大王')], ['en' as Lang, 'JOKER']]} onChange={(jokers) => prefer({ jokers })} />
        </>
      )}
      <Button kind="quiet" class="more" aria-expanded={more.value} onClick={() => (more.value = !more.value)}>{more.value ? t('收起') : t('更多选项')}</Button>
    </>
  );
}

/**
 * Where there is room for it, at the left: no further right than `free[0]` and with its lower edge at `free[1]`, so that it
 * covers none of the plays. Else above the buttons, whose upper edge is at `buttons`, so that one can play meanwhile; on the
 * smallest phones one scrolls in it.
 */
export function Sorter({ free: [right, low], buttons, level }: { free: [number, number]; buttons: number; level: number }) {
  const room = right - insets.value / 2 - 12 * unit() - 8;
  // two habits to a row, or one where that is too narrow and there is the height for it
  const score = 62 * unit();
  const wide = room >= 396 || (room >= 330 && low < 300 + score);
  const beside = room >= 276 && low >= (wide ? 150 : 220) + score;
  const top = Math.round(beside ? low : buttons);
  const p = prefs.value;
  const body = useRef<HTMLDivElement>(null);
  const more = useSignal(false), all = useSignal(beyond());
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
        <small class="does">{ABOUT[p.arrange]}</small>
        <IconButton name="undo" label={t('撤销')} disabled={!canUndo.value} onClick={undo} />
        <IconButton name="close" label={t('关闭')} onClick={() => (sorting.value = false)} />
      </header>
      <div ref={body} class={`body ${more.value ? 'more' : ''}`} onScroll={look}>
        <p class="does" aria-hidden="true">{ABOUT[p.arrange]}</p>
        {p.arrange === 'type' && columns.value.length > 0 && <Tastes level={level} all={all.value} />}
        <div class="habits"><Common all={all.value} /><Button kind="quiet" class="more-ways" aria-expanded={all.value} onClick={() => (all.value = !all.value)}>{all.value ? t('收起') : t('更多选项')}</Button></div>
        <p class="fine">{t('按住一张牌，可以拖到其他位置或拖进一组。')}</p>
      </div>
    </section>
  );
}

/** In the plain picture: the next way, and the panel. */
export const SortButton = ({ sort }: { sort: () => void }) => (
  <span class="sort-button">
    <Button kind="quiet" onClick={sort} aria-label={t('切换理牌方式')}><Icon name="sort" />{NAMES[prefs.value.arrange]}</Button>
    <IconButton name="tune" label={t('排列方式')} on={sorting.value} onClick={openSorter} />
  </span>
);
