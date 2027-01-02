// The policy is part of the game. Reading it does not fetch a page, even on a guest's device.
import zh from '../../PRIVACY.md?raw';
import en from '../../PRIVACY.en.md?raw';
import { lang, t } from '../lang';
import { Button, Sheet } from './kit';
import './privacy.css';

const paragraph = (line: string) => line.replace(/^- /, '').split(/(\*\*.+?\*\*|\[.*?\]\(https:\/\/[^)]+\)|`[^`]+`)/g).map((s) => {
  if (s.startsWith('**')) return <strong>{s.slice(2, -2)}</strong>;
  if (s.startsWith('`')) return <code>{s.slice(1, -1)}</code>;
  const link = /^\[(.*?)\]\((https:\/\/[^)]+)\)$/.exec(s);
  return link ? <a href={link[2]} target="_blank" rel="noopener noreferrer">{link[1]}</a> : s;
});

export function Privacy() {
  const policy = lang.value === 'en' ? en : zh;
  return (
    <details class="privacy" onToggle={(e) => {
      const box = e.currentTarget;
      if (box.open) box.scrollIntoView({ block: 'start' });
    }}>
      <summary>{t('隐私政策')}</summary>
      {policy.trim().split('\n').slice(1).filter(Boolean).map((s) => s.startsWith('## ') ? <h3>{s.slice(3)}</h3> : <p>{paragraph(s)}</p>)}
    </details>
  );
}

export function OnlineNotice({ decide }: { decide: (yes: boolean) => void }) {
  return (
    <Sheet class="online-notice" title={t('网上联机')} onClose={() => decide(false)}>
      <p>{t('EMQ、HiveMQ、Mosquitto 中转加密消息，Cloudflare 帮助直连。这些服务能看到 IP 地址和连接时间。直连双方也能看到彼此的 IP。')}</p>
      <p>{t('只把链接发给信任的人。同桌能看到名字和聊天，房主会在本机保存座位。离开或关房后停止连接。')}</p>
      <Privacy />
      <div class="decide">
        <Button onClick={() => decide(false)}>{t('暂不联网')}</Button>
        <Button class="accept-online" kind="main" onClick={() => decide(true)}>{t('同意并连接')}</Button>
      </div>
    </Sheet>
  );
}
