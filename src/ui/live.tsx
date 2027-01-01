// The table as a real place: the page only writes beside the things that the stage shows.

import { signal, useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { play } from '../audio';
import { Kind, Phase, type Seat } from '../engine/engine';
import type { DiscId } from '../scene/discs';
import type { Places, Stage } from '../scene/stage';
import type { Scene } from '../table/protocol';
import { bubbles } from './fx';
import { Blast, Counter, Past, resultOf, Talk, useTurn } from './game';
import { chosen, clear, columns, group, resort, sweepOver, touch } from './hand';
import { Button, IconButton, tagOf } from './kit';
import { prefer, prefs, sheet } from './state';
import { nameOfCard } from './card';
import { around, fullName, PLACES, RANKS, team } from './words';

/** The stage, once it is there. null while it comes, false where it cannot be. */
export const live = signal<Stage | null | false>(null);
export const places = signal<Places | null>(null);

/** The big wooden disc where it is for going on: the picture of it is on the stage, this is what is pressed. */
export function DiscButton({ word = '开', label, onClick, class: c = '' }: { word?: string; label: string; onClick: () => void; class?: string }) {
  const stage = live.value as Stage;
  const disc = stage.discs.play;
  const at = places.value?.discs.play;
  useEffect(() => {
    disc.say(word);
    disc.shown = disc.ready = true;
    return () => {
      disc.shown = disc.ready = disc.held = disc.over = false;
      disc.say('出');
    };
  }, [disc, word]);
  if (!at) return null;
  const [x, y, r] = at;
  return (
    <button type="button" class={`over-disc ${c}`} style={{ left: `${x}px`, top: `${y}px`, width: `${r * 2}px`, height: `${r * 2}px` }}
      onPointerEnter={() => (disc.over = true)} onPointerLeave={() => (disc.over = disc.held = false)} onPointerDown={() => (disc.held = true)} onPointerUp={() => (disc.held = false)} onPointerCancel={() => (disc.held = false)}
      onClick={() => (play('tap'), onClick())}><span>{label}</span></button>
  );
}

function Finale({ scene, ask }: { scene: Scene; ask: () => void }) {
  const look = scene.look!;
  const r = resultOf(scene, look);
  return (
    <>
      <section class={`result finale ${r.won ? 'won' : 'lost'} ${r.over ? 'match' : ''}`} aria-live="polite">
        <div><h2>{r.title}</h2><p class="gain">{r.gain}</p></div>
        {!r.over && <div class="changes">{r.change(r.us)}{r.change((1 - r.us) as 0 | 1)}</div>}
      </section>
      {r.ready ? <p class="finale-wait">{r.waiting.length ? `等 ${r.waiting.join('、')}` : '发牌了'}</p>
        : <div class="result"><DiscButton word={r.over ? '再' : '续'} label={r.over ? '再来一场' : '下一副'} onClick={ask} /></div>}
    </>
  );
}

export function LiveTable({ scene }: { scene: Scene }) {
  const t = useTurn(scene);
  const { look, link, acting, giving, auto } = t;
  const stage = live.value as Stage;
  const at = places.value;
  const open = useSignal<'past' | 'talk' | null>(null);
  const over = look.phase >= Phase.RoundOver;
  const own = chosen.value.size > 0 && columns.value.some((c) => c.own && c.ids.length === chosen.value.size && c.ids.every((id) => chosen.value.has(id)));

  useEffect(() => {
    stage.setHand(over ? [] : columns.value, chosen.value, look.level, giving && !auto ? look.give : undefined);
    stage.show(scene);
  }, [scene]);
  useEffect(() => {
    stage.setHand(over ? [] : columns.value, chosen.value, look.level, giving && !auto ? look.give : undefined);
  }, [columns.value, chosen.value, giving, auto]);

  const { discs } = stage;
  const can = { play: acting && (look.can !== false || giving), pass: acting && !giving && !!look.last, hint: acting && !giving && look.can !== false };
  useEffect(() => {
    if (!over) Object.assign(discs.play, { shown: can.play, ready: t.readings.length > 0 });
    discs.pass.shown = can.pass;
    discs.hint.shown = can.hint;
    discs.sort.shown = !over && look.hand.length > 2;
    discs.group.shown = !over && chosen.value.size > 1;
    const word = own ? '拆' : '组';
    if (discs.group.word !== word) discs.group.say(word);
  });
  const act = (id: DiscId) => {
    play('tap');
    if (id === 'play') t.playChosen();
    else if (id === 'pass') t.pass();
    else if (id === 'hint') t.hint();
    else if (id === 'sort') resort();
    else if (id === 'group') group();
  };
  const dealing = useSignal(false);
  useEffect(() => {
    if (look.log.length || look.hand.length < 20 || over) return void (dealing.value = false);
    dealing.value = true;
    const t = setTimeout(() => (dealing.value = false), 1700);
    return () => clearTimeout(t);
  }, [look.round, look.me]);
  const now = useRef({ act, giving, playChosen: t.playChosen });
  now.current = { act, giving, playChosen: t.playChosen };
  useEffect(() => {
    stage.touches = {
      tap: (id) => touch(id, now.current.giving),
      sweep: (ids, on) => now.current.giving || sweepOver(ids, on),
      flick: (id) => {
        if (!chosen.peek().has(id)) touch(id, now.current.giving);
        // what it chose is known after the next drawing
        setTimeout(() => now.current.playChosen());
      },
      disc: (id) => now.current.act(id),
      miss: () => clear(),
      egg: () => play('hop'),
      landed: (strength, pan) => {
        if (strength < 0.7) return play(strength > 0.11 ? 'play-many' : 'play', { pan });
        play('slam', { pan });
        play('bomb', { pan });
        play('seeds', { delay: 0.12 });
        play('cups', { delay: 0.05 });
      },
    };
    return () => {
      stage.touches = {};
      for (const d of Object.values(stage.discs)) d.shown = false;
    };
  }, [stage]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.shade') || /INPUT/.test((e.target as Element).tagName)) return;
      const ids = columns.peek().flatMap((c) => c.ids);
      const one = now.current.giving;
      const rank = RANKS.indexOf(e.key === '0' || e.key === '1' ? '10' : e.key.toUpperCase());
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const i = stage.over === null ? -1 : ids.indexOf(stage.over);
        stage.over = ids[i < 0 ? (e.key === 'ArrowLeft' ? ids.length - 1 : 0) : (i + (e.key === 'ArrowLeft' ? ids.length - 1 : 1)) % ids.length] ?? null;
      } else if (e.key === ' ' && stage.over !== null) touch(stage.over, one);
      else if (e.key === 'Escape') clear();
      else if (rank >= 0) {
        // the next of this rank, and after the last one none
        const all = ids.filter((id) => id >> 3 === rank);
        const next = all.find((id) => !chosen.peek().has(id));
        if (next !== undefined) one ? touch(next, one) : sweepOver([next], true);
        else if (all.length) sweepOver(all, false);
      } else return;
      e.preventDefault();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [stage]);

  const name = (seat: Seat) => (seat === look.me ? '你' : scene.seats[seat].name);
  const begin = look.leads.at(-1) ?? 0;
  const passed = (seat: Seat) => look.phase === Phase.Play && look.current !== seat && [...look.log.slice(begin)].reverse().find((x) => x.p === seat)?.m.kind === Kind.Pass;
  const us = team(look.me);
  const score = (s: 0 | 1, name: string) => (
    <span class={`score ${look.banker === s ? 'banker' : ''}`}>
      <small>{name}</small><b key={look.levels[s]}>{RANKS[look.levels[s]]}</b>{look.fails[s] > 0 && <i>{'×'.repeat(look.fails[s])}</i>}
    </span>
  );
  return (
    <main class={`live ${over ? 'over' : ''} ${giving && !auto ? 'giving' : ''}`}>
      <div class="scores" aria-label={`打 ${RANKS[look.level]}，我们 ${RANKS[look.levels[us]]}，他们 ${RANKS[look.levels[1 - us]]}`}>{score(us, '我们')}{score((1 - us) as 0 | 1, '他们')}</div>
      <nav class="tools">
        <IconButton name="past" label="看出过的牌" disabled={!look.leads.length} onClick={() => (open.value = 'past')} />
        <IconButton name="count" label="记牌器" on={prefs.value.counter} onClick={() => prefer({ counter: !prefs.value.counter })} />
        <IconButton name="talk" label="说句话" class="icon-button talk-button" onClick={() => (open.value = open.value === 'talk' ? null : 'talk')} />
        <IconButton name="robot" label="托管" on={auto} onClick={() => link.ask({ do: 'auto', on: !auto })} />
        <IconButton name="gear" label="菜单" onClick={() => (sheet.value = 'settings')} />
      </nav>
      {prefs.value.counter && !over && <Counter look={look} />}
      {at && ([0, 1, 2, 3] as Seat[]).map((seat) => {
        const i = around(seat, look.me);
        const who = scene.seats[seat];
        const place = over && look.result ? look.result.order.indexOf(seat) : look.finished.indexOf(seat);
        const left = look.left[seat];
        const said = bubbles.value[seat];
        const active = look.current === seat && !over;
        const tag = who.kind === 'person' && i ? tagOf(who) : null;
        const [x, y] = i ? [at.eggs[i].head[0], at.eggs[i].head[1]] : [at.spots[0][0], at.top - 8];
        const [fx, fy] = i === 2 ? at.eggs[i].side : at.eggs[i].head;
        return (
          <div key={seat} class={`who at${i} ${active ? 'active' : ''} ${team(seat) === us ? 'ours' : 'theirs'}`}>
            {(i > 0 || over) && (
              <span class="tag" style={{ left: `${fx}px`, top: i === 2 ? `${fy}px` : `max(${fy}px, calc(${i === 1 && prefs.value.counter && !over ? 122 : 80}px * var(--u) + var(--top)))` }}>
                <b>{i ? who.name : '你'}</b>
                {place >= 0 ? <em class={`p${place}`}>{PLACES[place]}</em> : left !== null && !over ? <em class="few" key={left}>{left}<small>张</small></em> : null}
                {tag && <small>{tag}</small>}
                {active && scene.left !== null && <i key={scene.turn} class="clock" style={{ animationDuration: `${scene.settings.clock}s`, animationDelay: `${scene.left / 1000 - scene.settings.clock}s` }} />}
              </span>
            )}
            {said ? <span key={said.key} class={`says from${i} ${said.face ? 'face' : ''}`} style={{ left: `${x}px`, top: `max(${y}px, calc(${i === 2 ? (said.face ? 62 : 46) : said.face ? 112 : 100}px * var(--u) + var(--top)))` }}>{said.text}</span>
              : passed(seat) && i > 0 ? <span key={look.log.length} class={`says short from${i}`} style={{ left: `${x}px`, top: `max(${y}px, calc(${i === 2 ? 46 : 100}px * var(--u) + var(--top)))` }}>不要</span> : null}
          </div>
        );
      })}
      {look.relay && look.last === null && !over && <p class="calls" key={look.log.length}>{look.current === look.me ? '你接风' : `${scene.seats[look.current].name}接风`}</p>}
      {look.anti && !look.log.length && !over && <p class="calls">抗贡</p>}
      <Blast />
      {acting && scene.left !== null && at && <i key={scene.turn} class="my-clock" style={{ top: `${at.top + 4}px`, animationDuration: `${scene.settings.clock}s`, animationDelay: `${scene.left / 1000 - scene.settings.clock}s` }} />}
      {at && !dealing.value && (
        <div class="speaks" style={{ top: `${at.top - 12}px` }} aria-live="polite">
          {t.asking.value ? <div class="readings">{t.asking.value.map((m) => <Button kind="main" onClick={() => t.send(m)}>{fullName(m, look.level)}</Button>)}<Button kind="quiet" onClick={() => (t.asking.value = null)}>算了</Button></div>
            : t.note.value ? <p>{t.note.value}</p>
            : auto && !over ? <Button kind="main" onClick={() => link.ask({ do: 'auto', on: false })}>自己来</Button>
            : giving ? <p>还一张给{scene.seats[look.tribute.filter((g) => !g.back).find((g) => g.to === look.me)!.from].name}</p>
            : acting && look.can === false && !chosen.value.size ? <p>没有牌压得过</p>
            : !over && look.finished.includes(look.me) ? <p>你出完了，看他们打</p>
            : !over && !look.log.length && look.tribute.length ? <p>{look.tribute.map((g) => `${name(g.from)}${g.back ? '还' : '进贡'} ${nameOfCard(g.card)}`).join('，')}{acting && !chosen.value.size ? '。你先出' : ''}</p>
            : acting && !look.last && look.log.length < 2 && !chosen.value.size ? <p>你先出</p> : null}
        </div>
      )}
      {/* the same for those who do not see the picture, and for the keyboard */}
      <div class="unseen">
        <div class="hand" role="group" aria-label="你的牌">
          {columns.value.flatMap((c) => c.ids).map((id) => <button type="button" role="checkbox" data-id={id} aria-checked={chosen.value.has(id)} class={`card ${chosen.value.has(id) ? 'chosen' : ''} ${giving && !look.give!.includes(id >> 1) ? 'barred' : ''}`} onClick={() => touch(id, giving)}>{nameOfCard(id >> 1)}</button>)}
        </div>
        <div class="playing">
          {can.pass && <button type="button" onClick={t.pass}>{look.can === false ? '要不起' : '不出'}</button>}
          {can.hint && <button type="button" onClick={t.hint}>提示</button>}
          {can.play && <button type="button" class={t.readings.length ? '' : 'weak'} disabled={!chosen.value.size} onClick={t.playChosen}>{giving ? '还贡' : '出牌'}</button>}
        </div>
      </div>
      {over && look.result && <Finale scene={scene} ask={() => link.ask({ do: 'ready' })} />}
      {open.value === 'past' && look.leads.length > 0 && <Past scene={scene} look={look} onClose={() => (open.value = null)} />}
      {open.value === 'talk' && <Talk onClose={() => (open.value = null)} onSay={(what) => (link.ask({ do: 'say', what }), (open.value = null))} />}
    </main>
  );
}
