// How friends get into the room: a link as a picture and to send, for those on the web, on this Wi-Fi or on Tailscale.

import { useSignal } from '@preact/signals';
import { useEffect, useMemo } from 'preact/hooks';
import { t } from '../lang';
import { qr } from '../net/qr';
import { play } from '../audio';
import { Button, IconButton, Sheet } from './kit';
import { canOpenWeb, openWeb, queue, session } from './state';

export function Code({ text, off }: { text: string; off?: boolean }) {
  const { n, path } = useMemo(() => {
    const m = qr(text);
    return { n: m.length, path: m.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('') };
  }, [text]);
  return <svg class={`code ${off ? 'off' : ''}`} viewBox={`-3 -3 ${n + 6} ${n + 6}`} role="img" aria-label={t('进房间的二维码')} shape-rendering="crispEdges"><rect x="-3" y="-3" width={n + 6} height={n + 6} rx="2" fill="#fdf9ee" /><path d={path} fill="#1d2321" /></svg>;
}

type Way = 'wifi' | 'web' | 'tailscale';
/** Tailscale gives out the addresses 100.64.0.0/10; whoever has one of its own in front of the Wi-Fi one is rare. */
export const wayOf = (link: string): Way => (link.startsWith('https:') || link.includes('#r=') ? 'web' : /^http:\/\/100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(link) ? 'tailscale' : 'wifi');

/** The one link to send where there is no room to choose: over the web, which works from everywhere, if there is one. */
export const sendable = (links: string[]) => links.find((l) => wayOf(l) === 'web') ?? (links[0] && `${links[0]}#join`);

export function Invitation() {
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
  const names: Record<Way, string> = { wifi: 'Wi-Fi', web: t('网上'), tailscale: 'Tailscale' };
  const all = door.links.value;
  const ways = (['wifi', 'web', 'tailscale'] as Way[]).filter((w) => all.some((l) => wayOf(l) === w));
  const offer = canOpenWeb() && !door.web.value && <Button class="open-web" onClick={() => (openWeb(), (chosen.value = 'web'))}>{t('朋友在别处？开个网上的链接')}</Button>;
  if (!ways.length) return <div class="invitation none"><p class="lost-net">{t('没有连上网络。先连 Wi-Fi，或者打开个人热点。')}</p>{offer}</div>;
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
  const share = app ? () => app(link) : navigator.share ? () => void navigator.share({ title: t('掼蛋'), text: six ? t('来打掼蛋，六个人一桌，三副牌。') : t('来打掼蛋，三缺一。'), url: link }).catch(() => {}) : null;
  // whoever waits is more important than how one gets in
  const full = queue.value.length > 0 && <p class="queue" role="status">{t('{names}在等位子', { names: queue.value.join(t('、')) })}{t('。')}{session.value!.link.scene.value?.look ? t('有人离开，就轮到他坐。') : t('请谁离座，就轮到他坐。')}</p>;
  return (
    <div class={`invitation ${web ? 'far' : ''}`}>
      {link && <Code text={link} off={web && !up} />}
      <div>
        {ways.length > 1 && (
          <div class="ways-in" role="tablist">
            {ways.map((w) => <button type="button" role="tab" aria-selected={w === way} class={w === way ? 'on' : ''} onClick={() => (chosen.value = w)}>{names[w]}</button>)}
          </div>
        )}
        {web && !link ? offer || <p role="status">{t('正在开门，稍等一下。')}</p> : web ? (
          <>
            {full || <p role="status">{up ? t('发链接或者扫码，朋友点开就进来。这一页要开着。') : door.web.value?.barred.value ? t('这里的网好像不让网页开房间。换成手机流量或者热点，房间会自己开好。') : late.value ? t('连不上网，还在试。朋友现在进不来。') : t('正在开门，稍等一下。')}</p>}
            <div class="send">
              {share && <Button kind="main" onClick={share}>{t('发给朋友')}</Button>}
              <Button kind={share ? 'plain' : 'main'} class="copy" onClick={copy}>{copied.value ? t('复制好了') : t('复制链接')}</Button>
            </div>
          </>
        ) : (
          <>
            {full || <p>{way === 'wifi' ? t('连同一个 Wi-Fi，用相机扫一扫就能进来。') : t('朋友的设备要在同一个 Tailscale 网络里。')}</p>}
            <div class="address">
              <button type="button" class="link" onClick={copy}><b>{copied.value ? t('复制好了') : link.replace('#join', '').replace(/^http:\/\/|\/$/g, '')}</b><small>{t('复制')}</small></button>
              {links.length > 1 && <IconButton name="swap" label={t('进不来？换个地址')} onClick={() => (play('tap'), at.value++)} />}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
export const RoomSheet = ({ onClose }: { onClose: () => void }) => <Sheet title={t('请朋友进来')} onClose={onClose}><Invitation /></Sheet>;
