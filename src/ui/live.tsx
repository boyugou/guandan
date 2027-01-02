// The table as a real place: the page only writes beside the things that the stage shows.

import { effect, signal, useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { play } from '../audio';
import { Kind, Phase, type Seat } from '../engine/engine';
import type { DiscId } from '../scene/discs';
import { asPlayed } from './comings';
import type { Places, Stage } from '../scene/stage';
import { Climax, Gone, Opening } from './climax';
import { insets, stage as size, unit } from './stage';
import { t } from '../lang';
import type { Scene } from '../table/protocol';
import { played } from '../table/settings';
import { told as coming } from './comings';
import { bubbleAt, type Bubble } from './said';
import { Ear, MicButton, talking } from './voice';
import { Clock, Counter, Nth, Past, resultOf, useTurn } from './game';
import { cardOf } from './arrange';
import { arranging, Band, byRank, canGroup, chosen, clear, columns, drop, group, grouped, lift, means, sorting, Stands, sweepOver, touch, zonesOf } from './hand';
import { Button, IconButton, tagOf } from './kit';
import { LookBack, MoveSeats, PracticeTools, ShareResult } from './later-on';
import { PastButton, Waiting, vacant, waits } from './call';
import { tookPart } from './record';
import { prefer, prefs, session, settings } from './state';
import { nameOfCard } from './card';
import { putAway, Way, WayButton } from './way';
import { useMoments } from './moments';
import { openSorter, Sorter } from './sorter';
import { TableMessages, Talk } from './talk';
import { around, fullName, isBomb, placeOf, RANKS, seatsOf, team, isMe } from './words';

/** The stage, once it is there. null while it comes, false where it cannot be. */
export const live = signal<Stage | null | false>(null);
/** Somebody on a slow line would rather begin at the plain table than wait. The real one comes with the next hand. */
export const early = signal(false);
/** How often somebody asked for the scenic table again after it had failed. */
export const again = signal(0);
// the egg of whoever speaks moves
effect(() => {
  if (live.value) live.value.speaking = talking.value;
});
export const places = signal<Places | null>(null);

/** The big wooden disc where it is for going on: the picture of it is on the stage, this is what is pressed. */
export function DiscButton({ word = '开', label, onClick, class: c = '', note, beside = label }: { /** what is written beside it, where the disc itself says the rest */ beside?: string; word?: string; label: string; onClick: () => void; class?: string; /** a smaller line under the label */ note?: string }) {
  const stage = live.value as Stage;
  const disc = stage.discs.play;
  // Between the last play and the result, the disc moves. A stationary pointer must
  // still release on the same button, while dragging away must cancel the click.
  const pressed = useSignal<Places['discs']['play'] | null>(null);
  const at = pressed.value ?? places.value?.discs.play;
  const release = () => {
    disc.held = false;
    pressed.value = null;
  };
  useEffect(() => {
    disc.say(word);
    disc.shown = true;
    return () => {
      disc.shown = disc.ready = disc.held = disc.over = false;
      disc.say('出');
    };
  }, [disc, word]);
  useEffect(() => void (disc.ready = true), [disc, word]);
  const go = useRef(onClick);
  go.current = onClick;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.repeat || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.shade') || (e.target as Element).closest?.('button, input')) return;
      play('tap');
      go.current();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  if (!at) return null;
  const [x, y, r] = at;
  return (
    <button type="button" aria-label={label} class={`over-disc ${c}`} style={{ left: `${x}px`, top: `${y}px`, width: `${r * 2}px`, height: `${r * 2}px` }}
      onPointerEnter={() => (disc.over = true)}
      onPointerLeave={() => { disc.over = false; release(); }}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        pressed.value = at;
        disc.held = true;
      }}
      onPointerUp={release} onPointerCancel={release}
      onClick={() => (play('tap'), onClick())}>{beside && <span data-note={note || undefined}>{beside}</span>}</button>
  );
}

