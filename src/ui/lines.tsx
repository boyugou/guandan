// How the devices of a room are connected, for whoever wants to know: as the browser tells it, and not guessed.

import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { t } from '../lang';
import type { Route } from '../net/direct';
import type { Sitter } from '../table/protocol';
import { Avatar, Group, Sheet } from './kit';
import { session } from './state';
import './replace.css';

/** ms between two looks. */
const LOOK = 2000;

/** Everybody to whom this device has a line of its own: all friends where the cards are dealt, and the host for a guest. */
function others(): [number, Sitter & { kind: 'person' }][] {
  const s = session.value;
  const scene = s?.link.scene.value;
  return (scene?.seats ?? []).flatMap((x, i): [number, Sitter & { kind: 'person' }][] => (x.kind === 'person' && i !== scene!.me && (s!.table ? x.here : x.host) ? [[i, x]] : []));
}
export const connected = () => others().length > 0;

const NAMES: Record<Route, () => string> = { near: () => t('同一网络直连'), direct: () => t('直接连接'), relay: () => t('经中转连接') };
const ABOUT: Record<Route, () => string> = {
  near: () => t('同一网络直连：两台设备在同一个网络里，牌局和语音不经过互联网。'),
  direct: () => t('直接连接：牌局和语音在两台设备之间直接传送，不经过中转服务器。'),
  relay: () => t('经中转连接：两台设备没有直接连上，牌局加密后由公共服务器转发。语音需要直接连接，现在不能用。'),
};

async function look(): Promise<Map<number, Route>> {
  const s = session.peek();
  const out = new Map<number, Route>();
  if (!s) return out;
  const web = s.door?.web.peek();
  const numbers = new Map([...(web ? s.door!.seats() : [])].map(([no, seat]) => [seat, no]));
  for (const [seat] of others()) {
    const no = numbers.get(seat);
    const way = s.table ? no !== undefined : !!s.way;
    const direct = s.table ? (no === undefined ? null : web!.direct(no)) : s.way?.line?.pair?.direct;
    // whoever came by a local address is on a line to this very device
    out.set(seat, !way ? 'direct' : direct?.open ? (await direct.route()) ?? 'direct' : 'relay');
  }
  return out;
}

export function Lines({ onClose }: { onClose: () => void }) {
  const ways = useSignal<Map<number, Route>>(new Map());
  useEffect(() => {
    let over = false;
    const again = () => void look().then((w) => over || (ways.value = w));
    again();
    const timer = setInterval(again, LOOK);
    return () => {
      over = true;
      clearInterval(timer);
    };
  }, []);
  const all = others();
  const kinds = (['near', 'direct', 'relay'] as Route[]).filter((k) => all.some(([seat]) => ways.value.get(seat) === k));
  return (
    <Sheet title={t('连接状态')} onClose={onClose} class="replace">
      {all.length > 0 && <Group>
        {all.map(([seat, who]) => {
          const way = ways.value.get(seat);
          return <div class="whom out" key={who.id}><Avatar who={who} /><span class="label">{who.name}</span><small>{way && NAMES[way]()}</small></div>;
        })}
      </Group>}
      {kinds.map((k) => <p class="fine" key={k}>{ABOUT[k]()}</p>)}
      {!session.value?.table && <p class="fine">{t('牌局由房主的设备运行，所以这里只显示你和房主之间的连接。')}</p>}
    </Sheet>
  );
}
