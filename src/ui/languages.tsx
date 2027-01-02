// Which language: a list, for there may be many, each in its own words.

import { useSignal } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { play } from '../audio';
import { find, LANGS, t, type Lang } from '../lang';
import { arrows, Sheet } from './kit';
import { prefer, prefs, settings, unlearnt } from './state';

/** Up to here one sees them all at a glance. */
const FEW = 8;

export function Languages() {
  const said = useSignal('');
  const list = useRef<HTMLDivElement>(null);
  const now = prefs.value.lang;
  const all = Object.keys(LANGS) as Lang[];
  const shown = find(said.value, now);
  useLayoutEffect(() => list.current!.querySelector('[aria-checked=true]')?.scrollIntoView({ block: 'center' }), []);
  return (
    <Sheet title={now === 'en' ? 'Language' : `${t('语言')} Language`} onClose={() => settings()} class="languages">
      {all.length > FEW && <input type="search" class="look-for" value={said.value} placeholder={t('搜索语言')} aria-label={t('搜索语言')} autocomplete="off" spellcheck={false} onInput={(e) => (said.value = (e.target as HTMLInputElement).value)} />}
      <div class="group sets">
        <div class="rows-of" role="radiogroup" aria-label={t('语言')} ref={list} onKeyDown={arrows}>
          {shown.map((id, i) => (
            <button type="button" role="radio" lang={LANGS[id].html} aria-checked={id === now} tabIndex={id === now || (!shown.includes(now) && !i) ? 0 : -1} class={id === now ? 'on' : ''} onClick={() => (play('tap'), (unlearnt.value = false), prefer({ lang: id }))}><span class="label">{LANGS[id].name}</span></button>
          ))}
        </div>
      </div>
      {!shown.length && <p class="fine" role="status">{t('没有找到“{text}”。', { text: said.value })}</p>}
      {unlearnt.value && <p class="fine" role="alert">{t('下载没有完成。请检查网络，然后重试。')}</p>}
    </Sheet>
  );
}
