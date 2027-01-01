import { useEffect, useRef, useState } from 'preact/hooks';
import { ambience, music, setVolume, wake } from '../audio';
import { each, t } from '../lang';
import { Table } from './game';
import { Landing } from './home';
import { live, LiveTable, places } from './live';
import { Button } from './kit';
import { BACK, coming, missed, Place, type PlaceId } from './place';
import { Room } from './room';
import { Settings } from './settings';
import { dressing, leave, prefer, prefs, session, sheet } from './state';
import { insets, stage } from './stage';
import { Wardrobe } from './wardrobe';

const LOST = each(() => ({
  joining: [t('正在进房间'), t('第一次会慢一点。')],
  lost: [t('线断了'), t('正在重新连。你的牌先由机器人照看。')],
  full: [t('坐满了'), t('四个位子都有人了。')],
  version: [t('版本对不上'), t('刷新一下这个页面再进来。')],
  closed: [t('房间关了'), t('想再打，请朋友重新开一个。')],
}));

function Line() {
  const s = session.value!;
  const state = s.link.state.value;
  if (state === 'open') return null;
  const [title, text] = LOST[state];
  const out = state !== 'joining' && state !== 'lost';
  return (
    <div class="shade line" role="alertdialog" aria-label={title}>
      <div class="sheet"><h2>{title}</h2><p>{text}</p>{!out && <i class="wait" />}<Button kind={out ? 'main' : 'quiet'} onClick={leave}>{out ? t('知道了') : t('不等了')}</Button></div>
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
  useEffect(() => ambience(prefs.value.air ? prefs.value.place : ''), [prefs.value.place, prefs.value.air]);
  useEffect(() => music(tune && sound > 0), [tune, sound]);
  useEffect(() => {
    const f = () => wake();
    // a button that was clicked would keep the keys for itself
    const click = (e: MouseEvent) => e.detail > 0 && (e.target as Element).closest?.('button')?.blur();
    addEventListener('pointerdown', f);
    addEventListener('keydown', f);
    addEventListener('click', click);
    return () => (removeEventListener('pointerdown', f), removeEventListener('keydown', f), removeEventListener('click', click));
  }, []);
  const host = useRef<HTMLDivElement>(null);
  const { flat, place, big, face } = prefs.value;
  // how often the system took the graphics chip away, and when it did last
  const [lost, setLost] = useState(0);
  const lostAt = useRef(0);
  useEffect(() => {
    if (flat) return void (live.value = false);
    let gone = false;
    live.value = null;
    import('../scene/stage').then(({ Stage }) => Stage.open(host.current!, prefs.peek().place)).then(
      (made) => {
        if (gone) return made.close();
        made.onplace = (at) => (places.value = at);
        made.onlost = () => {
          // once more when somebody is looking; twice in a minute is too much for this device
          const often = Date.now() - lostAt.current < 60_000;
          lostAt.current = Date.now();
          const again = () => {
            if (gone || document.hidden) return;
            document.removeEventListener('visibilitychange', again);
            if (often) {
              made.close();
              live.value = false;
            } else setLost((n) => n + 1);
          };
          document.addEventListener('visibilitychange', again);
          setTimeout(again, 300);
        };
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
  }, [flat, lost]);
  const on = live.value;
  // when the cards are dealt there is no more time for that
  const dress = dressing.value && !scene?.look;
  const view = scene?.look ? 'table' : dress ? 'self' : s ? 'room' : 'home';
  useEffect(() => {
    const px = (side: string) => parseFloat(getComputedStyle(host.current!).getPropertyValue(`padding-${side}`)) || 0;
    insets.value = px('left') + px('right');
    if (!on) return;
    on.turned = turned;
    on.resize(w, h, { left: px('left'), right: px('right'), bottom: px('bottom') * 0.4 });
  }, [on, w, h, turned]);
  useEffect(() => void (scene?.look && (dressing.value = false)), [!scene?.look]);
  useEffect(() => void (on && on.setView(view)), [on, view]);
  useEffect(() => void (on && on.dress(face)), [on, view, face]);
  useEffect(() => {
    if (!on) return;
    const mine = () => coming.peek()?.id === place;
    if (on.place !== place) coming.value = { id: place, share: 0 };
    on.enter(place, (share) => mine() && (coming.value = { id: place, share })).then(
      () => void (mine() && ((coming.value = null), (missed.value = null))),
      () => {
        if (!mine()) return;
        coming.value = null;
        missed.value = place;
        prefer({ place: on.place as PlaceId });
      },
    );
  }, [on, place]);
  useEffect(() => void (on && (on.big = big)), [on, big]);
  useEffect(() => void (on && scene && !scene.look && !dress && on.setPeople(scene.seats.map((x) => ({ face: x.face, here: x.kind === 'robot' || x.here })), scene.me ?? 0)), [on, scene, dress]);
  return (
    <div id="stage" class={`${turned ? 'turned' : ''} ${on === false ? '' : 'deep'}`} style={{ width: `${w}px`, height: `${h}px`, '--u': String(u), '--back': BACK, '--x': `${Math.max(0, h - 390 * u)}px` }}>
      <div class="ground" ref={host} />
      {on === false && <Place home={!s} />}
      {dress ? <Wardrobe /> : !s ? <Landing /> : scene?.look ? (on ? <LiveTable scene={scene} /> : on === false ? <Table scene={scene} /> : null) : scene ? <Room scene={scene} /> : <main class="home" />}
      {s && <Line />}
      {sheet.value && <Settings />}
    </div>
  );
}
