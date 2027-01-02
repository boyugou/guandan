// Everything one sees while practising alone: the list on the way in, the look-back at a round, and what is said at the end
// of something that was tried. The table under it is the usual one.

import { useSignal } from '@preact/signals';
import { useEffect, useMemo, useRef } from 'preact/hooks';
import { play } from '../audio';
import { Kind, Phase, type Card, type Move, type Seat } from '../engine/engine';
import { lang, t } from '../lang';
import type { Verdict } from '../practice/record';
import { alone, back, canTakeBack, hands, latest, miss, nextProblem, noteSolved, noteTry, onceMore, opened, playAgain, problemKey, problems, rewind, reviewNow, reviewRound, reviewTry, rounds, sceneAt, slip, solve, solved, takeBack, type Looking, type Playing, type Practice, type Solving } from '../practice/session';
import type { Outcome, Round } from '../practice/record';
import { needed } from '../practice/endgame';
import { facts } from '../practice/why';
import type { Scene } from '../table/protocol';
import { blast, gone } from './fx';
import { Cards, spread } from './game';
import { choose, clear, columns, layFlat } from './hand';
import { Button, IconButton, Sheet } from './kit';
import { DiscButton, live, places } from './live';
import { Podium } from './plain';
import { engine, session } from './state';
import { insets, stage } from './stage';
import { around, placeOf, RANKS, team } from './words';
import './practice.css';

// ---- the way in ----

const TIERS = () => [t('简单'), t('中等'), t('困难')];

