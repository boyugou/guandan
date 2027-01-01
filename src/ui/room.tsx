// Before the match: who sits where, how strong the robots are, by which rules, and how friends get in.

import { useSignal } from '@preact/signals';
import { useEffect, useMemo, useRef } from 'preact/hooks';
import { RULES, type Seat } from '../engine/engine';
import { qr } from '../net/qr';
import type { Level, Scene, Settings } from '../table/protocol';
import { Avatar, Button, Choice, Icon, IconButton, Sheet, tagOf } from './kit';
import { play } from '../audio';
import { DiscButton, live, places } from './live';
import { t } from '../lang';
import { canHost, closeRoom, leave, openRoom, roomFailed, session, sheet } from './state';
import { ABOUT, around, LEVELS, team } from './words';

const SKILLS = Object.keys(LEVELS).map(Number) as Level[];

function Code({ text }: { text: string }) {
  const { n, path } = useMemo(() => {
    const m = qr(text);
    return { n: m.length, path: m.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('') };
  }, [text]);
  return <svg class="code" viewBox={`-3 -3 ${n + 6} ${n + 6}`} role="img" aria-label="进房间的二维码" shape-rendering="crispEdges"><rect x="-3" y="-3" width={n + 6} height={n + 6} rx="2" fill="#fdf9ee" /><path d={path} fill="#1d2321" /></svg>;
}

export function Invitation() {
  const { door } = session.value!;
  const at = useSignal(0);
  const copied = useSignal(false);
  if (!door) return null;
  const links = door.links.value;
  if (!links.length) return <p class="lost-net">没有连上网络。先连 Wi-Fi，或者打开个人热点。</p>;
  const link = `${links[at.value % links.length]}#join`;
  return (
    <div class="invitation">
      <Code text={link} />
      <div>
        <p>连同一个 Wi-Fi，用相机扫一扫，在浏览器里就能进来。</p>
        <button type="button" class="link" onClick={async () => {
          try {
            await navigator.clipboard.writeText(link);
            copied.value = true;
            setTimeout(() => (copied.value = false), 1500);
          } catch { /* it can still be read aloud */ }
        }}><b>{link.replace('#join', '').replace(/^http:\/\/|\/$/g, '')}</b><small>{copied.value ? '复制好了' : '点一下复制'}</small></button>
        {links.length > 1 && <Button kind="quiet" onClick={() => at.value++}>扫了进不来？换个地址</Button>}
      </div>
    </div>
  );
}
export const RoomSheet = ({ onClose }: { onClose: () => void }) => <Sheet title="请朋友进来" onClose={onClose}><Invitation /></Sheet>;

export function RulesForm({ settings, onChange, fixed }: { settings: Settings; onChange?: (s: Settings) => void; fixed?: boolean }) {
  const { rules } = settings;
  const disabled = !onChange || fixed;
  const set = (r: Partial<typeof rules>) => onChange?.({ ...settings, rules: { ...rules, ...r } });
  return (
    <div class="form">
      {fixed && <p class="hint">这场已经开打，规矩下一场再改。</p>}
      <Choice label="打 A 不过" disabled={disabled} value={rules.ace} options={[[0, '三次退回 2'], [2, '三次退回 K'], [1, '一直打 A']]} onChange={(ace) => set({ ace })} />
      {rules.ace !== 1 && <Choice label="三次怎么算" disabled={disabled} value={rules.streak} options={[[false, '累计'], [true, '连续']]} onChange={(streak) => set({ streak })} />}
      <Choice label="报牌" disabled={disabled} value={rules.report} options={[[6, '剩 6 张'], [10, '剩 10 张'], [27, '一直看得到']]} onChange={(report) => set({ report })} />
      <Choice label="双下" disabled={disabled} value={rules.double} options={[[3, '升 3 级'], [4, '升 4 级']]} onChange={(double) => set({ double })} />
      <Choice label="级牌还贡" disabled={disabled} value={rules.giveLevel} options={[[false, '不可以'], [true, '可以']]} onChange={(giveLevel) => set({ giveLevel })} />
      <Choice label="每手时限" disabled={!onChange} value={settings.clock} options={[[0, '不限'], [60, '60 秒'], [30, '30 秒'], [15, '15 秒']]} onChange={(clock) => onChange?.({ ...settings, clock })} />
      <Choice label={t('出过的牌')} disabled={disabled} value={settings.recall} options={[['all', t('随时能翻看')], ['last', t('只看上一轮')], ['none', t('不能看')]]} onChange={(recall) => onChange?.({ ...settings, recall })} />
      <Choice label={t('打字聊天')} disabled={!onChange} value={settings.chat} options={[[true, t('可以')], [false, t('不可以')]]} onChange={(chat) => onChange?.({ ...settings, chat })} />
    </div>
  );
}

