import { useSignal } from '@preact/signals';
import { useEffect, useMemo, useRef } from 'preact/hooks';
import { play } from '../audio';
import { Kind, PASS, Phase, type Card, type Look, type Move, type Seat } from '../engine/engine';
import type { Scene } from '../table/protocol';
import { Face } from './card';
import { played } from '../table/settings';
import { blast, bubble, bubbles, react } from './fx';
import { chosen, chosenCards, clear, choose, columns, forget, group, Hand, measure, resort, take } from './hand';
import { Avatar, Button, Icon, IconButton, Sheet, tagOf } from './kit';
import { RoomSheet } from './room';
import { engine, prefer, prefs, session, sheet } from './state';
import { insets, stage } from './stage';
import { around, FACES, fullName, isBomb, nameOf, PHRASES, PLACES, RANKS, team } from './words';

/** Played cards the way one reads them: what counts first, wild cards last. */
function spread(m: Move, level: number): Card[] {
  const wild = level * 4 + 1;
  const low = [Kind.Straight, Kind.StraightFlush, Kind.Tube, Kind.Plate].includes(m.kind) && m.key === 0;
  const rank = (c: Card) => (c >= 52 ? c : low && c >> 2 === 12 ? -1 : c >> 2);
  const n = (c: Card) => m.cards.filter((x) => x >> 2 === c >> 2 && x !== wild).length;
  return [...m.cards].sort((a, b) => +(a === wild) - +(b === wild) || (m.kind === Kind.FullHouse ? n(b) - n(a) : 0) || rank(a) - rank(b) || a - b);
}

const Cards = ({ cards, level, class: more = '' }: { cards: Card[]; level: number; class?: string }) => (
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
    <div class={`player at${at} ${active ? 'active' : ''} ${team(seat) === team(look.me) ? 'ours' : 'theirs'}`}>
      <div class="portrait">
        <Avatar who={who} mood={look.winner !== null && look.phase === Phase.MatchOver ? (look.winner === team(seat) ? 'gold' : 'cracked') : undefined} />
        {place >= 0 && <span class={`place p${place}`}>{PLACES[place]}</span>}
        {at !== 0 && playing && place < 0 && (
          <span class={`left ${left !== null ? 'told' : ''}`} aria-label={left === null ? '还不用报牌' : `剩 ${left} 张`}>
            {left === null ? <><i /><i /><i /></> : <><b key={left}>{left}</b>张</>}
          </span>
        )}
      </div>
      <div class="about">
        <b class="name">{who.name}</b>
        {active && <Clock scene={scene} />}
        {tag && <small class={who.kind === 'person' && !who.here ? 'away' : ''}>{tag}</small>}
      </div>
      {said && <span key={said.key} class={`bubble ${said.face ? 'face' : ''}`}>{said.text}</span>}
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
      {m.kind === Kind.Pass ? <span key={i} class="pass">不出</span> : (
        <div key={i} class={`laid ${isBomb(m) ? 'bomb' : ''}`}>
          <Cards cards={spread(m, look.level)} level={look.level} />
          {m.cards.length > 3 && <span class="kind">{nameOf(m)}</span>}
        </div>
      )}
    </div>
  );
}

export function Levels({ look }: { look: Look }) {
  const us = team(look.me);
  const side = (t: 0 | 1, name: string) => (
    <div class={`side ${look.banker === t ? 'banker' : ''}`}>
      <span>{name}</span>
      <b key={look.levels[t]}>{RANKS[look.levels[t]]}</b>
      {look.fails[t] > 0 && <small title="打 A 没过的次数">A 失 {look.fails[t]}</small>}
    </div>
  );
  return (
    <div class="levels" aria-label={`打 ${RANKS[look.level]}，我们 ${RANKS[look.levels[us]]}，他们 ${RANKS[look.levels[1 - us]]}`}>
      <div class="now"><small>打</small><b>{RANKS[look.level]}</b></div>
      <div class="sides">{side(us, '我们')}{side((1 - us) as 0 | 1, '他们')}</div>
    </div>
  );
}

export function Counter({ look }: { look: Look }) {
  const { out } = look;
  if (!out) return null;
  const order = [14, 13, look.level, ...[12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0].filter((r) => r !== look.level)];
  return (
    <div class="counter" aria-label="外面还有的牌">
      {order.map((r) => (
        <span class={`${out[r] === 0 ? 'none' : ''} ${r === look.level ? 'lead' : ''}`}>
          <small>{r === 14 ? '大' : r === 13 ? '小' : RANKS[r]}</small><b>{out[r]}</b>
        </span>
      ))}
    </div>
  );
}