const gainOf = (o: Outcome) => (o.gain > 0 ? t('升 {n} 级', { n: o.gain }) : t('他们升 {n} 级', { n: -o.gain }));
const placesOf = (o: Outcome) => t('你{mine}，队友{partner}', { mine: placeOf(o.order.indexOf(o.seat), 4), partner: placeOf(o.order.indexOf(((o.seat + 2) % 4) as Seat), 4) });
/** What the look-back has found, or nothing if nobody has looked yet. */
const found = (round: Round) => {
  if (!round.verdicts) return null;
  const n = Object.values(round.verdicts).filter((v) => v.sure).length;
  return n ? t('{n} 手与 AI 建议不同', { n }) : t('与 AI 建议基本一致');
};
const when = (at: number) => new Intl.DateTimeFormat(lang.value === 'zh' ? 'zh-CN' : 'en', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(at);

export function PracticeSheet() {
  return (
    <Sheet title={t('练牌')} onClose={() => (opened.value = false)} class="practice">
      <section>
        <h3>{t('复盘')}</h3>
        <p class="fine">{t('逐手查看打过的牌，可以从任意一手重新打。')}</p>
        {rounds.value.length ? (
          <div class="rows">
            {rounds.value.map((r) => (
              <button type="button" key={r.at} onClick={() => (play('tap'), reviewRound(r))}>
                <b>{RANKS[r.level]}</b>
                <span>{placesOf(r.outcome!)}{t('，')}{gainOf(r.outcome!)}<small>{[when(r.at), found(r)].filter(Boolean).join(' · ')}</small></span>
              </button>
            ))}
          </div>
        ) : <p class="none">{t('暂无记录。单独和机器人打完一副后，会保存在这里。')}</p>}
      </section>
      <section>
        <h3>{t('残局')}</h3>
        <p class="fine">{t('四家手牌全部公开。第一手只有一种正确出法，其他三家不会出错。')}</p>
        <div class="rows tiers">
          {problems.map((list, of) => {
            const clean = list.filter((_, at) => solved.value[problemKey(of, at)] === 2).length;
            const n = list.filter((_, at) => solved.value[problemKey(of, at)]).length;
            const first = Math.max(0, list.findIndex((_, at) => !solved.value[problemKey(of, at)]));
            return (
              <button type="button" onClick={() => (play('tap'), solve(of, first))}>
                <span>{TIERS()[of]}<i class="bar"><u class="helped" style={{ width: `${(n / list.length) * 100}%` }} /><u style={{ width: `${(clean / list.length) * 100}%` }} /></i></span>
                <em aria-description={t('{n} 题一次成功', { n: clean })}>{n} / {list.length}</em>
              </button>
            );
          })}
        </div>
      </section>
    </Sheet>
  );
}

/** Beside the result of a round that one played alone. */
export const LookBack = () => (alone.value && rounds.value.some((r) => r.start === session.value?.table?.round?.start) ? <Button kind="quiet" class="review-now" onClick={reviewNow}>{t('复盘这一副')}</Button> : null);

// ---- on the table ----

/** In the corner of the table, in place of what belongs to the match. */
/** The scene is given so that they are drawn again with each play. */
export function PracticeTools({ practice }: { practice: Practice; scene: Scene }) {
  const can = (practice.kind === 'again' || practice.kind === 'problem') && canTakeBack(practice);
  return (
    <>
      {practice.kind === 'review' && practice.review.round.outcome && <IconButton name="eye" label={t('显示各家手牌')} onClick={() => (play('tap'), (hands.value = true))} />}
      {practice.kind !== 'review' && <IconButton name="undo" label={t('撤回一手')} disabled={!can} onClick={() => (play('tap'), takeBack())} />}
      <IconButton name="close" label={practice.back === 'match' ? t('回到牌局') : practice.back === 'home' ? t('离开') : t('返回复盘')} onClick={() => (play('tap'), back())} />
    </>
  );
}

export function PracticeLayer({ scene }: { scene: Scene }) {
  const p = session.value!.practice!;
  if (p.kind === 'review') return <Look p={p} key={p.n} />;
  if (p.kind === 'problem') return <Problem p={p} scene={scene} key={p.n} />;
  if (p.kind === 'again') return <Again p={p} scene={scene} key={p.n} />;
  return null;
}

/** How far the hand reaches up from the lower edge, in px. */
function useEdge() {
  const { w, h } = stage.value;
  if (live.value && places.value) return h - places.value.top;
  return layFlat(columns.value, w - 24 - insets.value / 2, h).high + 2;
}

// ---- looking back ----

const loss = (v: Verdict) => Math.max(0.1, Math.round(v.cost * 10) / 10);
const mark = (v: Verdict | undefined) => (!v ? 'open' : v.sure ? (v.cost >= 0.7 ? 'bad' : 'so') : 'same');

function Hands({ scene, onClose }: { scene: Scene; onClose: () => void }) {
  const p = session.value!.practice as Looking;
  const me = p.review.round.seat;
  return (
    <Sheet title={t('当时各家手牌')} onClose={onClose} class="hands">
      {[1, 2, 3, 0].map((by) => {
        const seat = ((me + by) % 4) as Seat;
        const { hand, level } = p.review.look(p.at, seat);
        return (
          <div class={team(seat) === team(me) ? 'ours' : ''}>
            <span><b>{by ? scene.seats[seat].name : t('你')}</b><small>{hand.length ? t('{n} 张', { n: hand.length }) : t('出完了')}</small></span>
            <Cards cards={[...hand].sort((a, b) => strength(b, level) - strength(a, level))} level={level} />
          </div>
        );
      })}
    </Sheet>
  );
}
export const strength = (c: Card, level: number) => (c >= 52 ? c * 4 : c >> 2 === level ? 200 - (c & 3) : (c >> 2) * 4 + 3 - (c & 3));

function Choice({ name, move, level, on, onClick }: { name: string; move: Move; level: number; on: boolean; onClick: () => void }) {
  return (
    <button type="button" class={`choice-of ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => (play('pick'), onClick())}>
      <small>{name}</small>
      {move.kind === Kind.Pass ? <b>{t('不出')}</b> : <Cards cards={spread(move, level)} level={level} />}
    </button>
  );
}

function Look({ p }: { p: Looking }) {
  const { review } = p;
  const { steps, end } = review;
  const at = useSignal(p.at);
  const show = useSignal<'mine' | 'best' | null>(null);
  const open = useSignal<'again' | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const { link } = session.value!;
  const all = [...steps, ...(review.round.outcome ? [end] : [])];
  const verdicts = review.verdicts.value;
  const v = verdicts[at.value];
  const look = link.scene.value!.look!;
  const here = at.value < end;
  const mine = here ? review.played(at.value) : null;
  const same = !v || !mine || v.gap === 0;

  const go = (to: number) => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    const from = at.peek();
    if (to === undefined || to === from) return;
    clear();
    at.value = p.at = to;
    // forward one sees what happened in between, one play after the other; anywhere else one simply is
    const near = to > from && all.indexOf(to) - all.indexOf(from) === 1;
    const way = near ? Array.from({ length: to - from }, (_, i) => from + 1 + i) : [to];
    const quick = Math.min(420, 2600 / way.length);
    way.forEach((k, i) => {
      const f = () => (link.scene.value = sceneAt(review, k));
      if (i) timers.current.push(setTimeout(f, i * quick)); else f();
    });
  };
  useEffect(() => {
    // a bomb may just have been played in the match
    blast.value = gone.value = null;
    return () => timers.current.forEach(clearTimeout);
  }, []);
  const there = link.scene.value!.turn === at.value;
  // the cards that are spoken of stand out of the hand
  useEffect(() => {
    if (!there || !mine) return;
    const which = show.value ?? (v?.sure ? 'best' : 'mine');
    const m = which === 'best' && v ? v.best : mine;
    choose(m.cards);
    return () => void clear();
  }, [at.value, there, show.value, v]);
  useEffect(() => void (show.value = null), [at.value]);
  const i = all.indexOf(at.value);
  const step = (by: number) => all[i + by] !== undefined && (play('tap'), go(all[i + by]));
  const keys = useRef(step);
  keys.current = step;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('.shade')) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') e.stopImmediatePropagation(), e.preventDefault(), keys.current(e.key === 'ArrowRight' ? 1 : -1);
      else if (e.key === 'Escape') e.stopImmediatePropagation(), back();
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, []);

  const why = useMemo(() => (v && mine && here && v.gap > 0 && there ? facts(engine, look, mine, v.best) : []), [v, at.value, there, lang.value]);
  const done = review.done.value;
  const bad = steps.filter((s) => verdicts[s]?.sure);
  const next = bad.find((s) => s > at.value) ?? bad.find((s) => s !== at.value);
  const text = !here ? (done < 0 ? t('AI 加载失败，只能查看出牌记录') : done < 1 ? t('AI 正在分析') : bad.length ? t('这一副有 {n} 手与 AI 建议不同', { n: bad.length }) : t('这一副与 AI 建议基本一致'))
    : !v ? (done < 0 ? t('AI 加载失败，只能查看出牌记录') : t('AI 正在分析'))
    : v.gap === 0 ? t('与 AI 建议相同')
    : !v.sure ? t('两种出法差不多')
    : v.best.kind === Kind.Pass ? t('AI 建议不出，预计多得 {n} 级', { n: loss(v) })
    : t('AI 建议这样出，预计多得 {n} 级', { n: loss(v) });
  const edge = useEdge();
  // what one was left with at the end lies there on the plain table
  const low = !here && (!!live.value || !look.hand.length);
  const from = () => playAgain(review, at.peek() < end ? at.peek() : 0);
  const finished = !!review.round.outcome;
  const onward = here ? t('从这里重新打') : t('重新打');
  const onwards = () => (finished ? void (open.value = 'again') : from());

  return (
    <div class="practice-layer">
      <section class={`review-bar ${low ? 'at-end' : ''}`} style={{ bottom: `${low ? 0 : edge + 6}px` }} aria-label={t('复盘')}>
        <div class="line-of">
          <IconButton name="back" label={t('上一手')} disabled={i <= 0} onClick={() => step(-1)} />
          <div class="dots" role="group" aria-label={t('你的每一手')}>
            {all.map((s, n) => <button type="button" key={s} class={`${s === end ? 'flag' : mark(verdicts[s])} ${s === at.value ? 'on' : ''}`} aria-current={s === at.value} aria-label={s === end ? t('结果') : t('第 {n} 手', { n: n + 1 })} onClick={() => (play('tap'), go(s))}><i /></button>)}
          </div>
          <IconButton name="next" label={t('下一手')} disabled={i >= all.length - 1} onClick={() => step(1)} />
        </div>
        <div class="opinion" aria-live="polite">
          {here && mine && <Choice name={t('你')} move={mine} level={look.level} on={(show.value ?? (v?.sure ? 'best' : 'mine')) === 'mine'} onClick={() => (show.value = 'mine')} />}
          {here && v && !same && <Choice name={t('AI')} move={v.best} level={look.level} on={(show.value ?? (v.sure ? 'best' : 'mine')) === 'best'} onClick={() => (show.value = 'best')} />}
          <p>
            <b class={here ? mark(v) : ''}>{text}{v?.sure && here && <small>±{(v.error * 2).toFixed(1)}</small>}</b>
            {why.length > 0 && <span>{why.slice(0, 2).map((x, k) => <i key={k}>{k > 0 && t('；')}{x}</i>)}</span>}
            {!here && finished && review.round.outcome && <span>{placesOf(review.round.outcome)}{t('，')}{gainOf(review.round.outcome)}</span>}
            {!here && next !== undefined && <Button kind="quiet" onClick={() => go(bad[0])}>{t('查看第一处')}</Button>}
          </p>
          {!live.value && <Button kind="main" class="from-here" disabled={!there} onClick={onwards}>{onward}</Button>}
        </div>
      </section>
      {there && live.value && <DiscButton word="重" label={onward} class={here ? 'from-here' : ''} onClick={onwards} />}
      {hands.value && <Hands scene={link.scene.value!} onClose={() => (hands.value = false)} />}
      {open.value === 'again' && <From p={p} at={at.value} onClose={() => (open.value = null)} />}
    </div>
  );
}

/** From where, and with whose cards. */
function From({ p, at, onClose }: { p: Looking; at: number; onClose: () => void }) {
  const { review } = p;
  const round = latest(review.round);
  const me = round.seat;
  const other = (by: number) => ((me + by) % 4) as Seat;
  const row = (title: string, text: string, onClick: () => void) => <button type="button" onClick={() => (play('tap'), onClick())}><span>{title}<small>{text}</small></span></button>;
  const name = (by: number) => p.review && sceneAt(review, 0).seats[other(by)].name;
  return (
    <Sheet title={t('重新打')} onClose={onClose} class="practice from">
      <section>
        <div class="rows">
          {at < review.end && row(t('从这一手开始'), t('前面不变，从这一手起重新出牌'), () => playAgain(review, at))}
          {row(t('从第一手开始'), t('四家手牌不变，从第一手重新打'), () => playAgain(review, 0))}
        </div>
      </section>
      <section>
        <div class="rows">
          {row(t('换打下家的牌'), t('你打{name}的牌，{name}打你的牌', { name: name(1) }), () => playAgain(review, 0, other(1)))}
          {row(t('换打对家的牌'), t('你打{name}的牌，{name}打你的牌', { name: name(2) }), () => playAgain(review, 0, other(2)))}
          {row(t('换打上家的牌'), t('你打{name}的牌，{name}打你的牌', { name: name(3) }), () => playAgain(review, 0, other(3)))}
        </div>
      </section>
      {round.tries?.length ? <p class="fine">{t('之前的结果：')}{round.tries.slice(-3).map((o) => `${o.seat !== me ? t('打{who}的牌', { who: [t('自己'), t('下家'), t('对家'), t('上家')][around(o.seat, me, 4)] }) + ' ' : ''}${placesOf(o)}`).join(t('；'))}</p> : null}
    </Sheet>
  );
}

// ---- what came of it ----

function End({ scene, won, title, children, actions, word, main, onMain }: { scene: Scene; won: boolean; title: string; children: preact.ComponentChildren; actions: preact.ComponentChildren; word: string; main: string; onMain: () => void }) {
  if (live.value) {
    return (
      <div class="practice-layer">
        <section class={`result finale practice-end ${won ? 'won' : 'lost'}`} aria-live="polite">
          <div><h2>{title}</h2><div class="gain">{children}</div><div class="others">{actions}</div></div>
        </section>
        <div class="result"><DiscButton word={word} label={main} onClick={onMain} /></div>
      </div>
    );
  }
  return (
    <div class={`result verdict practice-end ${won ? 'won' : 'lost'} ${stage.value.h > stage.value.w ? 'tall' : ''}`} style={{ '--wait': '0.6s' }}>
      <i class="flood" aria-hidden="true" />
      <div class="sheet" role="dialog" aria-label={title} tabIndex={-1}>
        <header><h2>{title}</h2></header>
        <Podium seats={scene.seats} look={scene.look!} />
        <div class="compared">{children}</div>
        <footer>{actions}<Button kind="main" onClick={onMain}>{main}</Button></footer>
      </div>
    </div>
  );
}

/** So that nobody takes it for the match. */
export const Trying = ({ practice: p, over }: { practice: Practice; over: boolean }) => (p.kind !== 'again' || over ? null : <p class="trying">{p.round.outcome ? t('重新打，不计入战绩') : t('重新打，不计入战绩。其他三家的牌是重新发的')}</p>);

function Again({ p, scene }: { p: Playing; scene: Scene }) {
  const over = scene.look!.phase >= Phase.RoundOver;
  const now = useSignal<Outcome | null>(null);
  useEffect(() => void (over && !now.peek() && (now.value = noteTry(p))), [over]);
  if (!over || !now.value) return live.value ? <Trying practice={p} over={over} /> : null;
  const o = now.value;
  const then = p.round.outcome;
  // the same seat, whoever had it then
  const was = then && { ...then, seat: o.seat, gain: (o.seat - then.seat) % 2 ? -then.gain : then.gain };
  const more = was ? o.gain - was.gain : 0;
  const swapped = !!then && o.seat !== then.seat;
  return (
    <End scene={scene} won={was ? more > 0 || (!more && o.gain > 0) : o.gain > 0} title={!was ? (o.gain > 0 ? t('这样打赢了') : t('这样打没有赢')) : more > 0 ? t('结果比原来好') : more < 0 ? t('结果比原来差') : t('结果和原来一样')} word="重" main={t('再打一次')} onMain={onceMore}
      actions={<><Button kind="quiet" onClick={() => reviewTry(p)}>{t('复盘这一次')}</Button><Button kind="quiet" onClick={back}>{t('返回复盘')}</Button></>}>
      <p><b>{t('这次')}</b> {placesOf(o)}{t('，')}{gainOf(o)}</p>
      {was && <p><b>{swapped ? t('原来这手牌') : t('原来')}</b> {swapped ? t('{mine}，队友{partner}', { mine: placeOf(was.order.indexOf(was.seat), 4), partner: placeOf(was.order.indexOf(((was.seat + 2) % 4) as Seat), 4) }) : placesOf(was)}{t('，')}{gainOf(was)}</p>}
    </End>
  );
}

const goalOf = (goal: number) => (goal === 3 ? t('目标：你和队友拿头游、二游') : t('目标：你或队友拿头游'));

/** The open hands of the others, each beside its owner. On the plain table they belong to the players themselves. */
function Open({ scene }: { scene: Scene }) {
  const { table } = session.value!;
  const look = scene.look!;
  return (
    <>
      {[1, 2, 3].map((by) => {
        const seat = ((look.me + by) % 4) as Seat;
        const hand = table!.game?.look(seat).hand ?? [];
        if (!hand.length) return null;
        const at = places.value?.eggs[by].foot;
        return <div class={`open-hand at${by}`} key={by} style={at ? { '--x0': `${at[0]}px`, '--y0': `${at[1]}px`, '--half': `calc(${0.22 + hand.length * 0.28} * 31px * var(--u))` } : undefined}><Cards cards={[...hand].sort((a, b) => strength(b, look.level) - strength(a, look.level))} level={look.level} /></div>;
      })}
    </>
  );
}

function Problem({ p, scene }: { p: Solving; scene: Scene }) {
  const look = scene.look!;
  const over = look.phase >= Phase.RoundOver;
  const won = over && (look.result!.team === (look.me & 1) ? look.result!.gain : -look.result!.gain) >= needed(p.goal);
  useEffect(() => void (over && (won ? noteSolved(p) : miss(p))), [over]);
  const shown = useSignal(false);
  const wrong = useMemo(() => (over && !won ? slip(p) : null), [over]);
  // the goal is gone before the round is: nobody has to play that to its end
  const out = (by: number) => look.left[(look.me + by) % 4] === null;
  const lost = (out(1) || out(3)) && (p.goal === 3 ? !(out(0) && out(2)) : !(out(0) || out(2)));
  if (!over) {
    return (
      <div class="practice-layer">
        <p class={`goal ${lost ? 'lost' : ''}`}><b>{goalOf(p.goal)}</b><small>{t('残局')} {TIERS()[p.of]} {p.at + 1}/{problems[p.of].length}{t('，')}{t('打 {rank}', { rank: RANKS[look.level] })}</small></p>
        {lost && <Button kind="quiet" class="gone" onClick={() => rewind(p, slip(p)?.at ?? 0)}>{t('回到出错的一手')}</Button>}
        {live.value && <Open scene={scene} />}
      </div>
    );
  }
  const next = nextProblem(p);
  const o: Outcome = { seat: look.me, order: look.result!.order, gain: 0, from: 0, at: 0 };
  return (
    <End scene={scene} won={won} title={won ? t('解题成功') : t('没有达成目标')} word={won ? '续' : '重'} main={won ? (next ? t('下一题') : t('返回练牌')) : wrong ? t('回到出错的一手') : t('重新开始')}
      onMain={() => (won ? (next ? solve(...next) : back()) : wrong ? rewind(p, wrong.at) : solve(p.of, p.at))}
      actions={<>
        {wrong && !shown.value && <Button kind="quiet" onClick={() => (shown.value = true)}>{t('显示正确出法')}</Button>}
        {(won || wrong) && <Button kind="quiet" onClick={() => solve(p.of, p.at)}>{t('重新开始')}</Button>}
        {!won && next && <Button kind="quiet" onClick={() => solve(...next)}>{t('换一题')}</Button>}
      </>}>
      {live.value && !wrong && <p>{placesOf(o)}</p>}
      {won && !next && <p>{t('全部残局已完成')}</p>}
      {wrong && <Plays text={t('第 {n} 手出错，之后无法达成目标', { n: ownMoves(p, wrong.at) })} moves={[moveAt(p, wrong.at)]} level={look.level} />}
      {wrong && shown.value && <Plays text={t('正确出法')} moves={wrong.way} level={look.level} />}
    </End>
  );
}
/** How often in a row one passes from there on. */
const passes = (moves: Move[], i: number) => {
  const end = moves.findIndex((m, k) => k > i && m.kind !== Kind.Pass);
  const n = (end < 0 ? moves.length : end) - i;
  return n > 1 ? t('连续 {n} 次不出', { n }) : t('不出');
};
/** What was played or should have been, one after the other, as small cards. */
const Plays = ({ text, moves, level }: { text: string; moves: Move[]; level: number }) => (
  <p class="plays"><b>{text}</b>{moves.map((m, i) => m.kind === Kind.Pass && moves[i - 1]?.kind === Kind.Pass ? null : <span key={i}>{m.kind === Kind.Pass ? passes(moves, i) : <Cards cards={spread(m, level)} level={level} />}</span>)}</p>
);
const ownMoves = (p: Solving, at: number) => p.table.round!.moves.slice(0, at + 1).filter((m) => m[0] === p.table.round!.moves[at][0]).length;
const moveAt = (p: Solving, at: number): Move => {
  const [, kind, key, , ...cards] = p.table.round!.moves[at];
  return { kind, key, cards };
};
