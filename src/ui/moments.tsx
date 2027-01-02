// The best moments of a match, once it is over: the biggest bomb lies on the table again, and under the title it is told
// when the winners went ahead and who was first most often. It comes by itself after the cheering, or at once by a tap.

import { useSignal } from '@preact/signals';
import { useEffect, useMemo } from 'preact/hooks';
import { t } from '../lang';
import type { Places, Stage } from '../scene/stage';
import type { Scene } from '../table/protocol';
import { best } from '../table/story';
import { prefs } from './state';
import { stage as size } from './stage';
import { around, nameOf, team, isMe } from './words';

/** Seconds until the cheering, or the silence, has had its time. */
const AFTER = { won: 3.5, lost: 2.2 };

/** Narrower than this, in px, one cannot see what it is, and it is left out. */
const LEAST = 78;
/**
 * Where the bomb has room, as parts of the picture: from, to, and how low; and how low its caption may hang, and
 * how far it may reach towards the disc. Beside the
 * title that depends on the language, the window and on who is waited for. It never lies on what is written.
 */
function room(): { at: [number, number, number] | null; over: number; edge?: number } {
  const { w, h, turned } = size.value;
  const all = document.querySelector('#stage')!.getBoundingClientRect();
  // as the stage has it: on a phone held upright the page lies on its side
  const seen = (q: string, box = false) => [...document.querySelectorAll(q)].flatMap((e) => {
    const r = document.createRange();
    // what is written, where the box around it may be wider; a label has a second line that only its box knows
    r.selectNodeContents(e);
    const { left, right, top, bottom, width } = (box ? e : r).getBoundingClientRect();
    return !width ? [] : turned ? [{ from: (top - all.top) / all.height, to: (bottom - all.top) / all.height, top: (all.right - right) / all.width, low: (all.right - left) / all.width }]
      : [{ from: (left - all.left) / all.width, to: (right - all.left) / all.width, top: (top - all.top) / all.height, low: (bottom - all.top) / all.height }];
  });
  const [title] = seen('.finale h2');
  // the levels stand above the title
  const top = Math.min(title?.top ?? 1, ...seen('.finale .changes', true).map((x) => x.top));
  // a page that is not much wider than high has the most room between the eggs and the title, whose lines may push it up
  if (w / h < 1.2) return { at: [0.26, 0.74, Math.min(0.735, top - 0.1)], over: 1 };
  if (!title) return { at: null, over: 1 };
  const words = [title, ...seen('.finale .gain')];
  const others = seen('.over-disc span, .finale-wait', true);
  // for the left hand the title is on the right
  const left = prefs.peek().lefty;
  const [a, b] = left ? [Math.max(0.2, ...others.map((x) => x.to)), Math.min(...words.map((x) => x.from))] : [Math.max(...words.map((x) => x.to)), Math.min(0.8, ...others.map((x) => x.from))];
  const [from, to] = [a + 0.02, b - 0.02];
  if ((to - from) * w < LEAST) return { at: null, over: 1 };
  const low = Math.max((title.top + title.low) / 2, 0.815);
  // beside the title, where there is more room than it needs
  return { at: left ? [from, Math.min(to, from + 0.34), low] : [Math.max(from, to - 0.34), to, low], over: top, edge: left ? a : b };
}

/** How the matches of this room have gone so far, for each person: teams change. Those who won as many are named together. */
export function evening({ evening: e, seats, look, me: self }: Scene, toMe = true): string {
  if (!e || e.people.length < 2) return '';
  const me = seats[look!.me];
  const own = toMe && self !== null && me.kind === 'person' ? me.id : '';
  // at the table there is less room than in a picture
  const most = toMe ? 4 : 6;
  const all = e.people.map((p) => { const c = [...p.name]; return { won: p.won, own: p.id === own, name: p.id === own ? t('你') : c.length > most ? `${c.slice(0, most - 1).join('')}…` : p.name }; }).sort((a, b) => b.won - a.won || +b.own - +a.own);
  const sets = [...new Set(all.map((p) => p.won))].map((won) => t('{names} {n} 胜', { names: all.filter((p) => p.won === won).map((p) => p.name).join(t('、')), n: won }).replace(/ (?=\d)|(?<=\d) /g, '\u00a0'));
  return t('共 {n} 场：', { n: e.matches }) + sets.join(t('，'));
}