function Tribute({ scene, look }: { scene: Scene; look: Look }) {
  if (look.log.length || look.phase > Phase.Play || (!look.anti && !look.tribute.length)) return null;
  const name = (s: Seat) => (s === look.me ? '你' : scene.seats[s].name);
  if (look.anti) return <div class="tribute anti"><b>抗贡</b><span>两张大王在手，这副不进贡</span></div>;
  const gifts = look.tribute.filter((t) => !t.back);
  return (
    <div class="tribute">
      {gifts.map((t) => {
        const back = look.tribute.find((x) => x.back && x.from === t.to);
        return (
          <div class="gift" key={t.from}>
            <span>{name(t.from)}</span>
            <Face card={t.card} level={look.level} />
            <Icon name="swap" />
            {back ? <Face card={back.card} level={look.level} /> : <span class="empty" />}
            <span>{name(t.to)}</span>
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
    const t = setTimeout(() => blast.peek() === b && (blast.value = null), 1300);
    return () => clearTimeout(t);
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
    <Sheet title={`第 ${n + 1 + (look.goneTricks ?? 0)} 轮`} onClose={onClose} class="past">
      <ol>
        {trick.map(({ p, m }) => (
          <li>
            <span class={team(p) === team(look.me) ? 'ours' : ''}>{p === look.me ? '你' : scene.seats[p].name}</span>
            {m.kind === Kind.Pass ? <em>不出</em> : <Cards cards={spread(m, look.level)} level={look.level} />}
          </li>
        ))}
      </ol>
      <footer>
        <Button disabled={n === 0} onClick={() => at.value--}>上一轮</Button>
        <Button disabled={n >= look.leads.length - 1} onClick={() => at.value++}>下一轮</Button>
      </footer>
    </Sheet>
  );
}

/** What is said when a round is over. */
export function resultOf(scene: Scene, look: Look) {
  const r = look.result!;
  const us = team(look.me);
  const won = r.team === us;
  const ready = scene.ready.includes(look.me);
  const waiting = scene.seats.filter((s, i) => s.kind === 'person' && s.here && !s.auto && !scene.ready.includes(i as Seat)).map((s) => s.name);
  const double = team(r.order[0]) === team(r.order[1]);
  const back = r.reset ? ([0, 1] as const).find((t) => r.before[t] === 12 && r.after[t] < 12) : undefined;
  const title = r.over ? (won ? '过 A，我们赢了' : '他们过了 A') : won ? '这一副我们赢' : '这一副他们赢';
  const change = (t: 0 | 1) => (
    <div class={`change ${r.before[t] !== r.after[t] ? 'moved' : ''}`}>
      <span>{t === us ? '我们' : '他们'}</span>
      <b>{RANKS[r.before[t]]}</b>
      {r.before[t] !== r.after[t] && <><i>→</i><b class="to">{RANKS[r.after[t]]}</b></>}
    </div>
  );
  const gain = `${r.over ? `一共打了 ${look.round} 副` : `${double ? '双下，' : ''}${r.before[r.team] >= r.after[r.team] ? '级数不变' : `升 ${r.after[r.team] - r.before[r.team]} 级`}`}${back === undefined ? '' : `。${back === us ? '我们' : '他们'}三次没过 A，退回 ${RANKS[r.after[back]]}`}`;
  return { us: us as 0 | 1, won, ready, waiting, title, gain, change, over: r.over, order: r.order };
}

export function RoundOver({ scene, look, ask, hidden, onHide }: { scene: Scene; look: Look; ask: () => void; hidden: boolean; onHide: () => void }) {
  const { us, won, ready, waiting, title, gain, change, order, over } = resultOf(scene, look);
  if (hidden) return <Button class="peek" onClick={onHide}>看结果</Button>;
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
              <span>{s === look.me ? '你' : scene.seats[s].name}</span>
            </li>
          ))}
        </ol>
        {!over && <div class="changes">{change(us)}{change((1 - us) as 0 | 1)}</div>}
        <footer>
          <Button kind="quiet" onClick={onHide}>看剩下的牌</Button>
          {ready ? <span class="waiting">{waiting.length ? `等 ${waiting.join('、')}` : '发牌了'}</span> : <Button kind="main" onClick={ask}>{over ? '再来一场' : '下一副'}</Button>}
        </footer>
      </div>
    </div>
  );
}

