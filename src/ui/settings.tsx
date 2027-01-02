import { useSignal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { version } from '../../package.json';
import { Phase } from '../engine/engine';
import { update } from '../pwa';
import { each, LANGS, t } from '../lang';
import { buzz, canBuzz } from './buzz';
import { habit } from './hand';
import { arrows, Button, Choice, Go, Group, Sheet, Switch } from './kit';
import { Languages } from './languages';
import { play } from '../audio';
import { onWay, missed, PLACES_, thumb } from './place';
import { NameField } from './home';
import { Ending } from './ending';
import { canReplace, Replace } from './replace';
import { alone, reviewNow } from '../practice/session';
import { Licenses } from './licenses';
import { RecordSheet } from './book';
import { RoomSheet } from './invite';
import { RulesForm } from './rules';
import { company, Together } from './together';
import type { Settings as TableSettings } from '../table/protocol';
import { LEVELS } from './words';
import { HandChoices } from './sorter';
import { canHost, DEFAULTS, failed, giveUp, invite, mayLeave, prefer, prefs, roomFailed, session, settings, setup, sheet, side, type Prefs, type Side } from './state';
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
      <div class="choice where" role="radiogroup" aria-label={t('场景')} ref={row}>
        {PLACES_.map(([id, name]) => (
          <button type="button" role="radio" aria-checked={place === id} class={place === id ? 'on' : ''} onClick={() => (play('tap'), prefer({ place: id }))}>
            <img src={thumb(id)} alt="" draggable={false} /><span>{name}</span>
            {onWay.value?.id === id && <i style={{ '--p': onWay.value.share }} role="progressbar" aria-label={t('正在加载场景')} />}
          </button>
        ))}
      </div>
      {missed.value && <p class="not-there" role="status">{t('场景“{name}”还没有下载。请连接网络后再选。', { name: PLACES_.find(([id]) => id === missed.value)![1] })}</p>}
    </>
  );
}

