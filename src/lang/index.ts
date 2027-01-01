// The languages of the game. Chinese is written where it is shown, `t('设置')`, and is the key for every other language,
// so a text that nobody has translated yet is still there, in Chinese. A new language is one more file like en.ts and
// one more line below.

import { signal } from '@preact/signals';
import { en } from './en';

export type Words = Record<string, string>;
export type Lang = 'zh' | 'en';
/** What each language calls itself. */
export const LANGS: Record<Lang, { name: string; html: string; words: Words }> = {
  zh: { name: '中文', html: 'zh-Hans', words: {} },
  en: { name: 'English', html: 'en', words: en },
};
/** Everything that shows words follows it. */
export const lang = signal<Lang>('zh');

/** `t('还剩 {n} 张', { n: 3 })` */
export function t(zh: string, put: Record<string, string | number> = {}): string {
  return (LANGS[lang.value].words[zh] ?? zh).replace(/\{(\w+)\}/g, (all, k) => `${put[k] ?? all}`);
}