export function Talk({ onSay, onClose }: { onSay: (n: number) => void; onClose: () => void }) {
  useEffect(() => {
    const away = (e: PointerEvent) => (e.target as Element).closest('.talk, .talk-button') || onClose();
    addEventListener('pointerdown', away);
    return () => removeEventListener('pointerdown', away);
  }, []);
  return (
    <div class="talk" role="menu">
      <div class="faces">{FACES.map((f, i) => <button type="button" onClick={() => onSay(i)}>{f}</button>)}</div>
      <div class="phrases">{PHRASES.map((p, i) => <button type="button" onClick={() => onSay(FACES.length + i)}>{p}</button>)}</div>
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
    react(before.current, scene);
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
  const acting = mine && !auto && sent.value !== scene.turn;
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
    if (readings.length === 1) send(readings[0]);
    else if (readings.length > 1) asking.value = readings;
    else if (cards.length) {
      play('pass');
      say(giving ? '这张不能还' : engine.read(cards, look.level, null).length ? '压不过上家' : '这几张凑不成牌型');
    }
  };
  const pass = () => acting && !giving && look.last && send(PASS);
  const showHint = () => {
    const h = hints.current!;
    const good = h.moves.filter((m) => m.kind !== Kind.Pass);
    const first = h.moves[0];
    if (!good.length) return say('没有牌压得过');
    if (h.at < 0 && first.kind === Kind.Pass) {
      h.at = 0;
      clear();
      return say('建议不出，再点一次看能出什么');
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
      sent.value = -1;
      waiting.current = false;
      if (why === 'move') say('这样不能出');
    };
    link.onsay = (seat, what) => {
      const s = link.scene.peek();
      bubble(seat, what, s?.seats[seat].face, [0, 0.6, 0, -0.6][around(seat, s?.look?.me ?? s?.me ?? 0)]);
    };
  }, [scene]);

  // nothing to play: no need to say so oneself, if one wants it that way
  useEffect(() => {
    if (!acting || look.can !== false || giving || !prefs.value.skip) return;
    const t = setTimeout(pass, 700);
    return () => clearTimeout(t);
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

  return { look, link, cards, readings, asking, hidden, note, auto, giving, acting, send, playChosen, pass, hint };
}

export function Table({ scene }: { scene: Scene }) {
  const { look, link, cards, readings, asking, hidden, note, auto, giving, acting, send, playChosen, pass, hint } = useTurn(scene);
  const { door } = session.value!;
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
      <Levels look={look} />
      {prefs.value.counter && look.out && !over && <Counter look={look} />}
      <nav class="tools">
        {(over || scene.settings.recall !== 'none') && <IconButton name="past" label="看出过的牌" disabled={!look.leads.length} onClick={() => (open.value = 'past')} />}
        {look.out && <IconButton name="count" label="记牌器" on={prefs.value.counter} onClick={() => prefer({ counter: !prefs.value.counter })} />}
        <IconButton name="robot" label="托管" on={auto} onClick={() => link.ask({ do: 'auto', on: !auto })} />
        <IconButton name="gear" label="菜单" onClick={() => (sheet.value = 'settings')} />
      </nav>
      {seats.map((s) => <Player key={s} scene={scene} look={look} seat={s} />)}
      {seats.map((s) => <Spot key={s} look={look} seat={s} />)}
      <Tribute scene={scene} look={look} />
      <Blast />
      {look.relay && look.last === null && !over && <p class="relay" key={played(look)}>{look.current === look.me ? '你接风' : `${scene.seats[look.current].name} 接风`}</p>}

      <div class="bottom">
        {acting && <Clock scene={scene} mine />}
        <div class="acts">
          <div class="sorting">
            <Button kind="quiet" onClick={resort} aria-label="换一种理牌"><Icon name="sort" />{prefs.value.arrange === 'rank' ? '按牌型理' : '按点数理'}</Button>
            {chosen.value.size > 1 && <Button kind="quiet" onClick={group}><Icon name="group" />{own ? '拆开' : '成组'}</Button>}
          </div>
          <div class="playing" aria-live="polite">
            {asking.value ? (
              <div class="readings">{asking.value.map((m) => <Button kind="main" onClick={() => send(m)}>{fullName(m, look.level)}</Button>)}<Button kind="quiet" onClick={() => (asking.value = null)}>算了</Button></div>
            ) : note.value ? <p class="note">{note.value}</p>
            : auto && !over ? <Button kind="main" onClick={() => link.ask({ do: 'auto', on: false })}>自己来</Button>
            : giving ? <><p class="note">{look.give!.length ? `还一张给 ${scene.seats[look.tribute.filter((t) => !t.back).find((t) => t.to === look.me)!.from].name}` : ''}</p><Button kind="main" disabled={!readings.length} onClick={playChosen}>还贡</Button></>
            : acting ? (
              <>
                {look.last && <Button onClick={pass}>{look.can === false ? '要不起' : '不出'}</Button>}
                {look.can !== false && <Button onClick={hint}>提示</Button>}
                {look.can !== false && <Button kind="main" disabled={!cards.length} class={readings.length ? '' : 'weak'} onClick={playChosen}>出牌</Button>}
              </>
            ) : !over && look.finished.includes(look.me) ? <p class="note">你出完了，看他们打</p> : null}
          </div>
          <div class="talking">
            <IconButton name="talk" label="说句话" class="icon-button talk-button" onClick={() => (open.value = open.value === 'talk' ? null : 'talk')} />
          </div>
        </div>
        <Hand level={look.level} width={width} give={giving && !auto ? look.give : undefined} dealt={look.log.length === 0} />
        {look.finished.includes(look.me) && !over && team(partner) === team(look.me) && <span class="done">{PLACES[look.finished.indexOf(look.me)]}</span>}
      </div>

      {over && look.result && <RoundOver scene={scene} look={look} hidden={hidden.value} onHide={() => (hidden.value = !hidden.value)} ask={() => link.ask({ do: 'ready' })} />}
      {open.value === 'past' && look.leads.length > 0 && <Past scene={scene} look={look} onClose={() => (open.value = null)} />}
      {open.value === 'talk' && <Talk onClose={() => (open.value = null)} onSay={(what) => (link.ask({ do: 'say', what }), (open.value = null))} />}
      {open.value === 'room' && door && <RoomSheet onClose={() => (open.value = null)} />}
    </main>
  );
}
