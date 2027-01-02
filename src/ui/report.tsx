// Reporting a player: on the page of services/support, outside the game, where one writes, reads over and sends it oneself.

import { useSignal } from '@preact/signals';
import { lang, t } from '../lang';
import { Button, Sheet } from './kit';

declare const __REPORT_TO__: string;
/** Empty where the build was given none: then there is no way to report, and nothing says so. */
export const REPORT_TO = __REPORT_TO__;

/** The apps for Android and Windows open nothing outside themselves. */
const opens = () => !('guandanApp' in window) || /Mac|iPhone|iPad/.test(navigator.userAgent);

/** A plain external link, with no referrer or access to the opener. */
export function Contact() {
  return REPORT_TO && opens() ? <a class="contact-developer" href={REPORT_TO + (lang.value === 'en' ? 'en/' : '')} target="_blank" rel="noopener noreferrer">{t('联系开发者')} ↗</a> : null;
}

export function Report({ onClose }: { onClose: () => void }) {
  const copied = useSignal(false);
  const page = `${REPORT_TO}${lang.value === 'en' ? 'en/' : ''}#conduct`;
  const copy = () => navigator.clipboard.writeText(page).then(() => {
    copied.value = true;
    setTimeout(() => (copied.value = false), 1500);
  }, () => {});
  return (
    <Sheet title={t('举报玩家')} onClose={onClose} class="replace">
      <p>{opens() ? t('举报页面会在浏览器里打开。内容由你自己填写，确认后才会发送给掼蛋的开发者。游戏不会自动附上聊天内容、录音、邀请链接或其他信息。') : t('请在浏览器里打开下面的网页。内容由你自己填写，确认后才会发送给掼蛋的开发者。')}</p>
      <p>{t('不想再看到或听到对方，可以屏蔽对方。房主可以把对方移出房间。')}</p>
      {opens() && <Button kind="main" onClick={() => void window.open(page, '_blank', 'noopener,noreferrer')}>{t('打开举报页面')}</Button>}
      <Button kind={opens() ? 'plain' : 'main'} onClick={copy}>{copied.value ? t('已复制') : t('复制网页地址')}</Button>
      <p class="fine">{page}</p>
    </Sheet>
  );
}
