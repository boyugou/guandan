// One's own name, written at the seats: under the egg one reads it as it grows, and the others when it is done.

import { useEffect, useRef } from 'preact/hooks';
import { t } from '../lang';
import { objectionable } from '../table/say';
import { cleanName } from '../table/table';
import { IconButton } from './kit';
import { naming, prefer, prefs, rename } from './state';
import { useAbove } from './talk';

export function Namer() {
  const field = useRef<HTMLInputElement>(null);
  const before = useRef(prefs.peek().name);
  const { place } = useAbove(field);
  const invalid = objectionable(prefs.value.name);
  const close = () => (naming.value = false);
  // also when the match begins, or the table is gone, while one still writes
  useEffect(() => {
    field.current!.select();
    return () => rename(objectionable(prefs.peek().name) ? before.current : prefs.peek().name);
  }, []);
  return (
    <div {...place}>
      <form class="namer" onSubmit={(e) => (e.preventDefault(), !invalid && close())}>
        <input ref={field} value={prefs.value.name} maxLength={16} aria-label={t('你的名字')} placeholder={t('怎么称呼你')} enterkeyhint="done" autocomplete="off" spellcheck={false}
          onInput={(e) => prefer({ name: e.currentTarget.value })}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') prefer({ name: before.current }), close();
            // the Enter that ends a word of Chinese does not end the name; Safari says so only by the code
            else if (e.key === 'Enter' && (e.isComposing || e.keyCode === 229)) e.preventDefault();
          }}
          onBlur={close} />
        <button type="submit" class="send" disabled={invalid} onPointerDown={(e) => e.preventDefault()}>{cleanName(prefs.value.name) ? t('就叫这个') : t('好了')}</button>
        <IconButton name="close" label={t('不改了')} onPointerDown={(e) => e.preventDefault()} onClick={() => (prefer({ name: before.current }), close())} />
      </form>
      {invalid && <p class="beside" role="status"><em>{t('请换个名字')}</em></p>}
    </div>
  );
}
