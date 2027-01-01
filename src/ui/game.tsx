import { useSignal } from '@preact/signals';
import { useEffect, useMemo, useRef } from 'preact/hooks';
import { play } from '../audio';
import { Kind, PASS, Phase, type Card, type Look, type Move, type Seat } from '../engine/engine';
import type { Scene } from '../table/protocol';
import { t } from '../lang';
import { Face } from './card';
import { played } from '../table/settings';
import { blast, bubbles, react } from './fx';
import { chosen, chosenCards, clear, choose, columns, forget, group, Hand, measure, resort, take } from './hand';
import { useSpatialTable } from './spatial';
import { Avatar, Button, Icon, IconButton, Sheet, tagOf } from './kit';
import { RoomSheet } from './invite';
import { LookBack, PracticeTools } from './practice';
import { heard } from './said';
import { Ear, MicButton, speaks } from './voice';
import { engine, prefer, prefs, session, sheet } from './state';
import { insets, stage } from './stage';
import { Talk } from './talk';
import { around, breaks, fullName, isBomb, nameOf, PLACES, RANKS, team } from './words';

/** Played cards the way one reads them: what counts first, wild cards last. */
export function spread(m: Move, level: number): Card[] {
  const wild = level * 4 + 1;
  const low = [Kind.Straight, Kind.StraightFlush, Kind.Tube, Kind.Plate].includes(m.kind) && m.key === 0;
  const rank = (c: Card) => (c >= 52 ? c : low && c >> 2 === 12 ? -1 : c >> 2);
  const n = (c: Card) => m.cards.filter((x) => x >> 2 === c >> 2 && x !== wild).length;
  return [...m.cards].sort((a, b) => +(a === wild) - +(b === wild) || (m.kind === Kind.FullHouse ? n(b) - n(a) : 0) || rank(a) - rank(b) || a - b);
}

export const Cards = ({ cards, level, class: more = '' }: { cards: Card[]; level: number; class?: string }) => (
  <div class={`fan ${more}`} style={{ '--n': cards.length }}>
    {cards.map((c, i) => <Face key={`${c}-${i}`} card={c} level={level} style={{ zIndex: i }} />)}
  </div>
);

/** When each scene came: what is left of the time is told from then on. */
const came = new WeakMap<Scene, number>();
/** The time for this turn, running out. For one's own there is a tick in each of the last five seconds. */
export function Clock({ scene, mine, style }: { scene: Scene; mine?: boolean; style?: Record<string, string> }) {
  const run = useRef<{ scene: Scene; turn: number; end: number; clock: number; delay: number; n: number } | null>(null);
  const late = useSignal(false);
  if (!came.has(scene)) came.set(scene, performance.now());
  const { clock } = scene.settings;
  if (scene.left !== null && run.current?.scene !== scene) {
    const end = came.get(scene)! + scene.left;
    const old = run.current;
    // the table may be sent again in the middle of a turn: then it runs on
    if (old && old.turn === scene.turn && old.clock === clock && Math.abs(old.end - end) < 1500) old.scene = scene;
    else run.current = { scene, turn: scene.turn, end, clock, delay: Math.min(0, (end - performance.now()) / 1000 - clock), n: (old?.n ?? 0) + 1 };
  }
  const r = run.current;
  useEffect(() => {
    late.value = false;
    if (!mine || !r) return;
    const timers = [5, 4, 3, 2, 1].map((s) => {
      const ms = r.end - performance.now() - s * 1000;
      return ms > 0 ? setTimeout(() => ((late.value = true), play('tick')), ms) : undefined;
    });
    return () => timers.forEach(clearTimeout);
  }, [r?.n, mine]);
  if (scene.left === null || !r) return null;
  return <i key={r.n} class={mine ? `my-clock ${late.value ? 'late' : ''}` : 'clock'} style={{ ...style, animationDuration: `${clock}s`, animationDelay: `${r.delay}s` }} />;
}

