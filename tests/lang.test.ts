// Every text that people see goes through t(...), and every language says it.
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { parseAst } from 'vite';
import { each, find, lang, LANGS, learn, t, wanted, type Lang, type Word } from '../src/lang';
import { COUNT, FIRST, MOST } from '../src/lang/phrases';
import { cleanWords } from '../src/table/say';
import { FACES } from '../src/ui/words';

const src = new URL('../src/', import.meta.url);
const HAN = /[\p{Script=Han}，。、；：？！（）《》]/u;

/** Words of the discs, by which they are known in the program, and a stand-in for a picture that is always there. */
const names = (file: string, text: string) => /^[出过帮理组拆聊摆开续再重]+$/.test(text) && /^(scene\/|ui\/(live|practice))/.test(file) || file === 'scene/faces.ts';

/** The texts in t(...) and zh(...), and the Chinese outside of them. */
const keys = new Map<string, string>();
const loose: string[] = [];
type Node = { type: string; start: number; [key: string]: unknown };
for (const file of readdirSync(src, { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f) && !f.startsWith('lang/'))) {
  const code = readFileSync(new URL(file, src), 'utf8');
  const where = (n: Node) => `${file}:${code.slice(0, n.start).split('\n').length}`;
  const walk = (n: unknown, key = false, name = false): void => {
    if (Array.isArray(n)) return n.forEach((x) => walk(x, key, name));
    if (!n || typeof (n as Node).type !== 'string') return;
    const node = n as Node;
    if (node.type === 'CallExpression' && ['t', 'zh'].includes((node.callee as { name?: string }).name ?? '')) {
      const [first, ...rest] = node.arguments as Node[];
      walk(first, true);
      return walk(rest);
    }
    if (node.type === 'ConditionalExpression' && key) {
      walk(node.test);
      return walk([node.consequent, node.alternate], true);
    }
    if (node.type === 'Property') {
      walk(node.key, false, true);
      return walk(node.value);
    }
    const text = node.type === 'Literal' ? node.value : node.type === 'JSXText' ? node.value : node.type === 'TemplateElement' ? (node.value as { cooked: string }).cooked : undefined;
    if (typeof text === 'string') {
      if (key && node.type === 'Literal') keys.set(text, where(node));
      else if (HAN.test(text) && !name && !names(file, text)) loose.push(`${where(node)} ${text.trim()}`);
      return;
    }
    for (const [k, v] of Object.entries(node)) if (v && typeof v === 'object' && k !== 'regex') walk(v, key && node.type !== 'CallExpression');
  };
  walk(parseAst(code, { lang: file.endsWith('x') ? 'tsx' : 'ts' }));
}

const others = (Object.keys(LANGS) as Lang[]).filter((l) => l !== 'zh');
await Promise.all(others.map(learn));
const forms = (w: Word) => (typeof w === 'string' ? [w] : Object.values(w));
const holes = (s: string) => [...new Set(s.match(/\{\w+\}/g))].sort().join();

test('no Chinese stands in the interface outside of t(...)', () => {
  expect(keys.size).toBeGreaterThan(100);
  expect(loose).toEqual([]);
});

for (const l of others) {
  const { words, html } = LANGS[l];
  test(`${l}: every text is translated`, () => {
    expect([...keys].filter(([k]) => HAN.test(k) && !(k in words)).map(([k, at]) => `${at} ${k}`)).toEqual([]);
  });
  test(`${l}: the same is put into it, each form of a number is there, and no Chinese is left`, () => {
    const wrong = Object.entries(words).filter(([k, w]) => forms(w).some((f) => holes(f) !== holes(k) || HAN.test(f)) || (typeof w !== 'string' && !new Intl.PluralRules(html).resolvedOptions().pluralCategories.every((c) => c in w)));
    expect(wrong.map(([k]) => k)).toEqual([]);
  });
  test(`${l}: nothing is translated that nobody says`, () => {
    expect(Object.keys(words).filter((k) => !keys.has(k))).toEqual([]);
  });
}

test('words follow the language', () => {
  const list = each(() => [t('头游')]);
  expect(t('开始|木饼')).toBe('开始');
  expect(t('还剩 {n} 张', { n: 3 })).toBe('还剩 3 张');
  expect(list.map((x) => x)).toEqual(['头游']);
  lang.value = 'en';
  expect([t('剩 {n} 张', { n: 1 }), t('剩 {n} 张', { n: 2 })]).toEqual(['1 card left', '2 cards left']);
  expect(list[0]).toBe('1st');
  lang.value = 'zh';
  expect([wanted(['fr', 'en-GB', 'zh']), wanted(['zh-Hant-TW']), wanted(['ja']), wanted([])]).toEqual(['en', 'zh', 'en', 'en']);
});

test('each language has its own words for every phrase, and they fit', () => {
  expect(FIRST).toBe(FACES.length);
  // tables of older versions pass on nothing above it
  expect(FIRST + COUNT).toBeLessThanOrEqual(64);
  for (const [l, { phrases: { says, offers } }] of Object.entries(LANGS)) {
    expect(Object.keys(says).map(Number), l).toEqual(Array.from({ length: COUNT }, (_, n) => n));
    const all = offers.flat();
    expect([...new Set(all)], l).toEqual(all);
    expect(offers.length, l).toBe(5);
    for (const group of offers) expect(group.length, l).toBeLessThanOrEqual(MOST.group);
    expect(all.filter((n) => !says[n] || [...says[n]].length > (l === 'zh' ? MOST.zh : MOST.other)), l).toEqual([]);
    // an older page gets them as typed words, and what is typed goes through a filter
    expect(Object.values(says).filter((s) => cleanWords(s) !== s), l).toEqual([]);
    if (l !== 'zh') expect(Object.values(says).filter((s) => HAN.test(s)), l).toEqual([]);
  }
  // the first ones are out in the world
  expect([0, 3, 9, 11].map((n) => LANGS.zh.phrases.says[n])).toEqual(['来来来，坐下打一局', '你先走，我来挡着', '炸得好！', '承让，承让']);
});

test('a language is found by its own name, by the one in the language that is on, in English and by its code', () => {
  const some = ['zh', 'en', 'fr', 'vi', 'ja'];
  for (const said of ['français', 'FRANC', '法语', 'french', 'fr']) expect(find(said, 'zh', some)).toContain('fr');
  expect(find('越南', 'zh', some)).toEqual(['vi']);
  expect(find(' ', 'en', some)).toEqual(some);
  expect(find('klingon', 'en', some)).toEqual([]);
});

test('a translator of the browser leaves the page alone', () => {
  const page = readFileSync(new URL('../index.html', src), 'utf8');
  expect(page).toMatch(/<html [^>]*translate="no"/);
  expect(page).toContain('<meta name="google" content="notranslate" />');
});
