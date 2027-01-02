// The policy is part of the game. Reading it does not fetch a page, even on a guest's device.
import zh from '../../PRIVACY.md?raw';
import en from '../../PRIVACY.en.md?raw';
import { useSignal } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { lang, t } from '../lang';
import { Button, Sheet } from './kit';
import './privacy.css';

const paragraph = (line: string) => line.replace(/^- /, '').split(/(\*\*.+?\*\*|\[.*?\]\(https:\/\/[^)]+\)|`[^`]+`)/g).map((s) => {
  if (s.startsWith('**')) return <strong>{s.slice(2, -2)}</strong>;
  if (s.startsWith('`')) return <code>{s.slice(1, -1)}</code>;
  const link = /^\[(.*?)\]\((https:\/\/[^)]+)\)$/.exec(s);
  return link ? <a href={link[2]} target="_blank" rel="noopener noreferrer">{link[1]}</a> : s;
});

export function Privacy({ controls = false }: { controls?: boolean }) {
  const step = useSignal<'ready' | 'confirm' | 'busy' | 'failed'>('ready');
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
  const policy = lang.value === 'en' ? en : zh;
  return (
    <details class="privacy" onToggle={(e) => {
      const box = e.currentTarget;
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
      {policy.trim().split('\n').slice(1).filter(Boolean).map((s) => s.startsWith('## ') ? <h3>{s.slice(3)}</h3> : <p>{paragraph(s)}</p>)}
    </details>
  );
}

export function OnlineNotice({ decide }: { decide: (yes: boolean) => void }) {
  return (
    <Sheet class="online-notice" title={t('网上联机')} onClose={() => decide(false)}>
      <p>{t('消息加密后，由 EMQ、HiveMQ、Mosquitto 的服务器中转。Cloudflare 的服务器帮助设备直接连接。这些服务能看到你的 IP 地址和连接时间。直接连接的双方也能看到彼此的 IP 地址。')}</p>
      <p>{t('请只把链接发给信任的人。同桌能看到你的名字和聊天内容，房主的设备会保存座位。离开或关闭房间后，连接停止。')}</p>
      <Privacy />
      <div class="decide">
        <Button onClick={() => decide(false)}>{t('暂不连接')}</Button>
        <Button class="accept-online" kind="main" onClick={() => decide(true)}>{t('同意并连接')}</Button>
      </div>
    </Sheet>
  );
}