function Player({ scene, look, seat }: { scene: Scene; look: Look; seat: Seat }) {
  const who = scene.seats[seat];
  const at = around(seat, look.me);
  const place = look.finished.indexOf(seat);
  const playing = look.phase <= Phase.Play;
  const active = playing && look.current === seat;
  const left = look.left[seat];
  const tag = who.kind === 'person' ? tagOf(who) : null;
  const said = bubbles.value[seat];
  return (
    <div class={`player at${at} ${active ? 'active' : ''} ${team(seat) === team(look.me) ? 'ours' : 'theirs'} ${speaks(seat) ? 'chats' : ''}`}>
      <div class="portrait">
        <Avatar who={who} mood={look.winner !== null && look.phase === Phase.MatchOver ? (look.winner === team(seat) ? 'gold' : 'cracked') : undefined} />
        {place >= 0 && <span class={`place p${place}`}>{PLACES[place]}</span>}
        {at !== 0 && playing && place < 0 && (
          <span class={`left ${left !== null ? 'told' : ''}`} aria-label={left === null ? t('还不用报牌') : t('剩 {n} 张', { n: left })}>
            {left === null ? <><i /><i /><i /></> : <><b key={left}>{left}</b>{t('张|报牌')}</>}
          </span>
        )}
      </div>
      <div class="about">
        <b class="name">{who.name}</b>
        {active && <Clock scene={scene} />}
        {tag && <small class={who.kind === 'person' && !who.here ? 'away' : ''}>{tag}</small>}
        {at !== 0 && <Ear seat={seat} name={who.name} />}
      </div>
      {said && <span key={said.key} class={`bubble ${said.face ? 'face' : ''} ${said.stay ? 'typed' : ''}`} style={{ '--stay': `${said.stay}ms` }}>{said.text}</span>}
    </div>
  );
}

function Spot({ look, seat }: { look: Look; seat: Seat }) {
  const at = around(seat, look.me);
  const begin = look.leads.at(-1) ?? 0;
  const old = look.last === null && look.phase === Phase.Play;
  let found: { m: Move; i: number } | null = null;
  for (let i = look.log.length - 1; i >= begin && !found; i--) if (look.log[i].p === seat) found = { m: look.log[i].m, i };
  if (look.rest && look.phase >= Phase.RoundOver && look.rest[seat].length) {
    return <div class={`spot at${at} rest`}><Cards cards={[...look.rest[seat]].reverse()} level={look.level} /></div>;
  }
  // whoever is to move is about to answer: what they said before is out of the way
  if (!found || (!old && look.current === seat && look.phase === Phase.Play)) return <div class={`spot at${at}`} />;
  const { m, i } = found;
  // one's own lie where the buttons are, while there are none
  if (at === 0 && old && look.current === seat) return <div class="spot at0" />;
  const top = !old && look.lastPlayer === seat && look.last !== null;
  return (
    <div class={`spot at${at} ${old ? 'old' : ''} ${top ? 'top' : ''}`}>
      {m.kind === Kind.Pass ? <span key={i} class="pass">{t('不出')}</span> : (
        <div key={i} class={`laid ${isBomb(m) ? 'bomb' : ''}`}>
          <Cards cards={spread(m, look.level)} level={look.level} />
          {m.cards.length > 3 && <span class="kind">{nameOf(m)}</span>}
        </div>
      )}
    </div>
  );
}

/** In a match of so many rounds: which one this is. */
export function Nth({ scene, look }: { scene: Scene; look: Look }) {
  const { rounds } = scene.settings.rules;
  return rounds ? <small class="nth">{look.round > rounds ? t('加赛') : t('第 {n}/{all} 副', { n: look.round, all: rounds })}</small> : null;
}

export function Levels({ scene, look }: { scene: Scene; look: Look }) {
  const us = team(look.me);
  const score = (side: 0 | 1, name: string) => (
    <div class={`side ${look.banker === side ? 'banker' : ''}`}>
      <span>{name}</span>
      <b key={look.levels[side]}>{RANKS[look.levels[side]]}</b>
      {look.fails[side] > 0 && <small title={t('打 A 没过的次数')}>{t('A 失 {n}', { n: look.fails[side] })}</small>}
    </div>
  );
  return (
    <div class="levels" aria-label={t('打 {level}，我们 {us}，他们 {them}', { level: RANKS[look.level], us: RANKS[look.levels[us]], them: RANKS[look.levels[1 - us]] })}>
      <div class="now"><small>{t('打|级')}</small><b>{RANKS[look.level]}</b></div>
      <div class="sides">{score(us, t(t('我们')))}{score((1 - us) as 0 | 1, t(t('他们')))}</div>
      <Nth scene={scene} look={look} />
    </div>
  );
}

