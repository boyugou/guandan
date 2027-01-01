import { version } from '../../package.json';
import { Phase, type Seat } from '../engine/engine';
import { update } from '../pwa';
import { Button, Choice, Sheet } from './kit';
import { play } from '../audio';
import { PLACES_, thumb } from './place';
import { NameField } from './home';
import { Invitation } from './invite';
import { RulesForm } from './room';
import { canHost, failed, leave, openRoom, prefer, prefs, roomFailed, session, sheet } from './state';


export function Settings() {
  const p = prefs.value;
  const s = session.value;
  const scene = s?.link.scene.value;
  const playing = scene?.look;
  const close = () => (sheet.value = null);
  if (sheet.value === 'rules') return <Sheet title="规矩" onClose={close}><RulesForm settings={scene!.settings} fixed={!!playing} onChange={s?.table ? (x) => s.table!.set(x) : undefined} /></Sheet>;
  return (
    <Sheet title={playing ? '菜单' : '设置'} onClose={close} class="settings">
      {playing && (
        <div class="menu">
          <Button onClick={() => (sheet.value = 'rules')}>规矩和时限</Button>
          {s!.table && canHost() && !s!.door && <Button onClick={openRoom}>请朋友进来</Button>}
          {s!.table && scene!.seats.map((x, i) => x.kind === 'person' && !x.here && !x.host && <Button key={i} onClick={() => s!.table!.dismiss(i as Seat)}>{x.name}掉线了，换机器人来</Button>)}
          {s!.table && <Button onClick={() => (s!.table!.end(), close())}>不打了，回去换座位</Button>}
          <Button onClick={() => (leave(), close())}>{s!.table && playing.phase !== Phase.MatchOver ? '离开，下回接着打' : '离开'}</Button>
        </div>
      )}
      {playing && roomFailed.value && !s!.door && <p class="lost-net">{failed()}</p>}
      {playing && s!.door && <Invitation />}
      <div class="form">
        {!p.flat && (
          <div class="choice where" role="radiogroup" aria-label="地方">
            {PLACES_.map(([id, name]) => (
              <button type="button" role="radio" aria-checked={p.place === id} class={p.place === id ? 'on' : ''} onClick={() => (play('tap'), prefer({ place: id }))}>
                <img src={thumb(id)} alt="" draggable={false} /><span>{name}</span>
              </button>
            ))}
          </div>
        )}
        {!s && <NameField />}
        <Choice label="声音" value={p.sound} options={[[0, '关'], [0.4, '轻'], [0.8, '正常']]} onChange={(sound) => prefer({ sound })} />
        <Choice label="说话" value={p.voice} options={[[0, '不说'], [1, '少说点'], [2, '有说有笑']]} onChange={(voice) => prefer({ voice })} />
        <Choice label="琴声" value={p.music} options={[[false, '关'], [true, '开']]} onChange={(music) => prefer({ music })} />
        <Choice label="机器人出牌" value={p.tempo} options={[[1.7, '慢'], [1, '正常'], [0.45, '快']]} onChange={(tempo) => prefer({ tempo })} />
        <Choice label="要不起时" value={p.skip} options={[[false, '自己点'], [true, '自动不出']]} onChange={(skip) => prefer({ skip })} />
        <Choice label="手牌" value={p.big} options={[[false, '正常'], [true, '大一些']]} onChange={(big) => prefer({ big })} />
        <Choice label="画面" value={p.flat} options={[[false, '实景'], [true, '简洁']]} onChange={(flat) => prefer({ flat })} />
      </div>
      {update.value && <Button kind="main" onClick={() => update.value!()}>有新版本，换上</Button>}
      <p class="fine">掼蛋 {version} · 没有账号，没有广告，什么都不收集。<span class="keys"><br />键盘：按点数选牌，或用方向键和空格，回车出牌，P 不出，H 提示。</span></p>
    </Sheet>
  );
}
