import { useEffect } from 'preact/hooks';
import { music, setVolume, wake } from '../audio';
import { Table } from './game';
import { Landing } from './home';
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
  useEffect(() => setVolume(sound, sound && 1, sound * 0.5), [sound]);
  useEffect(() => music(tune && sound > 0), [tune, sound]);
  useEffect(() => {
    const f = () => wake();
    addEventListener('pointerdown', f);
    addEventListener('keydown', f);
    return () => (removeEventListener('pointerdown', f), removeEventListener('keydown', f));
  }, []);
  void voice;
  return (
    <div id="stage" class={turned ? 'turned' : ''} style={{ width: `${w}px`, height: `${h}px`, '--u': String(u), '--back': BACK, '--x': `${Math.max(0, h - 390 * u)}px` }}>
      <Place home={!s} />
      {!s ? <Landing /> : scene?.look ? <Table scene={scene} /> : scene ? <Room scene={scene} /> : <main class="home" />}
      {s && <Line />}
      {sheet.value && <Settings />}
    </div>
  );
}