export function Counter({ look }: { look: Look }) {
  const { out } = look;
  if (!out) return null;
  const order = [14, 13, look.level, ...[12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0].filter((r) => r !== look.level)];
  return (
    <div class="counter" aria-label={t('外面还有的牌')}>
      {order.map((r) => (
        <span class={`${out[r] === 0 ? 'none' : ''} ${r === look.level ? 'lead' : ''}`}>
          <small>{r === 14 ? t('大|王') : r === 13 ? t('小|王') : RANKS[r]}</small><b>{out[r]}</b>
        </span>
      ))}
    </div>
  );
}

function Tribute({ scene, look }: { scene: Scene; look: Look }) {
  if (look.log.length || look.phase > Phase.Play || (!look.anti && !look.tribute.length)) return null;
  const name = (s: Seat) => (s === look.me ? t('你') : scene.seats[s].name);
  if (look.anti) return <div class="tribute anti"><b>{t('抗贡')}</b><span>{t('两张大王在手，这副不进贡')}</span></div>;
  const gifts = look.tribute.filter((g) => !g.back);
  return (
    <div class="tribute">
      {gifts.map((g) => {
        const back = look.tribute.find((x) => x.back && x.from === g.to);
        return (
          <div class="gift" key={g.from}>
            <span>{name(g.from)}</span>
            <Face card={g.card} level={look.level} />
            <Icon name="swap" />
            {back ? <Face card={back.card} level={look.level} /> : <span class="empty" />}
            <span>{name(g.to)}</span>
          </div>
        );
      })}
    </div>
  );
}

export function Blast() {
  const b = blast.value;
  useEffect(() => {
    if (!b) return;
    const timer = setTimeout(() => blast.peek() === b && (blast.value = null), 1300);
    return () => clearTimeout(timer);
  }, [b]);
  if (!b) return null;
  const size = b.move.kind === Kind.JokerBomb ? 'huge' : b.move.cards.length > 5 || b.move.kind === Kind.StraightFlush ? 'large' : '';
  return <div key={b.key} class={`blast at${b.at} ${size}`} aria-hidden="true"><i /><b>{nameOf(b.move)}</b></div>;
}

export function Past({ scene, look, onClose }: { scene: Scene; look: Look; onClose: () => void }) {
  const done = look.leads.length - (look.last ? 1 : 0);
  const at = useSignal(Math.max(0, done - 1));
  const n = Math.min(at.value, look.leads.length - 1);
  const trick = look.log.slice(look.leads[n], look.leads[n + 1]);
  return (
    <Sheet title={t('第 {n} 轮', { n: n + 1 + (look.goneTricks ?? 0) })} onClose={onClose} class="past">
      <ol>
        {trick.map(({ p, m }) => (
          <li>
            <span class={team(p) === team(look.me) ? 'ours' : ''}>{p === look.me ? t('你') : scene.seats[p].name}</span>
            {m.kind === Kind.Pass ? <em>{t('不出')}</em> : <Cards cards={spread(m, look.level)} level={look.level} />}
          </li>
        ))}
      </ol>
      <footer>
        <Button disabled={n === 0} onClick={() => at.value--}>{t('上一轮')}</Button>
        <Button disabled={n >= look.leads.length - 1} onClick={() => at.value++}>{t('下一轮')}</Button>
      </footer>
    </Sheet>
  );
}

/** What is said when a round is over. */
export function resultOf(scene: Scene, look: Look) {
  const r = look.result!;
  const us = team(look.me);
  // at the end of a short match whoever was first in the last round may still have lost
  const won = (r.over ? look.winner : r.team) === us;
  const ready = scene.ready.includes(look.me);
  const waiting = scene.seats.filter((s, i) => s.kind === 'person' && s.here && !s.auto && !scene.ready.includes(i as Seat)).map((s) => s.name);
  const double = team(r.order[0]) === team(r.order[1]);
  const back = r.reset ? ([0, 1] as const).find((s) => r.before[s] === 12 && r.after[s] < 12) : undefined;
  const last = scene.settings.rules.rounds;
  const title = r.over ? (r.passed ? (won ? t('过 A，我们赢了') : t('他们过了 A')) : won ? t('打满了，我们赢了') : t('打满了，他们赢了')) : won ? t('这一副我们赢') : t('这一副他们赢');
  const change = (side: 0 | 1) => (
    <div class={`change ${r.before[side] !== r.after[side] ? 'moved' : ''}`}>
      <span>{side === us ? t('我们') : t('他们')}</span>
      <b>{RANKS[r.before[side]]}</b>
      {r.before[side] !== r.after[side] && <><i>→</i><b class="to">{RANKS[r.after[side]]}</b></>}
    </div>
  );
  const up = r.after[r.team] - r.before[r.team];
  const gain = [
    r.over ? (r.passed ? '' : look.round > last ? t('加赛的头游定胜负，') : t('级数高的赢，')) + t('一共打了 {n} 副', { n: look.round }) : (double ? t('双下，') : '') + (up <= 0 ? t('级数不变') : t('升 {n} 级', { n: up })),
    back !== undefined && t(back === us ? '我们三次没过 A，退回 {rank}' : '他们三次没过 A，退回 {rank}', { rank: RANKS[r.after[back]] }),
    !r.over && last > 0 && look.round >= last && t('级数一样，加赛一副'),
  ].filter(Boolean).join(t('。'));
  return { us: us as 0 | 1, won, ready, waiting, title, gain, change, levels: !r.passed, over: r.over, order: r.order };
}

