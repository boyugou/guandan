// Before the match: who sits where, how strong the robots are, by which rules, and how friends get in.

import { useSignal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { People, Seat } from '../engine/engine';
import { t } from '../lang';
import { GUEST, HOST, ME, type Level, type Scene } from '../table/protocol';
import { Invitation, Renewal } from './invite';
import { company } from './together';
import { SeatBubble, SeatTalk, useSaid } from './talk';
import { Ear, MicButton, speaks } from './voice';
import { Avatar, Button, Go, Group, Icon, IconButton, Sheet, tagOf } from './kit';
import { play } from '../audio';
import { gist, inSet, unusual } from './rules';
import { DiscButton, live, places } from './live';
import { beginning, canHost, closeRoom, dressing, failed, mayLeave, naming, opening, openRoom, prefs, roomFailed, session, settings, sheet } from './state';
import { aboutLevel, around, levelName, levelOf, levelsFor, seatsOf, team } from './words';

interface Act { name: string; act: () => void }
/** What can be done with the room, in words in the top line. Where they do not fit beside the way in, as in a long language on a small phone, one button opens them. */
function Acts({ all, onMore }: { all: Act[]; onMore: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const crowded = useSignal(false);
  const fit = () => {
    const acts = box.current, head = acts?.closest('header'), aside = head?.parentElement?.querySelector('aside');
    if (!acts || !head || !aside) return;
    const rest = head.offsetWidth - (crowded.peek() ? 0 : acts.offsetWidth) - ((crowded.peek() && (acts.nextElementSibling as HTMLElement | null)?.offsetWidth) || 0);
    crowded.value = head.offsetLeft + rest + acts.offsetWidth > aside.offsetLeft + parseFloat(getComputedStyle(aside).paddingInlineStart) - 4;
  };
  useLayoutEffect(fit);
  useEffect(() => {
    const seen = new ResizeObserver(fit);
    for (const e of [box.current!, box.current!.closest('header')!, box.current!.closest('.room')!]) seen.observe(e);
    return () => seen.disconnect();
  }, []);
  return (
    <>
      <div class={`room-acts ${crowded.value ? 'crowded' : ''}`} ref={box}>{all.map(({ name, act }) => <button type="button" class="close-room" onClick={act}><span role="status">{name}</span></button>)}</div>
      {crowded.value && <IconButton name="more" label={t('更多选项')} onClick={onMore} />}
    </>
  );
}

/** How well a robot plays: in a word, and how many of the steps it has. */
const Steps = ({ level, n }: { level: Level; n: number }) => <><span>{levelName(level, n)}</span><i aria-hidden="true">{levelsFor(n).map((l) => <u class={l <= levelOf(level, n) ? 'on' : ''} />)}</i></>;

export function Skill({ scene, seat, pick, choose, onClose }: { scene: Scene; seat: Seat; /** another robot, where one comes from the menu and not from a seat */ pick?: (seat: Seat) => void; choose: (seat: Seat, level: Level) => void; onClose: () => void }) {
  const s = scene.seats[seat];
  if (s.kind !== 'robot') return null;
  const n = scene.seats.length, own = levelOf(s.level, n);
  const robots = seatsOf(n).filter((i) => scene.seats[i].kind === 'robot');
  return (
    <Sheet title={t('{name}的水平', { name: s.name })} onClose={onClose}>
      {pick && robots.length > 1 && (
        <div class="ways-in" role="tablist">
          {robots.map((i) => <button type="button" role="tab" aria-selected={i === seat} class={i === seat ? 'on' : ''} onClick={() => (play('tap'), pick(i))}>{scene.seats[i].name}</button>)}
        </div>
      )}
      <div class="skills" role="radiogroup" aria-label={t('水平')}>
        {levelsFor(n).map((l) => (
          <button type="button" role="radio" aria-checked={own === l} class={own === l ? 'on' : ''} onClick={() => (play('tap'), choose(seat, l))}><b>{levelName(l, n)}</b><span>{aboutLevel(l, n)}</span></button>
        ))}
      </div>
      {robots.length > 1 && <Button class="alike" disabled={robots.every((i) => levelOf((scene.seats[i] as { level: Level }).level, n) === own)} onClick={() => robots.forEach((i) => choose(i, s.level))}>{t('所有机器人都设为{level}', { level: levelName(s.level, n) })}</Button>}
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
  /** What does not fit into the top line is open. */
  const more = useSignal(false);
  /** Who is asked to leave, if the host says so once more. They may go or change seats while this is read. */
  const out = useSignal<{ seat: Seat; id: string } | null>(null);
  const going = out.value && scene.seats[out.value.seat];
  const coming = !!table && opening.value === table;
  /** The robot whose skill is being chosen. */
  const asked = useSignal<Seat | null>(null);
  const drawn = useSignal(false);
  const mixed = useRef<ReturnType<typeof setTimeout>>(undefined);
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
  useSaid();
  const selected = moving.value;
  const guest = selected === null ? null : scene.seats[selected];
  // where the host has an older version no robot takes the empty seats
  const missing = scene.seats.filter((s) => s.kind === 'empty').length;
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
  const own = naming.value && typed.trim() ? typed : asks ? t('输入昵称') : [ME, HOST, GUEST].some((x) => t(x) === now) ? t('你') : now;
  // the same teams may come again: then only the words say that something has happened
  const mix = () => {
    play('deal');
    moving.value = null;
    table!.mix();
    clearTimeout(mixed.current);
    drawn.value = true;
    mixed.current = setTimeout(() => (drawn.value = false), 1800);
  };
  useEffect(() => () => clearTimeout(mixed.current), []);
  const lots = table && people > 2 && (drawn.value ? t('已随机分队') : t('随机分队'));
  const acts = [
    company.value && { name: t('避免回声'), act: () => (sheet.value = 'together') },
    lots && { name: lots, act: mix },
    door && { name: t('关闭房间'), act: closeRoom },
  ].filter((a) => !!a);
  const begin = () => table && beginning(() => table.begin());
  const rules = (
    <button type="button" class={`gist ${table ? 'sets-room' : ''}`} onClick={() => settings('room')}><Icon name={table ? 'tune' : 'book'} /><span>{table && <b>{t('房间设置')}</b>}{!table && unusual(scene.settings) ? <><b>{t('与通用规则不同：{rules}', { rules: inSet(scene.settings) ? gist(scene.settings) : unusual(scene.settings) })}</b>{!inSet(scene.settings) && gist(scene.settings, true)}</> : gist(scene.settings)}</span></button>
  );
  return (
    <main class={`room ${real ? 'real' : ''} ${n === 6 ? 'six' : ''}`}>
      <header class="slip-head slip" style={{ padding: 0 }}>
        <IconButton name="back" label={t('离开')} onClick={mayLeave} />
        {/* in an open room the choice says it as well, and the column beside is full */}
        <h1 class={table && door ? 'sr' : ''}>{table ? (door || coming ? t('好友对战') : t('人机对战')) : t('等待开始')}</h1>
        {table && <div class="how-many" role="radiogroup" aria-label={t('人数')}>
          {([4, 6] as People[]).map((k) => <button type="button" role="radio" aria-checked={n === k} class={`many-of ${n === k ? 'on' : ''}`} disabled={k === 4 && people > 4} onClick={() => n !== k && (play('tap'), (moving.value = null), table.size(k))}><b>{k === 4 ? t('四人') : t('六人')}</b><small>{k === 4 ? t('两副牌') : t('三副牌')}</small></button>)}
        </div>}
        <IconButton name="gear" label={t('设置')} onClick={() => settings('own')} />
        <SeatTalk scene={scene} />
        <MicButton />
        {real && acts.length > 0 && <Acts all={acts} onMore={() => (more.value = true)} />}
      </header>
      <section class="places" aria-label={t('座位')} style={real && !spots ? { visibility: 'hidden' } : undefined}>
        <div class="cloth" aria-hidden="true"><b>{t('掼蛋')}</b></div>
        {seatsOf(n).map((seat) => {
          const s = scene.seats[seat];
          const at = around(seat, me, n);
          const ours = team(seat) === team(me);
          const empty = s.kind === 'empty';
          return (
            <div class={`seat at${at} ${ours ? 'ours' : 'theirs'} ${empty ? 'empty' : ''} ${speaks(seat) ? 'chats' : ''} ${moving.value === seat ? 'moving' : ''} ${moving.value !== null && moving.value !== seat ? 'target' : ''}`} key={seat} style={spots ? { '--foot-x': `${spots.eggs[at].foot[0]}px`, '--foot-y': `${spots.eggs[at].foot[1]}px` } : undefined}>
              {seat === scene.me && moving.value === null && s.kind === 'person' ? (
                // one's own egg gets another look, and under it one writes one's name
                <div class="sitter self">
                  <button type="button" class="self-egg" aria-label={t('更换形象')} onClick={() => pick(seat)}><Avatar who={s} /></button>
                  <span><button type="button" class={`self-name ${asks ? 'asks' : ''}`} aria-label={t('{name}，点击修改昵称', { name: own })} onClick={() => (play('tap'), (naming.value = true))}>
                    <b>{own}</b>{own !== t('你') && !asks && <small>{t('你')}</small>}<Icon name="pen" />
                  </button></span>
                </div>
              ) : <button type="button" class="sitter" onClick={() => pick(seat)} disabled={!table && s.kind === 'person' && seat !== scene.me} aria-label={`${empty ? t('空座位') : s.name}${t('，')}${team(seat) === team(me) ? t('队友') : t('对手')}${t('，')}${seat === scene.me && moving.value === null ? t('更换形象') : table ? (s.kind === 'person' && !s.host ? t('换座位或移出房间') : t('换座位')) : t('坐这里')}`}>
                  {empty ? <span class="egg chair" aria-hidden="true" /> : <Avatar who={s} />}
                  <span><b>{empty ? t('等待加入') : n === 6 && seat === scene.me ? s.name : seat !== scene.me ? s.name : s.name === t(s.kind === 'person' && s.host ? HOST : GUEST) || s.name === t(ME) ? t('你') : t('{name}（你）', { name: s.name })}</b><small>{moving.value !== null ? '' : empty ? (table ? (ours ? t('队友') : t('对手')) : t('坐这里')) : s.kind === 'robot' ? (table ? t('机器人') : t('坐这里')) : tagOf(s) ?? (at === 0 ? (n === 6 && s.name !== t('你') ? t('你') : ' ') : team(seat) === team(me) ? (n === 6 ? t('队友') : t('你的队友')) : t('对手'))}</small></span>
                </button>}
              {s.kind === 'person' && seat !== scene.me && <Ear seat={seat} name={s.name} />}
              {!real && <SeatBubble scene={scene} seat={seat} />}
              {s.kind === 'robot' && table && (
                <button type="button" class="skill" aria-label={t('{name}的水平：{level}，点击更改', { name: s.name, level: levelName(s.level, n) })} onClick={() => (play('tap'), (asked.value = seat))}>
                  <Steps level={s.level} n={n} />
                </button>
              )}
              {s.kind === 'robot' && !table && <span class="skill"><Steps level={s.level} n={n} /></span>}
            </div>
          );
        })}
        {/* a sentence does not fit into the label of an egg, least of all in a long language */}
        {selected !== null && <p class="ask" role="status">{guest?.kind === 'empty' ? t('选择谁坐这里') : t('选择要换到的座位')}</p>}
        {real && spots && seatsOf(n).map((seat) => <SeatBubble key={seat} scene={scene} seat={seat} head={spots.eggs[around(seat, me, n)].head} />)}
        {table && selected !== null && guest?.kind === 'person' && !guest.host && (
          <Button kind="quiet" class="dismiss" onClick={() => { moving.value = null; out.value = { seat: selected, id: guest.id }; }}>
            <b>{guest.name}</b> {t('移出房间')}
          </Button>
        )}
        {door && table && selected === null && !!table.removed().length && <Button kind="quiet" class="dismiss sent-off" onClick={() => (sheet.value = 'removed')}>{t('已移出 {n} 人', { n: table.removed().length })}</Button>}
      </section>
      <aside>
        {/* against robots it is what one came for; with friends first of all they have to get in */}
        {!door && rules}
        {door ? <Invitation title={<b class="vs" aria-hidden="true">{t('好友对战')}</b>} /> : coming ? <div class="invitation"><p role="status">{t('正在开房间，请稍等。')}</p></div> : table && canHost() ? (
          <div class="offer">
            <p>{t('好友用浏览器就能加入，不用安装应用。')}</p>
            <Button onClick={openRoom}>{t('邀请好友')}</Button>
            {roomFailed.value && <p class="lost-net">{failed()}</p>}
          </div>
        ) : table ? (
          <p class="offer">{t('点自己的头像可以更换形象，依次点两个座位可以互换。要邀请好友，请用网页版或 Mac、iPhone 应用开房间。')}</p>
        ) : missing ? <p class="offer">{t('等待{name}开始。', { name: boss })}</p>
          : <p class="offer">{people < n ? t('等待{name}开始。空座位由机器人补上。', { name: boss }) : t('人已到齐，等待{name}开始。', { name: boss })}</p>}
        {door && rules}
        {table && !real && <Button kind="main" class="begin" onClick={begin}>{people > 1 ? t('开始（{n} 人）', { n: people }) : t('开始')}</Button>}
        {!real && (company.value || door) && <div class="pair">
          {company.value && <Button kind="quiet" class="same-room" onClick={() => (sheet.value = 'together')}>{t('避免回声')}</Button>}
          {lots && <Button kind="quiet" onClick={mix}><span role="status">{lots}</span></Button>}
          {door && <Button kind="quiet" onClick={closeRoom}>{t('关闭房间')}</Button>}
        </div>}
      </aside>
      {/* not inside: its place is counted from the edge of the page */}
      {table && real && (
        <DiscButton class="begin" beside={people > 1 ? t('{n} 人', { n: people }) : ''} label={people > 1 ? t('开始（{n} 人）', { n: people }) : t('开始')} onClick={begin} />
      )}
      {table && going?.kind === 'person' && going.id === out.value!.id && (
        <Sheet title={t('把{name}移出房间？', { name: going.name })} onClose={() => (out.value = null)} class="instead">
          <p>{t('空座位由机器人补上。')}{t('对方不能再加入这个房间，除非你允许。')}</p>
          <Button kind="main" onClick={() => { const { seat } = out.value!; out.value = null; table.dismiss(seat); }}>{t('移出房间')}</Button>
          <Button onClick={() => (out.value = null)}>{t('取消')}</Button>
        </Sheet>
      )}
      {more.value && <Sheet title={t('更多选项')} onClose={() => (more.value = false)}><Group class="menu">{acts.map(({ name, act }) => <Go onClick={() => ((more.value = false), act())}>{name}</Go>)}</Group></Sheet>}
      {door && <Renewal />}
      {table && asked.value !== null && <Skill scene={scene} seat={asked.value} choose={(seat, l) => table.robot(seat, l)} onClose={() => (asked.value = null)} />}
    </main>
  );
}
