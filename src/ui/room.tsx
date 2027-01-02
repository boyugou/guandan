// Before the match: who sits where, how strong the robots are, by which rules, and how friends get in.

import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import type { People, Seat } from '../engine/engine';
import { t } from '../lang';
import { GUEST, HOST, ME, type Level, type Scene } from '../table/protocol';
import { Invitation } from './invite';
import { company } from './together';
import { Ear, MicButton, speaks } from './voice';
import { Avatar, Button, Icon, IconButton, Sheet, tagOf } from './kit';
import { play } from '../audio';
import { gist, inSet, unusual } from './rules';
import { DiscButton, live, places } from './live';
import { beginning, canHost, closeRoom, dressing, failed, mayLeave, naming, openRoom, prefs, roomFailed, session, sheet } from './state';
import './six.css';
import { ABOUT, around, LEVELS, seatsOf, team } from './words';

const SKILLS = Object.keys(LEVELS).map(Number) as Level[];

export function Skill({ scene, seat, pick, choose, onClose }: { scene: Scene; seat: Seat; /** another robot, where one comes from the menu and not from a seat */ pick?: (seat: Seat) => void; choose: (seat: Seat, level: Level) => void; onClose: () => void }) {
  const s = scene.seats[seat];
  if (s.kind !== 'robot') return null;
  const robots = seatsOf(scene.seats.length).filter((i) => scene.seats[i].kind === 'robot');
  return (
    <Sheet title={t('{name}打得多好', { name: s.name })} onClose={onClose}>
      {pick && robots.length > 1 && (
        <div class="ways-in" role="tablist">
          {robots.map((i) => <button type="button" role="tab" aria-selected={i === seat} class={i === seat ? 'on' : ''} onClick={() => (play('tap'), pick(i))}>{scene.seats[i].name}</button>)}
        </div>
      )}
      <div class="skills" role="radiogroup" aria-label={t('本事')}>
        {SKILLS.map((l) => (
          <button type="button" role="radio" aria-checked={s.level === l} class={s.level === l ? 'on' : ''} onClick={() => (play('tap'), choose(seat, l))}><b>{LEVELS[l]}</b><span>{ABOUT[l]}</span></button>
        ))}
      </div>
      {robots.length > 1 && <Button class="alike" disabled={robots.every((i) => (scene.seats[i] as { level: Level }).level === s.level)} onClick={() => robots.forEach((i) => choose(i, s.level))}>{t('机器人都用{level}', { level: LEVELS[s.level] })}</Button>}
    </Sheet>
  );
}

/** From the menu, while a match goes on: a friend has left, and whoever sits there now should fit the table. */
export function SkillSheet({ onClose }: { onClose: () => void }) {
  const { table, link } = session.value!;
  const scene = link.scene.value!;
  const at = useSignal<Seat | null>(null);
  const robots = seatsOf(scene.seats.length).filter((i) => scene.seats[i].kind === 'robot');
  const seat = at.value !== null && robots.includes(at.value) ? at.value : robots[0];
  // somebody may take the last seat of a robot while this is open
  return seat === undefined || !table ? null : <Skill scene={scene} seat={seat} pick={(i) => (at.value = i)} choose={(i, l) => table.robot(i, l)} onClose={onClose} />;
}