export function RoundOver({ scene, look, ask, hidden, onHide }: { scene: Scene; look: Look; ask: () => void; hidden: boolean; onHide: () => void }) {
  const { us, won, ready, waiting, title, gain, change, levels, order, over } = resultOf(scene, look);
  if (hidden) return <Button class="peek" onClick={onHide}>{t('看结果')}</Button>;
  return (
    <div class="shade result">
      <div class={`sheet ${won ? 'won' : 'lost'} ${over ? 'over' : ''}`} role="dialog" aria-label={title} tabIndex={-1}>
        <h2>{title}</h2>
        <p class="gain">{gain}</p>
        <ol class="order">
          {order.map((s, i) => (
            <li class={team(s) === us ? 'ours' : ''}>
              <small>{PLACES[i]}</small>
              <Avatar who={scene.seats[s]} />
              <span>{s === look.me ? t('你') : scene.seats[s].name}</span>
            </li>
          ))}
        </ol>
        {levels && <div class="changes">{change(us)}{change((1 - us) as 0 | 1)}</div>}
        <footer>
          <Button kind="quiet" onClick={onHide}>{t('看剩下的牌')}</Button>
          <LookBack />
          {ready ? <span class="waiting">{waiting.length ? t('等 {names}', { names: waiting.join(t('、')) }) : t('发牌了')}</span> : <Button kind="main" onClick={ask}>{over ? t('再来一场') : t('下一副')}</Button>}
        </footer>
      </div>
    </div>
  );
}

