import { useEffect, useRef } from 'preact/hooks';
import { play } from '../audio';
import { t } from '../lang';
import { objectionable } from '../table/say';
import { cleanName } from '../table/table';
import { CELL } from '../scene/cells';
import { opened } from '../practice/session';
import { askAgain, update } from '../pwa';
import { arrived } from '../table/thinker';
import { Avatar, Button, IconButton } from './kit';
import { live } from './live';
import { Poster } from './plain';
import { beginning, callRobots, canHost, decline, goOn, invited, join, me, openRoom, prefer, prefs, rename, saved, sheet, sitAlone, webRoom } from './state';
import { OwnEgg } from './wardrobe';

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
      <input aria-invalid={invalid} value={name} maxLength={16} placeholder={t('怎么称呼你')} aria-label={t('你的名字')} enterkeyhint="done" autocomplete="off" spellcheck={false}
        onInput={(e) => prefer({ name: (e.target as HTMLInputElement).value })}
        onBlur={done}
        onKeyDown={(e) => e.key === 'Enter' && !e.isComposing && ((e.target as HTMLInputElement).blur(), onEnter?.())} />
      {invalid && <small role="status">{t('请换个名字')}</small>}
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
  return update.value && <div class="newer" role="status"><Button kind="main" onClick={() => update.value!()}>{t('有新版本，换上')}</Button></div>;
}

export function Home() {
  const s = saved.value;
  const stage = live.value;
  const there = stage !== null;
  // the network comes while one still looks around, and not before there is something to look at: it is as large as all of that
  useEffect(() => {
    if (!there) return;
    const t = setTimeout(callRobots, 600);
    return () => clearTimeout(t);
  }, [there]);
  const cells = [...(s ? [CELL.goOn] : []), CELL.start, ...(canHost() ? [CELL.room] : []), CELL.practice, CELL.rules, CELL.settings];
  const key = cells.join();
  const going = useRef(false);
  const pick = (cell: number) => {
    // a second press while the card still flies would begin a second match beside the first
    if (going.current) return;
    play('pick');
    if (cell === CELL.settings) return void (sheet.value = 'settings');
    if (cell === CELL.practice) return void (opened.value = true);
    if (cell === CELL.start) return beginning(() => take(cell));
    take(cell);
  };
  const take = (cell: number) => {
    if (going.current) return;
    going.current = true;
    if (stage) stage.throwMenu(cell);
    const go = { [CELL.start]: () => sitAlone(true), [CELL.goOn]: goOn, [CELL.room]: openRoom, [CELL.rules]: () => sitAlone(false) }[cell];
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
          {s && <button type="button" onClick={() => pick(CELL.goOn)}>{t('接着上回打')}</button>}
          <button type="button" onClick={() => pick(CELL.start)}>{t('和机器人打')}</button>
          {canHost() && <button type="button" onClick={() => pick(CELL.room)}>{t('开房间，和朋友打')}</button>}
          <button type="button" onClick={() => pick(CELL.practice)}>{t('练牌')}</button>
          <button type="button" onClick={() => pick(CELL.rules)}>{t('挑对手，改规矩')}</button>
          <button type="button" onClick={() => pick(CELL.settings)}>{t('设置')}</button>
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
        {s && <Button kind="main" onClick={goOn}>{t('接着上回打')}</Button>}
        <Button kind={s ? 'plain' : 'main'} onClick={() => beginning(() => sitAlone(true))}>{t('和机器人打')}</Button>
        {canHost() && <Button onClick={openRoom}>{t('开房间，和朋友打')}</Button>}
        <div class="lesser"><Button kind="quiet" onClick={() => (opened.value = true)}>{t('练牌')}</Button><Button kind="quiet" onClick={() => sitAlone(false)}>{t('挑对手，改规矩')}</Button></div>
        <p class="coming" role="status">{arrived.value === -1 ? t('机器人的本事没取到，先由简单的机器人陪你打') : arrived.value < 1 && arrived.value > 0 ? t('机器人在路上 {n}%', { n: Math.round(arrived.value * 100) }) : ' '}</p>
      </div>
      <nav class="tools"><IconButton name="gear" label={t('设置')} onClick={() => (sheet.value = 'settings')} /></nav>
    </main>
  );
}

/** Where somebody lands who has scanned the code of a room. */
export function Guest() {
  const room = webRoom();
  const go = () => {
    prefer({ name: cleanName(prefs.value.name) });
    join();
  };
  return (
    <main class="home guest">
      <Newer />
      {live.value === false ? <Poster /> : <h1 class="sr">{t('掼蛋')}</h1>}
      <div class="ways"><p class="slip">{t('朋友开好了房间，就等你')}</p><NameField onEnter={go} /><Button kind="main" onClick={go}>{t('进房间')}</Button>{room && <Button kind="quiet" onClick={decline}>{t('先自己玩')}</Button>}</div>
    </main>
  );
}
export const Landing = () => (invited() ? <Guest /> : <Home />);
