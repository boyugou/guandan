// How friends get into the room: a link as a picture and to send, for those on the web, on this Wi-Fi or on Tailscale.

import type { ComponentChildren } from 'preact';
import { signal, useSignal } from '@preact/signals';
import { useEffect, useMemo } from 'preact/hooks';
import { t } from '../lang';
import { qr } from '../net/qr';
import { play } from '../audio';
import { inChat } from './chat';
import { Button, IconButton, Sheet } from './kit';
import { borrowed, canOpenWeb, left, openWeb, queue, renewLink, session } from './state';

export function Code({ text, off }: { text: string; off?: boolean }) {
  const { n, path } = useMemo(() => {
    const m = qr(text);
    return { n: m.length, path: m.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('') };
  }, [text]);
  return <svg class={`code ${off ? 'off' : ''}`} viewBox={`-3 -3 ${n + 6} ${n + 6}`} role="img" aria-label={t('加入房间的二维码')} shape-rendering="crispEdges"><rect x="-3" y="-3" width={n + 6} height={n + 6} rx="2" fill="#fdf9ee" /><path d={path} fill="#1d2321" /></svg>;
}

type Way = 'wifi' | 'web' | 'tailscale';
/** Tailscale gives out the addresses 100.64.0.0/10; whoever has one of its own in front of the Wi-Fi one is rare. */
export const wayOf = (link: string): Way => (link.startsWith('https:') || link.includes('#r=') ? 'web' : /^http:\/\/100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(link) ? 'tailscale' : 'wifi');

/** The one link to send where there is no room to choose: over the web, which works from everywhere, if there is one. */
export const sendable = (links: string[]) => links.find((l) => wayOf(l) === 'web') ?? (links[0] && `${links[0]}#join`);

const renews = signal(false);
/** Asked before the old link ends. It stands outside the column with the link, which scrolls. */
export function Renewal() {
  const close = () => (renews.value = false);
  useEffect(() => void close(), []);
  return renews.value ? (
    <Sheet title={t('换新链接')} onClose={close} class="instead">
      <p>{t('旧链接会失效，以后加入要用新链接。')}{(left().length > 0 || queue.value.length > 0) && t('已入座或排队的网上玩家会收到新链接。请先确认都是好友。')}</p>
      <Button kind="main" onClick={() => (close(), void renewLink())}>{t('换新链接')}</Button>
      <Button kind="quiet" onClick={close}>{t('取消')}</Button>
    </Sheet>
  ) : null;
}

/** `title`: what it is for, where nothing above says it. */
export function Invitation({ title }: { title?: ComponentChildren }) {
  const { door } = session.value!;
  const chosen = useSignal<Way | null>(null);
  const at = useSignal(0);
  const copied = useSignal(false);
  const late = useSignal(false);
  const up = !door?.web.value || door.web.value.up.value;
  useEffect(() => {
    late.value = false;
    const timer = up ? undefined : setTimeout(() => (late.value = true), 9000);
    return () => clearTimeout(timer);
  }, [up]);
  if (!door) return null;
  const six = session.value!.link.scene.value?.seats.length === 6;
  const names: Record<Way, string> = { wifi: 'Wi-Fi', web: t('互联网'), tailscale: 'Tailscale' };
  const all = door.links.value;
  const ways = (['wifi', 'web', 'tailscale'] as Way[]).filter((w) => all.some((l) => wayOf(l) === w));
  const offer = canOpenWeb() && !door.web.value && <Button class="open-web" onClick={() => (openWeb(), (chosen.value = 'web'))}>{t('通过互联网邀请好友')}</Button>;
  if (!ways.length) return <div class="invitation none"><p class="lost-net">{t('没有网络。请连接 Wi-Fi 或打开个人热点。')}</p>{offer}</div>;
  // one more way, for friends elsewhere: it is opened only when asked for
  if (!ways.includes('web') && (offer || door.web.value)) ways.splice(1, 0, 'web');
  const way = chosen.value && ways.includes(chosen.value) ? chosen.value : ways[0];
  const links = all.filter((l) => wayOf(l) === way);
  const web = way === 'web';
  const link = web ? links[0] ?? '' : `${links[at.value % links.length]}#join`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      copied.value = true;
      setTimeout(() => (copied.value = false), 1500);
    } catch { /* it can still be read aloud */ }
  };
  const app = window.guandanApp?.share;
  const share = app ? () => app(link) : navigator.share ? () => void navigator.share({ title: t('掼蛋'), text: six ? t('来打六人掼蛋，打开链接就能加入。') : t('来打掼蛋，打开链接就能加入。'), url: link }).catch(() => {}) : null;
  // whoever waits is more important than how one gets in
  const full = queue.value.length > 0 && <p class="queue" role="status">{t('{names}正在排队', { names: queue.value.join(t('、')) })}{t('。')}{t('有空座位后自动入座。')}</p>;
  return (
    <div class={`invitation ${web ? 'far' : ''}`}>
      {link && <Code text={link} off={web && !up} />}
      <div>
        {ways.length > 1 && (
          <div class="ways-in" role="tablist">
            {ways.map((w) => <button type="button" role="tab" aria-selected={w === way} class={w === way ? 'on' : ''} onClick={() => (chosen.value = w)}>{names[w]}</button>)}
          </div>
        )}
        {web && !link ? offer || <p role="status">{title}{t('正在开房间，请稍等。')}</p> : web ? (
          <>
            {full || <p role="status">{title}{up && door.web.value?.barred.value ? t('当前网络可能限制了连接，部分好友可能无法加入。请改用手机流量或热点。') : up ? inChat() ? t('请点右上角“…”，选择在浏览器中打开，再开房间。') : borrowed.value ? t('把链接发给好友，或让好友扫码加入。请保持本页面打开。') : t('把链接发给好友，或让好友扫码加入。下次还是这个链接。请保持本页面打开。') : door.web.value?.barred.value ? t('当前网络可能限制了开房间。请改用手机流量或热点，之后会自动继续。') : late.value ? t('网络连接失败，正在重试。好友暂时无法加入。') : t('正在开房间，请稍等。')}</p>}
            <div class="send">
              {share && <Button kind="main" onClick={share}>{t('邀请好友')}</Button>}
              <Button kind={share ? 'plain' : 'main'} class="copy" onClick={copy}>{copied.value ? t('已复制') : t('复制链接')}</Button>
              {/* in a match nobody is to lose their hand over it */}
              {!session.value!.link.scene.value?.look && session.value!.table && !borrowed.value && <Button kind="quiet" class="renew" onClick={() => (renews.value = true)}>{t('换新链接')}</Button>}
            </div>
          </>
        ) : (
          <>
            {full || <p>{title}{way === 'wifi' ? t('请好友连接同一个 Wi-Fi，然后用相机扫码加入。') : t('好友的设备需要连接同一个 Tailscale 网络。')}</p>}
            <div class="address">
              <button type="button" class="link" onClick={copy}><b>{copied.value ? t('已复制') : link.replace('#join', '').replace(/^http:\/\/|\/$/g, '')}</b><small>{t('复制')}</small></button>
              {links.length > 1 && <IconButton name="swap" label={t('无法加入？换一个地址')} onClick={() => (play('tap'), at.value++)} />}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
export const RoomSheet = ({ onClose }: { onClose: () => void }) => <Sheet title={t('邀请好友')} onClose={onClose}><Invitation /></Sheet>;