/** What one can do now, and doing it: the same for both pictures of the table. */
export function useTurn(scene: Scene) {
  const look = scene.look!;
  const { link } = session.value!;
  const before = useRef<Scene | null>(null);
  const hints = useRef<{ moves: Move[]; turn: number; at: number } | null>(null);
  const asking = useSignal<Move[] | null>(null);
  const warned = useSignal(false);
  const hidden = useSignal(false);
  const note = useSignal<string | null>(null);
  const sent = useSignal(-1);
  const waiting = useRef(false);

  // the hand has to be there before it is drawn
  useMemo(() => {
    if (before.current?.look?.round !== look.round || before.current?.look?.me !== look.me) forget();
    take(look.hand, look.level);
  }, [scene]);
  useEffect(() => {
    if (!scene.watch) react(before.current, scene);
    if (before.current?.look?.round !== look.round) hidden.value = false;
    if (before.current?.turn !== scene.turn) asking.value = null;
    before.current = scene;
  }, [scene]);

  const say = (text: string) => {
    note.value = text;
    setTimeout(() => note.peek() === text && (note.value = null), 1800);
  };
  const mine = look.current === look.me && look.phase <= Phase.Play;
  const self = scene.seats[look.me];
  const auto = self.kind === 'person' && self.auto;
  const giving = mine && look.phase === Phase.Return;
  const acting = mine && !scene.watch && !auto && sent.value !== scene.turn;
  const cards = chosenCards.value;
  const readings = useMemo(() => {
    if (!cards.length || !acting) return [];
    if (giving) return cards.length === 1 && look.give!.includes(cards[0]) ? [{ kind: Kind.Tribute, key: 0, cards }] : [];
    return engine.read(cards, look.level, look.last);
  }, [cards, scene, acting]);

  // other cards are chosen: what was asked about the old ones is off
  useEffect(() => chosenCards.subscribe(() => (asking.value = null)), []);

  const send = (move: Move) => {
    sent.value = scene.turn;
    asking.value = null;
    hints.current = null;
    link.ask({ do: 'play', move, turn: scene.turn });
    if (move.kind === Kind.Pass) clear();
  };
  const playChosen = () => {
    if (!acting) return;
    warned.value = prefs.peek().careful && !giving && breaks(cards, look.hand, look.level) && !readings.some(isBomb);
    if (readings.length === 1 && !warned.value) send(readings[0]);
    else if (readings.length) asking.value = readings;
    else if (cards.length) {
      play('pass');
      say(giving ? t('这张不能还') : engine.read(cards, look.level, null).length ? t('压不过上家') : t('这几张凑不成牌型'));
    }
  };
  const pass = () => acting && !giving && look.last && send(PASS);
  const showHint = () => {
    const h = hints.current!;
    const good = h.moves.filter((m) => m.kind !== Kind.Pass);
    const first = h.moves[0];
    if (!good.length) return say(look.can === false ? t('没有牌压得过') : t('建议不出'));
    if (h.at < 0 && first.kind === Kind.Pass) {
      h.at = 0;
      clear();
      return say(t('建议不出，再点一次看能出什么'));
    }
    const i = first.kind === Kind.Pass ? h.at++ : ++h.at;
    choose(good[i % Math.min(good.length, 8)].cards);
    play('pick');
  };
  const hint = () => {
    if (!acting) return;
    if (hints.current?.turn === scene.turn) return showHint();
    if (waiting.current) return;
    waiting.current = true;
    link.ask({ do: 'hint' });
  };
  useEffect(() => {
    waiting.current = false;
    link.onhint = (moves, turn) => {
      waiting.current = false;
      if (turn !== scene.turn) return;
      hints.current = { moves, turn, at: -1 };
      showHint();
    };
    link.onno = (why) => {
      if (why === 'slow') return say(t('说得太快了，歇一下'));
      sent.value = -1;
      waiting.current = false;
      if (why === 'move') say(t('这样不能出'));
    };
    link.onsay = (seat, what) => heard(link.scene.peek(), seat, what);
    link.onwrite = (seat, text) => heard(link.scene.peek(), seat, text);
  }, [scene]);

  // nothing to play: no need to say so oneself, if one wants it that way
  useEffect(() => {
    if (!acting || look.can !== false || giving || !prefs.value.skip) return;
    const timer = setTimeout(pass, 700);
    return () => clearTimeout(timer);
  }, [scene, acting]);

  const act = useRef({ playChosen, pass, hint });
  act.current = { playChosen, pass, hint };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || document.querySelector('.shade') || (e.target as Element).closest?.('button, input')) return;
      const k = e.key.toLowerCase();
      if (e.key === 'Enter') act.current.playChosen();
      else if (k === 'p' || e.key === 'Backspace') act.current.pass();
      else if (k === 'h') act.current.hint();
      else if (e.key === 'Escape') clear();
      else if (k === 's') resort();
      else if (k === 'g') group();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);

  const controls = { look, link, cards, readings, asking, warned, hidden, note, auto, giving, acting, send, playChosen, pass, hint };
  useSpatialTable(scene, controls);
  return controls;
}

