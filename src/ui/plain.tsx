// The plain table. It is printed like the deck: one flat colour, the blow of eggs from the back of the cards, big letters,
// and one yolk, which lies with whoever is to play. Nothing here is an imitation of the table in three dimensions.

import { useSignal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { play } from '../audio';
import { Kind, Phase, type Card, type Look, type Move, type Seat } from '../engine/engine';
import { t } from '../lang';
import { lookOf, SETS } from '../looks';
import type { Scene } from '../table/protocol';
import { played } from '../table/settings';
import burst from '../assets/plain/burst.svg?url';
import { Face } from './card';
import { blast, bubbles } from './fx';
import { Clock, Nth, resultOf, spread } from './game';
import { Avatar, Button, Portrait, tagOf } from './kit';
import { LookBack, strength } from './practice';
import { prefs } from './state';
import { insets, stage, unit } from './stage';
import { Ear, speaks } from './voice';
import { around, isBomb, nameOf, PLACES, RANKS, team } from './words';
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
export interface Plan { u: number; /** seats, seen from one's own */ at: [number, number][]; egg: number; /** of the one on the right */ small: number; pile: [number, number]; cw: number; /** how far what was beaten goes up or down */ off: number; /** the upper edge of the hand */ edge: number; /** the same of the buttons above it */ acts: number; /** how far to the right played cards may reach */ wall: number }
export function plan(hand: number, counter: boolean): Plan {
  const { w, h } = stage.value;
  const u = unit(), side = insets.value / 2, more = Math.max(0, h - 390 * u);
  const acts = h - hand - Math.max(38, 38 * u) - 14 * u;
  const egg = Math.min(58 * u + more * 0.18, 150);
  const top = 3 * u + egg * 0.42;
  // the name of the partner stands under the egg, lower than the buttons and the score on both sides
  const free = top + egg * 0.42 + 18 * u;
  const cw = Math.max(40, Math.min((acts - free - 10 * u) / 1.5, 62 * u + more * 0.12, w / 9));
  const middle = free + (acts - free) / 2 - 3 * u;
  const y = Math.max(54 * u + egg / 2, middle - 10 * u);
  const x = side + 16 * u + egg * 0.62;
  const off = Math.max(cw * 0.34, Math.min(cw * 1.3, (acts - free) / 2 - cw * 0.45));
  // the counter lies over the one on the right, who makes room for it
  const small = counter ? Math.max(36 * u, Math.min(egg, acts - 114 * u)) : egg;
  const right: [number, number] = counter ? [w - x - (small < egg ? 32 * u : 0), Math.max(y, 93 * u + small / 2)] : [w - x, y];
  // 15 ranks, and only where the cards are as high up as it is
  const wall = counter && middle - cw * 0.72 < 96 * u ? w - insets.value / 2 - 271 * u : w;
  return { u, egg, small, cw, off, acts, wall, edge: h - hand, pile: [w / 2, middle], at: [[w / 2, acts + 20 * u], right, [w / 2, top], [x, y]] };
}

const Cards = ({ cards, level, width }: { cards: Card[]; level: number; /** in cards: they move together where there are more */ width?: number }) => (
  <div class="fan" style={width && cards.length > 1 ? { '--over': Math.min(0.5, (width - 1) / (cards.length - 1)) } : undefined}>
    {cards.map((c, i) => <Face key={`${c}-${i}`} card={c} level={level} style={{ zIndex: i }} />)}
  </div>
);

const TO = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;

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

/** What has been played, in the middle: on top what has to be beaten; what was beaten has moved towards whoever played it. */
export function Pile({ scene, look, plan: { pile, cw, at, u, off, wall } }: { scene: Scene; look: Look; plan: Plan }) {
  const hand = useRef<Map<Card, [number, number, number][]> | null>(null);
  const seen = useRef(-1);
  const now = played(look);
  const first = now - look.log.length;
  const begin = look.leads.at(-1) ?? 0;
  const old = look.last === null && look.phase <= Phase.Play;
  const trick = look.log.slice(begin).map((x, i) => ({ ...x, n: first + begin + i })).filter((x) => x.m.kind !== Kind.Pass);
  const top = trick.at(-1);
  // before the page is drawn anew one's own cards are still where they were
  if (seen.current !== now) {
    hand.current = null;
    if (seen.current >= 0 && top?.p === look.me && top.n >= seen.current) {
      hand.current = new Map();
      for (const el of document.querySelectorAll<HTMLElement>('.hand .card[data-id]:not(.chosen), .hand .card[data-id].chosen')) {
        const c = Number(el.dataset.id) >> 1;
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
  const won = top ? TO[around(top.p, look.me)] : TO[0];
  return (
    <div class={`pile ${old ? 'swept' : ''} ${over ? 'over' : ''}`} style={{ left: `${pile[0]}px`, top: `${pile[1]}px`, '--cw': `${cw}px`, '--off': `${off}px`, '--wx': `${won[0] * (stage.value.w / 2 - 70 * u)}px`, '--wy': `${won[1] * (won[1] > 0 ? 150 * u : pile[1] - at[2][1])}px` }}>
      {trick.slice(-4).map(({ p, m, n }) => {
        const i = around(p, look.me);
        const deep = top!.n === n ? 0 : trick.length - 1 - trick.findIndex((x) => x.n === n);
        // many cards make room for the counter
        const aside = Math.min(0, wall - pile[0] - (cw * (1 + (m.cards.length - 1) / 2)) / 2);
        const [x, y] = [at[i][0] - pile[0] - aside, at[i][1] - pile[1]];
        return (
          <div key={n} class={`laid from${i} deep${Math.min(3, deep)} ${isBomb(m) ? 'bomb' : ''} ${team(p) === team(look.me) ? 'ours' : ''}`} style={{ left: `${aside}px`, '--fx': `${x}px`, '--fy': `${y}px`, '--sx': TO[i][0], '--sy': TO[i][1], '--tilt': `${((n * 37) % 5) - 2}deg` }}>
            <Laid from={n === top!.n ? hand.current : null} m={m} level={look.level} cw={cw} />
            <span class="kind"><small>{p === look.me ? t('你') : scene.seats[p].name}</small>{nameOf(m)}</span>
          </div>
        );
      })}
    </div>
  );
}

export function Player({ scene, look, seat, open, plan: { at: spots, egg, small, pile } }: { scene: Scene; look: Look; seat: Seat; plan: Plan; /** the hand, where all lie open */ open?: Card[] }) {
  const who = scene.seats[seat];
  const at = around(seat, look.me);
  const place = look.finished.indexOf(seat);
  const playing = look.phase <= Phase.Play;
  const active = playing && look.current === seat;
  const left = look.left[seat];
  const tag = who.kind === 'person' ? tagOf(who) : null;
  const said = bubbles.value[seat];
  const done = look.log.slice(look.leads.at(-1) ?? 0).reverse().find((x) => x.p === seat);
  const passed = playing && !active && look.last !== null && done?.m.kind === Kind.Pass;
  const rest = open ? [...open].sort((a, b) => strength(b, look.level) - strength(a, look.level)) : look.rest && !playing ? [...look.rest[seat]].reverse() : [];
  const dealt = playing && !look.log.length && !look.tribute.length && !look.anti;
  // what they did last; the one of the partner stands beside the name, where there is room in the top row
  const did = said || at === 0 ? null
    : look.relay && look.last === null && active ? <span class="pass wind">{t('接风')}</span>
    : passed ? <span key={played(look)} class="pass">{t('不出')}</span> : null;
  return (
    <div class={`player at${at} ${active ? 'active' : ''} ${team(seat) === team(look.me) ? 'ours' : 'theirs'} ${speaks(seat) ? 'chats' : ''} ${place >= 0 ? 'out' : ''}`} style={{ left: `${spots[at][0]}px`, top: `${spots[at][1]}px`, '--egg': `${at === 1 ? small : egg * (at === 2 ? 0.84 : 1)}px` }}>
      <div class="portrait"><Avatar who={who} mood={look.winner !== null && look.phase === Phase.MatchOver ? (look.winner === team(seat) ? 'gold' : 'cracked') : undefined} /></div>
      {place >= 0 && <span class={`rank p${place}`}>{PLACES[place]}</span>}
      {at !== 0 && playing && place < 0 && !open && (
        <span class={`left ${left !== null ? 'told' : ''}`} aria-label={left === null ? t('还不用报牌') : t('剩 {n} 张', { n: left })}>
          <i /><i>{left !== null && <b key={left}>{left}</b>}</i>
        </span>
      )}
      {dealt && at !== 0 && <span class="dealt" aria-hidden="true" style={{ '--fx': `${pile[0] - spots[at][0]}px`, '--fy': `${pile[1] - spots[at][1]}px` }}>{[0, 1, 2, 3, 4, 5].map((i) => <i key={i} style={{ animationDelay: `${i * 110 + at * 28}ms` }} />)}</span>}
      <div class="about">
        <b class="name">{who.name}</b>
        {tag && <small class={who.kind === 'person' && !who.here ? 'away' : ''}>{tag}</small>}
        {at !== 0 && <Ear seat={seat} name={who.name} />}
        {active && <Clock scene={scene} />}
        {at === 2 && did}
      </div>
      {rest.length > 0 && at !== 0 && <div class={`rest ${open ? 'shown' : ''}`}><Cards cards={rest} level={look.level} width={open ? 3.4 : 5} /></div>}
      {said && <span key={said.key} class={`bubble ${said.face ? 'face' : ''} ${said.stay ? 'typed' : ''}`} style={{ '--stay': `${said.stay}ms` }}>{said.text}</span>}
      {at !== 2 && did}
    </div>
  );
}

/** Goes to whoever is to play. */
export function Yolk({ look, plan: { at, egg, edge, u } }: { look: Look; plan: Plan }) {
  const i = around(look.current, look.me);
  const { w } = stage.value;
  // for oneself it grows and comes up behind the cards like a sun
  const size = i === 0 ? w * 0.84 : egg * (i === 2 ? 1.25 : 1.5);
  const [x, y] = i === 0 ? [w / 2, edge - 7 * u + size / 2] : at[i];
  return <i class={`yolk ${look.phase <= Phase.Play ? '' : 'none'} at${i}`} aria-hidden="true" style={{ width: `${egg}px`, height: `${egg}px`, transform: `translate(${x - egg / 2}px, ${y - egg / 2}px) scale(${size / egg})` }} />;
}

export function Levels({ scene, look }: { scene: Scene; look: Look }) {
  const us = team(look.me);
  const score = (side: 0 | 1, name: string) => (
    <div class={`side ${side === us ? 'ours' : ''} ${look.banker === side ? 'banker' : ''}`}>
      <span>{name}</span>
      <b key={look.levels[side]}>{RANKS[look.levels[side]]}</b>
      <i class="way" aria-hidden="true">{RANKS.map((_, r) => <u class={r <= look.levels[side] ? 'on' : ''} />)}</i>
      {look.fails[side] > 0 && <small title={t('打 A 没过的次数')}>{t('A 失 {n}', { n: look.fails[side] })}</small>}
    </div>
  );
  return (
    <div class="levels" aria-label={t('打 {level}，我们 {us}，他们 {them}', { level: RANKS[look.level], us: RANKS[look.levels[us]], them: RANKS[look.levels[1 - us]] })}>
      <div class="now"><small>{t('打|级')}</small><b key={look.level}>{RANKS[look.level]}</b></div>
      <div class="sides">{score(us, t('我们'))}{score((1 - us) as 0 | 1, t('他们'))}</div>
      <Nth scene={scene} look={look} />
    </div>
  );
}

export function Tribute({ scene, look, plan: { pile, cw } }: { scene: Scene; look: Look; plan: Plan }) {
  if (look.log.length || look.phase > Phase.Play || (!look.anti && !look.tribute.length)) return null;
  const name = (s: Seat) => (s === look.me ? t('你') : scene.seats[s].name);
  const gifts = look.tribute.filter((g) => !g.back);
  const card = (from: Seat, to: Seat, c: Card | undefined) => (
    <figure class={c === undefined ? 'open' : ''} key={`${from}${c === undefined ? '' : c}`}>
      {c === undefined ? <span class="empty" /> : <Face card={c} level={look.level} />}
      <figcaption>{name(from)}<i>→</i>{name(to)}</figcaption>
    </figure>
  );
  return (
    <div class={`tribute ${look.anti ? 'anti' : ''}`} style={{ left: `${pile[0]}px`, top: `${pile[1]}px`, '--cw': `${cw * (gifts.length > 1 ? 0.72 : 0.86)}px` }}>
      {look.anti ? <><b>{t('抗贡')}</b><span>{t('两张大王在手，这副不进贡')}</span></> : gifts.map((g) => (
        <div class="gift" key={g.from}>{card(g.from, g.to, g.card)}{card(g.to, g.from, look.tribute.find((x) => x.back && x.from === g.to)?.card)}</div>
      ))}
    </div>
  );
}

/** A bomb breaks the yolk: the yellow runs over the whole table, shells fly, and its name comes down and shrinks to a label. */
export function Burst({ plan: { pile, u } }: { plan: Plan }) {
  const b = blast.value;
  useEffect(() => {
    if (!b) return;
    const timer = setTimeout(() => blast.peek() === b && (blast.value = null), 1300);
    return () => clearTimeout(timer);
  }, [b]);
  if (!b) return null;
  const size = b.move.kind === Kind.JokerBomb ? 2 : b.move.cards.length > 5 || b.move.kind === Kind.StraightFlush ? 1 : 0;
  return (
    <div key={b.key} class={`smash size${size}`} aria-hidden="true" style={{ left: `${pile[0]}px`, top: `${pile[1]}px` }}>
      <i class="spill" />
      {Array.from({ length: 8 + size * 4 }, (_, i) => {
        const a = ((i + (i % 3) * 0.2) / (8 + size * 4)) * Math.PI * 2;
        const far = (150 + ((i * 53) % 90) + size * 50) * u;
        return <u key={i} style={{ '--x': `${Math.cos(a) * far * 1.5}px`, '--y': `${Math.sin(a) * far * 0.8}px`, '--r': `${(i % 2 ? 1 : -1) * (200 + i * 31)}deg` }} />;
      })}
      <b>{nameOf(b.move)}</b>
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

/** All four in the order in which they were out, each as large as the place. */
export function Podium({ scene, look }: { scene: Scene; look: Look }) {
  const { over, order } = look.result!;
  return (
    <ol class="order">
      {order.map((s, i) => (
        <li class={`o${i} ${team(s) === team(look.me) ? 'ours' : ''}`}>
          <Avatar who={scene.seats[s]} mood={over ? (team(s) === look.winner ? 'gold' : 'cracked') : undefined} />
          <small>{PLACES[i]}</small><span>{s === look.me ? t('你') : scene.seats[s].name}</span>
        </li>
      ))}
    </ol>
  );
}

export function RoundOver({ scene, look, ask, hidden, onHide }: { scene: Scene; look: Look; ask: () => void; hidden: boolean; onHide: () => void }) {
  const { us, won, ready, waiting, goOn, title, gain, over } = resultOf(scene, look);
  if (hidden) return <Button class="peek" onClick={onHide}>{t('看结果')}</Button>;
  const { before, after } = look.result!;
  return (
    <div class={`result verdict ${won ? 'won' : 'lost'}`}>
      <i class="flood" aria-hidden="true" />
      <div class={`sheet ${over ? 'over' : ''}`} role="dialog" aria-label={title} tabIndex={-1}>
        <header><h2>{title}</h2><p class="gain">{gain}</p></header>
        <Podium scene={scene} look={look} />
        <Ladder before={before as [number, number]} after={after as [number, number]} us={us} />
        <p class="sr">{`${t('我们')} ${RANKS[after[us]]}${t('，')}${t('他们')} ${RANKS[after[1 - us]]}`}</p>
        <footer>
          <Button kind="quiet" onClick={onHide}>{t('看剩下的牌')}</Button>
          <LookBack />
          {ready ? <span class="waiting">{waiting.length ? t('等 {names}', { names: waiting.join(t('、')) }) : t('发牌了')}{goOn && <Button onClick={goOn}>{t('不等了，开打')}</Button>}</span> : <Button kind="main" onClick={ask}>{over ? t('再来一场') : t('下一副')}</Button>}
        </footer>
      </div>
    </div>
  );
}
