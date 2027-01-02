// What the game is made of. The texts are a file of their own (notices.tsx), fetched when this is opened.
import { useSignal } from '@preact/signals';
import { t } from '../lang';
import { Later } from './later';

const notices = () => import('./notices');

export function Licenses() {
  const open = useSignal(false);
  return (
    <details class="licenses fine" onToggle={(e) => e.target === e.currentTarget && (open.value = e.currentTarget.open)}>
      <summary>{t('开源许可与致谢')}</summary>
      {open.value && <Later get={notices} show={({ Notices }) => <Notices />} />}
    </details>
  );
}
