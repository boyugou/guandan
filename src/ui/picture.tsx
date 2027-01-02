// How one's own table looks: scenic or simple, and for the scenic one its place and how much is spent on drawing it.

import { signal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { play } from '../audio';
import { t } from '../lang';
import { changed, pictureOf, PRESETS, ratesFor, screenOf, SHARES, type Drive, type Picture } from '../picture';
import { arrows, Button, Choice, Switch } from './kit';
import { again, early, live } from './live';
import { missed, onWay, PLACES_, style, thumb } from './place';
import { Reset } from './reset';
import { prefer, prefs } from './state';
import './picture.css';

const less = matchMedia('(prefers-reduced-motion: reduce)');
/** The system asks for less motion. */
export const calm = signal(less.matches);
less.addEventListener('change', () => (calm.value = less.matches));

let can: boolean | undefined;
/** Whether the device can draw the scenic table at all. Asked once: each answer takes a canvas. */
const drawable = () => can ??= (() => {
  if (live.peek()) return true;
  const g = document.createElement('canvas').getContext('webgl2');
  g?.getExtension('WEBGL_lose_context')?.loseContext();
  return !!g;
})();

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
      <div class="choice where" role="radiogroup" onKeyDown={arrows} aria-label={t('场景')} ref={row}>
        {PLACES_.map(([id, name]) => (
          <button type="button" role="radio" aria-checked={place === id} class={place === id ? 'on' : ''} onClick={() => (play('tap'), prefer({ place: id }))}>
            <img src={thumb(id)} alt="" draggable={false} /><span>{name}</span>
            {onWay.value?.id === id && <i style={{ '--p': onWay.value.share }} role="progressbar" aria-label={t('正在加载场景')} />}
          </button>
        ))}
      </div>
      {missed.value && <p class="not-there" role="status">{t('场景“{name}”还没有下载。请连接网络后再选。', { name: PLACES_.find(([id]) => id === missed.value)![1] })}</p>}
    </>
  );
}

/** How often this screen turns, as far as the browser lets a page see it: asked when one looks, for it changes with the battery. */
function useScreen() {
  const rate = useRef(signal(0)).current;
  useEffect(() => {
    let asked = 0, last = 0;
    const gaps: number[] = [];
    const look = (now: number) => {
      if (last && now > last) gaps.push((now - last) / 1000);
      last = now;
      if (gaps.length >= 40) rate.value = screenOf(gaps.splice(0));
      // the first answer comes soon, and it is asked again now and then
      if (rate.value && !gaps.length) return (last = 0), void (wait = setTimeout(() => (asked = requestAnimationFrame(look)), 3000));
      asked = requestAnimationFrame(look);
    };
    let wait = setTimeout(() => (asked = requestAnimationFrame(look)), 400);
    return () => (clearTimeout(wait), cancelAnimationFrame(asked));
  }, []);
  return rate.value;
}
const SAFARI = navigator.vendor.startsWith('Apple');

const change = (by: Partial<Picture>) => prefer(changed(prefs.peek(), by));
function Effects({ p }: { p: Picture }) {
  return <Switch label={t('特效')} note={calm.value ? t('系统已设置减少动态效果') : t('炸弹的碎片、闪光和光线变化')} value={p.effects && !calm.value} disabled={calm.value} onChange={(effects) => change({ effects })} />;
}