/** So that a line breaks behind a comma only: browsers do not agree where else Chinese may break. */
const inParts = (l: string) => l.split(/(?<=[，：]|[,:] )/).flatMap((p) => [<bdi>{p.trimEnd()}</bdi>, p.endsWith(' ') ? ' ' : '']);

/** What stands behind the number of rounds, and what stands over the bomb. */
export function useMoments(scene: Scene, stage: Stage, at: Places | null) {
  const above = at?.prize;
  const over = useSignal(1), edge = useSignal<number | undefined>(undefined);
  // a caption with a long name gives way to the disc and to what is written beside it
  const [x, , r] = at?.discs.play ?? [0, 0, 0];
  const { w } = size.value, lefty = prefs.value.lefty;
  const end = lefty ? Math.max(x + r, (edge.value ?? 0) * w) + 6 : Math.min(x - r, (edge.value ?? 1) * w) - 6;
  const aside = !above ? '' : lefty ? `max(-50%, ${end - above[0]}px)` : `min(-50%, ${end - above[0]}px - 100%)`;
  const look = scene.look!;
  const winner = look.winner as 0 | 1;
  const us = winner === team(look.me);
  const told = useMemo(() => (scene.story && look.result!.over ? best(scene.story, winner) : null), [scene.story, winner]);
  const shown = useSignal<'' | 'on' | 'hurried'>('');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => {
    if (!told && !evening(scene)) return;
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
  // measured first: then the cards know where they fly to. What is written beside the disc comes with the first picture after
  // the window has changed, and that may take a while: so it is measured again whenever the disc has come to another place
  useEffect(() => {
    if (!on) return;
    const measure = () => {
      const r = room();
      stage.room = r.at;
      over.value = r.over;
      edge.value = r.edge;
    };
    measure();
    // what is written may still have been on its way to its place
    const timer = setTimeout(measure, 900);
    return () => clearTimeout(timer);
  }, [on, size.value.w, size.value.h, scene, at?.discs.play.join()]);
  useEffect(() => {
    if (!on || !told?.bomb) return;
    const { move, level, seat } = told.bomb;
    stage.boast(move, level, around(seat, look.me, scene.seats.length));
    return () => stage.boast(null);
  }, [on]);
  const name = (s: number) => (isMe(scene, s) ? t('你') : scene.seats[s].name);
  /** The caption stands beside the disc and what is written there: a long name is cut, as on the labels. */
  const brief = (s: number) => { const c = [...name(s)]; return c.length > 6 ? `${c.slice(0, 5).join('')}…` : name(s); };
  // the title above says whose match it was
  const sum = evening(scene);
  const lines = told || sum ? [
    sum,
    told?.turn && t('最多落后 {m} 级，第 {n} 副反超', { n: told.turn.round, m: told.turn.behind }),
    // who has won how many may need two lines, and this one says least
    told?.ahead && !sum && t('级数从未落后'),
    told?.firsts && t(told.firsts.who.length > 1 ? '{name}各拿了 {n} 次头游' : '{name}拿了 {n} 次头游', { name: told.firsts.who.map(brief).join(t('、')), n: told.firsts.times }),
  ].filter(Boolean) : [];
  return {
    lines: on && lines.map((l, i) => <span key={i} class={`moment ${l === sum ? 'sum' : ''} ${shown.value}`} style={{ '--i': i }}>{l === sum ? inParts(l) : l}</span>),
    bomb: on && told?.bomb && above && <p class={`biggest ${shown.value}`} style={{ left: `${above[0]}px`, top: `min(${above[1]}px, ${over.value * size.value.h}px)`, '--aside': aside }}><small>{t('最大的炸弹')}</small>{t('{name}的{bomb}', { name: brief(told.bomb.seat), bomb: nameOf(told.bomb.move) })}<small>{t('第 {n} 副', { n: told.bomb.round })}</small></p>,
  };
}
