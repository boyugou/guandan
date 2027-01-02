import { useSignal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { version } from '../../package.json';
import { Phase } from '../engine/engine';
import { update } from '../pwa';
import { each, LANGS, t } from '../lang';
import { buzz, canBuzz } from './buzz';
import { arrows, Button, Choice, Go, Group, Sheet, Switch } from './kit';
import { Languages } from './languages';
import { play } from '../audio';
import { PictureChoices } from './picture';
import { NameField } from './home';
import { Ending } from './ending';
import { connected, Lines } from './lines';
import { Removed } from './removed';
import { Give } from './handover';
import { canGive } from './lending';
import { Contact, Report, REPORT_TO } from './report';
import { canReplace, Replace } from './replace';
import { canMove, Seats } from './seats';
import { Shared } from './share';
import { alone, reviewNow } from '../practice/session';
import { Licenses } from './licenses';
import { ORDER, Reset } from './reset';
import { RecordSheet } from './book';
import { RoomSheet } from './invite';
import { Safety } from './safety';
import { Privacy } from './privacy';
import { RulesForm } from './rules';
import { company, Together } from './together';
import type { Settings as TableSettings } from '../table/protocol';
import { endsAfter, mayGoOn } from '../table/settings';
import { levelName, levelOf, team } from './words';
import { HandChoices } from './sorter';
import { canHost, canOpenWeb, failed, giveUp, goOnlineBy, invite, mayLeave, online, prefer, prefs, queue, roomFailed, session, settings, setup, sheet, side, type Side } from './state';
import { SkillSheet } from './room';

/** One of them is always marked: of a number that is none of them, such as an older version kept, the nearest. Only 0 is off. */
const nearest = (x: number, all: number[]) => x && all.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a));

