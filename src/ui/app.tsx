import { useEffect, useRef } from 'preact/hooks';
import { ambience, music, setVolume, wake } from '../audio';
import { Table } from './game';
import { Landing } from './home';
import { live, LiveTable, places } from './live';
import { Button } from './kit';
import { BACK, Place } from './place';
import { Room } from './room';
import { Settings } from './settings';
import { leave, prefs, session, sheet } from './state';
import { stage } from './stage';

const LOST = {
  joining: ['正在进房间', '第一次会慢一点。'],
  lost: ['线断了', '正在重新连。你的牌先由机器人照看。'],
  full: ['坐满了', '四个位子都有人了。'],
  version: ['版本对不上', '刷新一下这个页面再进来。'],
  closed: ['房间关了', '想再打，请朋友重新开一个。'],
} as const;

function Line() {
  const s = session.value!;
  const state = s.link.state.value;
  if (state === 'open') return null;
  const [title, text] = LOST[state];
  const out = state !== 'joining' && state !== 'lost';
  return (
    <div class="shade line" role="alertdialog" aria-label={title}>
      <div class="sheet"><h2>{title}</h2><p>{text}</p>{!out && <i class="wait" />}<Button kind={out ? 'main' : 'quiet'} onClick={leave}>{out ? '知道了' : '不等了'}</Button></div>
    </div>
  );
}

export function App() {
  const { w, h, turned } = stage.value;
  const u = Math.max(0.82, Math.min(1.8, w / 844, h / 390));
  const s = session.value;
  const scene = s?.link.scene.value;
  const { sound, voice, music: tune } = prefs.value;
  useEffect(() => setVolume(sound, sound && voice && 1, sound * 0.5), [sound, voice]);
  useEffect(() => ambience(prefs.value.place === 'yard'), [prefs.value.place]);
  useEffect(() => music(tune && sound > 0), [tune, sound]);
  useEffect(() => {
    const f = () => wake();
    addEventListener('pointerdown', f);
    addEventListener('keydown', f);
    return () => (removeEventListener('pointerdown', f), removeEventListener('keydown', f));
  }, []);
  const host = useRef<HTMLDivElement>(null);
  const { flat, place, big } = prefs.value;
  useEffect(() => {
    if (flat) return void (live.value = false);
    let gone = false;
    live.value = null;
    import('../scene/stage').then(({ Stage }) => Stage.open(host.current!, prefs.peek().place)).then(
      (made) => {
        if (gone) return made.close();
        made.onplace = (at) => (places.value = at);
        made.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
        live.value = made;
      },
      (e) => {
        console.warn(e);
        live.value = false;
      },
    );
    return () => {
      gone = true;
      if (live.peek()) (live.peek() as { close(): void }).close();
    };
  }, [flat]);
  const on = live.value;
  const view = !s ? 'home' : scene?.look ? 'table' : 'room';
  useEffect(() => {
    if (!on) return;
    const px = (side: string) => parseFloat(getComputedStyle(host.current!).getPropertyValue(`padding-${side}`)) || 0;
    on.turned = turned;
    on.resize(w, h, { left: px('left'), right: px('right'), bottom: px('bottom') * 0.4 });
  }, [on, w, h, turned]);
  useEffect(() => void (on && on.setView(view)), [on, view]);
  useEffect(() => void (on && on.enter(place)), [on, place]);
  useEffect(() => void (on && (on.big = big)), [on, big]);
  useEffect(() => void (on && scene && !scene.look && on.setPeople(scene.seats.map((x) => ({ face: x.face, here: x.kind === 'robot' || x.here })), scene.me ?? 0)), [on, scene]);
  return (
    <div id="stage" class={`${turned ? 'turned' : ''} ${on === false ? '' : 'deep'}`} style={{ width: `${w}px`, height: `${h}px`, '--u': String(u), '--back': BACK, '--x': `${Math.max(0, h - 390 * u)}px` }}>
      <div class="ground" ref={host} />
      {on === false && <Place home={!s} />}
      {!s ? <Landing /> : scene?.look ? (on ? <LiveTable scene={scene} /> : on === false ? <Table scene={scene} /> : null) : scene ? <Room scene={scene} /> : <main class="home" />}
      {s && <Line />}
      {sheet.value && <Settings />}
    </div>
  );
}
