import { useEffect, useRef, useState } from 'preact/hooks';
import { play } from '../audio';
import { t } from '../lang';
import { canSeal } from '../net/seal';
import { objectionable } from '../table/say';
import { cleanName } from '../table/table';
import { CELL } from '../scene/cells';
import { claim } from '../deals';
import { opened } from '../practice/opened';
import { askAgain, update } from '../pwa';
import { arrived } from '../table/thinker';
import { Avatar, Button, IconButton } from './kit';
import { live } from './live';
import { Poster } from './plain';
import { Last } from './choosing';
import { pasting } from './paste';
import { backToRoom, borrowed, busy, callRobots, choosing, canHost, decline, goOn, invited, join, matches, me, openRoom, ownRoom, prefer, prefs, rename, settings, sitAlone, webRoom } from './state';
import { OwnEgg } from './own';

/** One's own name. At a table the others read the new one as soon as the field is left. `still`: the egg keeps its look, as in a match. */
export function NameField({ onEnter, still }: { onEnter?: () => void; still?: boolean }) {
  const { name } = prefs.value;
  const said = useRef(name);
  const invalid = objectionable(name);
  const done = () => prefs.peek().name !== said.current && (rename(objectionable(prefs.peek().name) ? said.current : prefs.peek().name), (said.current = prefs.peek().name));
  // the panel may be closed while one still writes
  useEffect(() => () => void done(), []);
  return (
    <div class="name-field">
      {still ? <Avatar who={{ kind: 'person', ...me(), id: '', here: true, host: false, auto: false, place: 0, loud: false }} /> : <OwnEgg />}
      <input aria-invalid={invalid} value={name} maxLength={16} placeholder={t('输入昵称')} aria-label={t('游戏昵称')} enterkeyhint="done" autocomplete="off" spellcheck={false}
        onInput={(e) => prefer({ name: (e.target as HTMLInputElement).value })}
        onBlur={done}
        onKeyDown={(e) => e.key === 'Enter' && !e.isComposing && ((e.target as HTMLInputElement).blur(), onEnter?.())} />
      {invalid && <small role="status">{t('请换一个昵称')}</small>}
    </div>
  );
}

/** A new version is offered where nothing is going on yet. Whoever is at a table finds it in the menu. */
function Newer() {
  useEffect(() => {
    askAgain();
    const often = setInterval(askAgain, 60e3);
    return () => clearInterval(often);
  }, []);
  return update.value && <div class="newer" role="status"><Button kind="main" onClick={() => update.value!()}>{t('更新到新版本')}</Button></div>;
}