/** Where each part begins, to go there with one touch. What is long enough to be looked for has such a line above it. */
const PARTS = each(() => ({ sound: t('声音'), play: t('出牌'), hand: t('手牌'), view: t('画面'), net: t('联机') }));
type Part = keyof typeof PARTS;
function Parts() {
  const bar = useRef<HTMLElement>(null);
  const at = useSignal<Part | null>(null);
  /** Until then the page is on its way to where one wanted to go. */
  const going = useRef(0);
  const body = () => bar.current!.closest<HTMLElement>('.body')!;
  const of = (id: string) => body().querySelector<HTMLElement>(`[data-part="${id}"]`);
  const all = (Object.keys(PARTS) as Part[]).filter((id) => id !== 'net' || canOpenWeb());
  useEffect(() => {
    const box = body();
    // the one that was asked for, as long as it can be seen; otherwise the first under the line
    const look = () => {
      if (!bar.current || performance.now() < going.current) return;
      const top = bar.current!.offsetTop + bar.current!.offsetHeight;
      const seen = (id: string) => { const e = of(id); return !!e && e.offsetTop + e.offsetHeight > top + 12 && e.offsetTop < box.scrollTop + box.clientHeight - 30; };
      if (!at.peek() || !seen(at.peek()!)) at.value = all.find(seen) ?? null;
    };
    look();
    box.addEventListener('scroll', look, { passive: true });
    return () => box.removeEventListener('scroll', look);
  }, []);
  const go = (id: Part) => {
    play('tap');
    at.value = id;
    going.current = performance.now() + 900;
    const e = of(id)!;
    body().scrollTo({ top: e.offsetTop - bar.current!.offsetHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    e.classList.remove('here');
    void e.offsetWidth;
    e.classList.add('here');
  };
  return <nav class="parts" ref={bar} aria-label={t('设置')}>{all.map((id) => <button type="button" aria-current={at.value === id} class={at.value === id ? 'on' : ''} onClick={() => go(id)}>{PARTS[id]}</button>)}</nav>;
}

/** What is one's own. In a match the sound comes first: one wants it at once then, and a name hardly ever. */
function Own({ playing }: { playing: boolean }) {
  const p = prefs.value;
  /** How the room that one is in was entered. */
  const now = (session.value?.way ?? session.value?.door?.web.value)?.allowDirect;
  const me = (
    <Group class="own-line" title={playing ? t('昵称和语言') : undefined}>
      <NameField still={playing} />
      {/* readable also for whoever does not know the language that is on */}
      <Go value={LANGS[p.lang].name} onClick={() => (sheet.value = 'lang')}>{p.lang === 'en' ? 'Language' : `${t('语言')} Language`}</Go>
      {!playing && <Go onClick={() => (sheet.value = 'record')}>{t('战绩')}</Go>}
      {!playing && <Players />}
      {!playing && others() && canGive() && <Go onClick={() => (sheet.value = 'give')}>{t('移交房间')}</Go>}
      {!playing && <Online />}
    </Group>
  );
  return (
    <>
      {!playing && me}
      <Parts />
      <div class="own">
        <Group part="sound" title={t('声音')}>
          <Choice label={t('音效音量')} value={nearest(p.sound, [0.4, 0.8])} options={[[0, t('关')], [0.4, t('轻')], [0.8, t('正常')]]} onChange={(sound) => prefer({ sound })} note={p.sound ? t('包括语音和环境音') : t('语音和环境音也已关闭')} />
          <Choice label={t('背景音乐')} value={nearest(p.music, [0.5, 0.8])} options={[[0, t('关')], [0.5, t('轻')], [0.8, t('正常')]]} onChange={(music) => prefer({ music })} />
          <Choice label={t('出牌语音')} disabled={!p.sound} value={p.voice} options={[[0, t('关')], [1, t('只报剩余张数')], [2, t('报每手牌')]]} onChange={(voice) => prefer({ voice })} />
          <Switch label={t('快捷短句配音')} disabled={!p.sound} value={p.phrases} onChange={(phrases) => prefer({ phrases })} />
          <Switch label={t('环境音')} disabled={!p.sound} value={p.air} onChange={(air) => prefer({ air })} />
          {canBuzz && <Switch label={t('振动提醒')} note={t('再次提醒时振动；音效关闭时，轮到你就振动')} value={p.buzz} onChange={(on) => (prefer({ buzz: on }), buzz(60))} />}
          <Reset part={t('声音')} of={['sound', 'music', 'voice', 'phrases', 'air', 'buzz']} />
        </Group>
        <Group part="play" title={t('出牌')}>
          <Switch label={t('自动不出')} note={t('没有牌能压过时，不用点“不出”')} value={p.skip} onChange={(skip) => prefer({ skip })} />
          <Switch label={t('拆炸弹前确认')} note={t('出牌会拆开炸弹时，先问一次')} value={p.careful} onChange={(careful) => prefer({ careful })} />
          <Switch label={t('再次提醒')} note={t('和好友一起玩时，轮到你后一直没有操作，就再提醒一次')} value={p.recall} onChange={(recall) => prefer({ recall })} />
          {!p.flat && <Switch label={t('上划出牌')} note={t('选好牌后，向牌桌快速滑动即可出牌')} value={p.swipe} onChange={(swipe) => prefer({ swipe })} />}
          <Choice label={t('出牌按钮')} value={p.lefty} options={[[true, t('在左')], [false, t('在右')]]} onChange={(lefty) => prefer({ lefty })} />
          <Reset part={t('出牌')} of={['skip', 'careful', 'recall', 'swipe', 'lefty']} />
        </Group>
        <Group part="hand" title={t('手牌')}>
          <Switch label={t('大号手牌')} value={p.big} onChange={(big) => prefer({ big })} />
          <Switch label={t('四色花色')} note={t('梅花绿色，方块蓝色')} value={p.four} onChange={(four) => prefer({ four })} />
          <HandChoices />
          <Reset part={t('手牌')} of={['big', 'four', 'jokers', ...ORDER, 'shape', 'gap', 'stay', 'begin']} />
        </Group>
        <PictureChoices />
        {/* the answer to the question that comes before one goes online: kept apart from what can be set back */}
        {canOpenWeb() && <Group part="net" title={t('网上联机')}>
          <Choice label={t('连接方式')} value={online.value ?? 'ask'} options={[['direct', t('直接连接')], ['relay', t('只用中转')], ['ask', t('先询问')]]} onChange={(way) => goOnlineBy(way === 'ask' ? null : way)}
            note={[{ direct: t('可以语音，同桌可能看到你的 IP 地址'), relay: t('不能语音，可能慢一些'), ask: '' }[online.value ?? 'ask'], now !== undefined && online.value && now !== (online.value === 'direct') && t('下次进入房间时生效')].filter(Boolean).join(' · ')} />
        </Group>}
      </div>
      {playing && me}
      {update.value && <Button kind="main" onClick={() => update.value!()}>{t('更新到新版本')}</Button>}
      <Group title={t('关于')}>
        <Privacy controls={!session.value} />
        <Contact />
        <Licenses />
      </Group>
      <p class="fine">{t('掼蛋')} {version} · {t('没有账号，没有广告。牌局保存在本机。')}<span class="keys"><br />{t('键盘：按点数选牌，或用方向键和空格，回车出牌，P 不出，H 提示。')}</span></p>
    </>
  );
}

/** Somebody else is there, or was sent away. */
const others = () => {
  const s = session.value;
  const scene = s?.link.scene.value;
  return !!scene && (scene.seats.some((x, i) => x.kind === 'person' && i !== scene.me) || !!s!.table?.removed().length);
};
/** Whom one does not want to hear. */
function Players() {
  return others() ? <Go onClick={() => (sheet.value = 'safety')}>{t('屏蔽玩家')}</Go> : null;
}
/** Wanted less often. */
function Online() {
  if (!others()) return null;
  return (
    <>
      {REPORT_TO && <Go onClick={() => (sheet.value = 'report')}>{t('举报玩家')}</Go>}
      {connected() && <Go onClick={() => (sheet.value = 'lines')}>{t('连接状态')}</Go>}
    </>
  );
}

/** What one does in a match, and not what one sets. */
function Match({ close }: { close: () => void }) {
  const s = session.value!;
  const scene = s.link.scene.value!;
  const look = scene.look!;
  const me = scene.me === null ? null : scene.seats[scene.me];
  return (
    <>
      <Group class="menu">
        {canMove(scene) && <Go onClick={() => (sheet.value = 'seats')}>{t('换座位')}</Go>}
        {s.table && look.phase === Phase.MatchOver && queue.value.length > 0 && s.table.losers > 0 && <Go onClick={() => (s.table!.rotate(), close())} note={t('{names}正在排队', { names: queue.value.join(t('、')) })}>{t('输方让座给排队的好友')}</Go>}
        {s.table && canReplace(scene) && <Go onClick={() => (sheet.value = 'replace')} note={t('让另一位好友接替座位')}>{t('换人')}</Go>}
        {s.table && canHost() && (s.door ? <Go onClick={invite} note={t('好友加入后先排队，有空座位时入座')}>{t('邀请好友')}</Go> : <Go onClick={invite}>{t('邀请好友')}</Go>)}
        {scene.seats.length > 4 && me?.kind === 'person' && !me.auto && look.phase < Phase.RoundOver && <Go onClick={() => (s.link.ask({ do: 'auto', on: true }), close())} note={t('由机器人替你出牌，随时可以取消')}>{t('托管')}</Go>}
        {canGive() && <Go onClick={() => (sheet.value = 'give')} note={t('由好友管理房间，你可以先离开')}>{t('移交房间')}</Go>}
        {company.value && <Go onClick={() => (sheet.value = 'together')} note={t('坐在一起时，只用一台设备播放声音')}>{t('避免回声')}</Go>}
        <Players />
        <Go leaves onClick={() => (close(), mayLeave())}>{s.table && look.phase !== Phase.MatchOver ? t('保存并离开') : t('离开')}</Go>
      </Group>
      <Group class="menu">
        {alone.value && (look.phase >= Phase.RoundOver || scene.settings.recall === 'all') && look.log.length > 0 && <Go onClick={() => (close(), reviewNow())}>{look.phase >= Phase.RoundOver ? t('复盘这一副') : t('暂停并复盘这一副')}</Go>}
        <Online />
        <Go onClick={() => (sheet.value = 'record')}>{t('战绩')}</Go>
        {s.table && endsAfter(scene.settings, look) !== null && <Go still onClick={() => (s.table!.finish(true), close())}>{look.phase === Phase.RoundOver ? t('再打一副就结束') : t('打完这一副就结束')}</Go>}
        {s.table && mayGoOn(scene.settings, look) && <Go still onClick={() => (s.table!.finish(false), close())}>{t('不提前结束，继续打')}</Go>}
        {s.table && <Go onClick={() => (look.phase === Phase.MatchOver ? (giveUp(s.table!), close()) : void (sheet.value = 'end'))} note={t('更换座位、机器人和规则')}>{look.phase === Phase.MatchOver ? (s.door ? t('返回好友对战') : t('返回人机对战')) : s.door ? t('结束牌局，返回好友对战') : t('结束牌局，返回人机对战')}</Go>}
      </Group>
      {roomFailed.value && !s.door && <p class="lost-net">{failed()}</p>}
    </>
  );
}

/** What the whole table has in common. Whoever deals chooses it; at home it is for the next match. */
function Common() {
  const s = session.value;
  const scene = s?.link.scene.value;
  const settings = scene?.settings ?? setup.value.settings;
  const change = !s ? (x: TableSettings) => (setup.value = { ...setup.value, settings: x }) : s.table ? (x: TableSettings) => s.table!.set(x) : undefined;
  const n = scene?.seats.length ?? settings.rules.people;
  const levels = s?.table ? scene!.seats.flatMap((x) => (x.kind === 'robot' ? [levelOf(x.level, n)] : [])) : [];
  return (
    <RulesForm key={`${!!s}`} settings={settings} look={scene?.look} us={team(scene?.me ?? 0)} onChange={change} robots={change && (
      <>
        {levels.length > 0 && <Go onClick={() => (sheet.value = 'skill')} value={levels.every((l) => l === levels[0]) ? levelName(levels[0], n) : t('各不相同')}>{t('水平')}</Go>}
        {/* they think on the device that deals */}
        <Choice label={t('出牌速度')} value={nearest(prefs.value.tempo, [0.45, 1, 1.7])} options={[[1.7, t('慢')], [1, t('正常')], [0.45, t('快')]]} onChange={(tempo) => prefer({ tempo })} />
      </>
    )} />
  );
}

export function Settings() {
  const s = session.value;
  const scene = s?.link.scene.value;
  const playing = !!scene?.look;
  const close = () => (sheet.value = null);
  const at: Side = side.value === 'match' && !playing ? 'own' : side.value;
  // each side begins at its top
  useLayoutEffect(() => {
    for (const x of document.querySelectorAll('.settings .body')) x.scrollTop = 0;
  }, [at]);
  if (sheet.value === 'safety' && scene) return <Safety scene={scene} onClose={close} />;
  if (sheet.value === 'together') return <Together />;
  if (sheet.value === 'record') return <RecordSheet />;
  if (sheet.value === 'lang') return <Languages />;
  if (sheet.value === 'replace' && s?.table && playing) return <Replace scene={scene!} onClose={close} />;
  if (sheet.value === 'give' && scene && canGive()) return <Give scene={scene} onClose={close} />;
  if (sheet.value === 'report' && REPORT_TO) return <Report onClose={close} />;
  if (sheet.value === 'lines' && s) return <Lines onClose={close} />;
  if (sheet.value === 'removed' && s?.table) return <Removed onClose={close} />;
  if (sheet.value === 'picture' && scene?.look) return <Shared scene={scene} onClose={close} />;
  if (sheet.value === 'seats') {
    if (playing && canMove(scene!)) return <Seats scene={scene!} onClose={close} />;
    // the next round has begun
    queueMicrotask(close);
    return null;
  }
  if (sheet.value === 'end' && s?.table && playing) return <Ending onEnd={() => (giveUp(s.table!), close())} onClose={close} />;
  if (sheet.value === 'skill' && s?.table) return <SkillSheet onClose={() => settings()} />;
  if (sheet.value === 'invite' && s?.door) return <RoomSheet onClose={close} />;
  const tab = (of: Side, name: string, about?: string) => (
    <button type="button" role="tab" id={`side-${of}`} aria-controls="side" aria-selected={at === of} tabIndex={at === of ? 0 : -1} class={at === of ? 'on' : ''} onClick={() => (play('tap'), (side.value = of))}><b>{name}</b>{about && <small>{about}</small>}</button>
  );
  return (
    <Sheet title={playing ? t('菜单') : t('设置')} onClose={close} class="settings" head={
      <div class={`sides-of ${playing ? 'three' : ''}`} role="tablist" onKeyDown={arrows}>
        {playing && tab('match', t('牌局'))}
        {tab('own', t('个人设置'), playing ? undefined : t('只对本机生效'))}
        {tab('room', t('房间设置'), playing ? undefined : !s ? t('用于下一场') : s.table ? t('由你设置，对所有人生效') : t('由房主设置，对所有人生效'))}
      </div>
    }>
      <div id="side" role="tabpanel" aria-labelledby={`side-${at}`}>{at === 'match' ? <Match close={close} /> : at === 'own' ? <Own playing={playing} /> : <Common />}</div>
    </Sheet>
  );
}
