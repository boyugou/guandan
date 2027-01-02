import { effect } from '@preact/signals';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ambience, setVolume, wake } from '../audio';
import { each, t } from '../lang';
import { Phase } from '../engine/engine';
import { company, lookOf } from '../looks';
import type { Stage } from '../scene/stage';
import { Table } from './game';
import { Landing } from './home';
import { again, early, live, LiveTable, places } from './live';
import { calm, Counter } from './picture';
import { pictureOf } from '../picture';
import { coming } from '../arrive';
import egg from '../assets/eggs/0.webp?url';
import { renewed } from '../fresh';
import { Button, Sheet } from './kit';
import { opened } from '../practice/opened';
import { Field } from './plain';
import { BACK, missed, onWay, type PlaceId } from './place';
import { Room } from './room';
import './record';
import { Elsewhere, Offered, OnlineNotice, PracticeLayer, PracticeSheet, Settings, Wardrobe } from './later-on';
import { borrowed, busy, choosing, dealHere, decline, dressing, elsewhere, get, goOn, instead, leave, left, permission, prefer, prefs, put, session, sheet, waitForHost, naming } from './state';
import { insets, stage, unit } from './stage';
import { writing } from './said';
import { Namer } from './name';
import { Writer } from './talk';
import { Called } from './call';
import { Comings, fromSeat } from './comings';
import { canGive, offer, passing } from './lending';
import { Spoken } from './spoken';
import { Paste, pasting } from './paste';
import { Choosing } from './choosing';
import { withFriends } from './kept';

const LOST = each(() => ({
  joining: [t('正在进房间'), t('第一次加入需要的时间较长。')],
  lost: [t('连接已断开'), t('正在重新连接。你的座位和手牌会保留。')],
  full: [t('座位已满'), t('请在此等待。有人离开后，你会自动入座。')],
  version: [t('版本不一致'), t('请你和房主都刷新页面，再重新加入。牌局会保留。')],
  elsewhere: [t('已在其他页面打开'), t('请在那个页面继续打牌。')],
  host: [t('房主把你移出了房间'), t('暂时不能再次加入。如果房主允许，可以重新打开邀请链接加入。')],
  later: [t('房主已离开'), t('牌局已保存，房主回来后可以继续。')],
  closed: [t('房间已关闭'), t('想继续打，请好友重新开房间。')],
}));

function Line() {
  const s = session.value!;
  const why = s.link.trouble?.value;
  const state = s.link.state.value;
  // If it is this page that is old, it finds its way back into the room as the new one. Loading it by hand could bring
  // the old one again, out of what is kept for times without a connection.
  useEffect(() => void (state === 'version' && renewed()), [state]);
  if (state === 'open') {
    // the table stays in sight: most of the time it goes on a moment later
    const alone = s.door?.web.value?.alone.value && s.link.scene.value?.seats.some((x) => x.kind === 'person' && !x.host);
    const words = alone ? t('本机网络已断开，好友的牌暂由机器人代打') : s.link.slow?.value ? t('网络较慢，请稍等') : '';
    return words ? <div class="slow" role="status"><i class="wait" />{words}</div> : null;
  }
  if (state === 'full' && s.link.scene.value?.watch) {
    const { seats, look } = s.link.scene.value;
    return <div class="slow looks-on" role="status"><span>{t('正在观看，画面以{name}的座位为准。有人离开后，你会自动入座。', { name: seats[look!.me].name })}</span><button type="button" onClick={leave}>{t('离开')}</button></div>;
  }
  const [title, plain] = LOST[state];
  // in a room on the web it can be said what one is waiting for
  const away = state === 'lost' && why === 'nobody';
  const taker = (state === 'joining' || state === 'lost') && passing.value;
  const text = taker && why !== 'net' && why !== 'barred' ? t('{name}正在接管，请稍等。如果没有成功，房间会回到这里。', { name: taker }) : away ? t('房主可能锁屏或切换了应用。牌局已暂停，房主回来后自动继续。') : state !== 'joining' && state !== 'lost' ? plain : why === 'barred' ? t('当前网络可能限制了连接。请改用手机流量或热点，之后会自动连接。') : why === 'net' ? t('网络未连接，正在重试。') : why === 'nobody' ? t('房主暂时没有响应。请房主打开牌桌页面，连接后你会自动加入。如果房主换了新链接，请向房主要新链接。') : plain;
  // at a full table the line stays, and the seat comes by itself
  const out = state !== 'joining' && state !== 'lost' && state !== 'full';
  return (
    <div class="shade line" role="alertdialog" aria-label={taker ? t('正在移交房间') : away ? t('房主不在线') : title}>
      <div class="sheet"><h2>{taker ? t('正在移交房间') : away ? t('房主不在线') : title}</h2><p>{text}</p>{!out && <i class="wait" />}{state === 'later' && <Button kind="main" onClick={waitForHost}>{t('等待房主')}</Button>}<Button kind={out && state !== 'later' ? 'main' : 'quiet'} onClick={state === 'host' ? () => (leave(), decline()) : leave}>{state === 'host' ? t('返回首页') : out && state !== 'later' ? t('知道了') : t('离开')}</Button></div>
    </div>
  );
}