export function Room({ scene }: { scene: Scene }) {
  const { table, link, door } = session.value!;
  const moving = useSignal<Seat | null>(null);
  const opening = useSignal(false);
  /** The robot whose skill is being chosen. */
  const asked = useSignal<Seat | null>(null);
  const me = scene.me ?? 0;
  const stage = live.value;
  // In the real place the labels stand under the eggs, and wait until it is known where those are.
  const real = !!stage;
  // the stage takes a moment until two more sit there
  const spots = stage && places.value && places.value.eggs.length >= scene.seats.length && places.value;
  const act = useRef<(i: number) => void>(() => {});
  act.current = (i) => pick(((me + i) % scene.seats.length) as Seat);
  useEffect(() => {
    if (!stage) return;
    stage.touches = { egg: (i) => act.current(i), miss: () => (moving.value = null) };
    return () => void (stage.touches = {});
  }, [stage]);
  const people = scene.seats.filter((s) => s.kind === 'person').length;
  const n = scene.seats.length;
  const ring = real && n === 6;
  const selected = moving.value;
  const guest = selected === null ? null : scene.seats[selected];
  // no robot plays among six: everybody has to be there
  const missing = scene.seats.filter((s) => s.kind === 'empty').length;
  const gone = n === 6 ? scene.seats.filter((s) => s.kind === 'person' && !s.here).map((s) => s.name) : [];
  const can = !missing && !gone.length;
  const waits = missing ? t('还差 {n} 个人', { n: missing }) : gone.length ? t('等 {names}', { names: gone.join(t('、')) }) : '';
  const boss = scene.seats.find((s) => s.kind === 'person' && s.host)?.name ?? t(HOST);

  const pick = (seat: Seat) => {
    // one's own egg gets another look, unless somebody is about to come to this seat
    if (seat === scene.me && moving.value === null) dressing.value = true;
    else if (table) {
      if (moving.value === null) moving.value = seat;
      else {
        if (moving.value !== seat) table.swap(moving.value, seat);
        moving.value = null;
      }
    } else if (scene.seats[seat].kind !== 'person') link.ask({ do: 'sit', seat });
  };
  // whoever sits here with others and has no name is asked for one, here and nowhere else
  const typed = prefs.value.name;
  const asks = !typed.trim() && (!!door || !table);
  const now = scene.seats[me].name;
  const own = naming.value && typed.trim() ? typed : asks ? t('起个名字') : [ME, HOST, GUEST].some((x) => t(x) === now) ? t('你') : now;
  const begin = () => table && beginning(() => table.begin());
  return (
    <main class={`room ${real ? 'real' : ''} ${n === 6 ? 'six' : ''}`}>
      <header class="slip-head slip" style={{ padding: 0 }}>
        <IconButton name="back" label={t('离开')} onClick={mayLeave} />
        {/* in an open room the choice says it as well, and the column beside is full */}
        <h1 class={table && door ? 'sr' : ''}>{table ? (door ? t('房间开着') : t('摆桌子')) : t('等开局')}</h1>
        {table && door && <div class="how-many" role="radiogroup" aria-label={t('几个人打')}>
          {([4, 6] as People[]).map((k) => <button type="button" role="radio" aria-checked={n === k} class={`many-of ${n === k ? 'on' : ''}`} disabled={k === 4 && people > 4} onClick={() => n !== k && (play('tap'), (moving.value = null), table.size(k))}><b>{k === 4 ? t('四人') : t('六人')}</b><small>{k === 4 ? t('两副牌') : t('三副牌')}</small></button>)}
        </div>}
        <IconButton name="gear" label={t('设置')} onClick={() => (sheet.value = 'settings')} />
        <MicButton />
        {company.value && real && <button type="button" class="close-room" onClick={() => (sheet.value = 'together')}>{t('同一个屋里？')}</button>}
        {door && real && <button type="button" class="close-room" onClick={closeRoom}>{t('关掉房间')}</button>}
      </header>
      <section class="places" aria-label={t('座位')} style={real && !spots ? { visibility: 'hidden' } : undefined}>
        <div class="cloth" aria-hidden="true"><b>{t('掼蛋')}</b></div>
        {seatsOf(n).map((seat) => {
          const s = scene.seats[seat];
          const at = around(seat, me, n);
          const ours = team(seat) === team(me);
          const empty = s.kind === 'empty';
          const from = guest?.kind;
          return (
            <div class={`seat at${at} ${ours ? 'ours' : 'theirs'} ${empty ? 'empty' : ''} ${speaks(seat) ? 'chats' : ''} ${moving.value === seat ? 'moving' : ''} ${moving.value !== null && moving.value !== seat ? 'target' : ''}`} key={seat} style={spots ? { '--foot-x': `${spots.eggs[at].foot[0]}px`, '--foot-y': `${spots.eggs[at].foot[1]}px` } : undefined}>
              {seat === scene.me && moving.value === null && s.kind === 'person' ? (
                // one's own egg gets another look, and under it one writes one's name
                <div class="sitter self">
                  <button type="button" class="self-egg" aria-label={t('换个样子')} onClick={() => pick(seat)}><Avatar who={s} /></button>
                  <span><button type="button" class={`self-name ${asks ? 'asks' : ''}`} aria-label={t('{name}，点一下改名字', { name: own })} onClick={() => (play('tap'), (naming.value = true))}>
                    <b>{own}</b>{own !== t('你') && !asks && <small>{t('你')}</small>}<Icon name="pen" />
                  </button></span>
                </div>
              ) : <button type="button" class="sitter" onClick={() => pick(seat)} disabled={!table && s.kind === 'person' && seat !== scene.me} aria-label={`${empty ? t('空位子') : s.name}${t('，')}${team(seat) === team(me) ? t('我们一队') : t('对家一队')}${t('，')}${seat === scene.me && moving.value === null ? t('换个样子') : table ? t('换座位') : t('坐这里')}`}>
                  {empty ? <span class="egg chair" aria-hidden="true" /> : <Avatar who={s} />}
                  <span><b>{empty ? t('等人来') : n === 6 && seat === scene.me ? s.name : seat !== scene.me ? s.name : s.name === t(s.kind === 'person' && s.host ? HOST : GUEST) || s.name === t(ME) ? t('你') : t('{name}（你）', { name: s.name })}</b><small>{moving.value !== null ? (moving.value === seat ? (empty ? t('谁坐这里？') : t('换到哪里？')) : from === 'empty' ? t('坐过去') : t('换到这里')) : empty ? (table ? (ours ? t('队友') : t('对手')) : t('坐这里')) : s.kind === 'robot' ? (table ? t('机器人') : t('坐这里')) : tagOf(s) ?? (at === 0 ? (n === 6 && s.name !== t('你') ? t('你') : ' ') : team(seat) === team(me) ? (n === 6 ? t('队友') : t('你的队友')) : t('对手'))}</small></span>
                </button>}
              {s.kind === 'person' && seat !== scene.me && <Ear seat={seat} name={s.name} />}
              {s.kind === 'robot' && table && (
                <button type="button" class="skill" aria-label={t('{name}的本事：{level}，点一下换', { name: s.name, level: LEVELS[s.level] })} onClick={() => (play('tap'), (asked.value = seat))}>
                  {LEVELS[s.level]}<i aria-hidden="true">{SKILLS.map((l) => <u class={l <= s.level ? 'on' : ''} />)}</i>
                </button>
              )}
              {s.kind === 'robot' && !table && <span class="skill">{LEVELS[s.level]}<i aria-hidden="true">{SKILLS.map((l) => <u class={l <= s.level ? 'on' : ''} />)}</i></span>}
              {!ring && s.kind === 'person' && table && !s.host && <Button kind="quiet" class="dismiss" onClick={() => table.dismiss(seat)}>{t('请离座')}</Button>}
            </div>
          );
        })}
        {ring && table && selected !== null && guest?.kind === 'person' && !guest.host && (
          <Button kind="quiet" class="dismiss" onClick={() => { moving.value = null; table.dismiss(selected); }}>
            <b>{guest.name}</b> {t('请离座')}
          </Button>
        )}
      </section>
      <aside>
        {door ? <Invitation /> : table && canHost() ? (
          <div class="offer">
            <p>{t('朋友用浏览器就能进来，不用装东西。')}</p>
            <Button disabled={opening.value} onClick={async () => {
              opening.value = true;
              await openRoom();
              opening.value = false;
            }}>{t('开房间')}</Button>
            {roomFailed.value && <p class="lost-net">{failed()}</p>}
          </div>
        ) : table ? (
          <p class="offer">{t('点自己的蛋换样子，点两个座位可以对调。在 Mac 或 iPhone 上装了掼蛋，就能开房间请朋友一起打。')}</p>
        ) : n === 6 && !can ? <div class="offer missing"><b role="status">{waits}</b><p>{t('人齐了，{name}就开局。', { name: boss })}</p></div>
          : <p class="offer">{people < n ? t('等{name}开局。空位子机器人来坐。', { name: boss }) : t('人齐了，等{name}开局。', { name: boss })}</p>}
        <button type="button" class={`gist ${table ? 'sets-room' : ''}`} onClick={() => (sheet.value = 'rules')}><Icon name={table ? 'tune' : 'book'} /><span>{table && <b>{t('房间设置')}</b>}{!table && unusual(scene.settings) ? <><b>{t('这桌不一样：{rules}', { rules: inSet(scene.settings) ? gist(scene.settings) : unusual(scene.settings) })}</b>{!inSet(scene.settings) && gist(scene.settings, true)}</> : gist(scene.settings)}</span></button>
        {table && !real && <Button kind="main" class="begin" disabled={!can} onClick={begin}>{waits || (people > 1 ? t('{n} 个人，开打', { n: people }) : t('开打'))}</Button>}
        {!real && (company.value || door) && <div class="pair">
          {company.value && <Button kind="quiet" class="same-room" onClick={() => (sheet.value = 'together')}>{t('同一个屋里？')}</Button>}
          {door && <Button kind="quiet" onClick={closeRoom}>{t('关掉房间')}</Button>}
        </div>}
      </aside>
      {/* not inside: its place is counted from the edge of the page */}
      {table && real && (
        <DiscButton class="begin" off={!can} label={waits || (people > 1 ? t('{n} 个人，开打', { n: people }) : t('开打'))} onClick={begin} />
      )}
      {table && asked.value !== null && <Skill scene={scene} seat={asked.value} choose={(seat, l) => table.robot(seat, l)} onClose={() => (asked.value = null)} />}
    </main>
  );
}
