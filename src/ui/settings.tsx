import { useSignal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { version } from '../../package.json';
import { Phase } from '../engine/engine';
import { update } from '../pwa';
import { each, LANGS, t, zh, type Lang } from '../lang';
import { Button, Choice, Go, Group, Sheet, Switch } from './kit';
import { play } from '../audio';
import { onWay, missed, PLACES_, thumb } from './place';
import { NameField } from './home';
import { canReplace, Replace } from './replace';
import { alone, reviewNow } from '../practice/session';
import { Licenses } from './licenses';
import { RecordSheet } from './book';
import { RoomSheet } from './invite';
import { Safety } from './safety';
import { excluded } from '../mutes';
import { Privacy } from './privacy';
import { RulesForm } from './rules';
import { company, Together } from './together';
import type { Settings as TableSettings } from '../table/protocol';
import { HandChoices } from './sorter';
import { canHost, failed, giveUp, invite, mayLeave, prefer, prefs, roomFailed, session, setup, sheet } from './state';
import { SkillSheet } from './room';
import './settings.css';

/** All places in one row. Where they do not fit it slides, and begins at the chosen one. */
function Places() {
  const row = useRef<HTMLDivElement>(null);
  const { place } = prefs.value;
  useLayoutEffect(() => {
    const on = row.current!.querySelector<HTMLElement>('.on');
    if (on) row.current!.scrollLeft = on.offsetLeft - (row.current!.clientWidth - on.offsetWidth) / 2;
  }, []);
  return (
    <>
      <div class="choice where" role="radiogroup" aria-label={t('地方')} ref={row}>
        {PLACES_.map(([id, name]) => (
          <button type="button" role="radio" aria-checked={place === id} class={place === id ? 'on' : ''} onClick={() => (play('tap'), prefer({ place: id }))}>
            <img src={thumb(id)} alt="" draggable={false} /><span>{name}</span>
            {onWay.value?.id === id && <i style={{ '--p': onWay.value.share }} role="progressbar" aria-label={t('正在过去')} />}
          </button>
        ))}
      </div>
      {missed.value && <p class="not-there" role="status">{t('“{name}”还没下载过，连上网再去。', { name: PLACES_.find(([id]) => id === missed.value)![1] })}</p>}
    </>
  );
}

/** Where each part begins, to go there with one touch. What is long enough to be looked for has such a line above it. */
const PARTS = each(() => ({ place: t('地方'), play: t('打牌'), face: t('牌面'), hand: t('理牌'), sound: t('声音'), view: t('画面') }));
type Part = keyof typeof PARTS;
function Parts() {
  const bar = useRef<HTMLElement>(null);
  const at = useSignal<Part | null>(null);
  /** Until then the page is on its way to where one wanted to go. */
  const going = useRef(0);
  const body = () => bar.current!.closest<HTMLElement>('.body')!;
  const of = (id: string) => body().querySelector<HTMLElement>(`[data-part="${id}"]`);
  const all = (Object.keys(PARTS) as Part[]).filter((id) => id !== 'place' || !prefs.value.flat);
  useEffect(() => {
    const box = body();
    // the one that was asked for, as long as it can be seen; otherwise the first under the line
    const look = () => {
      if (performance.now() < going.current) return;
      const top = bar.current!.offsetTop + bar.current!.offsetHeight;
      const seen = (id: string) => { const e = of(id); return !!e && e.offsetTop + e.offsetHeight > top + 12 && e.offsetTop < box.scrollTop + box.clientHeight - 30; };
      if (!at.peek() || !seen(at.peek()!)) at.value = all.find(seen) ?? null;
    };
    look();
    box.addEventListener('scroll', look, { passive: true });
    return () => box.removeEventListener('scroll', look);
  }, [prefs.value.flat]);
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

/** What is one's own. */
function Own({ playing }: { playing: boolean }) {
  const p = prefs.value;
  return (
    <>
      <Group class="own-line"><NameField still={playing} />{!playing && <Go onClick={() => (sheet.value = 'record')}>{t('战绩')}</Go>}</Group>
      <Parts />
      {!p.flat && <section class="group" data-part="place"><h3>{t('地方')}</h3><Places /></section>}
      <div class="own">
        <Group part="play" title={t('打牌')}>
          <Choice label={t('要不起时')} value={p.skip} options={[[false, t('自己点')], [true, t('自动不出')]]} onChange={(skip) => prefer({ skip })} />
          <Choice label={t('轮到我没动')} value={p.recall} options={[[false, t('只响一声')], [true, t('再叫一次')]]} onChange={(recall) => prefer({ recall })} />
          <Choice label={t('拆炸弹')} value={p.careful} options={[[false, t('直接出')], [true, t('先问一声')]]} onChange={(careful) => prefer({ careful })} />
          {!p.flat && <Switch label={t('上划出牌')} note={t('选好牌，往桌上快划一下就出')} value={p.swipe} onChange={(swipe) => prefer({ swipe })} />}
          <Choice label={t('出牌键')} value={p.lefty} options={[[true, t('在左')], [false, t('在右')]]} onChange={(lefty) => prefer({ lefty })} />
        </Group>
        <Group part="face" title={t('牌面')}>
          <Choice label={t('手牌大小')} value={p.big} options={[[false, t('正常')], [true, t('大一些')]]} onChange={(big) => prefer({ big })} />
          <Choice label={t('花色')} value={p.four} options={[[false, t('两种颜色')], [true, t('四种颜色')]]} onChange={(four) => prefer({ four })} />
          <Choice label={t('大小王')} value={p.jokers ?? p.lang} options={[['zh' as Lang, zh('大王')], ['en' as Lang, 'JOKER']]} onChange={(jokers) => prefer({ jokers })} />
        </Group>
        <Group part="hand" title={t('理牌')}>
          <HandChoices />
        </Group>
        <Group part="sound" title={t('声音')}>
          <Choice label={t('音量')} value={p.sound} options={[[0, t('关')], [0.4, t('轻')], [0.8, t('正常')]]} onChange={(sound) => prefer({ sound })} />
          <Choice label={t('念牌')} value={p.voice} options={[[0, t('不念')], [1, t('只念张数')], [2, t('每手都念')]]} onChange={(voice) => prefer({ voice })} />
          <Switch label={t('周围的声音')} value={p.air} onChange={(air) => prefer({ air })} />
          <Choice label={t('背景音乐')} value={p.music} options={[[0, t('关')], [0.5, t('轻')], [0.8, t('正常')]]} onChange={(music) => prefer({ music })} />
        </Group>
        <Group part="view" title={t('画面和语言')}>
          <Choice label={t('画面')} value={p.flat ? 'flat' : p.drive} options={[['auto', t('自动')], ['save', t('省电')], ['full', t('高清')], ['flat', t('简洁')]]} onChange={(x) => prefer(x === 'flat' ? { flat: true } : { flat: false, drive: x })}
            note={p.flat ? t('平面的牌桌，旧手机也顺') : { auto: '', save: t('没那么细，少耗电'), full: t('最细，多耗电') }[p.drive]} />
          {/* in every language's own words, for whoever cannot read the one that is on */}
          <Choice label={p.lang === 'en' ? 'Language' : `${t('语言')} Language`} value={p.lang} options={Object.entries(LANGS).map(([id, l]) => [id as Lang, l.name])} onChange={(lang) => prefer({ lang })} />
        </Group>
      </div>
      {update.value && <Button kind="main" onClick={() => update.value!()}>{t('有新版本，换上')}</Button>}
      <p class="fine">{t('掼蛋')} {version} · {t('没有账号，没有广告。牌局保存在本机。')}<span class="keys"><br />{t('键盘：按点数选牌，或用方向键和空格，回车出牌，P 不出，H 提示。')}</span></p>
      <Privacy controls={!session.value} />
      <Licenses />
    </>
  );
}

export function Settings() {
  const p = prefs.value;
  const s = session.value;
  const scene = s?.link.scene.value;
  const playing = scene?.look;
  const close = () => (sheet.value = null);
  const common = sheet.value === 'rules';
  // each side begins at its top
  useLayoutEffect(() => {
    for (const x of document.querySelectorAll('.settings .body')) x.scrollTop = 0;
  }, [common]);
  if (sheet.value === 'safety' && scene) return <Safety scene={scene} onClose={close} />;
  if (sheet.value === 'together') return <Together />;
  if (sheet.value === 'record') return <RecordSheet />;
  if (sheet.value === 'replace' && s?.table && playing) return <Replace scene={scene!} onClose={close} />;
  if (sheet.value === 'skill' && s?.table) return <SkillSheet onClose={close} />;
  if (sheet.value === 'invite' && s?.door) return <RoomSheet onClose={close} />;
  // the one who deals chooses for the table; at home, for the next one
  // at home that is a table of four: how many play is chosen in the room
  const next = setup.value.settings;
  const settings = scene?.settings ?? { ...next, rules: { ...next.rules, people: 4 } };
  const change = !s ? (x: TableSettings) => (setup.value = { ...setup.value, settings: { ...x, rules: { ...x.rules, people: next.rules.people } } }) : s.table ? (x: TableSettings) => s.table!.set(x) : undefined;
  const safety = scene && (scene.seats.some((x, i) => x.kind === 'person' && i !== scene.me) || (s?.door && excluded.value.size > 0)) && (
    <Go onClick={() => (sheet.value = 'safety')}>{t('屏蔽玩家')}</Go>
  );
  const side = (of: 'settings' | 'rules', name: string, about: string) => {
    const on = common === (of === 'rules');
    return <button type="button" role="tab" aria-selected={on} class={on ? 'on' : ''} onClick={() => (play('tap'), (sheet.value = of))}><b>{name}</b><small>{about}</small></button>;
  };
  return (
    <Sheet title={playing ? t('菜单') : t('设置')} onClose={close} class="settings" head={
      <div class="sides-of" role="tablist">
        {side('settings', t('只管自己'), t('只改这台设备'))}
        {side('rules', t('全桌一样'), !s ? t('下一桌照这样打') : s.table ? t('你来定，大家都一样') : t('房主定的，大家都一样'))}
      </div>
    }>
      {playing && !common && (
        <>
        <Group class="menu">
          {s!.table && canReplace(scene!) && <Go onClick={() => (sheet.value = 'replace')} note={t('有人走了，让朋友顶上')}>{t('换人')}</Go>}
          {s!.table && canHost() && (s!.door ? <Go onClick={invite} note={t('发给朋友，来了先排队，有空位就坐')}>{t('房间链接')}</Go> : <Go onClick={invite}>{t('请朋友进来')}</Go>)}
          {company.value && <Go onClick={() => (sheet.value = 'together')} note={t('只让一台出声，不会有回声')}>{t('同一个屋里？')}</Go>}
          {safety}
          <Go leaves onClick={() => (close(), mayLeave())}>{s!.table && playing.phase !== Phase.MatchOver ? t('离开，下回接着打') : t('离开')}</Go>
        </Group>
        <Group class="menu">
          {alone.value && (playing.phase >= Phase.RoundOver || s!.link.scene.value!.settings.recall === 'all') && playing.log.length > 0 && <Go onClick={() => (close(), reviewNow())}>{playing.phase >= Phase.RoundOver ? t('回看这一副') : t('停一下，回看这一副')}</Go>}
          {s!.table && scene!.seats.some((x) => x.kind === 'robot') && <Go onClick={() => (sheet.value = 'skill')}>{t('机器人打得多好')}</Go>}
          {s!.table && <Go onClick={() => (giveUp(s!.table!), close())}>{playing.phase === Phase.MatchOver ? t('换座位，改规矩') : t('不打了，回去换座位')}</Go>}
          <Go onClick={() => (sheet.value = 'record')}>{t('战绩')}</Go>
        </Group>
        </>
      )}
      {!playing && !common && safety && <Group class="menu">{safety}</Group>}
      {playing && !common && roomFailed.value && !s!.door && <p class="lost-net">{failed()}</p>}
      {common ? (
        <>
          {playing && <p class="hint">{s!.table ? t('这场已经开打，只有时限和打字还能改，别的下一场再改。') : t('这场已经开打。')}</p>}
          <RulesForm key={`${!!s}`} settings={settings} fixed={!!playing} onChange={change}>
            {/* they think on the device that deals */}
            {change && settings.rules.people === 4 && <Choice label={t('机器人出牌')} value={p.tempo} options={[[1.7, t('慢')], [1, t('正常')], [0.45, t('快')]]} onChange={(tempo) => prefer({ tempo })} />}
          </RulesForm>
        </>
      ) : <Own playing={!!playing} />}
    </Sheet>
  );
}
