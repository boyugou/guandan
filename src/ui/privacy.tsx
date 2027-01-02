// The policy is part of the game. Reading it does not fetch a page, even on a guest's device.
import zh from '../../PRIVACY.md?raw';
import en from '../../PRIVACY.en.md?raw';
import { useSignal } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { lang, t } from '../lang';
import type { OnlineChoice } from './state';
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
          <p role="alert">{t('先关闭其他掼蛋页面。昵称、设置、房间标识、存档和战绩都会清除，不能找回。')}</p>
          <Button kind="quiet" onClick={() => (step.value = 'ready')}>{t('算了')}</Button>
          <Button kind="main" onClick={reset}>{t('清除并重启')}</Button>
        </> : <>
          {step.value === 'failed' && <p role="alert">{t('没有清除成功，请重试')}</p>}
          <Button class="prepare" disabled={step.value === 'busy'} onClick={() => (step.value = 'confirm')}>{t('清除本机数据')}</Button>
        </>}
      </div>}
      {policy.trim().split('\n').slice(1).filter(Boolean).map((s) => s.startsWith('## ') ? <h3>{s.slice(3)}</h3> : <p>{paragraph(s)}</p>)}
    </details>
  );
}

export function OnlineNotice({ decide }: { decide: (mode: OnlineChoice) => void }) {
  return (
    <Sheet class="online-notice" title={t('网上联机')} onClose={() => decide(false)}>
      <p>{t('EMQ、HiveMQ、Mosquitto 中转加密消息。Cloudflare 帮助直连。这些服务可见 IP 和连接时间。尝试直连就可能让对方看到你的 IP。只用中转可对同桌隐藏 IP，但不能用语音。')}</p>
      <p>{t('链接只给认识的人。同桌可见昵称和聊天，房主保存座位。离开就断开。')}</p>
      <Privacy />
      <div class="decide">
        <Button onClick={() => decide(false)}>{t('暂不联网')}</Button>
        <Button class="relay-online" onClick={() => decide('relay')}>{t('只用中转')}</Button>
        <Button class="accept-online" onClick={() => decide('direct')}>{t('允许直连')}</Button>
      </div>
    </Sheet>
  );
}
