import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { play } from '../audio';
import { cleanName } from '../table/table';
import { CELL } from '../scene/card';
import { arrived } from '../table/thinker';
import { Avatar, Button, IconButton } from './kit';
import { live } from './live';
import { callRobots, canHost, goOn, invited, join, openRoom, prefer, prefs, saved, sheet, sitAlone } from './state';

export function NameField({ onEnter }: { onEnter?: () => void }) {
  const { name, face } = prefs.value;
  return (
    <div class="name-field">
      <button type="button" aria-label="换一枚蛋" onClick={() => prefer({ face: (face + 1) % 8 })}><Avatar who={{ kind: 'person', name: name || '我', face, here: true, host: false, auto: false }} /></button>
      <input value={name} maxLength={16} placeholder="怎么称呼你" aria-label="你的名字" enterkeyhint="done" autocomplete="off" spellcheck={false}
        onInput={(e) => prefer({ name: (e.target as HTMLInputElement).value })}
        onBlur={() => prefer({ name: cleanName(prefs.value.name) })}
        onKeyDown={(e) => e.key === 'Enter' && !e.isComposing && ((e.target as HTMLInputElement).blur(), onEnter?.())} />
    </div>
  );
}

export function Home() {
  const failed = useSignal(false);
  // the 13 MB come while one still looks around
  useEffect(() => {
    const t = setTimeout(callRobots, 600);
    return () => clearTimeout(t);
  }, []);
  const s = saved.value;
  const stage = live.value;
  const cells = [CELL.start, ...(s ? [CELL.goOn] : []), ...(canHost() ? [CELL.room] : []), CELL.rules, CELL.settings];
  const key = cells.join();
  const pick = (cell: number) => {
    play('pick');
    if (cell === CELL.settings) return void (sheet.value = 'settings');
    if (stage) stage.throwMenu(cell);
    const go = { [CELL.start]: () => sitAlone(true), [CELL.goOn]: goOn, [CELL.room]: room, [CELL.rules]: () => sitAlone(false) }[cell];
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
  const room = async () => {
    try {
      failed.value = false;
      await openRoom();
    } catch {
      failed.value = true;
    }
  };
  if (stage !== false) {
    return (
      <main class="live front">
        <h1 class="sr">掼蛋</h1>
        <div class="unseen">
          {s && <button type="button" onClick={() => pick(CELL.goOn)}>接着上回打</button>}
          <button type="button" onClick={() => pick(CELL.start)}>和机器人打</button>
          {canHost() && <button type="button" onClick={() => pick(CELL.room)}>开房间，和朋友打</button>}
          <button type="button" onClick={() => pick(CELL.rules)}>挑对手，改规矩</button>
          <button type="button" onClick={() => pick(CELL.settings)}>设置</button>
        </div>
        {failed.value && <p class="calls-small">房间没开成。看看 Wi-Fi 和系统里的“本地网络”开关。</p>}
      </main>
    );
  }
  return (
    <main class="home">
      <h1 class="sr">掼蛋</h1>
      <div class="ways">
        <NameField />
        {s && <Button kind="main" onClick={goOn}>接着上回打</Button>}
        <Button kind={s ? 'plain' : 'main'} onClick={() => sitAlone(true)}>和机器人打</Button>
        {canHost() && <Button onClick={room}>开房间，和朋友打</Button>}
        <Button kind="quiet" onClick={() => sitAlone(false)}>挑对手，改规矩</Button>
        {failed.value && <p class="lost-net">房间没开成。看看 Wi-Fi 和系统里的“本地网络”开关。</p>}
        <p class="coming" role="status">{arrived.value === -1 ? '机器人的本事没取到，先由简单的机器人陪你打' : arrived.value < 1 && arrived.value > 0 ? `机器人在路上 ${Math.round(arrived.value * 100)}%` : ' '}</p>
      </div>
      <nav class="tools"><IconButton name="gear" label="设置" onClick={() => (sheet.value = 'settings')} /></nav>
    </main>
  );
}

/** Where somebody lands who has scanned the code of a room. */
export function Guest() {
  const go = () => {
    prefer({ name: cleanName(prefs.value.name) || '牌友' });
    join();
  };
  return (
    <main class="home guest">
      <h1 class="sr">掼蛋</h1>
      <div class="ways"><p class="slip">朋友开好了房间，就等你</p><NameField onEnter={go} /><Button kind="main" onClick={go}>进房间</Button></div>
    </main>
  );
}
export const Landing = () => (invited() ? <Guest /> : <Home />);
