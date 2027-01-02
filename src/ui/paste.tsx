// Whoever has the game on the home screen, or as an app, gets an invitation in a chat, and the link opens somewhere else.
import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../lang';
import { invitationIn } from './chat';
import { Button, Sheet } from './kit';

export const pasting = signal(false);

/** Goes there. False if it is no invitation. */
function open(text: string): boolean {
  const to = invitationIn(text);
  if (!to) return false;
  pasting.value = false;
  if ('hash' in to) location.hash = to.hash;
  else location.href = to.href;
  return true;
}

export function Paste() {
  const field = useRef<HTMLInputElement>(null);
  const [bad, setBad] = useState(false);
  useEffect(() => {
    let gone = false;
    // the browser may ask first, or refuse: then one pastes by hand
    void navigator.clipboard?.readText?.().then((text) => void (gone || open(text)), () => {});
    return () => void (gone = true);
  }, []);
  const go = (e: Event) => {
    e.preventDefault();
    setBad(!open(field.current!.value));
  };
  return (
    <Sheet title={t('粘贴邀请链接')} onClose={() => (pasting.value = false)} class="instead paste">
      <form onSubmit={go}>
        <input ref={field} class="address" type="text" inputMode="url" autocomplete="off" spellcheck={false} aria-label={t('邀请链接')} placeholder="https://…" onInput={() => setBad(false)} />
        <p role="status">{bad ? t('这不是有效的邀请链接。请复制好友发来的完整链接。') : ' '}</p>
        <Button kind="main" type="submit">{t('打开链接')}</Button>
      </form>
    </Sheet>
  );
}