function Details({ p }: { p: Picture }) {
  const screen = useScreen();
  const rates = ratesFor(screen || 60);
  const still = calm.value;
  const why = t('系统已设置减少动态效果');
  return (
    <>
      <Choice label={t('帧率上限')} value={p.rate} options={[...(p.rate && !rates.includes(p.rate) ? [...rates, p.rate].sort((a, b) => a - b) : rates).map((r): [number, string] => [r, `${r}`]), [0, t('跟随屏幕')]]} onChange={(rate) => change({ rate })}
        note={screen > 0 && `${t('当前屏幕每秒最多显示 {n} 帧', { n: screen })}${SAFARI && screen >= 50 && screen <= 61 ? t('。Safari 和应用通常限制为 60 帧') : ''}`} />
      <Switch label={t('静止时降低帧率')} note={t('没有动画时每秒 10 至 30 帧，更省电')} value={p.rest} onChange={(rest) => change({ rest })} />
      <Choice label={t('清晰度')} note={p.sharp ? t('占屏幕像素的比例') : t('设备较慢时自动降低')} value={p.sharp} options={[[0, t('自动')], ...SHARES.map((x): [number, string] => [x, `${x * 100}%`])]} onChange={(sharp) => change({ sharp })} />
      <Switch label={t('抗锯齿')} note={t('物体边缘更平滑。切换时画面会重新加载')} value={p.smooth} onChange={(smooth) => change({ smooth })} />
      <Switch label={t('阴影')} note={t('牌和人物在桌面上的影子')} value={p.shadow} onChange={(shadow) => change({ shadow })} />
      <Switch label={t('背景动态')} note={still ? why : t('树影、炊烟、飞雪和车窗外的景色')} value={p.life && !still} disabled={still} onChange={(life) => change({ life })} />
      <Effects p={p} />
      <Switch label={t('镜头晃动')} note={still ? why : t('炸弹落桌时震动，平时缓慢移动')} value={p.shake && !still} disabled={still} onChange={(shake) => change({ shake })} />
      <Switch label={t('显示帧率')} value={prefs.value.fps} onChange={(fps) => prefer({ fps })} />
    </>
  );
}

/** Stays as one left it while the page is open. */
const open = signal(false);
/** The style of the table first, and below it what belongs to that style. */
export function PictureChoices() {
  const { flat, drive } = prefs.value;
  const p = pictureOf(prefs.value);
  const scenic = drawable();
  const names: [Drive, string][] = [['auto', t('自动')], ['save', t('省电')], ['full', t('高清')]];
  const styles: [boolean, string, string][] = [[false, t('实景'), scenic ? t('立体牌桌，有场景和人物动作') : t('不可用：浏览器不支持 WebGL 2')], [true, t('简洁'), t('平面牌桌，更省电，旧手机也流畅')]];
  return (
    <section class="group" data-part="view">
      <h3>{t('牌桌样式')}</h3>
      <div class="choice styles" role="radiogroup" onKeyDown={arrows} aria-label={t('牌桌样式')}>
        {styles.map(([is, name, about]) => {
          const on = (flat || !scenic) === is;
          return <button type="button" role="radio" aria-checked={on} class={on ? 'on' : ''} disabled={!is && !scenic} onClick={() => (play('tap'), !is && !flat && live.peek() === false && !early.peek() && again.value++, prefer({ flat: is }))}><img src={style(is)} alt="" draggable={false} /><span><b>{name}</b><small>{about}</small></span></button>;
        })}
      </div>
      {!flat && scenic && live.value === false && <p class="not-there" role="status">{early.value ? t('实景正在下载。下载完成后，从下一副开始使用。') : t('实景加载失败，暂时使用简洁牌桌。点“实景”可重试。')}</p>}
      {!flat && scenic && <><h4>{t('场景')}</h4><Places /></>}
      <div class="rows-of">
        {flat || !scenic ? <Effects p={p} /> : (
          <>
            <Choice label={t('画质')} value={drive in PRESETS || drive === 'own' ? drive : 'auto'} options={drive === 'own' ? [...names, ['own', t('自定义')]] : names} onChange={(x) => prefer({ drive: x })}
              note={{ auto: t('设备较慢时自动降低清晰度'), save: t('清晰度减半，每秒最多 30 帧'), full: t('清晰度最高，耗电较多'), own: '' }[drive] ?? ''} />
            <Button kind="quiet" class="more" aria-expanded={open.value} onClick={() => (open.value = !open.value)}>{t('更多画面设置')}</Button>
            {open.value && <Details p={p} />}
          </>
        )}
        <Reset part={t('画面')} of={['flat', 'drive', 'own', 'fps', 'place']} />
      </div>
    </section>
  );
}

/** How many pictures were drawn in the last second. */
export function Counter() {
  const text = useRef<HTMLOutputElement>(null);
  const on = live.value;
  useEffect(() => {
    if (!on) return;
    let [was, at] = [on.drawn, performance.now()];
    const every = setInterval(() => {
      const now = performance.now();
      text.current!.textContent = t('{n} 帧', { n: Math.round(((on.drawn - was) * 1000) / (now - at)) });
      [was, at] = [on.drawn, now];
    }, 1000);
    return () => clearInterval(every);
  }, [on]);
  return on ? <output class="rate" aria-hidden="true" ref={text} /> : null;
}