export function Home() {
  const all = matches();
  const s = all.length > 0;
  const stage = live.value;
  const there = stage !== null;
  // the network comes while one still looks around, and not before there is something to look at: it is as large as all of that
  useEffect(() => {
    if (!there) return;
    const t = setTimeout(callRobots, 600);
    return () => clearTimeout(t);
  }, [there]);
  const cells = [...(s ? [CELL.goOn] : []), CELL.start, ...(canHost() ? [CELL.room] : []), CELL.practice, CELL.settings];
  const key = cells.join();
  const going = useRef(false);
  const pick = async (cell: number) => {
    // a second press while the card still flies would sit down at a second table beside the first
    if (going.current) return;
    play('pick');
    if (cell === CELL.settings) return settings('own');
    if (cell === CELL.practice) return void (opened.value = true);
    if (cell === CELL.goOn && all.length > 1) return void (choosing.value = true);
    going.current = true;
    // the card does not fly where another page has the table
    if (!(await claim())) return void ((going.current = false), (busy.value = true));
    if (stage) stage.throwMenu(cell);
    const go = { [CELL.start]: () => sitAlone(false), [CELL.goOn]: () => goOn(), [CELL.room]: openRoom }[cell];
    setTimeout(() => go?.(), stage ? 420 : 0);
  };
  const act = useRef(pick);
  act.current = pick;
  useEffect(() => {
    if (!stage) return;
    stage.setMenu(cells);
    stage.touches = { menu: (cell) => act.current(cell), egg: () => play('hop'), landed: (strength) => play(strength > 0.4 ? 'slam' : 'play') };
  }, [stage, key]);
  useEffect(() => () => void (stage && stage.setMenu([])), [stage]);
  if (stage !== false) {
    return (
      <main class="live front">
        <h1 class="sr">{t('掼蛋')}</h1>
        <Newer />
        <div class="unseen">
          {s && <button type="button" onClick={() => pick(CELL.goOn)}>{t('继续牌局')}</button>}
          <button type="button" onClick={() => pick(CELL.start)}>{t('人机对战')}</button>
          {canHost() && <button type="button" onClick={() => pick(CELL.room)}>{t('好友对战')}</button>}
          <button type="button" onClick={() => pick(CELL.practice)}>{t('练牌')}</button>
          <button type="button" onClick={() => pick(CELL.settings)}>{t('设置')}</button>
        </div>
        <div class="corner">
          {all.length === 1 && <p><Last m={all[0]} alone /></p>}
          {canSeal() && <button type="button" onClick={() => (play('tap'), (pasting.value = true))}>{t('粘贴邀请链接')}</button>}
        </div>
      </main>
    );
  }
  return (
    <main class="home">
      <Newer />
      <Poster />
      <div class="ways">
        <NameField />
        {s && <Button kind="main" onClick={() => (all.length > 1 ? (choosing.value = true) : goOn())}>{t('继续牌局')}{all.length === 1 && <Last m={all[0]} />}</Button>}
        <Button kind={s ? 'plain' : 'main'} onClick={() => sitAlone(false)}>{t('人机对战')}</Button>
        {canHost() && <Button onClick={openRoom}>{t('好友对战')}</Button>}
        <div class="pair">
          <Button kind="quiet" onClick={() => (opened.value = true)}>{t('练牌')}</Button>
          {canSeal() && <Button kind="quiet" onClick={() => (pasting.value = true)}>{t('粘贴邀请链接')}</Button>}
        </div>
        <p class="coming" role="status">{arrived.value === -1 ? t('机器人下载失败，暂时使用简单的机器人') : arrived.value < 1 && arrived.value > 0 ? t('正在下载机器人 {n}%', { n: Math.round(arrived.value * 100) }) : ' '}</p>
      </div>
      <nav class="tools"><IconButton name="gear" label={t('设置')} onClick={() => settings('own')} /></nav>
    </main>
  );
}

/** Where somebody lands who has scanned the code of a room. */
export function Guest() {
  const room = webRoom();
  // undefined until it is known whose room that is
  const [own, setOwn] = useState<Awaited<ReturnType<typeof ownRoom>> | undefined>(undefined);
  useEffect(() => {
    let gone = false;
    setOwn(undefined);
    void (room ? ownRoom(room) : Promise.resolve(null)).then((o) => {
      if (!gone) setOwn(o);
    });
    return () => void (gone = true);
  }, [room]);
  const go = () => {
    prefer({ name: cleanName(prefs.value.name) });
    join();
  };
  return (
    <main class="home guest">
      <Newer />
      {live.value === false ? <Poster /> : <h1 class="sr">{t('掼蛋')}</h1>}
      {own ? <div class="ways"><p class="slip">{own.room === borrowed.peek()?.room ? t('现在由你管理房间。请保持本页面打开。') : t('这是你开的房间')}</p><Button kind="main" onClick={() => backToRoom(own)}>{t('回到房间')}</Button><Button kind="quiet" onClick={decline}>{t('返回首页')}</Button></div>
      : own === null && <div class="ways"><p class="slip">{t('好友邀请你加入房间')}</p><NameField onEnter={go} /><Button kind="main" onClick={go}>{t('进房间')}</Button>{room && <Button kind="quiet" onClick={decline}>{t('返回首页')}</Button>}</div>}
    </main>
  );
}
export const Landing = () => (invited() ? <Guest /> : <Home />);
