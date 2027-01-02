// The plain table. It is printed like the deck: one flat colour, the blow of eggs from the back of the cards, big letters,
// and one yolk, which lies with whoever is to play. Nothing here is an imitation of the table in three dimensions.

import { MoveSeats } from './seats';
import { ShareResult } from './share';
import { evening } from './moments';
import { useSignal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { play } from '../audio';
import { Kind, Phase, type Card, type Look, type Move, type Seat } from '../engine/engine';
import { t } from '../lang';
import { lookOf, SETS } from '../looks';
import type { Scene } from '../table/protocol';
import { played } from '../table/settings';
import burst from '../assets/plain/burst.svg?url';
import { cardOf } from './arrange';
import { Face } from './card';
import { blast } from './fx';
import { bubbleAt } from './said';
import { asPlayed } from './comings';
import { Clock, Nth, resultOf, spread } from './game';
import { Avatar, Button, Portrait, tagOf } from './kit';
import { lay, sideOf, TO, type Plan } from './lay';
import { LookBack, strength } from './practice';
import { prefs } from './state';
import { insets, stage } from './stage';
import { Ear, speaks } from './voice';
import { WayButton } from './way';
import { around, isBomb, nameOf, placeOf, RANKS, team, isMe } from './words';
import './plain.css';

/** What lies under everything. It stands still: a phone draws it once. */
export const Field = () => <div class="field" aria-hidden="true"><i style={{ backgroundImage: `url(${burst})` }} /></div>;

/** The front page: the name of the game on a yolk, and five who would like to play. They hop when they are touched. */
export function Poster() {
  const hops = useSignal<number[]>([0, 0, 0, 0, 0]);
  const mine = prefs.value;
  const others = [2, 4, 6, 0, 1].filter((face) => SETS[face] !== lookOf(mine)).map((face) => ({ face }));
  const crowd = [others[0], others[1], mine, others[2], others[3]];
  const title = [...t('掼蛋')];
  return (
    <div class="poster">
      <i />
      <h1 class="sr">{t('掼蛋')}</h1>
      <b aria-hidden="true">{title.slice(0, title.length >> 1).join('')}<i>{title.slice(title.length >> 1).join('')}</i></b>
      <div class="crowd" aria-hidden="true">
        {crowd.map((who, i) => (
          <button type="button" tabIndex={-1} key={i} class={i === 2 ? 'own' : ''} style={{ animationDelay: `${0.35 + Math.abs(i - 2) * 0.07}s` }} onClick={() => (play('hop'), (hops.value = hops.value.map((n, k) => n + +(k === i))))}>
            <span class={`egg ${hops.value[i] ? 'hop' : ''}`} key={hops.value[i]}><Portrait who={who} /></span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Where everything is, in px. `hand` is the highest that one's own cards have been in this round, so that nothing moves as they go. */
const Cards = ({ cards, level, width }: { cards: Card[]; level: number; /** in cards: they move together where there are more */ width?: number }) => (
  <div class="fan" style={width && cards.length > 1 ? { '--over': Math.min(0.5, (width - 1) / (cards.length - 1)) } : undefined}>
    {cards.map((c, i) => <Face key={`${c}-${i}`} card={c} level={level} style={{ zIndex: i }} />)}
  </div>
);

/** A point of the page as the stage has it, which lies on its side on a phone held upright. */
const middleOf = (el: Element): [number, number, number] => {
  const r = el.getBoundingClientRect();
  const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
  return stage.peek().turned ? [y, innerWidth - x, r.height] : [x, y, r.width];
};

/** The cards of one play. One's own come from where they were in the hand, those of the others from where they sit. */
function Laid({ from, m, level, cw }: { from: Map<Card, [number, number, number][]> | null; m: Move; level: number; cw: number }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!from || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cards = spread(m, level);
    [...box.current!.querySelectorAll('.card')].forEach((el, i) => {
      const was = from.get(cards[i])?.pop();
      if (!was) return;
      const [x, y] = middleOf(el);
      const [dx, dy, s] = [was[0] - x, was[1] - y, was[2] / cw];
      el.animate([
        { transform: `translate(${dx}px, ${dy}px) scale(${s})`, easing: 'cubic-bezier(.3, 0, .3, 1)' },
        { transform: `translate(0, -${cw * 0.12}px) scale(1.16) rotate(${i % 2 ? 2 : -2}deg)`, offset: 0.68, easing: 'cubic-bezier(.6, 0, 1, .7)' },
        { transform: 'none' },
      ], { duration: 300, delay: i * 14, fill: 'backwards' });
    });
  }, []);
  return <div ref={box} class={`throw ${from ? 'mine' : ''}`}><Cards cards={spread(m, level)} level={level} /></div>;
}

/** What has been played, in the middle: on top what has to be beaten; what was beaten lies beside it. */
export function Pile({ scene, look, plan: bare }: { scene: Scene; look: Look; plan: Plan }) {
  const { pile, at, u, n: people } = bare;
  const hand = useRef<Map<Card, [number, number, number][]> | null>(null);
  const seen = useRef(-1);
  const now = played(look);
  const old = look.last === null && look.phase <= Phase.Play;
  const trick = lay(look, bare);
  const top = trick.at(-1);
  // before the page is drawn anew one's own cards are still where they were
  if (seen.current !== now) {
    hand.current = null;
    if (seen.current >= 0 && top?.p === look.me && top.n >= seen.current) {
      hand.current = new Map();
      for (const el of document.querySelectorAll<HTMLElement>('.hand .card[data-id]:not(.chosen), .hand .card[data-id].chosen')) {
        const c = cardOf(Number(el.dataset.id));
        if (!top.m.cards.includes(c)) continue;
        const list = hand.current.get(c) ?? [];
        // the chosen ones are taken first
        if (el.classList.contains('chosen')) list.push(middleOf(el)); else list.unshift(middleOf(el));
        hand.current.set(c, list);
      }
    }
    seen.current = now;
  }
  const over = look.phase >= Phase.RoundOver;
  const won = TO(top ? around(top.p, look.me, people) : 0, people);
  return (
    <div class={`pile ${old ? 'swept' : ''} ${over ? 'over' : ''}`} style={{ left: `${pile[0]}px`, top: `${pile[1]}px`, '--wx': `${won[0] * (stage.value.w / 2 - 70 * u)}px`, '--wy': `${won[1] * (won[1] > 0 ? 150 * u : pile[1] - at[2][1])}px` }}>
      {trick.map(({ p, m, n, deep, size, k, x: dx, y: dy, moved }) => {
        const i = around(p, look.me, people);
        const [sx, sy] = TO(i, people);
        const [x, y] = [at[i][0] - pile[0] - dx, at[i][1] - pile[1]];
        return (
          <div key={n} class={`laid from${sideOf(i, people)} deep${Math.min(3, deep)} ${isBomb(m) ? 'bomb' : ''} ${team(p) === team(look.me) ? 'ours' : ''}`} style={{ translate: `calc(-50% + ${dx}px) calc(-50% + ${dy}px)`, '--cw': `${size}px`, '--fx': `${x}px`, '--fy': `${y}px`, '--k': k, '--wait': `${isBomb(m) ? burstOf(m).name / 1000 : 0.24}s`, '--sx': sx, '--sy': sy, '--tilt': `${((n * 37) % 5) - 2}deg` }}>
            <Laid from={n === top!.n ? hand.current : null} m={m} level={look.level} cw={size} />
            <span class="kind"><small>{isMe(scene, p) ? t('你') : scene.seats[p].name}</small>{nameOf(m)}</span>
            {moved && deep < 3 && <small class="whose">{isMe(scene, p) ? t('你') : scene.seats[p].name}</small>}
          </div>
        );
      })}
    </div>
  );
}

/** What an egg does about what happens: it throws, shakes its head, starts at a bomb, is glad of a trick. Once, and never while one thinks. */
function useReaction(look: Look, seat: Seat) {
  const body = useRef<HTMLDivElement>(null);
  const seen = useRef(played(look));
  const now = played(look);
  const out = look.finished.includes(seat);
  const done = useRef(out);
  useEffect(() => {
    const [fresh, first] = [now > seen.current, out && !done.current];
    [seen.current, done.current] = [now, out];
    const last = look.log.at(-1);
    if (!fresh || !last || !body.current?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const i = around(seat, look.me, look.left.length);
    // towards the middle
    const [x, y] = [[0, -1], [-1, 0], [0, 1], [1, 0]][sideOf(i, look.left.length)];
    const go = (steps: string[], duration: number, delay = 0) => body.current!.animate(['none', ...steps, 'none'].map((transform) => ({ transform })), { duration, delay, easing: 'ease-in-out' });
    const leap = (high: number, turn: number) => ['translateY(3%) scale(1.1, .86)', `translateY(-${high}%) scale(.94, 1.08) rotate(${turn}deg)`, `translateY(-${high * 0.8}%) rotate(${-turn}deg)`, 'translateY(2%) scale(1.1, .88)'];
    const { m, p } = last;
    const hit = isBomb(m) ? burstOf(m).hit : 0;
    if (first) go(leap(34, 12), 760, Math.max(hit, 260));
    else if (p === seat && m.kind === Kind.Pass) go(['rotate(-7deg)', 'rotate(6deg)', 'rotate(-3deg)'], 420);
    else if (p === seat) go([`translate(${-x * 7}%, ${-y * 4}%) scale(1.06, .92) rotate(${-x * 7}deg)`, `translate(${x * 13}%, ${y * 8 - 4}%) rotate(${x * 11}deg)`], 420);
    else if (hit && team(p) === team(seat)) go(leap(22, 7), 620, hit + 60);
    // away from it, and a moment until one has recovered
    else if (hit) go([`translate(${-x * 12}%, ${6 - y * 6}%) scale(1.16, .78) rotate(${-x * 10}deg)`, `translate(${-x * 10}%, ${4 - y * 5}%) scale(1.08, .88) rotate(${-x * 6}deg)`, `translate(${-x * 9}%, ${4 - y * 5}%) scale(1.07, .9) rotate(${-x * 9}deg)`, 'scale(.98, 1.04)'], 900, hit);
    else if (look.last === null && look.lastPlayer === seat && !out) go(leap(13, 4), 520, 560);
  }, [now]);
  return body;
}

export function Player({ scene, look, seat, open, plan: bare }: { scene: Scene; look: Look; seat: Seat; plan: Plan; /** the hand, where all lie open */ open?: Card[] }) {
  const { at: spots, egg, small, upper, row, pile, u, n, acts, tall } = bare;
  const who = scene.seats[seat];
  const spot = around(seat, look.me, n), at = sideOf(spot, n);
  const place = look.finished.indexOf(seat);
  const playing = look.phase <= Phase.Play;
  const active = playing && look.current === seat;
  const left = look.left[seat];
  // at a table of six: nobody is there, and the host lets the match go on without them
  const alone = who.kind === 'empty' || (who.kind === 'person' && !who.here && n > 4);
  const tag = alone && who.auto ? t('托管') : who.kind === 'person' ? tagOf(who) : null;
  const said = playing && look.last ? null : bubbleAt(scene, seat);
  const done = look.log.slice(look.leads.at(-1) ?? 0).reverse().find((x) => x.p === seat);
  const passed = playing && !active && look.last !== null && done?.m.kind === Kind.Pass;
  const rest = open ? [...open].sort((a, b) => strength(b, look.level) - strength(a, look.level)) : look.rest && !playing ? [...look.rest[seat]].reverse() : [];
  const dealt = playing && !look.log.length && !look.tribute.length && !look.anti;
  // what they did last; the one of the partner stands beside the name, where there is room in the top row
  // beside the egg, and below the cards that lie there
  const cards = passed && !tall && at % 2 ? lay(look, bare).find((x) => x.deep < 3 && x.slot === (at === 1 ? 'right' : 'left')) : null;
  const lower = cards && { top: `${Math.min(acts - 11 * u, pile[1] + cards.y + cards.size * cards.k * 0.75 + 13 * u) - spots[spot][1] + (at === 1 ? small : egg) / 2}px` };
  const did = said || at === 0 ? null
    : look.relay && look.last === null && active ? <span class="pass wind">{t('接风')}</span>
    : passed ? <span key={played(look)} class="pass" style={lower ?? undefined}>{t('不出')}</span> : null;
  const body = useReaction(look, seat);
  // a long name reaches towards the middle once it has come to the edge
  const room = Math.min(spots[spot][0], stage.value.w - spots[spot][0]) - insets.value / 2 - 5 * u;
  const few = at !== 0 && playing && (left === 1 || left === 2);
  return (
    <div class={`player at${at} ${n > 4 ? `six s${spot}` : ''} ${active ? 'active' : ''} ${team(seat) === team(look.me) ? 'ours' : 'theirs'} ${speaks(seat) ? 'chats' : ''} ${place >= 0 ? 'out' : ''} ${alone ? 'absent' : ''}`} style={{ left: `${spots[spot][0]}px`, top: `${spots[spot][1]}px`, '--egg': `${at === 1 ? small : at === 2 ? upper : egg}px`, '--room': `${room}px`, '--row': `${row}px` }}>
      <div class="portrait" ref={body}><Avatar who={who} mood={look.winner !== null && look.phase === Phase.MatchOver ? (look.winner === team(seat) ? 'gold' : 'cracked') : undefined} /></div>
      {place >= 0 && <span class={`rank p${place}`}>{placeOf(place, look.left.length)}</span>}
      {at !== 0 && playing && place < 0 && !open && (
        <span class={`left ${left !== null ? 'told' : ''} ${few ? 'few' : ''}`} aria-label={left === null ? t('剩余张数暂不显示') : t('剩 {n} 张', { n: left })}>
          <i /><i>{left !== null && <b key={left}>{left}</b>}</i>
        </span>
      )}
      {few && <em class="shout" key={`few${left}`} aria-hidden="true">{left === 1 ? t('报单') : t('报双')}</em>}
      {dealt && at !== 0 && <span class="dealt" aria-hidden="true" style={{ '--fx': `${pile[0] - spots[spot][0]}px`, '--fy': `${pile[1] - spots[spot][1]}px` }}>{[0, 1, 2, 3, 4, 5].map((i) => <i key={i} style={{ animationDelay: `${i * 110 + spot * 28}ms` }} />)}</span>}
      <div class="about">
        <b class="name">{who.kind === 'empty' ? t('空座位') : who.name}</b>
        {tag && <small class={alone || (who.kind === 'person' && !who.here) ? 'away' : ''}>{tag}</small>}
        {at !== 0 && <Ear seat={seat} name={who.name} />}
        {active && <Clock scene={scene} />}
        {at === 2 && n < 5 && did}
      </div>
      {rest.length > 0 && at !== 0 && <div class={`rest ${open ? 'shown' : ''}`}><Cards cards={rest} level={look.level} width={open ? 3.4 : at === 2 && n > 4 ? Math.max(1.6, row / 44 / u - 0.4) : 5} /></div>}
      {said && <span key={said.key} class={`bubble ${said.face ? 'face' : ''} ${said.stay ? 'typed' : ''}`} style={{ '--stay': `${said.stay}ms` }}>{said.text}</span>}
      {(at !== 2 || n > 4) && did}
    </div>
  );
}

/** Goes to whoever is to play. */
export function Yolk({ look, plan: all }: { look: Look; plan: Plan }) {
  const { at, egg, upper, edge, u, n } = all;
  const i = around(look.current, look.me, n), side = sideOf(i, n);
  const { w } = stage.value;
  // for oneself it grows and comes up behind the cards like a sun
  const size = i === 0 ? w * 0.84 : (side === 2 ? upper * 1.25 / 0.84 : egg * 1.5);
  const [x, y] = i === 0 ? [w / 2, edge - 7 * u + size / 2] : at[i];
  return <><Print key={look.round} look={look} plan={all} /><i class={`yolk ${look.phase <= Phase.Play ? '' : 'none'} at${side}`} aria-hidden="true" style={{ width: `${egg}px`, height: `${egg}px`, transform: `translate(${x - egg / 2}px, ${y - egg / 2}px) scale(${size / egg})` }} /></>;
}

/** The level, printed on the table: one looks for it there when there is nothing else in the middle. */
const Print = ({ look, plan: { pile, free, acts } }: { look: Look; plan: Plan }) => (
  <i class={`print ${look.level === 12 ? 'ace' : ''}`} aria-hidden="true" style={{ left: `${pile[0]}px`, top: `${pile[1]}px`, fontSize: `${Math.min((acts - free) * 0.78, stage.value.w * 0.36)}px` }}>{RANKS[look.level]}</i>
);

export function Levels({ scene, look }: { scene: Scene; look: Look }) {
  const us = team(look.me);
  const score = (side: 0 | 1, name: string) => (
    <div class={`side ${side === us ? 'ours' : ''} ${look.banker === side ? 'banker' : ''}`}>
      <span>{name}</span>
      <b key={look.levels[side]}>{RANKS[look.levels[side]]}</b>
      <i class="way" aria-hidden="true">{RANKS.map((_, r) => <u class={r <= look.levels[side] ? 'on' : ''} />)}</i>
      {look.fails[side] > 0 && <small title={t('打 A 没过的次数')}>{t('A 没过 ×{n}', { n: look.fails[side] })}</small>}
    </div>
  );
  return (
    <WayButton class="levels" off={look.phase >= Phase.RoundOver} label={t('打 {level}，我们 {us}，他们 {them}', { level: RANKS[look.level], us: RANKS[look.levels[us]], them: RANKS[look.levels[1 - us]] })}>
      <div class={`now ${look.level === 12 ? 'ace' : ''}`}><small>{t('打|级')}</small><b key={look.level}>{RANKS[look.level]}</b></div>
      <div class="sides">{score(us, t('我们'))}{score((1 - us) as 0 | 1, t('他们'))}</div>
      <Nth scene={scene} look={look} />
    </WayButton>
  );
}

/** Before the first card: which level, and whose. At the ace it is said what it is about. */
function Opening({ look, plan: { pile } }: { look: Look; plan: Plan }) {
  const ours = look.banker === team(look.me);
  const ace = look.level === 12 && look.banker !== -1;
  return (
    <div class={`begins ${ace ? 'ace' : ''}`} style={{ left: `${pile[0]}px`, top: `${pile[1]}px` }}>
      <b>{t('打 {level}', { level: RANKS[look.level] })}</b>
      <span>{look.banker === -1 ? t('第一副') : ace ? (ours ? t('我们过 A 就赢') : t('他们过 A 就赢')) : ours ? t('我们坐庄') : t('他们坐庄')}</span>
    </div>
  );
}

/**
 * Who pays, and what comes back: each card flies from whoever gives it and lies before whoever gets it. With the first card
 * that is played they go into the hands.
 */
export function Tribute({ scene, look, plan: all }: { scene: Scene; look: Look; plan: Plan }) {
  const { pile, cw, at, u, free, acts, inner, from: left, to: right, n: people } = all;
  const kept = useRef<{ round: number; gifts: Look['tribute']; since: number } | null>(null);
  const begun = look.log.length > 0 || look.phase > Phase.Play;
  if (!begun && look.tribute.length) kept.current = { round: look.round, gifts: look.tribute, since: kept.current?.round === look.round ? kept.current.since : performance.now() };
  if (look.anti && !begun) return <div class="tribute anti" style={{ left: `${pile[0]}px`, top: `${pile[1]}px` }}><b>{t('抗贡')}</b><span>{people > 4 ? t('三张大王在手，这副不进贡') : t('两张大王在手，这副不进贡')}</span></div>;
  const now = kept.current;
  if (!now || now.round !== look.round) return begun || look.anti || look.phase !== Phase.Play ? null : <Opening key={look.round} look={look} plan={all} />;
  if (begun && (look.leads.length > 1 || look.phase > Phase.Play)) return null;
  const name = (s: Seat) => (isMe(scene, s) ? t('你') : scene.seats[s].name);
  const gifts = now.gifts.filter((g) => !g.back);
  const back = gifts.map((g) => now.gifts.find((x) => x.back && x.from === g.to) ?? { from: g.to, to: g.from, card: undefined, back: true });
  const wide = Math.min(cw * 0.8, 74 * u + Math.max(0, stage.value.h - 390 * u) * 0.06);
  // around the middle like the seats, or in a row where it is low
  const low = acts - free < wide * 2.8 + 88 * u;
  const order = (people > 4 ? [5, 4, 3, 0, 2, 1] : [3, 2, 0, 1]).filter((i) => [...gifts, ...back].some((g) => around(g.to, look.me, people) === i));
  const [start, end] = [Math.max(left, inner), Math.min(right, stage.value.w - inner)];
  const step = Math.min((end - start) / (low ? order.length : 3), wide + 70 * u);
  const spot = (i: number): [number, number] => (low
    ? [(start + end) / 2 + (order.indexOf(i as Seat) - (order.length - 1) / 2) * step, pile[1] - 5 * u]
    : people > 4 ? [pile[0] + [0, 1, 1, 0, -1, -1][i] * step, pile[1] - 8 * u + (i > 1 && i < 5 ? -1 : 1) * (wide * 0.7 + 22 * u)]
    : [pile[0] + [0, 1, 0, -1][i] * step, pile[1] - 8 * u + [1, 0, -1, 0][i] * (wide * 0.7 + 22 * u)]);
  // with the cards that are dealt there is no eye for this yet
  const early = performance.now() - now.since < 100;
  return (
    <div class={`tribute ${begun ? 'taken' : ''} ${low && order.length > 4 ? 'crowded' : ''}`}>
      {[...gifts, ...back].map((g, n) => {
        const [from, to] = [around(g.from, look.me, people), around(g.to, look.me, people)];
        const [x, y] = spot(to);
        return (
          <figure key={`${g.from}${g.back}${g.card === undefined}`} class={g.card === undefined ? 'open' : ''}
            style={{ left: `${x}px`, top: `${y}px`, width: `${step - 4 * u}px`, '--cw': `${Math.min(wide, step - 7 * u)}px`, '--fx': `${at[from][0] - x}px`, '--fy': `${at[from][1] - y}px`, '--tx': `${at[to][0] - x}px`, '--ty': `${at[to][1] + (to ? 0 : 90 * u) - y}px`, '--after': `${early ? (g.back ? 1.25 : 0.65) + (n % gifts.length) * 0.16 : 0}s` }}>
            <div>{g.card === undefined ? <span class="empty" /> : <Face card={g.card} level={look.level} />}<b class={g.back ? 'back' : ''}>{g.back ? t('还贡') : t('进贡')}</b></div>
            <figcaption><span>{name(g.from)}</span><i>→</i><span>{name(g.to)}</span></figcaption>
          </figure>
        );
      })}
    </div>
  );
}

/** How each bomb comes: when it strikes, when its name has become a label, and when it is over, in ms. The sounds strike at the same times. */
const burstOf = (m: Move) =>
  m.kind === Kind.JokerBomb ? { as: 'kings', hit: 820, name: 2000, end: 2400, shells: 22 }
  : m.kind === Kind.StraightFlush ? { as: 'flush', hit: 600, name: 1250, end: 1600, shells: 0 }
  : m.cards.length > 5 ? { as: 'many', hit: 240, name: 1200, end: 1650, shells: 20 }
  : m.cards.length > 4 ? { as: 'five', hit: 240, name: 1000, end: 1350, shells: 13 }
  : { as: 'four', hit: 240, name: 850, end: 1150, shells: 7 };

/**
 * Four of a kind splash, five flood the table, six and more come twice; a straight flush draws five strokes across it; and
 * for the four jokers it turns to night and every stroke of the drum brings a yolk with one character.
 */
export function Burst({ plan: { pile, u } }: { plan: Plan }) {
  const b = blast.value;
  const how = b && burstOf(b.move);
  useEffect(() => {
    if (!b) return;
    const timer = setTimeout(() => blast.peek() === b && (blast.value = null), how!.end);
    return () => clearTimeout(timer);
  }, [b]);
  if (!b || !how) return null;
  const word = nameOf(b.move);
  const drums = how.as === 'kings' && [...word].length === 4 ? [...word] : null;
  const red = how.as === 'flush' && (b.move.cards.find((c) => c < 52) ?? 0) % 4 % 3 !== 0;
  return (
    <div key={b.key} class={`smash ${how.as} ${red ? 'red' : ''}`} aria-hidden="true" style={{ left: `${pile[0]}px`, top: `${pile[1]}px` }}>
      {how.as === 'kings' && <i class="night" />}
      {how.as !== 'flush' && how.as !== 'kings' && <i class="spill" />}
      {how.as === 'many' && <i class="spill again" />}
      {how.as === 'flush' && [0, 1, 2, 3, 4].map((i) => <s key={i} style={{ '--i': i }} />)}
      {Array.from({ length: how.shells }, (_, i) => {
        const a = ((i + (i % 3) * 0.2) / how.shells) * Math.PI * 2;
        const far = (120 + ((i * 53) % 90) + how.shells * 7) * u;
        return <u key={i} style={{ '--x': `${Math.cos(a) * far * 1.5}px`, '--y': `${Math.sin(a) * far * 0.8}px`, '--r': `${(i % 2 ? 1 : -1) * (200 + i * 31)}deg` }} />;
      })}
      {drums ? drums.map((x, i) => <em key={i} style={{ '--i': i - 1.5, animationDelay: `${[0.05, 0.2, 0.35, 0.67][i]}s` }}><span>{x}</span></em>) : <b>{word}</b>}
    </div>
  );
}

/** From 2 to A, with both sides on it, going from where they were to where they are. */
export function Ladder({ before, after, us }: { before: [number, number]; after: [number, number]; us: 0 | 1 }) {
  const mark = (side: 0 | 1, name: string) => <span class={`mark ${side === us ? 'ours' : ''} ${before[side] !== after[side] ? 'moved' : ''}`} style={{ '--a': before[side], '--b': after[side] }}><em>{name}</em></span>;
  return (
    <div class="ladder" aria-hidden="true">
      {mark(us, t('我们'))}
      <ol class="steps">{RANKS.map((r, i) => <li class={`${i <= after[us] ? 'us' : ''} ${i <= after[1 - us] ? 'them' : ''}`}>{r}</li>)}</ol>
      {mark((1 - us) as 0 | 1, t('他们'))}
    </div>
  );
}

/** Everybody in the order in which they were out, each as large as the place. */
export function Podium({ look, seats }: { look: Look; seats: Scene['seats'] }) {
  const { over, order, team: first } = look.result!;
  return (
    <ol class="order">
      {order.map((s, i) => (
        <li class={`o${i} ${team(s) === team(look.me) ? 'ours' : ''} ${team(s) === (over ? look.winner : first) ? 'glad' : 'sad'}`}>
          <Avatar who={seats[s]} mood={over ? (team(s) === look.winner ? 'gold' : 'cracked') : undefined} />
          <small>{placeOf(i, look.left.length)}</small><span>{s === look.me ? t('你') : seats[s].kind === 'empty' ? t('空座位') : seats[s].name}</span>
        </li>
      ))}
    </ol>
  );
}

export function RoundOver({ scene, look, ask, hidden, onHide }: { scene: Scene; look: Look; ask: () => void; hidden: boolean; onHide: () => void }) {
  const { us, won, mine, ready, waiting, eager, goOn, title, gain, over } = resultOf(scene, look);
  // the last cards are still coming down; whoever comes back from looking at the rest does not wait again
  const wait = useRef(look.log.at(-1) && isBomb(look.log.at(-1)!.m) ? 1.3 : 0.6);
  if (hidden) wait.current = 0;
  const { w, h } = stage.value;
  if (hidden) return <Button class="peek" onClick={onHide}>{t('看结果')}</Button>;
  const { before, after } = look.result!;
  const { seats } = asPlayed(scene);
  return (
    <div class={`result verdict ${won ? 'won' : 'lost'} ${over ? 'final' : ''} ${h > w ? 'tall' : ''} ${seats.length > 4 ? 'six' : ''}`} style={{ '--wait': `${wait.current}s` }}>
      <i class="flood" aria-hidden="true" />
      {over && won && wait.current > 0 && <div class="rain" aria-hidden="true">{Array.from({ length: 26 }, (_, i) => <u key={i} style={{ left: `${(i * 37) % 100}%`, '--i': i % 9, '--r': `${(i % 2 ? 1 : -1) * (260 + i * 23)}deg` }} />)}</div>}
      <div class={`sheet ${over ? 'over' : ''}`} role="dialog" aria-label={title} tabIndex={-1}>
        <header><h2>{title}</h2><p class="gain">{gain}{over && evening(scene) && <><br />{evening(scene)}</>}</p></header>
        {mine && <Podium look={look} seats={seats} />}
        {(mine || !over) && <Ladder before={before as [number, number]} after={after as [number, number]} us={us} />}
        <p class="sr">{`${t('我们')} ${RANKS[after[us]]}${t('，')}${t('他们')} ${RANKS[after[1 - us]]}`}</p>
        <footer>
          <Button kind="quiet" onClick={onHide}>{t('看剩下的牌')}</Button>
          <LookBack />
          <MoveSeats scene={scene} />
          <ShareResult scene={scene} />
          {ready ? <span class="waiting">{waiting.length ? t('等 {names}', { names: waiting.join(t('、')) }) : t('正在发牌')}{goOn && <Button onClick={goOn}>{t('不等待，直接开始')}</Button>}</span> : <>{eager.length > 0 && <span class="waiting">{t('{names}在等你准备', { names: eager.join(t('、')) })}</span>}<Button kind="main" onClick={ask}>{over ? t('再来一场') : t('下一副')}</Button></>}
        </footer>
      </div>
    </div>
  );
}