/** What differs from the usual rules, in a few words. */
export function gist({ rules, clock, recall, chat }: Settings): string {
  return [
    ['三次不过 A 退回 2', '一直打 A', '三次不过 A 退回 K'][rules.ace] + (rules.ace !== 1 && rules.streak !== RULES.streak ? '（连续算）' : ''),
    rules.report === 27 ? '张数一直看得到' : `剩 ${rules.report} 张报牌`,
    rules.double !== RULES.double && '双下升 4 级',
    rules.giveLevel && '级牌可以还贡',
    clock ? `每手 ${clock} 秒` : '不限时',
    recall !== 'all' && (recall === 'last' ? t('出过的牌只能看上一轮') : t('出过的牌不能翻看')),
    !chat && t('不打字聊天'),
  ].filter(Boolean).join(' · ');
}

function Skill({ scene, seat, choose, onClose }: { scene: Scene; seat: Seat; choose: (seat: Seat, level: Level) => void; onClose: () => void }) {
  const s = scene.seats[seat];
  if (s.kind !== 'robot') return null;
  const robots = ([0, 1, 2, 3] as Seat[]).filter((i) => scene.seats[i].kind === 'robot');
  return (
    <Sheet title={`${s.name}打得多好`} onClose={onClose}>
      <div class="skills" role="radiogroup" aria-label="本事">
        {SKILLS.map((l) => (
          <button type="button" role="radio" aria-checked={s.level === l} class={s.level === l ? 'on' : ''} onClick={() => (play('tap'), choose(seat, l))}><b>{LEVELS[l]}</b><span>{ABOUT[l]}</span></button>
        ))}
      </div>
      {robots.length > 1 && <Button class="alike" disabled={robots.every((i) => (scene.seats[i] as { level: Level }).level === s.level)} onClick={() => robots.forEach((i) => choose(i, s.level))}>机器人都用{LEVELS[s.level]}</Button>}
    </Sheet>
  );
}

