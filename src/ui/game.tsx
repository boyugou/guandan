import { useSignal } from '@preact/signals';
import { useEffect, useMemo, useRef } from 'preact/hooks';
import { play } from '../audio';
import { Kind, PASS, Phase, type Card, type Look, type Move, type People, type Seat } from '../engine/engine';
import type { Scene } from '../table/protocol';
import { t } from '../lang';
import { hints as cheapest } from './arrange';
import { Face } from './card';
import { played } from '../table/settings';
import { blast, react } from './fx';
import { canGroup, chosen, chosenCards, clear, choose, columns, engine, face, group, grouped, Hand, layFlat, layHand, nextWay, people, sorting, take, undo } from './hand';
import { useSpatialTable } from './spatial';
import { Button, Icon, IconButton, Sheet } from './kit';
import { Burst, Levels, Pile, Player, RoundOver, Tribute, Yolk } from './plain';
import { RoomSheet } from './invite';
import { PracticeTools, Trying } from './later-on';
import { heard, refused, writing } from './said';
import { MicButton } from './voice';
import { knocked, lookBack, PastButton, Waiting, vacant, waits } from './call';
import { tookPart } from './record';
import { useUndo } from './undo';
import { prefer, prefs, session, settings } from './state';
import { putAway, Way } from './way';
import { plan } from './lay';
import { insets, stage, unit } from './stage';
import { SortButton, Sorter, tellWay } from './sorter';
import { TableMessages, Talk } from './talk';
import { breaks, fullName, isBomb, nameOf, placeOf, RANKS, seatsOf, team, isMe } from './words';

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

/** In a match of so many rounds: which one this is. */
export function Nth({ scene, look }: { scene: Scene; look: Look }) {
  const { rules: { rounds }, early } = scene.settings;
  return rounds ? <small class="nth">{look.round > rounds ? t('加赛') : early !== undefined && look.round === rounds ? t('最后一副') : t('第 {n}/{all} 副', { n: look.round, all: rounds })}</small> : null;
}

