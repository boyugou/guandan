// Reporting a player: by the mail program of whoever reports, who reads and sends everything. The game adds nothing.

import { useSignal } from '@preact/signals';
import { t } from '../lang';
import { Button, Sheet } from './kit';
import './replace.css';

declare const __REPORT_TO__: string;
/** Empty where the build was given none: then there is no way to report, and nothing says so. */
export const REPORT_TO = __REPORT_TO__;

/** The apps for Android and Windows open nothing outside themselves. */
const mails = () => !('guandanApp' in window) || /Mac|iPhone|iPad/.test(navigator.userAgent);

/** Questions only: no name, no link, nothing of what was said. */
export const draft = () => `mailto:${REPORT_TO}?subject=${encodeURIComponent(t('举报掼蛋玩家'))}&body=${encodeURIComponent([t('发生了什么：'), t('大约什么时间：'), t('对方显示的名字：')].join('\r\n\r\n\r\n'))}`;

export function Report({ onClose }: { onClose: () => void }) {
  const copied = useSignal(false);
  const copy = () => navigator.clipboard.writeText(REPORT_TO).then(() => {
    copied.value = true;
    setTimeout(() => (copied.value = false), 1500);
  }, () => {});
  return (
    <Sheet title={t('举报玩家')} onClose={onClose} class="replace">
      <p>{t('举报通过邮件发给掼蛋的开发者。邮件由你自己写、自己发送，游戏不会自动附上聊天内容、录音、邀请链接或其他信息。请不要在邮件里写邀请链接。')}</p>
      <p>{t('不想再看到或听到对方，可以屏蔽文字并静音。房主可以把对方移出房间。')}</p>
      {mails() && <Button kind="main" onClick={() => void (location.href = draft())}>{t('写邮件')}</Button>}
      <Button kind={mails() ? 'plain' : 'main'} onClick={copy}>{copied.value ? t('已复制') : t('复制邮箱地址')}</Button>
      <p class="fine">{REPORT_TO}</p>
    </Sheet>
  );
}