export function Room({ scene }: { scene: Scene }) {
  const { table, link, door } = session.value!;
  const moving = useSignal<Seat | null>(null);
  const rules = useSignal(false);
  const opening = useSignal(false);
  /** The robot whose skill is being chosen. */
  const asked = useSignal<Seat | null>(null);
  const me = scene.me ?? 0;
  const stage = live.value;
  // In the real place the labels stand under the eggs, and wait until it is known where those are.
  const real = !!stage;
  const spots = stage && places.value;
  const act = useRef<(i: number) => void>(() => {});
  act.current = (i) => pick(((me + i) % 4) as Seat);
  useEffect(() => {
    if (!stage) return;
    stage.touches = { egg: (i) => act.current(i), miss: () => (moving.value = null) };
    return () => void (stage.touches = {});
  }, [stage]);
  const people = scene.seats.filter((s) => s.kind === 'person').length;

  const pick = (seat: Seat) => {
    if (table) {
      if (moving.value === null) moving.value = seat;
      else {
        if (moving.value !== seat) table.swap(moving.value, seat);
        moving.value = null;
      }
    } else if (scene.seats[seat].kind === 'robot') link.ask({ do: 'sit', seat });
  };
  return (
    <main class={`room ${real ? 'real' : ''}`}>
      <header class="slip-head slip" style={{ padding: 0 }}>
        <IconButton name="back" label="离开" onClick={leave} />
        <h1>{table ? (door ? '房间开着' : '摆桌子') : '等开局'}</h1>
        <IconButton name="gear" label="设置" onClick={() => (sheet.value = 'settings')} />
        {door && real && <button type="button" class="close-room" onClick={closeRoom}>关掉房间</button>}
      </header>
      <section class="places" aria-label="座位" style={real && !spots ? { visibility: 'hidden' } : undefined}>
        <div class="cloth" aria-hidden="true"><b>掼蛋</b></div>
        {([0, 1, 2, 3] as Seat[]).map((seat) => {
          const s = scene.seats[seat];
          const at = around(seat, me);
          return (
            <div class={`seat at${at} ${team(seat) === team(me) ? 'ours' : 'theirs'} ${moving.value === seat ? 'moving' : ''} ${moving.value !== null && moving.value !== seat ? 'target' : ''}`} key={seat} style={spots ? { left: `max(${spots.eggs[around(seat, me)].foot[0]}px, calc(var(--left) + 62px * var(--u)))`, top: `${spots.eggs[around(seat, me)].foot[1]}px` } : undefined}>
              <button type="button" class="sitter" onClick={() => pick(seat)} disabled={!table && s.kind === 'person'} aria-label={`${s.name}，${team(seat) === team(me) ? '我们一队' : '对家一队'}，${table ? '换座位' : '坐这里'}`}>
                <Avatar who={s} />
                <span><b>{seat !== scene.me ? s.name : /^(我|房主|牌友)$/.test(s.name) ? '你' : `${s.name}（你）`}</b><small>{moving.value !== null ? (moving.value === seat ? '换到哪里？' : '换到这里') : s.kind === 'robot' ? (table ? '机器人' : '坐这里') : tagOf(s) ?? (at === 0 ? ' ' : team(seat) === team(me) ? '你的队友' : '对手')}</small></span>
              </button>
              {s.kind === 'robot' && table && (
                <button type="button" class="skill" aria-label={`${s.name}的本事：${LEVELS[s.level]}，点一下换`} onClick={() => (play('tap'), (asked.value = seat))}>
                  {LEVELS[s.level]}<i aria-hidden="true">{SKILLS.map((l) => <u class={l <= s.level ? 'on' : ''} />)}</i>
                </button>
              )}
              {s.kind === 'robot' && !table && <span class="level">{LEVELS[s.level]}</span>}
              {s.kind === 'person' && table && !s.host && <Button kind="quiet" class="dismiss" onClick={() => table.dismiss(seat)}>请离座</Button>}
            </div>
          );
        })}
      </section>
      <aside>
        {door ? <Invitation /> : table && canHost() ? (
          <div class="offer">
            <p>朋友就在旁边？开个房间，他们用手机浏览器就能进来，不用装东西。</p>
            <Button disabled={opening.value} onClick={async () => {
              opening.value = true;
              await openRoom();
              opening.value = false;
            }}>开房间</Button>
            {roomFailed.value && <p class="lost-net">房间没开成。看看有没有连上 Wi-Fi，系统设置里有没有允许“掼蛋”使用本地网络。</p>}
          </div>
        ) : table ? (
          <p class="offer">点两个座位可以对调。在 Mac 或 iPhone 上装了掼蛋，就能开房间请朋友一起打。</p>
        ) : <p class="offer">等人到齐，开房间的朋友就开局。空着的位子由机器人来坐。</p>}
        <button type="button" class="gist" onClick={() => (rules.value = true)}><Icon name="book" /><span>{gist(scene.settings)}</span></button>
        {table && !real && <Button kind="main" class="begin" onClick={() => table.begin()}>{people > 1 ? `${people} 个人，开打` : '开打'}</Button>}
        {table && real && (
          <DiscButton class="begin" label={people > 1 ? `${people} 个人，开打` : '开打'} onClick={() => table.begin()} />
        )}
        {door && !real && <Button kind="quiet" onClick={closeRoom}>关掉房间</Button>}
      </aside>
      {table && asked.value !== null && <Skill scene={scene} seat={asked.value} choose={(seat, l) => table.robot(seat, l)} onClose={() => (asked.value = null)} />}
      {rules.value && <Sheet title="规矩" onClose={() => (rules.value = false)}><RulesForm settings={scene.settings} onChange={table ? (s) => table.set(s) : undefined} /></Sheet>}
    </main>
  );
}