export function Counter({ look }: { look: Look }) {
  const { out } = look;
  if (!out) return null;
  const order = [14, 13, look.level, ...[12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0].filter((r) => r !== look.level)];
  return (
    <div class="counter" aria-label={t('还没有出现的牌')}>
      {order.map((r) => (
        <span class={`${out[r] === 0 ? 'none' : ''} ${r === look.level ? 'lead' : ''}`}>
          <small>{r === 14 ? t('大|王') : r === 13 ? t('小|王') : RANKS[r]}</small><b>{out[r]}</b>
        </span>
      ))}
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
  // The host can drop older tricks while the sheet is open. Keep the number of the trick being read.
  const first = look.goneTricks ?? 0;
  const at = useSignal(first + (lookBack.peek() ?? Math.max(0, done - 1)));
  useEffect(() => void (lookBack.value = null), []);
  const n = Math.max(0, Math.min(at.value - first, look.leads.length - 1));
  const trick = look.log.slice(look.leads[n], look.leads[n + 1]);
  return (
    <Sheet title={t('第 {n} 轮', { n: first + n + 1 })} onClose={onClose} class="past">
      <ol>
        {trick.map(({ p, m }) => (
          <li>
            <span class={team(p) === team(look.me) ? 'ours' : ''}>{isMe(scene, p) ? t('你') : scene.seats[p].name}</span>
            {m.kind === Kind.Pass ? <em>{t('不出')}</em> : <Cards cards={spread(m, look.level)} level={look.level} />}
          </li>
        ))}
      </ol>
      <footer>
        <Button disabled={n === 0} onClick={() => (at.value = first + n - 1)}>{t('上一轮')}</Button>
        <Button disabled={n >= look.leads.length - 1} onClick={() => (at.value = first + n + 1)}>{t('下一轮')}</Button>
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
  // whoever only looks on has nothing to be ready for
  const ready = !!scene.watch || scene.ready.includes(scene.me ?? look.me);
  // six wait for everybody, also for whoever is not there
  const all = scene.seats.length > 4;
  const waiting = scene.seats.filter((s, i) => s.kind !== 'robot' && !s.auto && (all || (s.kind === 'person' && s.here)) && !scene.ready.includes(i as Seat))
    .map((s) => (s.kind === 'empty' ? t('空座位') : s.kind === 'person' && !s.here ? `${s.name} (${t('掉线了')})` : s.name));
  /** Who is ready already and sits there because of this one. */
  const eager = ready ? [] : scene.seats.filter((s, i) => s.kind === 'person' && s.here && scene.ready.includes(i as Seat)).map((s) => s.name);
  const mine = tookPart(scene);
  // with six it is the whole order that counts, and has no name
  const double = r.order.length < 5 && team(r.order[0]) === team(r.order[1]);
  const back = r.reset ? ([0, 1] as const).find((s) => r.before[s] === 12 && r.after[s] < 12) : undefined;
  const last = scene.settings.rules.rounds;
  const title = r.over ? (r.passed ? (won ? t('过 A，我们赢了') : t('过 A，他们赢了')) : won ? t('打完了，我们赢了') : t('打完了，他们赢了')) : won ? t('这一副我们赢') : t('这一副他们赢');
  const change = (side: 0 | 1) => (
    <div class={`change ${side === us ? 'ours' : 'theirs'} ${r.before[side] !== r.after[side] ? 'moved' : ''}`} style={{ '--hops': Math.max(1, r.after[side] - r.before[side]) }}>
      <span>{side === us ? t('我们') : t('他们')}</span>
      <b>{RANKS[r.before[side]]}</b>
      {r.before[side] !== r.after[side] && <><i>→</i><b class="to">{RANKS[r.after[side]]}</b></>}
    </div>
  );
  const up = r.after[r.team] - r.before[r.team];
  const gain = [
    r.over ? (r.passed ? '' : look.round > last ? t('加赛由头游决定胜负，') : t('级数高的队获胜，')) + t('已打满 {n} 副', { n: look.round }) : (double ? t('双下，') : '') + (up <= 0 ? t('级数不变') : t('升 {n} 级', { n: up })),
    back !== undefined && t(back === us ? '我们三次没过 A，退回 {rank}' : '他们三次没过 A，退回 {rank}', { rank: RANKS[r.after[back]] }),
    !r.over && last > 0 && look.round >= last && t('级数一样，加赛一副'),
  ].filter(Boolean).join(t('。'));
  // somebody may have gone for tea without closing the page
  const { table } = session.value!;
  const goOn = ready && waiting.length && table ? () => table.goOn() : null;
  if (!mine) return { us: us as 0 | 1, won, mine, ready, waiting, eager, goOn, title: r.over ? t('这一场已结束') : t('这一副已结束'), gain: scene.watch ? '' : t('你将从下一副加入'), change, levels: !r.over, over: r.over, order: r.order };
  return { us: us as 0 | 1, won, mine, ready, waiting, eager, goOn, title, gain, change, levels: !r.passed, over: r.over, order: r.order };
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
    people.value = scene.seats.length as People;
    take(look.hand, look.level, `${scene.watch || session.peek()?.practice ? '~' : ''}${look.round}:${look.me}:${look.level}`, !look.log.some(({ p, m }) => p === look.me && m.kind !== Kind.Pass));
    face(look.last, !scene.watch && look.current === look.me && look.phase === Phase.Play);
  }, [scene]);
  useEffect(() => {
    if (!scene.watch) react(before.current, scene);
    if (before.current?.look?.round !== look.round) hidden.value = false;
    if (before.current?.turn !== scene.turn) asking.value = null;
    // what was said about a move is over with it
    if (before.current?.look?.current === look.me && look.current !== look.me) note.value = null;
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
    if (!good.length) return say(look.can === false ? t('没有能压过的牌') : t('建议不出'));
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
    if (!acting || !scene.settings.hint) return;
    if (hints.current?.turn === scene.turn) return showHint();
    // who would think of something better plays with four only
    if (people.peek() > 4) return (hints.current = { moves: cheapest(look.hand, look.level, look.last, engine), turn: scene.turn, at: -1 }), showHint();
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
      if (why === 'slow') return refused(), say(t('发送太频繁，稍后自动发送'));
      sent.value = -1;
      waiting.current = false;
      if (why === 'move') say(t('这样不能出'));
    };
    link.onsay = (seat, what) => heard(link.scene.peek(), seat, what);
    link.onnudge = knocked;
    link.onwrite = (seat, text) => heard(link.scene.peek(), seat, text);
  }, [scene]);

  const taking = useUndo(scene);
  // nothing to play: no need to say so oneself, if one wants it that way
  useEffect(() => {
    if (!acting || look.can !== false || giving || !prefs.value.skip || taking?.asks) return;
    const timer = setTimeout(pass, 700);
    return () => clearTimeout(timer);
  }, [scene, acting, taking?.asks]);

  const sort = () => {
    nextWay();
    say(tellWay());
  };
  const watch = useRef(false);
  watch.current = !!scene.watch;
  const act = useRef({ playChosen, pass, hint, sort });
  act.current = { playChosen, pass, hint, sort };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (watch.current || e.metaKey || e.ctrlKey || e.altKey || e.repeat || document.querySelector('.shade') || (e.target as Element).closest?.('button, input')) return;
      const k = e.key.toLowerCase();
      if (e.key === 'Enter') act.current.playChosen();
      else if (k === 'p') act.current.pass();
      else if (k === 'h') act.current.hint();
      else if (e.key === 'Escape') clear();
      else if (k === 's') act.current.sort();
      else if (k === 'z') undo();
      else if (k === 'g') group();
    };
    // the right button plays, as people with a mouse are used to
    const press = (e: PointerEvent) => e.button === 2 && e.pointerType === 'mouse' && !document.querySelector('.shade') && chosen.peek().size && act.current.playChosen();
    const menu = (e: Event) => (e.target as Element).closest('input') || e.preventDefault();
    addEventListener('keydown', key);
    addEventListener('pointerdown', press, true);
    addEventListener('contextmenu', menu);
    return () => {
      removeEventListener('keydown', key);
      removeEventListener('pointerdown', press, true);
      removeEventListener('contextmenu', menu);
    };
  }, []);

  const controls = { look, link, cards, readings, asking, warned, hidden, note, auto, giving, acting, taking, send, playChosen, pass, hint, sort };
  useSpatialTable(scene, controls);
  return controls;
}

