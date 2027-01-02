// The languages of the game. Chinese is written where it is shown, `t('设置')`, and is the key for every other language,
// so a text that nobody has translated yet is still there, in Chinese. A new language is one more file like en.ts and
// one more line below; docs/languages.md says what else belongs to it.

import { signal } from '@preact/signals';
import type { Phrases } from './phrases';
import { zh as zhPhrases } from './zh.phrases';

/** Where the number `{n}` changes the words, each form has its own: `{ one: '{n} card left', other: '{n} cards left' }`. */
export type Word = string | (Partial<Record<Intl.LDMLPluralRule, string>> & { other: string });
export type Words = Record<string, Word>;
export type Lang = 'zh' | 'en';
/** What each language calls itself. */
export const LANGS: Record<Lang, { name: string; html: string; words: Words; /** what the chat offers; the Chinese ones until its own are here */ phrases: Phrases; /** brings the words and phrases, which are a file of their own: nobody waits for those of others */ get?: () => Promise<{ words: Words; phrases: Phrases }> }> = {
  zh: { name: '中文', html: 'zh-Hans', words: {}, phrases: zhPhrases },
  en: { name: 'English', html: 'en', words: {}, phrases: zhPhrases, get: () => import('./en').then((m) => ({ words: m.en, phrases: m.phrases })) },
};
export const learnt = (l: Lang) => !LANGS[l].get;
/** Before a language is shown, its words have to be here. */
export async function learn(l: Lang) {
  const one = LANGS[l];
  if (!one.get) return;
  Object.assign(one, await one.get());
  delete one.get;
}
/** Everything that shows words follows it. */
export const lang = signal<Lang>('zh');
/** Which language is printed on the jokers: many who read Chinese know them as JOKER. */
export const jokers = signal<Lang>('zh');

/**
 * `t('还剩 {n} 张', { n: 3 })`. Where one Chinese word is several in other languages, what stands behind a bar tells them
 * apart and is not shown: `t('开始|木饼')`.
 */
export function t(zh: string, put: Record<string, string | number> = {}): string {
  return say(lang.value, zh, put);
}
/** The same in a language that is not the one of the page. */
export function say(l: Lang, zh: string, put: Record<string, string | number> = {}): string {
  const { html, words } = LANGS[l];
  const word = words[zh] ?? zh.replace(/\|.*$/, '');
  const text = typeof word === 'string' ? word : (word[new Intl.PluralRules(html).select(Number(put.n))] ?? word.other);
  return text.replace(/\{(\w+)\}/g, (all, k) => `${put[k] ?? all}`);
}

/** What stands for a number in docs/phrases.md, in the language of whoever reads it. */
export const phrase = (n: number): string | undefined => LANGS[lang.value].phrases.says[n];

/** Marks a Chinese text that is kept or sent as it is, and shown by `t(...)` in the language of whoever reads it. */
export const zh = (text: string) => text;

/** A list or table of words that is written once and always read in the language of the moment: `each(() => [t('头游'), …])`. */
export const each = <T extends object>(make: () => T): T => new Proxy(make(), { get: (_, k) => Reflect.get(make(), k) });

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** The languages that `said` may mean: by their own name, by the one in the language that is on, in English, or by their code. */
export function find(said: string, on: Lang, all: readonly string[] = Object.keys(LANGS)): Lang[] {
  const q = plain(said.trim());
  const called = (id: string) => [id, LANGS[id as Lang]?.html ?? id].flatMap((code) => [code, ...[code, LANGS[on].html, 'en'].map((l) => new Intl.DisplayNames(l, { type: 'language' }).of(code) ?? '')]);
  return (all as Lang[]).filter((id) => !q || [LANGS[id]?.name ?? '', ...called(id)].some((name) => plain(name).includes(q)));
}

/** The language for somebody who has not chosen: the first of theirs that is here, or else English. */
export function wanted(theirs: readonly string[]): Lang {
  for (const one of theirs) {
    const found = (Object.keys(LANGS) as Lang[]).find((l) => one.toLowerCase().split('-')[0] === l);
    if (found) return found;
  }
  return 'en';
}
