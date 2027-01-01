import { useLayoutEffect, useRef } from 'preact/hooks';
import { version } from '../../package.json';
import { Phase, type Seat } from '../engine/engine';
import { update } from '../pwa';
import { LANGS, t, zh, type Lang } from '../lang';
import { Button, Choice, Sheet } from './kit';
import { play } from '../audio';
import { onWay, missed, PLACES_, thumb } from './place';
import { NameField } from './home';
import { Licenses } from './licenses';
import { RecordSheet } from './book';
import { Invitation } from './invite';
import { RulesForm } from './rules';
import { company, Together } from './together';
import type { Settings as TableSettings } from '../table/protocol';
import { HandChoices } from './sorter';
import { canHost, failed, giveUp, leave, openRoom, prefer, prefs, roomFailed, session, setup, sheet } from './state';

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

export function Settings() {
  const p = prefs.value;
  const s = session.value;
  const scene = s?.link.scene.value;
  const playing = scene?.look;
  const close = () => (sheet.value = null);
  // each side begins at its top
  useLayoutEffect(() => {
    for (const x of document.querySelectorAll('.settings, .settings .body')) x.scrollTop = 0;
  }, [sheet.value]);
  if (sheet.value === 'together') return <Together />;
  if (sheet.value === 'record') return <RecordSheet />;
  const common = sheet.value === 'rules';
  // the one who deals chooses for the table; at home, for the next one
  const settings = scene?.settings ?? setup.value.settings;
  const change = !s ? (x: TableSettings) => (setup.value = { ...setup.value, settings: x }) : s.table ? (x: TableSettings) => s.table!.set(x) : undefined;
  return (
    <Sheet title={playing ? t('菜单') : t('设置')} onClose={close} class="settings">
      {playing && !common && (
        <div class="menu">
          {company.value && <Button onClick={() => (sheet.value = 'together')}>{t('坐在一起')}</Button>}
          {s!.table && canHost() && !s!.door && <Button onClick={openRoom}>{t('请朋友进来')}</Button>}
          {s!.table && scene!.seats.map((x, i) => x.kind === 'person' && !x.here && !x.host && <Button key={i} onClick={() => s!.table!.dismiss(i as Seat)}>{t('{name}掉线了，换机器人来', { name: x.name })}</Button>)}
          {s!.table && <Button onClick={() => (giveUp(s!.table!), close())}>{t('不打了，回去换座位')}</Button>}
          <Button onClick={() => (leave(), close())}>{s!.table && playing.phase !== Phase.MatchOver ? t('离开，下回接着打') : t('离开')}</Button>
        </div>
      )}
      {playing && !common && roomFailed.value && !s!.door && <p class="lost-net">{failed()}</p>}
      {playing && !common && s!.door && <Invitation />}
      <div class="sides-of" role="tablist">
        <button type="button" role="tab" aria-selected={!common} class={common ? '' : 'on'} onClick={() => (play('tap'), (sheet.value = 'settings'))}><b>{t('只管自己')}</b><small>{t('只改这台设备')}</small></button>
        <button type="button" role="tab" aria-selected={common} class={common ? 'on' : ''} onClick={() => (play('tap'), (sheet.value = 'rules'))}><b>{t('全桌一样')}</b><small>{!s ? t('下一桌照这样打') : s.table ? t('你来定，四家都一样') : t('房主定的，四家都一样')}</small></button>
      </div>
      {common ? (
        <>
          {playing && <p class="hint">{s!.table ? t('这场已经开打，只有时限和打字还能改，别的下一场再改。') : t('这场已经开打。')}</p>}
          <RulesForm key={`${!!s}`} settings={settings} fixed={!!playing} onChange={change}>
            {/* they think on the device that deals */}
            {change && <Choice label={t('机器人出牌')} value={p.tempo} options={[[1.7, t('慢')], [1, t('正常')], [0.45, t('快')]]} onChange={(tempo) => prefer({ tempo })} />}
          </RulesForm>
        </>
      ) : (
        <>
          <div class="own-line">{!s && <NameField />}<Button kind="quiet" onClick={() => (sheet.value = 'record')}>{t('战绩')}</Button></div>
          {!p.flat && <Places />}
          <div class="form own">
            <section class="section" style={{ '--at': 1 }}>
              <h3>{t('打牌')}</h3>
              <Choice label={t('要不起时')} value={p.skip} options={[[false, t('自己点')], [true, t('自动不出')]]} onChange={(skip) => prefer({ skip })} />
              <Choice label={t('拆炸弹')} value={p.careful} options={[[false, t('直接出')], [true, t('先问一声')]]} onChange={(careful) => prefer({ careful })} />
              <Choice label={t('出牌的手')} value={p.lefty} options={[[false, t('右手')], [true, t('左手')]]} onChange={(lefty) => prefer({ lefty })} />
            </section>
            <section class="section" style={{ '--at': 3 }}>
              <h3>{t('声音')}</h3>
              <Choice label={t('音量')} value={p.sound} options={[[0, t('关')], [0.4, t('轻')], [0.8, t('正常')]]} onChange={(sound) => prefer({ sound })} />
              <Choice label={t('说话')} value={p.voice} options={[[0, t('不说')], [1, t('少说点')], [2, t('有说有笑')]]} onChange={(voice) => prefer({ voice })} />
              <Choice label={t('周围的声音')} value={p.air} options={[[false, t('关')], [true, t('开')]]} onChange={(air) => prefer({ air })} />
              <Choice label={t('背景音乐')} value={p.music} options={[[0, t('关')], [0.5, t('轻')], [0.8, t('正常')]]} onChange={(music) => prefer({ music })} />
            </section>
            <section class="section" style={{ '--at': 2, gridRow: 'span 2' }}>
              <h3>{t('理牌')}</h3>
              <HandChoices />
            </section>
            <section class="section" style={{ '--at': 2 }}>
              <h3>{t('牌面')}</h3>
              <Choice label={t('花色')} value={p.four} options={[[false, t('两种颜色')], [true, t('四种颜色')]]} onChange={(four) => prefer({ four })} />
              <Choice label={t('大小王')} value={p.jokers ?? p.lang} options={[['zh' as Lang, zh('大王')], ['en' as Lang, 'JOKER']]} onChange={(jokers) => prefer({ jokers })} />
            </section>
            <section class="section" style={{ '--at': 4 }}>
              <h3>{t('画面和语言')}</h3>
              <Choice label={t('画面')} value={p.flat ? 'flat' : p.drive} options={[['auto', t('自动')], ['save', t('省电')], ['full', t('高清')], ['flat', t('简洁')]]} onChange={(x) => prefer(x === 'flat' ? { flat: true } : { flat: false, drive: x })} />
              {/* in every language's own words, for whoever cannot read the one that is on */}
              <Choice label={p.lang === 'en' ? 'Language' : `${t('语言')} Language`} value={p.lang} options={Object.entries(LANGS).map(([id, l]) => [id as Lang, l.name])} onChange={(lang) => prefer({ lang })} />
            </section>
          </div>
        </>
      )}
      {!common && update.value && <Button kind="main" onClick={() => update.value!()}>{t('有新版本，换上')}</Button>}
      {!common && <p class="fine">{t('掼蛋')} {version} · {t('没有账号，没有广告。牌局保存在本机。')}<span class="keys"><br />{t('键盘：按点数选牌，或用方向键和空格，回车出牌，P 不出，H 提示。')}</span></p>}
      {!common && <Licenses />}
    </Sheet>
  );
}