function Finale({ scene, ask }: { scene: Scene; ask: () => void }) {
  const look = scene.look!;
  const r = resultOf(scene, look);
  const { lines, bomb } = useMoments(scene, live.value as Stage, places.value);
  const { w } = size.value;
  const ends = <div class="ends"><LookBack /><MoveSeats scene={scene} /><ShareResult scene={scene} /></div>;
  return (
    <>
      <section class={`result finale ${r.won ? 'won' : 'lost'} ${r.over ? 'match' : ''} ${w / unit() < 830 ? 'tight' : ''}`} aria-live="polite">
        <div><h2>{r.title}</h2><div class="under"><p class="gain">{r.over ? <span>{r.gain}</span> : r.gain}{lines}</p>{!r.over && ends}</div></div>
        {r.levels && <div class="changes">{r.change(r.us)}{r.change((1 - r.us) as 0 | 1)}</div>}
      </section>
      {/* in the corner where the levels were: below, the biggest bomb needs the room */}
      {r.over && <div class="finale-ends">{ends}</div>}
      {bomb}
      {r.ready ? <div class="finale-wait"><p>{r.waiting.length ? t('等 {names}', { names: r.waiting.join(t('、')) }) : t('正在发牌')}</p>{r.goOn && <Button onClick={r.goOn}>{t('不等待，直接开始')}</Button>}</div>
        : <div class="result">{r.eager.length > 0 && <p class="sr" role="status">{t('{names}在等你准备', { names: r.eager.join(t('、')) })}</p>}<DiscButton word={r.over ? '再' : '续'} label={r.over ? t('再来一场') : t('下一副')} note={r.eager.length > 1 ? t('{n} 人在等你准备', { n: r.eager.length }) : r.eager.length ? t('{names}在等你准备', { names: r.eager[0] }) : ''} onClick={ask} /></div>}
    </>
  );
}

