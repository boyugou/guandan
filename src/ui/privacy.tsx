// The policy is a file of the game, one for each language, and comes when it is opened. It is kept for times without a
// connection like everything else, and nothing outside is asked for it. The question before going online does not wait for it.
import { useSignal } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { lang, t } from '../lang';
import { Button, Sheet } from './kit';
import { Later } from './later';
import './privacy.css';

const paragraph = (line: string) => line.replace(/^- /, '').split(/(\*\*.+?\*\*|\[.*?\]\(https:\/\/[^)]+\)|`[^`]+`)/g).map((s) => {
  if (s.startsWith('**')) return <strong>{s.slice(2, -2)}</strong>;
  if (s.startsWith('`')) return <code>{s.slice(1, -1)}</code>;
  const link = /^\[(.*?)\]\((https:\/\/[^)]+)\)$/.exec(s);
  return link ? <a href={link[2]} target="_blank" rel="noopener noreferrer">{link[1]}</a> : s;
});

const POLICY = { zh: () => import('../../PRIVACY.md?raw'), en: () => import('../../PRIVACY.en.md?raw') };

function Policy({ text }: { text: string }) {
  const first = useRef<HTMLDivElement>(null);
  // there was nothing to scroll to before
  useLayoutEffect(() => first.current!.closest('details')!.scrollIntoView({ block: 'start' }), []);
  return <div ref={first}>{text.trim().split('\n').slice(1).filter(Boolean).map((s) => s.startsWith('## ') ? <h3>{s.slice(3)}</h3> : <p>{paragraph(s)}</p>)}</div>;
}

export function Privacy({ controls = false }: { controls?: boolean }) {
  const step = useSignal<'ready' | 'confirm' | 'busy' | 'failed'>('ready');
  const own = lang.value === 'en' ? 'en' : 'zh';
  const open = useSignal(false);
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (step.value !== 'confirm') return;
    panel.current?.scrollIntoView({ block: 'nearest' });
    panel.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [step.value]);
  const reset = async () => {
    if (!controls || step.peek() !== 'confirm') return;
    step.value = 'busy';
    try {
      // GitHub Pages shares its origin with unrelated apps. Never call Storage.clear().
      for (const storage of [localStorage, sessionStorage]) {
        for (const key of Object.keys(storage)) if (key.startsWith('guandan.')) storage.removeItem(key);
      }
      // Wait for the Apple app's second copy before reloading the page that reads it back.
      await window.guandanApp?.erase?.();
      location.reload();
    } catch { step.value = 'failed'; }
  };
  return (
    <details class="privacy" onToggle={(e) => {
      const box = e.currentTarget;
      open.value = box.open;
      if (box.open) box.scrollIntoView({ block: 'start' });
      else if (step.peek() === 'confirm') step.value = 'ready';
    }}>
      <summary>{t('隐私政策')}</summary>
      {controls && <div class="erase-game" ref={panel}>
        {step.value === 'confirm' ? <>
          <p role="alert">{t('请先关闭其他掼蛋页面。名字、设置、房间标识、存档和战绩都会清除，无法恢复。')}</p>
          <Button kind="quiet" onClick={() => (step.value = 'ready')}>{t('取消')}</Button>
          <Button kind="main" onClick={reset}>{t('清除并重新打开')}</Button>
        </> : <>
          {step.value === 'failed' && <p role="alert">{t('清除失败，请重试')}</p>}
          <Button class="prepare" disabled={step.value === 'busy'} onClick={() => (step.value = 'confirm')}>{t('清除本机数据')}</Button>
        </>}
      </div>}
      {open.value && <Later key={own} get={POLICY[own]} show={(m) => <Policy text={m.default} />} />}
    </details>
  );
}

export function OnlineNotice({ decide }: { decide: (yes: boolean) => void }) {
  return (
    <Sheet class="online-notice" title={t('网上联机')} onClose={() => decide(false)}>
      <p>{t('消息加密后，由 EMQ、HiveMQ、Mosquitto 的服务器中转。Cloudflare 的服务器帮助设备直接连接。这些服务能看到你的 IP 地址和连接时间。直接连接的双方也能看到彼此的 IP 地址。')}{t('如果连不上这些服务器，改用 nos.lol 和 nostr.mom 中转。')}</p>
      <p>{t('请只把链接发给信任的人。同桌能看到你的名字和聊天内容，房主的设备会保存座位。离开或关闭房间后，连接停止。')}</p>
      <Privacy />
      <div class="decide">
        <Button onClick={() => decide(false)}>{t('暂不连接')}</Button>
        <Button class="accept-online" kind="main" onClick={() => decide(true)}>{t('同意并连接')}</Button>
      </div>
    </Sheet>
  );
}