/** Where each part begins, to go there with one touch. What is long enough to be looked for has such a line above it. */
const PARTS = each(() => ({ sound: t('声音'), play: t('出牌'), hand: t('手牌'), view: t('画面') }));
type Part = keyof typeof PARTS;
function Parts() {
  const bar = useRef<HTMLElement>(null);
  const at = useSignal<Part | null>(null);
  /** Until then the page is on its way to where one wanted to go. */
  const going = useRef(0);
  const body = () => bar.current!.closest<HTMLElement>('.body')!;
  const of = (id: string) => body().querySelector<HTMLElement>(`[data-part="${id}"]`);
  const all = Object.keys(PARTS) as Part[];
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

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** How the cards are arranged: what is done to the hand at once, and is taken back there like everything else. */
const ORDER: (keyof Prefs)[] = ['arrange', 'taste', 'rising', 'levels', 'front'];
function put(to: Partial<Prefs>) {
  const all = Object.entries(to) as [keyof Prefs, unknown][];
  const order = all.filter(([k]) => ORDER.includes(k));
  prefer(Object.fromEntries(all.filter(([k]) => !ORDER.includes(k))));
  if (order.some(([k, v]) => !same(v, prefs.peek()[k]))) habit(Object.fromEntries(order));
}
const some = (of: (keyof Prefs)[], from: Prefs) => Object.fromEntries(of.map((k) => [k, from[k]])) as Partial<Prefs>;
/** At the end of a part, where anything in it is not as it was at first. What it did can be taken back while one is still there. */
function Reset({ of, part }: { of: (keyof Prefs)[]; part: string }) {
  const was = useSignal<Partial<Prefs> | null>(null);
  const changed = of.some((k) => !same(prefs.value[k], DEFAULTS[k]));
  if (!changed && !was.value) return null;
  // one button for both: whoever pressed it stays on it
  return (
    <Go still aria-label={changed ? t('{part}：恢复默认设置', { part }) : t('{part}：撤销恢复默认设置', { part })} value={changed ? undefined : t('撤销')}
      onClick={() => {
        if (!changed) return put(was.value!), void (was.value = null);
        was.value = some(of, prefs.peek());
        put(some(of, DEFAULTS));
      }}>
      {changed ? t('恢复默认设置') : t('已恢复默认设置')}
    </Go>
  );
}

/** What is one's own. In a match the sound comes first: one wants it at once then, and a name hardly ever. */
function Own({ playing }: { playing: boolean }) {
  const p = prefs.value;
  const me = (
    <Group class="own-line" title={playing ? t('名字和语言') : undefined}>
      <NameField still={playing} />
      {/* readable also for whoever does not know the language that is on */}
      <Go value={LANGS[p.lang].name} onClick={() => (sheet.value = 'lang')}>{p.lang === 'en' ? 'Language' : `${t('语言')} Language`}</Go>
      {!playing && <Go onClick={() => (sheet.value = 'record')}>{t('战绩')}</Go>}
    </Group>
  );
  return (
    <>
      {!playing && me}
      <Parts />
      <div class="own">
        <Group part="sound" title={t('声音')}>
          <Choice label={t('音效音量')} value={p.sound} options={[[0, t('关')], [0.4, t('轻')], [0.8, t('正常')]]} onChange={(sound) => prefer({ sound })} note={p.sound ? t('包括语音和环境音') : t('语音和环境音也已关闭')} />
          <Choice label={t('背景音乐')} value={p.music} options={[[0, t('关')], [0.5, t('轻')], [0.8, t('正常')]]} onChange={(music) => prefer({ music })} />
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
        <Group part="view" title={t('画面')}>
          <Choice label={t('画面')} value={p.flat ? 'flat' : p.drive} options={[['auto', t('自动')], ['save', t('省电')], ['full', t('高清')], ['flat', t('简洁')]]} onChange={(x) => prefer(x === 'flat' ? { flat: true } : { flat: false, drive: x })}
            note={p.flat ? t('平面牌桌，适合较旧的手机') : { auto: '', save: t('降低画质，减少耗电'), full: t('画质最高，耗电较多') }[p.drive]} />
          <Reset part={t('画面')} of={['flat', 'drive', 'place']} />
        </Group>
        {!p.flat && <Group title={t('场景')} class="places-of"><Places /></Group>}
      </div>
      {playing && me}
      {update.value && <Button kind="main" onClick={() => update.value!()}>{t('更新到新版本')}</Button>}
      <p class="fine">{t('掼蛋')} {version} · {t('没有账号，没有广告。牌局保存在本机。')}<span class="keys"><br />{t('键盘：按点数选牌，或用方向键和空格，回车出牌，P 不出，H 提示。')}</span></p>
      <Licenses />
    </>
  );
}

/** What one does in a match, and not what one sets. */
function Match({ close }: { close: () => void }) {
  const s = session.value!;
  const scene = s.link.scene.value!;
  const look = scene.look!;
  return (
    <>
      <Group class="menu">
        {s.table && canReplace(scene) && <Go onClick={() => (sheet.value = 'replace')} note={t('让另一位好友接替座位')}>{t('换人')}</Go>}
        {s.table && canHost() && (s.door ? <Go onClick={invite} note={t('好友加入后先排队，有空座位时入座')}>{t('邀请好友')}</Go> : <Go onClick={invite}>{t('邀请好友')}</Go>)}
        {company.value && <Go onClick={() => (sheet.value = 'together')} note={t('坐在一起时，只用一台设备播放声音')}>{t('避免回声')}</Go>}
        {alone.value && (look.phase >= Phase.RoundOver || scene.settings.recall === 'all') && look.log.length > 0 && <Go onClick={() => (close(), reviewNow())}>{look.phase >= Phase.RoundOver ? t('复盘这一副') : t('暂停并复盘这一副')}</Go>}
        <Go onClick={() => (sheet.value = 'record')}>{t('战绩')}</Go>
      </Group>
      <Group class="menu">
        {s.table && <Go onClick={() => (look.phase === Phase.MatchOver ? (giveUp(s.table!), close()) : void (sheet.value = 'end'))} note={t('更换座位、机器人和规则')}>{look.phase === Phase.MatchOver ? (s.door ? t('返回好友对战') : t('返回人机对战')) : s.door ? t('结束牌局，返回好友对战') : t('结束牌局，返回人机对战')}</Go>}
        <Go leaves onClick={() => (close(), mayLeave())}>{s.table && look.phase !== Phase.MatchOver ? t('保存并离开') : t('离开')}</Go>
      </Group>
      {roomFailed.value && !s.door && <p class="lost-net">{failed()}</p>}
    </>
  );
}

/** What the whole table has in common. Whoever deals chooses it; at home it is for the next match. */
function Common() {
  const s = session.value;
  const scene = s?.link.scene.value;
  const next = setup.value.settings;
  // at home that is a table of four: how many play is chosen in the room
  const settings = scene?.settings ?? { ...next, rules: { ...next.rules, people: 4 } };
  const change = !s ? (x: TableSettings) => (setup.value = { ...setup.value, settings: { ...x, rules: { ...x.rules, people: next.rules.people } } }) : s.table ? (x: TableSettings) => s.table!.set(x) : undefined;
  const levels = s?.table ? scene!.seats.flatMap((x) => (x.kind === 'robot' ? [x.level] : [])) : [];
  return (
    <RulesForm key={`${!!s}`} settings={settings} fixed={!!scene?.look} onChange={change} robots={change && (levels.length > 0 || settings.rules.people === 4) && (
      <>
        {levels.length > 0 && <Go onClick={() => (sheet.value = 'skill')} value={levels.every((l) => l === levels[0]) ? LEVELS[levels[0]] : t('各不相同')}>{t('水平')}</Go>}
        {/* they think on the device that deals */}
        <Choice label={t('出牌速度')} value={prefs.value.tempo} options={[[1.7, t('慢')], [1, t('正常')], [0.45, t('快')]]} onChange={(tempo) => prefer({ tempo })} />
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
  if (sheet.value === 'together') return <Together />;
  if (sheet.value === 'record') return <RecordSheet />;
  if (sheet.value === 'lang') return <Languages />;
  if (sheet.value === 'replace' && s?.table && playing) return <Replace scene={scene!} onClose={close} />;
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
