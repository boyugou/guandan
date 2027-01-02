import { t } from '../lang';
import { Button, Sheet } from './kit';

/** One tap does not end a match. What was played is kept until another one begins. */
export const Ending = ({ onEnd, onClose }: { onEnd: () => void; onClose: () => void }) => (
  <Sheet title={t('结束这场牌局？')} onClose={onClose} class="instead">
    <p>{t('所有人会回到座位页面。开始新牌局之前，仍可以从首页继续这场牌局。')}</p>
    <Button kind="main" onClick={onClose}>{t('继续牌局')}</Button>
    <Button onClick={onEnd}>{t('结束牌局')}</Button>
  </Sheet>
);