export function LiveTable({ scene }: { scene: Scene }) {
  const turn = useTurn(scene);
  const { look, link, acting, giving, auto } = turn;
  const stage = live.value as Stage;
  // the stage learns only with the first scene that there are six of them
  const at = places.value?.eggs.length === scene.seats.length ? places.value : null;
  const { w, h } = size.value;
  const tight = w / Math.max(0.82, Math.min(1.8, w / 844, h / 390)) < 810;
  const open = useSignal<'past' | 'talk' | 'lately' | null>(null);
  const over = look.phase >= Phase.RoundOver;
  const showTalk = open.value === 'talk' || open.value === 'lately';
  const { seats } = asPlayed(scene);
  const n = seats.length;
  // what is tried or looked back at is one's own in any case
  const took = over && (!!session.value!.practice || tookPart(scene));
  const { practice } = session.value!;

  stage.lookedAt = !!scene.watch;
  stage.open = practice?.kind === 'problem';
  stage.counts = !practice || practice.kind === 'review';
  useEffect(() => () => void (stage.lookedAt = stage.open = !(stage.counts = true)), [stage]);
  useEffect(() => void (open.peek() === 'past' && (open.value = null)), [look.round]);
  useEffect(() => {
    stage.setHand(over ? [] : columns.value, chosen.value, look.level, giving && !auto ? look.give : undefined);
    stage.show(asPlayed(scene));
  }, [scene]);
  useEffect(() => {
    stage.setHand(over ? [] : columns.value, chosen.value, look.level, giving && !auto ? look.give : undefined);
  }, [columns.value, chosen.value, giving, auto]);

  // in a fan nobody sees where one play ends
  const { gap, arrange } = prefs.value, shape = prefs.value.shape === 'auto' && arrange === 'type' ? 'columns' : prefs.value.shape;
  useEffect(() => stage.setShape(shape, gap), [stage, shape, gap]);

  const { discs } = stage;
  const { taking } = turn;
  // who is asked to agree to something answers that first
  const plays = acting && !taking?.asks;
  const can = { play: plays && (look.can !== false || giving), pass: plays && !giving && !!look.last, hint: plays && !giving && look.can !== false && scene.settings.hint };
  useEffect(() => {
    if (!over && !scene.watch) Object.assign(discs.play, { shown: can.play, ready: turn.readings.length > 0 });
    discs.pass.shown = can.pass;
    discs.hint.shown = can.hint;
    discs.sort.shown = !over && !scene.watch && look.hand.length > 2;
    discs.group.shown = !over && !scene.watch && canGroup.value;
    // beside the one for the next way, in the place of the one for groups
    discs.ways.shown = discs.sort.shown && !canGroup.value && arranging.value;
    const word = grouped.value ? '拆' : '组';
    if (discs.group.word !== word) discs.group.say(word);
  });
  const act = (id: DiscId) => {
    play('tap');
    if (id === 'play') turn.playChosen();
    else if (id === 'pass') turn.pass();
    else if (id === 'hint') turn.hint();
    else if (id === 'sort') turn.sort();
    else if (id === 'group') group();
    else if (id === 'ways') openSorter();
  };
  const dealing = useSignal(false);
  const opening = useSignal(false);
  useEffect(() => {
    if (look.log.length || look.hand.length < 20 || over) return void (dealing.value = opening.value = false);
    dealing.value = opening.value = true;
    const timers = [setTimeout(() => (dealing.value = false), 1700), setTimeout(() => (opening.value = false), 3200)];
    return () => timers.forEach(clearTimeout);
  }, [look.round, look.me]);
  const now = useRef({ act, giving, playChosen: turn.playChosen });
  now.current = { act, giving, playChosen: turn.playChosen };
  const { swipe } = prefs.value;
  useEffect(() => {
    const sounds: Partial<typeof stage.touches> = {
      hopped: (last) => play(last ? 'levelup' : 'hop'),
      cue: (what, pan) => play(what, { pan }),
      landed: (strength, pan) => {
        if (strength < 0.5) return play(strength > 0.11 ? 'play-many' : 'play', { pan });
        play('slam', { pan });
        if (strength < 0.9) return;
        play('bomb', { pan });
        play('seeds', { delay: 0.12 });
        play('cups', { delay: 0.05 });
      },
    };
    // who looks on hears the table too, and touches nothing
    stage.touches = scene.watch ? (practice ? {} : sounds) : {
      tap: (id) => touch(id, now.current.giving),
      sweep: (ids, on) => now.current.giving || sweepOver(ids, on),
      picked: (id) => chosen.peek().has(id),
      ...(swipe && { toss: () => now.current.playChosen() }),
      disc: (id) => now.current.act(id),
      means,
      hold: (id) => id === 'sort' && (openSorter(), true),
      lift: (id) => {
        const ids = lift(id);
        if (ids.length) play('pick');
        return ids;
      },
      drop,
      miss: () => putAway() || (sorting.peek() ? void (sorting.value = false) : clear()),
      egg: () => play('hop'),
      ...sounds,
    };
    return () => {
      stage.touches = {};
      for (const d of Object.values(stage.discs)) d.shown = false;
    };
  }, [stage, swipe]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.shade') || /INPUT/.test((e.target as Element).tagName)) return;
      const ids = columns.peek().flatMap((c) => c.ids);
      const one = now.current.giving;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const i = stage.over === null ? -1 : ids.indexOf(stage.over);
        stage.over = ids[i < 0 ? (e.key === 'ArrowLeft' ? ids.length - 1 : 0) : (i + (e.key === 'ArrowLeft' ? ids.length - 1 : 1)) % ids.length] ?? null;
      } else if (e.key === ' ' && stage.over !== null && !(e.target as Element).closest?.('button')) touch(stage.over, one);
      else if (e.key === 'Escape') clear();
      else if (!byRank(e.key, one)) return;
      e.preventDefault();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [stage]);

  // what the chosen cards are together, before they are played
  const reads = acting && !giving && !turn.asking.value && !turn.note.value && turn.cards.length > 1 && turn.readings.length === 1 ? turn.readings[0] : null;
  // what is said about a move stands beside the discs, so that the cards on the table are seen
  const beside = acting && !giving && !taking?.asks && !turn.asking.value && (reads || (look.last && (turn.note.value || (look.can === false && !chosen.value.size)))) ? (can.hint ? 'hint' : 'pass') : null;
  // A high hand puts the buttons next to the printed corners of a neighbour's play.
  const above = at && beside && !auto && (at.discs[beside][1] < at.spots[1][1] + 28 * unit() || at.discs[beside][1] + 18 * unit() > at.raisedTop);
  const speaksAt = (at: Places) => {
    if (above) return {};
    if (auto && !over) return { left: `${at.discs.play[0]}px`, top: `${at.discs.play[1]}px` };
    if (look.finished.includes(look.me)) return { top: 'calc(100% - 16px * var(--u) - var(--bottom))' };
    // the note of who is waited for stands beside what one has played last, on the side of the discs that are not needed now
    const side = at.mine && !acting && !giving && (waits.value || taking) && at.mine[3] > at.top - 54 ? (prefs.value.lefty ? at.mine[0] - 14 - insets.value / 2 : w - at.mine[2] - 14 - insets.value / 2) : 0;
    if (side > 150) return { top: `${at.top - 6}px`, translate: '0 -100%', maxWidth: `${side}px`, ...(prefs.value.lefty ? { left: 'auto', right: `${w - at.mine![0] + 8}px` } : { left: `${at.mine![2] + 8}px` }) };
    // in one's own turn the discs are on that side: then what one may take back is offered on the other one
    if (acting && !beside && taking?.may && !reads && at.mine && at.mine[3] > at.top - 54) return { top: `${at.top - 6}px`, translate: '0 -100%', ...(prefs.value.lefty ? { left: `${at.mine[2] + 8}px` } : { left: 'auto', right: `${w - at.mine[0] + 8}px` }) };
    if (!beside) return { top: `${at.top - 12}px` };
    const [x, y, r] = at.discs[beside];
    return { left: `${prefs.value.lefty ? x + r : x - r}px`, top: `${y}px` };
  };
  const gift = ({ from, card, back }: (typeof look.tribute)[number]) => {
    const put = { name: scene.seats[from].name, card: nameOfCard(card) };
    if (isMe(scene, from)) return back ? t('你还 {card}', put) : t('你进贡 {card}', put);
    return back ? t('{name}还 {card}', put) : t('{name}进贡 {card}', put);
  };
  // three gifts and what is given back for them are too much to read: then one's own, if there are any
  const own = look.tribute.filter((g) => g.from === look.me || g.to === look.me);
  const told = n > 4 && own.length ? own : look.tribute;
  // A stack between the discs can reach above both of them when selected.
  const handAt = at ? at.raisedTop - 4 : 0;
  const discsAt = at ? Math.min(...[at.discs.play, at.discs.sort].map(([, y, r]) => y - r * 1.1)) : 0;
  const clearTo = Math.min(handAt, discsAt);
  const begin = look.leads.at(-1) ?? 0;
  const passed = (seat: Seat) => look.phase === Phase.Play && look.current !== seat && [...look.log.slice(begin)].reverse().find((x) => x.p === seat)?.m.kind === Kind.Pass;
  const us = team(look.me);
  const score = (s: 0 | 1, name: string) => (
    <span class={`score ${s === us ? 'ours' : 'theirs'} ${look.banker === s ? 'banker' : ''}`}>
      <small>{name}</small><b key={look.levels[s]}>{RANKS[look.levels[s]]}</b>{look.fails[s] > 0 && <i>{'×'.repeat(look.fails[s])}</i>}
    </span>
  );
  const scores = t('打 {level}，我们 {us}，他们 {them}', { level: RANKS[look.level], us: RANKS[look.levels[us]], them: RANKS[look.levels[1 - us]] });
  const both = <><span class="both">{score(us, t('我们'))}{score((1 - us) as 0 | 1, t('他们'))}</span><Nth scene={scene} look={look} /></>;
  // A face stands beside whoever makes it, but one's own, which would lie on one's own play. Sentences find no room there
  // that would not hide faces or cards: they stand between the score and the buttons, and after a round on the empty table.
  const onStrip = (seat: number, said: Bubble) => !said.face || (seat === look.me && !over);
  const strip = !practice && !showTalk && seats.some((_, seat) => { const said = bubbleAt(scene, seat); return said && onStrip(seat, said); });
  const u = unit();
  // on a small screen the face of the partner is as high as that: it ends before it
  const room = strip && tight && n === 4 && !over && at && !coming.value ? at.eggs[2].left[0] - 4 : null;
  return (
    <main style={{ '--talk': Math.min(unit(), Math.max(1, w / 1090)) }} class={`live ${over ? 'over' : ''} ${giving && !auto ? 'giving' : ''}`}>
      <header class="table-head">
        <div class="told" style={room ? { flex: 'none', width: `calc(${room}px - ${12 * u}px - var(--left))` } : undefined}>
          {practice ? practice.kind !== 'problem' && <div class="scores" aria-label={scores}>{both}</div> : <WayButton class="scores" off={over} label={scores}>{both}</WayButton>}
          <TableMessages scene={scene} onRead={practice || showTalk ? undefined : () => (open.value = 'lately')} here={onStrip} below={!over ? undefined : at && look.phase !== Phase.MatchOver ? [at.eggs[n - 1].side[0], at.eggs[1].left[0], at.eggs[1].foot[1]] : null} />
        </div>
        <nav class="tools">
          <MicButton />
          <PastButton may={over || !!practice || scene.settings.recall !== 'none'} disabled={!look.leads.length} onClick={() => (open.value = 'past')} />
          {look.out && <IconButton name="count" label={t('记牌器')} on={prefs.value.counter} onClick={() => prefer({ counter: !prefs.value.counter })} />}
          {practice ? <PracticeTools scene={scene} practice={practice} /> : (
            <>
              {scene.me !== null && <IconButton name="talk" label={t('聊天')} class="icon-button talk-button" onClick={() => (open.value = showTalk ? null : 'talk')} />}
              {scene.me !== null && <IconButton name="robot" label={t('托管')} on={auto} onClick={() => link.ask({ do: 'auto', on: !auto })} />}
              <IconButton name="gear" label={t('菜单')} onClick={() => settings()} />
            </>
          )}
        </nav>
      </header>
      {!practice && <Way scene={scene} look={look} />}
      {prefs.value.counter && look.out && !over && <Counter look={look} />}
      {at && seatsOf(n).map((seat) => {
        const i = around(seat, look.me, n);
        const who = seats[seat];
        const place = over && look.result ? (took ? look.result.order.indexOf(seat) : -1) : look.finished.indexOf(seat);
        const left = look.left[seat];
        const heard = bubbleAt(scene, seat);
        const said = heard && onStrip(seat, heard) ? null : heard;
        const active = look.current === seat && !over;
        const tag = who.kind === 'person' && i ? tagOf(who) : null;
        // with six at the table three sit at the far side: their names stand before their cards
        const back = n > 4 && i > 1 && i < n - 1;
        const far = back && !over;
        // the partner has no room over the head, but where the winners stand in front
        const mid = n === 4 && i === 2;
        const beside = mid && !(over && look.phase === Phase.MatchOver);
        // on a small screen the buttons reach as far as the name of whoever sits opposite: it goes to the other side
        // — but at the end of a round one's own egg stands there
        const before = beside && tight && !over && !prefs.value.lefty;
        const egg = at.eggs[i];
        const [fx, fy] = far ? egg.plate : !beside ? egg.head : before ? [2 * egg.head[0] - egg.side[0], egg.side[1]] : egg.side;
        // What is said in short leaves faces, plays and the cards of others free: it stands at the height of the hat, close to
        // whoever says it. The two at the ends have room outside. The partner has the name on one side: it goes to the other,
        // and above the name where one's own egg stands there.
        const ends = i === 1 || i === n - 1;
        const leftward = ends ? i > 1 : beside && !over && !before;
        const [sx, sy] = leftward ? egg.left : egg.side;
        // the name of somebody at the side stands over the hat, but not higher than this
        const lowest = over && (!i || (back && i > 2)) ? 30 : i === 1 && prefs.value.counter && look.out && !over ? 122 : 80;
        const least = (far ? (strip ? 66 : 34) : over ? 34 : lowest + (said ? 24 : 16)) * u;
        // at the end of a match they stand close together, and names above them: on the hat
        const spoken = over && look.phase === Phase.MatchOver ? { left: `${egg.head[0]}px`, top: `max(${egg.head[1] * 0.7 + egg.side[1] * 0.3}px, ${(lowest + 18) * u}px + var(--top))`, translate: '-50% -50%', fontSize: `${32 * u}px` } : {
          left: `${sx}px`,
          top: !beside ? `max(${egg.head[1] * 0.45 + sy * 0.55}px, ${least}px + var(--top))` : over ? `${sy - 38 * u}px` : `max(${sy}px, ${strip && leftward ? 66 * u : 0}px + var(--top))`,
          translate: `${leftward ? `max(-100% - ${6 * u}px, ${4 - sx}px + var(--left))` : `min(${6 * u}px, ${w - 4 - sx}px - var(--right) - 100%)`} -50%`,
        };
        const side = leftward ? 'leftward' : '';
        return (
          <div key={seat} class={`who at${i} ${active ? 'active' : ''} ${team(seat) === us ? 'ours' : 'theirs'} ${n > 4 ? 'six' : ''}`}>
            {(i > 0 || over) && (
              <span class={`tag ${beside ? 'beside' : ''} ${far ? 'plate' : ''} ${before ? 'before' : ''}`} style={{ ...(!beside && !far && { translate: `clamp(${4 - fx}px + var(--left), -50%, ${w - 4 - fx}px - var(--right) - 100%) -100%` }), left: `${fx}px`, top: beside && room ? `max(${fy}px, ${61 * u}px + var(--top))` : beside || far ? `${fy}px` : `max(${fy}px, calc(${lowest}px * var(--u) + var(--top)))` }}>
                <b>{isMe(scene, seat) ? t('你') : who.kind === 'empty' ? t('空座位') : who.name}</b>
                {place >= 0 ? <em class={`p${place}`}>{placeOf(place, n)}</em> : left !== null && !over ? <em class="few" key={left}>{left}<small>{t('张|报牌')}</small></em> : null}
                {tag && <small>{tag}</small>}{i > 0 && <Ear seat={seat} name={who.name} />}
                {active && <Clock scene={scene} />}
              </span>
            )}
            {said ? <span key={said.key} class={`says face ${side}`} style={spoken}>{said.text}</span>
              : passed(seat) && i > 0 ? <span key={played(look)} class={`says short ${side}`} style={spoken}>{t('不出')}</span> : null}
          </div>
        );
      })}
      {look.relay && look.last === null && !over && <p class="calls" key={played(look)}>{isMe(scene, look.current) ? t('你接风') : t('{name}接风', { name: scene.seats[look.current].name })}</p>}
      {look.anti && !look.log.length && !over && <p class="calls later">{t('抗贡')}</p>}
      {at && <Climax at={at} />}
      {!over && <Gone scene={scene} />}
      {opening.value && !played(look) && <Opening level={look.level} soon={look.anti || look.tribute.length > 0} />}
      {acting && at && <Clock scene={scene} mine style={{ top: `${at.top + 4}px` }} />}
      {at && !dealing.value && !scene.watch && (
        <div class={`speaks ${auto && !over ? 'aside' : above ? 'above' : beside ? 'beside' : ''}`} style={speaksAt(at)} aria-live="polite">
          {taking?.asks ? taking.words : turn.asking.value ? <div class="readings">{turn.warned.value && <b>{t('这样出会拆开炸弹')}</b>}{turn.asking.value.map((m) => <Button kind="main" onClick={() => turn.send(m)}>{fullName(m, look.level)}</Button>)}<Button kind="quiet" onClick={() => (turn.asking.value = null)}>{t('取消')}</Button></div>
            : reads ? <p key={`${reads.kind}-${reads.key}-${reads.cards.length}`} class={`reads ${isBomb(reads) ? 'strong' : ''}`}>{fullName(reads, look.level)}</p>
            : turn.note.value ? <p>{turn.note.value}</p>
            : auto && !over ? <Button kind="main" onClick={() => link.ask({ do: 'auto', on: false })}>{t('取消托管')}</Button>
            : taking && !(taking.may && vacant.value) ? taking.words
            : !over && waits.value ? <Waiting />
            : giving ? <p>{t('还一张给{name}', { name: scene.seats[look.tribute.filter((g) => !g.back).find((g) => g.to === look.me)!.from].name })}</p>
            : acting && look.can === false && !chosen.value.size ? <p>{t('没有能压过的牌')}</p>
            : !over && look.finished.includes(look.me) ? <p>{t('你已出完，请等这一副结束')}</p>
            : !over && !look.log.length && look.tribute.length ? <p>{told.map(gift).join(t('，'))}{acting && !chosen.value.size ? t('。') + t('你先出') : ''}</p>
            : acting && !look.last && played(look) < 2 && !chosen.value.size ? <p>{t('你先出')}</p> : null}
        </div>
      )}
      {at?.hand && !over && !dealing.value && at.hand.cols.length === columns.value.length && zonesOf(columns.value).flatMap(({ from, to, move, stands }) => {
        const { cols, top, bottom, wild, cm } = at.hand!;
        const [first, last, next] = [cols[from], cols[to], cols[to + 1]];
        const wide = first && last ? Math.min(last[1], (next?.[0] ?? Infinity) - 1) - first[0] : 0;
        return [
          move && first && wide > 24 && <Band key={`band${columns.value[from].ids[0]}`} move={move} high={bottom - top} style={{ left: `${first[0] - 1}px`, width: `${wide + 2}px`, top: `${top}px` }} />,
          ...stands.map(([id, rank]) => {
            const w = wild.find((x) => x[0] === id);
            if (!w) return null;
            // right of the suit, or where the next card leaves no room for it, on the seal below the rank
            const open = w[3] >= 4.7;
            return <Stands key={`for${id}`} rank={rank} style={open ? { left: `${w[1] + 2.35 * cm}px`, top: `${w[2] + 0.28 * cm}px`, height: `${1.15 * cm}px`, fontSize: `${Math.max(10, 0.78 * cm)}px` }
              : { left: `${w[1] + 0.08 * cm}px`, top: `${w[2] + 2.02 * cm}px`, width: `${(w[3] - 0.16) * cm}px`, height: `${1.1 * cm}px`, padding: '0', fontSize: `${Math.min(0.78, (w[3] - 0.2) / 2.1) * cm}px` }} />;
          }),
        ];
      })}
      {/* the same for those who do not see the picture, and for the keyboard */}
      <div class="unseen">
        <div class="hand" role="group" aria-label={t('你的牌')}>
          {columns.value.flatMap((c) => c.ids).map((id) => <button type="button" role="checkbox" data-id={id} aria-checked={chosen.value.has(id)} class={`card ${chosen.value.has(id) ? 'chosen' : ''} ${giving && !look.give!.includes(cardOf(id)) ? 'barred' : ''}`} onClick={() => touch(id, giving)}>{nameOfCard(cardOf(id))}</button>)}
        </div>
        <div class="playing">
          {can.pass && <button type="button" onClick={turn.pass}>{look.can === false ? t('要不起') : t('不出')}</button>}
          {can.hint && <button type="button" onClick={turn.hint}>{t('提示')}</button>}
          {can.play && <button type="button" class={turn.readings.length ? '' : 'weak'} disabled={!chosen.value.size} onClick={turn.playChosen}>{giving ? t('还贡') : t('出牌')}</button>}
        </div>
      </div>
      {sorting.value && at && !over && !scene.watch && <Sorter buttons={clearTo} free={[at.free[0], Math.min(at.free[1], clearTo)]} level={look.level} />}
      {over && look.result && !practice && <Finale scene={scene} ask={() => link.ask({ do: 'ready' })} />}
      {open.value === 'past' && look.leads.length > 0 && <Past scene={scene} look={look} onClose={() => (open.value = null)} />}
      {showTalk && <Talk scene={scene} history={open.value === 'lately'} low={!!at && discsAt < 290 * unit()} onClose={() => (open.value = null)} onSay={(what) => (link.ask({ do: 'say', what }), (open.value = null))} />}
    </main>
  );
}
