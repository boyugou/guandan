// The way to the ace, opened at the score: where both sides stand, how the rounds went, and what the end of this one
// would bring. All of it is known to everybody at the table. One touch anywhere puts it away.

import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { play } from '../audio';
import { Phase, type Ahead, type Look } from '../engine/engine';
import { t } from '../lang';
import type { Scene } from '../table/protocol';
import { RANKS, team, isMe } from './words';
import { engine } from './state';
import './way.css';

const open = signal(false);
const close = () => void (open.value = false);
let shut = false;
/** Whether this very touch has put it away: then it does nothing else. */
export const putAway = () => shut;
/** So long it may stay when it is one's turn, in ms. */
const TURN = 6000;
const ACE = 12;

/** The score, which opens it. */
export const WayButton = ({ class: c, label, off, children }: { class: string; label: string; off: boolean; children: ComponentChildren }) => (
  <button type="button" class={`way-button ${c}`} aria-label={label} aria-expanded={open.value} disabled={off} onClick={() => !putAway() && (play('tap'), (open.value = true))}>{children}</button>
);

const cell = (a: Ahead, side: 0 | 1, tries: boolean) =>
  a.passed ? [t('过 A'), 'good'] : a.winner === side ? [t('赢'), 'good'] : a.winner >= 0 ? [t('输'), 'bad']
    : a.reset && tries ? [t('退回 {rank}', { rank: RANKS[a.levels[side]] }), 'bad'] : tries ? [t('没过'), 'bad'] : [RANKS[a.levels[side]], ''];

export function Way({ scene, look }: { scene: Scene; look: Look }) {
  const over = look.phase >= Phase.RoundOver;
  const mine = look.current === look.me && !over;
  useEffect(() => void (open.value = false), [look.round, over]);
  useEffect(() => () => void (open.value = false), []);
  useEffect(() => {
    if (!open.value || !mine) return;
    const timer = setTimeout(close, TURN);
    return () => clearTimeout(timer);
  }, [open.value, mine]);
  return open.value && !over ? <Panel scene={scene} look={look} /> : null;
}

function Panel({ scene, look }: { scene: Scene; look: Look }) {
  const box = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => {
    strip.current?.scrollTo({ left: strip.current.scrollWidth });
    // the rounds can be pushed along with a finger, so that inside only a tap counts
    const down = (e: Event) => {
      if (box.current?.contains(e.target as Node)) return;
      shut = true;
      addEventListener('pointerdown', () => (shut = false), { once: true, capture: true });
      close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      close();
    };
    addEventListener('pointerdown', down, true);
    addEventListener('keydown', key, true);
    return () => {
      removeEventListener('pointerdown', down, true);
      removeEventListener('keydown', key, true);
    };
  }, []);
  const us = team(look.me);
  const sides = [us, (1 - us) as 0 | 1] as const;
  const name = (s: 0 | 1) => (s === us ? t('我们') : t('他们'));
  const ahead = engine.ahead(look);
  const { rules } = scene.settings;
  const rounds = scene.rounds ?? [];
  const won = (i: number) => rounds[i].team ?? team(rounds[i].order[0]);

  // six have too many ways to end a round for a table of them
  const four = scene.seats.length === 4;
  const notes = sides.flatMap((s) => {
    if (look.levels[s] !== ACE) return [];
    if (look.banker !== s) return [t('{who}已到 A，拿到头游后才能打 A', { who: name(s) })];
    if (rules.ace === 1) return [t('{who}正在打 A，没过可以继续打，不退级', { who: name(s) })];
    const back = { who: name(s), n: look.fails[s] + 1, rank: rules.ace === 2 ? 'K' : '2' };
    return [ahead[s]?.some((a) => a.reset) || ahead[1 - s]?.some((a) => a.reset) ? t('{who}第 {n} 次打 A，没过就退回 {rank}', back) : t('{who}第 {n} 次打 A，三次没过就退回 {rank}', back)];
  });
  if (rules.rounds && look.round >= rules.rounds) notes.push(look.round > rules.rounds ? t('加赛一副，头游所在的队获胜') : t('最后一副，打完后级数高的队获胜'));

  if (!four) notes.push(t('头游所在的队升 0 到 3 级，由三名队员的名次决定'));

  return (
    <div class="way-panel" role="dialog" aria-label={t('升级进度')} ref={box} onClick={close}>
      <div class="lanes">
        {sides.map((s) => (
          <div class={`lane ${s === us ? 'ours' : 'theirs'}`} style={{ '--at': look.levels[s] }}><b>{name(s)}</b><i><u /></i></div>
        ))}
        <ol>{RANKS.map((r, i) => <li class={`${i === look.level ? 'played' : ''} ${i <= Math.max(...look.levels) ? 'on' : ''}`}>{r}</li>)}</ol>
      </div>
      {four && ahead.length > 0 && (
        <table>
          <thead><tr><th>{t('新级数')}</th><th>{t('头游二游')}</th><th>{t('头游三游')}</th><th>{t('头游末游')}</th></tr></thead>
          <tbody>{sides.map((s) => (
            <tr class={s === us ? 'ours' : 'theirs'}><th>{name(s)}</th>{ahead[s].map((a) => {
              const [word, how] = cell(a, s, look.banker === s && look.levels[s] === ACE);
              return <td class={how}>{word}</td>;
            })}</tr>
          ))}</tbody>
        </table>
      )}
      {notes.length > 0 && <p>{notes.map((n) => <span>{n}</span>)}</p>}
      {rounds.length > 0 && (
        <ol class="rounds" ref={strip}>
          {rounds.map((r, i) => {
            const s = won(i);
            const before = i ? rounds[i - 1].levels : (r.from ?? [0, 0]);
            const up = r.levels[s] - before[s];
            // whose ace it was, and it was not passed
            const ace = i > 0 && rounds[i - 1].levels[won(i - 1)] === ACE ? won(i - 1) : null;
            return (
              <li class={s === us ? 'ours' : 'theirs'}>
                <small>{i + 1}</small>
                <b>{up > 0 ? `+${up}` : up < 0 ? RANKS[r.levels[s]] : ace === null ? '·' : ''}{ace !== null && <em title={t('打 A 没过的次数')} class={ace === us ? 'ours' : 'theirs'}>×</em>}</b>
                <span>{isMe(scene, r.order[0]) ? t('你') : scene.seats[r.order[0]].name}</span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