/** A match has not been played to its end, and another one is to begin. */
function Instead() {
  const close = () => (instead.value = null);
  // friends who have come to the seats are not left behind for a match of before
  const back = !session.value?.door;
  const { go, lost } = instead.value!;
  const another = () => {
    close();
    go();
  };
  return (
    <Sheet title={t('上次的牌局还没打完')} onClose={close} class="instead">
      <p>{withFriends(lost) ? t('开始新牌局后，上次和好友的牌局会被删除。') : t('开始新牌局后，上次的人机对战会被删除。')}</p>
      {back && <Button kind="main" onClick={() => (leave(), close(), goOn(lost))}>{t('继续牌局')}</Button>}
      <Button kind={back ? 'plain' : 'main'} onClick={another}>{t('开始新牌局')}</Button>
    </Sheet>
  );
}

/** One match is dealt by one page only. The other one may be a tab that was forgotten, or a copy of this one. */
function Busy() {
  const close = () => (busy.value = false);
  return (
    <Sheet title={t('牌局正在另一个页面进行')} onClose={close} class="instead">
      <p>{t('一场牌局同时只能在一个页面打。在这里继续后，另一个页面会停止。')}</p>
      <Button kind="main" onClick={() => void dealHere()}>{t('改在这里继续')}</Button>
      <Button onClick={close}>{t('取消')}</Button>
    </Sheet>
  );
}

/** A guest who goes back in the browser may not have meant to leave. */
function Going() {
  const scene = session.value!.link.scene.value;
  const close = () => (sheet.value = null);
  const on = !!scene?.look && scene.look.phase !== Phase.MatchOver;
  return (
    <Sheet title={t('离开房间？')} onClose={close} class="instead">
      <p>{on && scene!.seats.length <= 4 && t('离开后，你的牌由机器人代打。')}{t('打开同一个链接可以重新加入。')}</p>
      <Button kind="main" onClick={close}>{t('不离开')}</Button>
      <Button onClick={leave}>{t('离开')}</Button>
    </Sheet>
  );
}

/** The cards are dealt here: without this page there is no table. */
function Leaving() {
  const s = session.value!;
  const close = () => (sheet.value = null);
  const names = left();
  // the last of them may go while this is read
  useEffect(() => void (names.length || close()), [names.length]);
  const look = s.link.scene.value?.look;
  // a friend's room does not wait for this page
  const on = !!look && look.phase !== Phase.MatchOver && !borrowed.value;
  return (
    <Sheet title={on ? t('离开后牌局会暂停') : t('离开后房间会关闭')} onClose={close} class="instead">
      <p>{t('{names}还在房间里。牌局由本机运行。', { names: names.join(t('、')) })}{on && (window.guandanLan ? t('牌局会保存。回来后点“继续牌局”，再重新开房间。') : t('牌局会保存。回来后点“继续牌局”，好友用原来的链接就能加入。'))}</p>
      {on ? <Button kind="main" onClick={() => (s.link.ask({ do: 'auto', on: true }), close())}>{t('不离开，开启托管')}</Button> : <Button kind="main" onClick={close}>{t('不离开')}</Button>}
      {on && <p class="hint">{t('请保持本页面打开，不要锁屏或切换到其他应用。')}</p>}
      {canGive() && <Button onClick={() => (sheet.value = 'give')}>{t('移交房间')}</Button>}
      <Button onClick={leave}>{on ? t('暂停并离开') : t('关闭房间并离开')}</Button>
    </Sheet>
  );
}