export function Table({ scene }: { scene: Scene }) {
  const { look, link, cards, readings, asking, warned, hidden, note, auto, giving, acting, send, playChosen, pass, hint } = useTurn(scene);
  const { door, practice } = session.value!;
  const open = useSignal<'past' | 'talk' | 'room' | null>(null);
  const over = look.phase >= Phase.RoundOver;
  const seats = [0, 1, 2, 3].map((i) => ((look.me + i) % 4) as Seat);
  // the next round has nothing to look back at yet
  useEffect(() => void (open.peek() === 'past' && (open.value = null)), [look.round]);
  const width = stage.value.w - 24 - insets.value / 2;
  const tallest = Math.max(1, ...columns.value.map((c) => c.ids.length));
  const m = measure(width, stage.value.h, prefs.value.big, columns.value.length, tallest);
  const partner = seats[2];
  const own = chosen.value.size > 0 && columns.value.some((c) => c.own && c.ids.length === chosen.value.size && c.ids.every((id) => chosen.value.has(id)));
  return (
    <main class={`table ${over ? 'over' : ''} ${giving ? 'giving' : ''}`} style={{ '--hand': `${m.high}px` }} onPointerDown={(e) => (e.target as Element).closest('.hand, button, .shade, .talk, .acts') || clear()}>
      {practice?.kind !== 'problem' && <Levels scene={scene} look={look} />}
      {prefs.value.counter && look.out && !over && <Counter look={look} />}
      <nav class="tools">
        <MicButton />
        {(over || practice || scene.settings.recall !== 'none') && <IconButton name="past" label={t('看出过的牌')} disabled={!look.leads.length} onClick={() => (open.value = 'past')} />}
        {look.out && <IconButton name="count" label={t('记牌器')} on={prefs.value.counter} onClick={() => prefer({ counter: !prefs.value.counter })} />}
        {practice ? <PracticeTools scene={scene} practice={practice} /> : (
          <>
            <IconButton name="robot" label={t('托管')} on={auto} onClick={() => link.ask({ do: 'auto', on: !auto })} />
            <IconButton name="gear" label={t('菜单')} onClick={() => (sheet.value = 'settings')} />
          </>
        )}
      </nav>
      {seats.map((s) => <Player key={s} scene={scene} look={look} seat={s} />)}
      {seats.map((s) => <Spot key={s} look={look} seat={s} />)}
      <Tribute scene={scene} look={look} />
      <Blast />
      {look.relay && look.last === null && !over && <p class="relay" key={played(look)}>{look.current === look.me ? t('你接风') : t('{name}接风', { name: scene.seats[look.current].name })}</p>}

      <div class="bottom">
        {acting && <Clock scene={scene} mine />}
        {!scene.watch && <div class="acts">
          <div class="sorting">
            <Button kind="quiet" onClick={resort} aria-label={t('换一种理牌')}><Icon name="sort" />{prefs.value.arrange === 'rank' ? t('按牌型理') : t('按点数理')}</Button>
            {chosen.value.size > 1 && <Button kind="quiet" onClick={group}><Icon name="group" />{own ? t('拆开') : t('成组')}</Button>}
          </div>
          <div class="playing" aria-live="polite">
            {asking.value ? (
              <div class="readings">{warned.value && <b>{t('这样就拆了炸弹')}</b>}{asking.value.map((m) => <Button kind="main" onClick={() => send(m)}>{fullName(m, look.level)}</Button>)}<Button kind="quiet" onClick={() => (asking.value = null)}>{t('算了')}</Button></div>
            ) : note.value ? <p class="note">{note.value}</p>
            : auto && !over ? <Button kind="main" onClick={() => link.ask({ do: 'auto', on: false })}>{t('自己来')}</Button>
            : giving ? <><p class="note">{look.give!.length ? t('还一张给{name}', { name: scene.seats[look.tribute.filter((g) => !g.back).find((g) => g.to === look.me)!.from].name }) : ''}</p><Button kind="main" disabled={!readings.length} onClick={playChosen}>{t('还贡')}</Button></>
            : acting ? (
              <>
                {look.last && <Button onClick={pass}>{look.can === false ? t('要不起') : t('不出')}</Button>}
                {look.can !== false && <Button onClick={hint}>{t('提示')}</Button>}
                {look.can !== false && <Button kind="main" disabled={!cards.length} class={readings.length ? '' : 'weak'} onClick={playChosen}>{t('出牌')}</Button>}
              </>
            ) : !over && look.finished.includes(look.me) ? <p class="note">{t('你出完了，看他们打')}</p> : null}
          </div>
          <div class="talking">
            {!practice && <IconButton name="talk" label={t('说句话')} class="icon-button talk-button" onClick={() => (open.value = open.value === 'talk' ? null : 'talk')} />}
          </div>
        </div>}
        <Hand level={look.level} width={width} give={giving && !auto ? look.give : undefined} dealt={look.log.length === 0} />
        {look.finished.includes(look.me) && !over && team(partner) === team(look.me) && <span class="done">{PLACES[look.finished.indexOf(look.me)]}</span>}
      </div>

      {over && look.result && !practice && <RoundOver scene={scene} look={look} hidden={hidden.value} onHide={() => (hidden.value = !hidden.value)} ask={() => link.ask({ do: 'ready' })} />}
      {open.value === 'past' && look.leads.length > 0 && <Past scene={scene} look={look} onClose={() => (open.value = null)} />}
      {open.value === 'talk' && <Talk scene={scene} onClose={() => (open.value = null)} onSay={(what) => (link.ask({ do: 'say', what }), (open.value = null))} />}
      {open.value === 'room' && door && <RoomSheet onClose={() => (open.value = null)} />}
    </main>
  );
}