export function Table({ scene }: { scene: Scene }) {
  const { look, link, cards, readings, asking, warned, hidden, note, auto, giving, acting, taking, send, playChosen, pass, hint, sort } = useTurn(scene);
  const { door, practice } = session.value!;
  const open = useSignal<'past' | 'talk' | 'lately' | 'room' | null>(null);
  const over = look.phase >= Phase.RoundOver;
  const showTalk = open.value === 'talk' || open.value === 'lately';
  const seats = seatsOf(scene.seats.length).map((i) => ((look.me + i) % scene.seats.length) as Seat);
  // the next round has nothing to look back at yet
  useEffect(() => void (open.peek() === 'past' && (open.value = null)), [look.round]);
  const width = stage.value.w - 24 - insets.value / 2;
  const { high } = scene.watch ? layFlat(columns.value, width, stage.value.h) : layHand(columns.value, width, stage.value.h, prefs.value);
  // as high as it has been in this round: nothing moves while the cards go
  const steady = useRef({ of: '', high: 0 });
  const of = `${look.round} ${look.me} ${width} ${stage.value.h} ${prefs.value.big} ${prefs.value.shape} ${prefs.value.arrange}`;
  steady.current = { of, high: Math.max(high, steady.current.of === of ? steady.current.high : 0) };
  const counting = prefs.value.counter && !!look.out && !over;
  const { lefty } = prefs.value;
  const u = unit(), edge = insets.value / 2 + 12 * u;
  // the look-back stands where the buttons are else, and is higher
  const top = steady.current.high + (scene.watch ? 42 * u : 0);
  const bare = plan(top, counting, null, seats.length);
  // no larger than it must be, so that what was played is seen beside it
  const talk = Math.min(u, Math.max(1, stage.value.w / 1090));
  const low = bare.acts < 290 * talk;
  // the arranging panel is that narrow where it stands beside the plays (`Sorter`)
  const sorter = bare.acts >= 222 + 62 * u && stage.value.w >= 900 ? edge + 286 : 0;
  const arranging = sorting.value && !over;
  const panel = showTalk && !low ? { width: edge + 330 * talk + 10 * u, right: !lefty } : arranging && sorter ? { width: sorter + 10 * u, right: lefty } : null;
  const at = panel ? plan(top, counting, panel, seats.length) : bare;
  // upright the cards of the tribute reach higher than a play
  const panels = at.panels - (at.tall && look.tribute.length && !look.log.length ? at.cw * 0.6 : 0);
  return (
    <main class={`table ${over ? 'over' : ''} ${giving ? 'giving' : ''} ${acting ? 'acting' : ''} ${scene.watch ? 'watched' : ''}`} style={{ '--hand': `${steady.current.high}px`, '--panels': `${stage.value.h - panels}px`, '--count': `${at.count}px`, '--talk': talk }}
      // a tap beside an open panel closes the panel, and the cards stay chosen
      onPointerDown={(e) => scene.watch || e.button > 0 || showTalk || writing.value || (e.target as Element).closest('.hand, button, .shade, .talk, .acts, .sorter, .way-panel') || putAway() || (sorting.peek() ? (sorting.value = false) : clear())}>
      <header class={`table-head ${stage.value.w - insets.value < 600 ? 'tight' : ''}`}>
        {practice?.kind !== 'problem' && <Levels scene={scene} look={look} />}
        {!over && <TableMessages scene={scene} onRead={practice || showTalk ? undefined : () => (open.value = 'lately')} />}
        <nav class="tools">
          <MicButton />
          <PastButton may={over || !!practice || scene.settings.recall !== 'none'} disabled={!look.leads.length} onClick={() => (open.value = 'past')} />
          {look.out && <IconButton name="count" label={t('记牌器')} on={prefs.value.counter} onClick={() => prefer({ counter: !prefs.value.counter })} />}
          {practice ? <PracticeTools scene={scene} practice={practice} /> : (
            <>
              {/* robots play with four only */}
              {scene.me !== null && seats.length === 4 && <IconButton name="robot" label={t('托管')} on={auto} onClick={() => link.ask({ do: 'auto', on: !auto })} />}
              <IconButton name="gear" label={t('菜单')} onClick={() => settings()} />
            </>
          )}
        </nav>
      </header>
      {!practice && <Way scene={scene} look={look} />}
      {counting && <Counter look={look} />}
      <Yolk look={look} plan={at} />
      {seats.map((s) => <Player key={s} scene={scene} look={look} seat={s} plan={at} open={practice?.kind === 'problem' && !over ? practice.table.game?.look(s).hand : undefined} />)}
      <Pile key={`${look.round} ${look.me}`} scene={scene} look={look} plan={at} />
      <Tribute scene={scene} look={look} plan={at} />
      <Burst plan={at} />
      {look.relay && look.last === null && !over && isMe(scene, look.current) && <p class="relay" key={played(look)} style={{ left: `${at.pile[0]}px`, top: `${at.pile[1]}px` }}>{t('你接风')}</p>}

      <div class="bottom">
        {acting && <Clock scene={scene} mine />}
        {!scene.watch && <div class="acts">
          <div class="sorting">
            <SortButton sort={sort} />
            {canGroup.value && <Button kind="quiet" onClick={group}><Icon name="group" />{grouped.value ? t('拆开') : t('成组')}</Button>}
          </div>
          <div class="playing" aria-live="polite">
            {taking?.asks ? taking.words : asking.value ? (
              <div class="readings">{warned.value && <b>{t('这样出会拆开炸弹')}</b>}{asking.value.map((m) => <Button kind="main" onClick={() => send(m)}>{fullName(m, look.level)}</Button>)}<Button kind="quiet" onClick={() => (asking.value = null)}>{t('取消')}</Button></div>
            ) : note.value ? <p class="note">{note.value}</p>
            : auto && !over ? <Button kind="main" onClick={() => link.ask({ do: 'auto', on: false })}>{t('取消托管')}</Button>
            : giving ? <><p class="note">{look.give!.length ? t('还一张给{name}', { name: scene.seats[look.tribute.filter((g) => !g.back).find((g) => g.to === look.me)!.from].name }) : ''}</p><Button kind="main" disabled={!readings.length} onClick={playChosen}>{t('还贡')}</Button></>
            : acting ? (
              <>
                {taking?.may && <Button kind="quiet" class="take-back" aria-label={t('收回这手牌')} onClick={taking.may}>{t('收回')}</Button>}
                {look.last && <Button onClick={pass}>{look.can === false ? t('要不起') : t('不出')}</Button>}
                {look.can !== false && scene.settings.hint && <Button onClick={hint}>{t('提示')}</Button>}
                {look.can !== false && <Button kind="main" disabled={!cards.length} class={readings.length ? '' : 'weak'} onClick={playChosen}>{t('出牌')}</Button>}
              </>
            ) : taking && !(taking.may && vacant.value) ? taking.words
            : !over && waits.value ? <Waiting />
            : !over && !scene.watch && look.finished.includes(look.me) ? <p class="note">{t('你已出完，请等这一副结束')}</p> : null}
          </div>
          <div class="talking">
            {practice ? <Trying practice={practice} over={over} /> : scene.me !== null && <IconButton name="talk" label={t('聊天')} class="icon-button talk-button" onClick={() => (open.value = showTalk ? null : 'talk')} />}
          </div>
        </div>}
        <Hand level={look.level} width={width} give={giving && !auto ? look.give : undefined} dealt={look.log.length === 0 && !scene.watch} looked={scene.watch} />
        {look.finished.includes(look.me) && !over && <span class="done">{placeOf(look.finished.indexOf(look.me), scene.seats.length)}</span>}
      </div>

      {sorting.value && !over && !scene.watch && <Sorter buttons={panels} free={[at.tall ? stage.value.w * 0.62 : Math.max(sorter, at.pile[0] - at.cw * 1.9), panels]} level={look.level} />}
      {over && look.result && !practice && <RoundOver scene={scene} look={look} hidden={hidden.value} onHide={() => (hidden.value = !hidden.value)} ask={() => link.ask({ do: 'ready' })} />}
      {open.value === 'past' && look.leads.length > 0 && <Past scene={scene} look={look} onClose={() => (open.value = null)} />}
      {showTalk && <Talk scene={scene} history={open.value === 'lately'} low={low} onClose={() => (open.value = null)} onSay={(what) => (link.ask({ do: 'say', what }), (open.value = null))} />}
      {open.value === 'room' && door && <RoomSheet onClose={() => (open.value = null)} />}
    </main>
  );
}
