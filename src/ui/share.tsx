import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../lang';
import type { Scene } from '../table/protocol';
import { asPlayed } from './comings';
import { Button, Sheet } from './kit';
import { picture } from './picture';
import { session, sheet } from './state';
import './share.css';

/** Once a match is over that was played with others: alone there is nobody to send it to. */
export const ShareResult = ({ scene }: { scene: Scene }) => (scene.look?.result?.over && !session.value?.practice && scene.seats.filter((s) => s.kind === 'person').length > 1 ? <Button kind="quiet" class="review-now" onClick={() => (sheet.value = 'picture')}>{t('结果图片')}</Button> : null);

export function Shared({ scene, onClose }: { scene: Scene; onClose: () => void }) {
  const [made, setMade] = useState<{ file: File; url: string } | null>(null);
  const [failed, setFailed] = useState(false);
  // what it was when the panel was opened: the next match may begin meanwhile
  const shown = useRef(scene);
  useEffect(() => {
    let url = '', gone = false;
    picture(asPlayed(shown.current)).then((b) => {
      if (gone) return;
      if (!b) return setFailed(true);
      url = URL.createObjectURL(b);
      setMade({ file: new File([b], 'guandan.png', { type: 'image/png' }), url });
    }, () => setFailed(true));
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, []);
  const files = made && { files: [made.file] };
  const may = !!files && !!navigator.canShare?.(files);
  const save = () => Object.assign(document.createElement('a'), { href: made!.url, download: made!.file.name }).click();
  return (
    <Sheet title={t('结果图片')} onClose={onClose} class="picture">
      {failed ? <p role="status">{t('图片生成失败')}</p> : made ? <img src={made.url} alt={t('这一场的结果')} /> : <i class="wait" />}
      <div>
        {may && <Button kind="main" onClick={() => void navigator.share(files!).catch(() => {})}>{t('分享')}</Button>}
        {/* the apps have no downloads: there the picture is held, or shared */}
        {made && !window.guandanApp && !window.guandanLan && <Button kind={may ? 'plain' : 'main'} onClick={save}>{t('保存')}</Button>}
        <p class="hint">{t('图片在本机生成，不会上传。')}{made && t('也可以长按图片保存。')}</p>
      </div>
    </Sheet>
  );
}
