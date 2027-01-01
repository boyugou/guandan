// The best moments of a match, once it is over: the biggest bomb lies on the table again, and under the title it is told
// when the winners went ahead and who was first most often. It comes by itself after the cheering, or at once by a tap.

import { useSignal } from '@preact/signals';
import { useEffect, useMemo } from 'preact/hooks';
import { t } from '../lang';
import type { Stage } from '../scene/stage';
import type { Scene } from '../table/protocol';
import { best } from '../table/story';
import { prefs } from './state';
import { stage as size } from './stage';
import { around, nameOf, team } from './words';

/** Seconds until the cheering, or the silence, has had its time. */
const AFTER = { won: 3.5, lost: 2.2 };

/** What is free between the title and the button, as parts of the width: that depends on the language and the window. */
function room(): [number, number] {
  const [all, title, label] = ['#stage', '.finale h2', '.over-disc span'].map((q) => document.querySelector(q)?.getBoundingClientRect());
  if (!all || !title) return [0.46, 0.72];
  // on a phone held upright the page lies on its side
  const at = (r: DOMRect, end: boolean) => (size.value.turned ? ((end ? r.bottom : r.top) - all.top) / all.height : ((end ? r.right : r.left) - all.left) / all.width);
  // for the left hand the title is on the right; counted from the title it is the same
  const left = prefs.peek().lefty;
  const way = (x: number) => (left ? 1 - x : x);
  const from = way(at(title, !left)) + 0.025;
  const to = Math.min(label ? way(at(label, left)) : 0.76, 0.8) - 0.025;
  // never so narrow that one cannot see what it is
  const begin = to - from < 0.16 ? to - 0.16 : Math.max(from, to - 0.34);
  return left ? [way(to), way(begin)] : [begin, to];
}

/** What stands behind the number of rounds, and what stands over the bomb. */
export function useMoments(scene: Scene, stage: Stage) {
  const look = scene.look!;
  const winner = look.winner as 0 | 1;
  const us = winner === team(look.me);
  const told = useMemo(() => (scene.story && look.result!.over ? best(scene.story, winner) : null), [scene.story, winner]);
  const shown = useSignal<'' | 'on' | 'hurried'>('');
  const free = useSignal<[number, number]>([0.46, 0.72]);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => {
    if (!told) return;
    const show = (how: 'on' | 'hurried') => {
      if (!shown.peek()) shown.value = how;
      else if (how === 'hurried') shown.value = how;
    };
    const tap = () => show('hurried');
    const timer = setTimeout(() => show('on'), calm ? 0 : (us ? AFTER.won : AFTER.lost) * 1000);
    addEventListener('pointerdown', tap);
    return () => (clearTimeout(timer), removeEventListener('pointerdown', tap));
  }, []);
  const on = !!shown.value;
  useEffect(() => {
    if (!on || !told?.bomb) return;
    const { move, level, seat } = told.bomb;
    stage.boast(move, level, around(seat, look.me));
    return () => stage.boast(null);
  }, [on]);
  useEffect(() => {
    if (!on) return;
    const measure = () => (stage.room = free.value = room());
    measure();
    // the disc may still have been on its way to its place
    const timer = setTimeout(measure, 900);
    return () => clearTimeout(timer);
  }, [on, size.value.w, size.value.h]);
  const name = (s: number) => (s === look.me ? t('你') : scene.seats[s].name);
  // the title above says whose match it was
  const lines = told ? [
    told.turn && t('第 {n} 副反超，落后过 {m} 级', { n: told.turn.round, m: told.turn.behind }),
    told.ahead && t('从头到尾没落后过'),
    told.firsts && t(told.firsts.who.length > 1 ? '{name}各拿了 {n} 次头游' : '{name}拿了 {n} 次头游', { name: told.firsts.who.map(name).join(t('、')), n: told.firsts.times }),
  ].filter(Boolean) : [];
  return {
    lines: on && lines.map((l, i) => <span key={i} class={`moment ${shown.value}`} style={{ '--i': i }}>{l}</span>),
    bomb: on && told?.bomb && <p class={`biggest ${shown.value}`} style={{ left: `${(free.value[0] + free.value[1]) * 50}%` }}><small>{t('最大的炸弹')}</small>{t('{name}的{bomb}', { name: name(told.bomb.seat), bomb: nameOf(told.bomb.move) })}<small>{t('第 {n} 副', { n: told.bomb.round })}</small></p>,
  };
}
