import { version } from '../../package.json';
import { Phase, type Seat } from '../engine/engine';
import { update } from '../pwa';
import { LANGS, t, zh, type Lang } from '../lang';
import { Button, Choice, Sheet } from './kit';
import { play } from '../audio';
import { onWay, missed, PLACES_, thumb } from './place';
import { NameField } from './home';
import { alone, reviewNow } from '../practice/session';
import { Invitation } from './invite';
import { RulesForm } from './room';
import { canHost, failed, leave, openRoom, prefer, prefs, roomFailed, session, sheet } from './state';


export function Settings() {
  const p = prefs.value;
  const s = session.value;
  const scene = s?.link.scene.value;
  const playing = scene?.look;
  const close = () => (sheet.value = null);
  if (sheet.value === 'rules') return <Sheet title={t('规矩')} onClose={close}><RulesForm settings={scene!.settings} fixed={!!playing} onChange={s?.table ? (x) => s.table!.set(x) : undefined} /></Sheet>;
  return (
    <Sheet title={playing ? t('菜单') : t('设置')} onClose={close} class="settings">
      {playing && (
        <div class="menu">
          <Button onClick={() => (sheet.value = 'rules')}>{t('规矩和时限')}</Button>
          {alone.value && (playing.phase >= Phase.RoundOver || s!.link.scene.value!.settings.recall === 'all') && playing.log.length > 0 && <Button onClick={() => (close(), reviewNow())}>{playing.phase >= Phase.RoundOver ? t('回看这一副') : t('停一下，回看这一副')}</Button>}
          {s!.table && canHost() && !s!.door && <Button onClick={openRoom}>{t('请朋友进来')}</Button>}
          {s!.table && scene!.seats.map((x, i) => x.kind === 'person' && !x.here && !x.host && <Button key={i} onClick={() => s!.table!.dismiss(i as Seat)}>{t('{name}掉线了，换机器人来', { name: x.name })}</Button>)}
          {s!.table && <Button onClick={() => (s!.table!.end(), close())}>{t('不打了，回去换座位')}</Button>}
          <Button onClick={() => (leave(), close())}>{s!.table && playing.phase !== Phase.MatchOver ? t('离开，下回接着打') : t('离开')}</Button>
        </div>
      )}
      {playing && roomFailed.value && !s!.door && <p class="lost-net">{failed()}</p>}
      {playing && s!.door && <Invitation />}
      <div class="form">
        {!p.flat && (
          <div class="choice where" role="radiogroup" aria-label={t('地方')}>
            {PLACES_.map(([id, name]) => (
              <button type="button" role="radio" aria-checked={p.place === id} class={p.place === id ? 'on' : ''} onClick={() => (play('tap'), prefer({ place: id }))}>
                <img src={thumb(id)} alt="" draggable={false} /><span>{name}</span>
                {onWay.value?.id === id && <i style={{ '--p': onWay.value.share }} role="progressbar" aria-label={t('正在过去')} />}
              </button>
            ))}
            {missed.value && <p role="status">{t('“{name}”还没下载过，连上网再去。', { name: PLACES_.find(([id]) => id === missed.value)![1] })}</p>}
          </div>
        )}
        {!s && <NameField />}
        {/* in every language's own words, for whoever cannot read the one that is on */}
        <Choice label={p.lang === 'en' ? 'Language' : `${t('语言')} Language`} value={p.lang} options={Object.entries(LANGS).map(([id, l]) => [id as Lang, l.name])} onChange={(lang) => prefer({ lang })} />
        <Choice label={t('声音')} value={p.sound} options={[[0, t('关')], [0.4, t('轻')], [0.8, t('正常')]]} onChange={(sound) => prefer({ sound })} />
        <Choice label={t('说话')} value={p.voice} options={[[0, t('不说')], [1, t('少说点')], [2, t('有说有笑')]]} onChange={(voice) => prefer({ voice })} />
        <Choice label={t('周围的声音')} value={p.air} options={[[false, t('关')], [true, t('开')]]} onChange={(air) => prefer({ air })} />
        <Choice label={t('背景音乐')} value={p.music} options={[[0, t('关')], [0.5, t('轻')], [0.8, t('正常')]]} onChange={(music) => prefer({ music })} />
        <Choice label={t('机器人出牌')} value={p.tempo} options={[[1.7, t('慢')], [1, t('正常')], [0.45, t('快')]]} onChange={(tempo) => prefer({ tempo })} />
        <Choice label={t('要不起时')} value={p.skip} options={[[false, t('自己点')], [true, t('自动不出')]]} onChange={(skip) => prefer({ skip })} />
        <Choice label={t('大小王')} value={p.jokers ?? p.lang} options={[['zh' as Lang, zh('大王')], ['en' as Lang, 'JOKER']]} onChange={(jokers) => prefer({ jokers })} />
        <Choice label={t('手牌')} value={p.big} options={[[false, t('正常')], [true, t('大一些')]]} onChange={(big) => prefer({ big })} />
        <Choice label={t('画面')} value={p.flat} options={[[false, t('实景')], [true, t('简洁')]]} onChange={(flat) => prefer({ flat })} />
      </div>
      {update.value && <Button kind="main" onClick={() => update.value!()}>{t('有新版本，换上')}</Button>}
      <p class="fine">{t('掼蛋')} {version} · {t('没有账号，没有广告，什么都不收集。')}<span class="keys"><br />{t('键盘：按点数选牌，或用方向键和空格，回车出牌，P 不出，H 提示。')}</span></p>
    </Sheet>
  );
}