export function App() {
  const { w, h, turned } = stage.value;
  const u = unit({ w, h, turned });
  const s = session.value;
  const scene = s?.link.scene.value;
  const { sound, voice, phrases, music } = prefs.value;
  useEffect(() => setVolume(sound, sound && (voice || phrases) ? 1 : 0, music), [sound, voice, phrases, music]);
  useEffect(() => ambience(prefs.value.air ? prefs.value.place : ''), [prefs.value.place, prefs.value.air]);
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
  const { place, big, lefty, flat } = prefs.value;
  const picture = pictureOf(prefs.value);
  const { smooth } = picture;
  const look = lookOf(prefs.value);
  // how often the system took the graphics chip away, and when it did last
  const [lost, setLost] = useState(0);
  const lostAt = useRef(0);
  const seenSince = useRef(-Infinity);
  useEffect(() => {
    const f = () => void (document.hidden || (seenSince.current = Date.now()));
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);
  useEffect(() => {
    if (flat) return void (live.value = false);
    let gone = false;
    /** Ready, while somebody is still in the middle of a hand at the plain table. */
    let waiting: Stage | null = null;
    const stops = [effect(() => void (early.value && live.peek() === null && (live.value = false)))];
    live.value = early.peek() ? false : null;
    // where the download stands still for half a minute, one plays in the plain picture rather than not at all
    let [came, quiet] = [coming(), 0];
    const watch = setInterval(() => {
      const now = coming();
      quiet = now === null || now !== came || document.hidden ? 0 : quiet + 1;
      came = now;
      if (quiet < 30) return;
      clearInterval(watch);
      gone = true;
      live.value = false;
    }, 1000);
    /** Builds everything again, when somebody is looking. */
    const anew = () => {
      // Twice in a minute is too much for this device. But phones also take the chip away from a page that nobody sees,
      // and say so when it is seen again: that says nothing, however often it happens.
      const own = !document.hidden && Date.now() - seenSince.current > 3000;
      const often = own && Date.now() - lostAt.current < 60_000;
      if (own) lostAt.current = Date.now();
      const again = () => {
        if (gone || document.hidden) return;
        document.removeEventListener('visibilitychange', again);
        if (!often) return setLost((n) => n + 1);
        if (live.peek()) (live.peek() as Stage).close();
        live.value = false;
      };
      document.addEventListener('visibilitychange', again);
      setTimeout(again, 300);
    };
    import('../scene/stage').then(({ Stage }) => Stage.open(host.current!, prefs.peek().place, company(lookOf(prefs.peek())), pictureOf(prefs.peek()))).then(
      (made) => {
        clearInterval(watch);
        if (gone) return made.close();
        made.onplace = (at) => (places.value = at);
        made.onlost = anew;
        made.kept = get('pace');
        made.onfound = (found) => put('pace', found);
        made.still = calm.peek();
        if (live.peek() === null) return void (live.value = made);
        waiting = made;
        made.hold(true);
        let over = false;
        stops.push(effect(() => {
          const look = session.value?.link.scene.value?.look;
          const was = over;
          over = !!look && look.phase >= Phase.RoundOver;
          if (!waiting || (look && !(was && !over))) return;
          waiting = null;
          early.value = false;
          made.hold(false);
          live.value = made;
        }));
      },
      async (e) => {
        clearInterval(watch);
        console.warn(e);
        // it was closed by itself, and nobody has been told
        if (e?.name === 'Lost') return anew();
        if (await renewed()) return;
        if (!gone) live.value = false;
      },
    );
    return () => {
      clearInterval(watch);
      gone = true;
      stops.forEach((stop) => stop());
      waiting?.close();
      if (live.peek()) (live.peek() as { close(): void }).close();
    };
  }, [flat, lost, smooth, again.value]);
  const on = live.value;
  /** The veil has gone: whoever waits for another picture after that is told. */
  const seen = useRef(false);
  if (on !== null) seen.current = true;
  // when the cards are dealt there is no more time for that
  const dress = dressing.value && !scene?.look;
  const told = useMemo(() => scene && fromSeat(scene), [scene]);
  // whoever gets a seat after looking on sits down at a table of their own: what one can do there is set when it appears
  const sits = `${s?.practice?.n ?? ''}${scene?.watch ? 'watch' : ''}`;
  const view = scene?.look ? 'table' : dress ? 'self' : s ? 'room' : 'home';
  useEffect(() => {
    const px = (side: string) => parseFloat(getComputedStyle(host.current!).getPropertyValue(`padding-${side}`)) || 0;
    insets.value = px('left') + px('right');
    if (!on) return;
    on.turned = turned;
    on.resize(w, h, { left: px('left'), right: px('right'), bottom: px('bottom') });
  }, [on, w, h, turned]);
  useEffect(() => void (scene?.look && (dressing.value = false)), [!scene?.look]);
  useEffect(() => void (on && on.setView(view)), [on, view]);
  useEffect(() => void (on && on.dress(look)), [on, view, look]);
  useEffect(() => {
    if (!on) return;
    const mine = () => onWay.peek()?.id === place;
    if (on.place !== place) onWay.value = { id: place, share: 0 };
    on.enter(place, (share) => mine() && (onWay.value = { id: place, share })).then(
      () => void (mine() && ((onWay.value = null), (missed.value = null))),
      async () => {
        if (!mine() || (await renewed()) || !mine()) return;
        onWay.value = null;
        missed.value = place;
        prefer({ place: on.place as PlaceId });
      },
    );
  }, [on, place]);
  useEffect(() => void (on && (on.big = big)), [on, big]);
  useEffect(() => void (on && on.setLefty(lefty)), [on, lefty]);
  useEffect(() => void (on && on.setPicture(picture)), [on, JSON.stringify(picture)]);
  useEffect(() => void (on && (on.still = calm.value)), [on, calm.value]);
  useEffect(() => void (on && scene && !scene.look && !dress && on.setPeople(scene.seats.map((x) => ({ look: lookOf(x), here: x.kind !== 'person' || x.here, empty: x.kind === 'empty' })), scene.me ?? 0)), [on, scene, dress]);
  return (
    <div id="stage" class={`${turned ? 'turned' : ''} ${lefty ? 'lefty' : ''} deep ${on === false ? 'plain' : ''} ${picture.effects ? '' : 'sober'}`} style={{ width: `${w}px`, height: `${h}px`, '--u': String(u), '--back': BACK, '--x': `${Math.max(0, h - 390 * u)}px`, '--w': `${w}px` }}>
      <div class="ground" ref={host} />
      {on === false && <Field />}
      {on === null && seen.current && <div class="anew" role="status"><img src={egg} alt="" width="120" height="120" /><p>{lost ? t('正在恢复画面') : t('正在加载画面')}</p></div>}
      {dress ? <Wardrobe /> : !s ? <Landing /> : scene?.look ? (on ? <LiveTable key={sits} scene={told!} /> : on === false ? <Table key={sits} scene={told!} /> : null) : scene ? <Room scene={scene} /> : <main class="home" />}
      {s?.practice && scene?.look && on !== null && <PracticeLayer scene={scene} />}
      {s && scene && naming.value && <Namer />}
      {s && scene && writing.value && <Writer scene={scene} />}
      {opened.value && !s && <PracticeSheet />}
      {permission.value ? <OnlineNotice decide={permission.value} /> : sheet.value === 'leave' ? s && (s.table ? <Leaving /> : <Going />) : sheet.value && <Settings />}
      {offer.value && s && <Offered />}
      {elsewhere.value && s && !offer.value && <Elsewhere />}
      {instead.value && <Instead />}
      {busy.value && !s && <Busy />}
      {choosing.value && !s && <Choosing />}
      {pasting.value && !s && <Paste />}
      {/* During a hand the notice shares the header with chat. */}
      {s && (!scene?.look || scene.look.phase >= Phase.RoundOver || on === null) && <Comings />}
      {s && scene?.look && <Spoken key={s.practice?.n} scene={scene} />}
      {/* over whatever is open: it has to be read and pressed */}
      {s && <Called />}
      {s && <Line />}
      {prefs.value.fps && <Counter />}
    </div>
  );
}
