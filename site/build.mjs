// Builds the website into site/dist: the pages, and the game under play/.
//
//   npm run site                      everything, from the beginning
//   node site/build.mjs               the same with the game that is in dist/
//   node site/build.mjs --pages       the pages alone, for a quick look
//   node site/build.mjs --letters     prints what is set in the display font, for scripts/fonts.py
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { reportTo } from '../scripts/report.mjs';
import { front } from './front.mjs';
import { en } from './en.mjs';
import { markdown } from './markdown.mjs';
import { move, translate } from './translate.mjs';

const root = new URL('../', import.meta.url);
const path = (p) => fileURLToPath(new URL(p, root));
const read = (p) => readFileSync(path(p), 'utf8');
const quick = process.argv.includes('--pages');
const letters = process.argv.includes('--letters');

const { homepage } = JSON.parse(read('package.json'));
const site = homepage.replace(/play\/?$/, '');
const links = JSON.parse(read('site/links.json'));
const bytes = (p) => (existsSync(path(p)) ? statSync(path(p)).size : 0);
const megabytes = (n) => `${Math.round(n / 1e6)} MB`;

/** What a match without a connection needs, as the service worker lists it. */
const offline = () => (existsSync(path('dist/sw.js')) ? JSON.parse(/FILES=(\[.*?\])/.exec(read('dist/sw.js'))[1]).concat(JSON.parse(/SIZES=(\{.*?\})/.exec(read('dist/sw.js'))[1]).large).reduce((n, f) => n + bytes('dist/' + (f === './' ? 'index.html' : f)), 0) : 28e6);

/** The other languages of the site: their words, and the documents that are written in them. */
const LANGS = { en: { name: 'English', html: 'en', words: en } };
/** The pages that every language has. */
const PAGES = ['', 'rules/', 'privacy/', 'support/', 'notices/'];

/** `up` leads from the page to the front page, `here` is its address on the site. */
function page({ title, description, body, up, here, kind }) {
  const item = (to, text) => `<a href="${up}${to}"${to === here ? ' aria-current="page"' : ''}>${text}</a>`;
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#170d07">
<title>${title}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${site}${here}">
${PAGES.includes(here) ? [['zh-CN', ''], ...Object.entries(LANGS).map(([id, l]) => [l.html, `${id}/`]), ['x-default', '']].map(([html, to]) => `<link rel="alternate" hreflang="${html}" href="${site}${to}${here}">`).join('\n') : ''}
<meta property="og:title" content="${title}">
<meta property="og:type" content="website">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${site}${here}">
<meta property="og:image" content="${site}share.jpg">
<meta property="og:image:width" content="1280">
<meta property="og:image:height" content="640">
<meta property="og:image:alt" content="老秦、豆豆和九爷围着两张大牌，一张写着掼，一张写着蛋。">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${up}favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${up}play/apple-touch-icon.png">
<link rel="preload" as="font" type="font/woff2" crossorigin href="${up}display.woff2">
<link rel="stylesheet" href="${up}site.css">
</head>
<body class="${kind}">
<header class="bar"><a class="name d" href="${up}"><img src="${up}favicon.svg" alt="" width="30" height="30">掼蛋</a><nav>${kind === 'front' ? '' : `<a href="${up}play/">直接玩</a>`}${item('rules/', '规则')}${item('privacy/', '隐私')}${PAGES.includes(here) ? LANG_LINKS : ''}</nav></header>
${body}
<footer><p>掼蛋以 Apache-2.0 许可发布。使用的第三方作品见<a href="${up}notices/">这份清单</a>。</p><p>${[links.source && `<a href="${links.source}">源代码</a>`, item('support/', '帮助与联系'), reportTo() && `<a href="${reportTo()}#conduct">举报玩家</a>`].filter(Boolean).join('　')}</p></footer>
</body>
</html>
`;
}

/** Where the links to the same page in other languages go. */
const LANG_LINKS = '<!--languages-->';
const languages = (up, here, now) => [['', '中文', 'zh-CN'], ...Object.entries(LANGS).map(([id, l]) => [`${id}/`, l.name, l.html])].filter(([id]) => id !== now).map(([id, name, html]) => `<a href="${up}${id}${here}" lang="${html}" hreflang="${html}">${name}</a>`).join('');

/** Beside the title sits one of the eggs. */
const text = (title, source, here, egg, lead = '') => {
  // App Store Connect links directly to this section in both languages.
  const privacy = here === 'privacy/';
  const { html: all, heads } = markdown(source, privacy ? ['choices'] : []);
  if (privacy && !['隐私选项', 'Privacy choices'].includes(heads[0]?.text)) throw Error('Missing #choices in ' + here);
  const html = all.replace(/<h1>.*?<\/h1>/, (h) => `<div class="title">${h}<img src="../eggs/${egg}.webp" width="256" height="256" alt=""></div>`);
  const toc = heads.length > 3 ? `<nav class="toc" aria-label="目录"><ol>${heads.map((h) => `<li><a href="#${h.id}">${h.text.replace(/^\d+\. /, '')}</a></li>`).join('')}</ol></nav>` : '';
  return page({ title: `${title} · 掼蛋`, description: lead || `掼蛋：${title}`, up: '../', here, kind: here === 'support/' ? 'read support' : 'read', body: `<main class="text${toc ? ' with-toc' : ''}">${toc}<article>${html}</article></main>` });
};

// The first paragraph of the rules is for those who work on the engine.
const rules = read('docs/rules.md').replace(/^# 规则\n\n.*\n\n.*\n/, '# 规则\n\n游戏按这份规则判牌。标着 **【选项】** 的规则各地打法不同，开始前可以选择，带星号的是默认。标着 **【补充】** 的规则，来源没有写清楚，由我们补充。\n');
// The licences are files of the repository; here they stand beside the page.
const plain = (file) => read(file).replace(/\]\(licenses\//g, '](./').replace(/\[([^\]]+)\]\((?:art\/[^)]*|LICENSE)\)/g, '`$1`').replace(/<(https:[^>]+)>/g, '[$1]($1)');
const notices = plain('THIRD_PARTY_NOTICES.md').replace(/^# .*/, '# 第三方作品');

const files = new Map([
  ['index.html', page({ title: '掼蛋 · 和好友在网页上打牌', description: '四人两副牌，六人三副牌。发链接邀请好友打掼蛋，四人桌的空座位由机器人补上。也可以下载后离线练牌。免费，没有广告，不用注册。', up: './', here: '', kind: 'front', body: front({ links, single: megabytes(bytes('dist/掼蛋.html') || 35e6), game: megabytes(offline()) }) })],
  ['rules/index.html', text('规则', rules, 'rules/', 0, '掼蛋怎么打：牌型、大小、逢人配、进贡、升级和过 A。')],
  ['privacy/index.html', text('隐私', read('PRIVACY.md'), 'privacy/', 7, '掼蛋如何保存牌局，以及网上邀请会用到哪些连接服务。')],
  ['support/index.html', text('帮助与联系', read('site/support.md'), 'support/', 5)],
  ['notices/index.html', text('第三方作品', notices, 'notices/', 4)],
  ['404.html', page({ title: '找不到这个页面 · 掼蛋', description: '找不到这个页面', up: new URL(site).pathname, here: '404.html', kind: 'read', body: `<main class="lost"><img src="${new URL(site).pathname}eggs/6.webp" width="200" height="200" alt=""><h1>找不到这个页面</h1><p><a href="${new URL(site).pathname}play/">打开游戏</a></p></main>` })],
]);

// The same pages in the other languages. What is written in documents has one in each language, the rest is looked up.
const zhPages = Object.fromEntries(PAGES.map((p) => [p, files.get(`${p}index.html`)]));
for (const [id, { html, words }] of Object.entries(LANGS)) {
  const docs = {
    'rules/': text('规则', read(`docs/rules.${id}.md`).replace(/^(# .*\n\n).*\n\n.*\n/, `$1${words.rules}\n`), 'rules/', 0, '掼蛋怎么打：牌型、大小、逢人配、进贡、升级和过 A。'),
    'privacy/': text('隐私', read(`PRIVACY.${id}.md`), 'privacy/', 7, '掼蛋如何保存牌局，以及网上邀请会用到哪些连接服务。'),
    'support/': text('帮助与联系', read(`site/support.${id}.md`), 'support/', 5),
    'notices/': text('第三方作品', plain(`THIRD_PARTY_NOTICES.${id}.md`).replace(/ The \[Chinese list\].*/, ''), 'notices/', 4),
  };
  const [missing, used] = [new Set(), new Set(['rules'])];
  for (const p of PAGES) {
    const made = translate(docs[p] ?? zhPages[p], words);
    made.missing.forEach((m) => missing.add(m));
    made.used.forEach((m) => used.add(m));
    const moved = move(made.html, p, id, PAGES, (f) => existsSync(path(`site/pictures/${id}/${f}`)));
    const up = '../'.repeat(`${id}/${p}`.split('/').length - 1);
    files.set(`${id}/${p}index.html`, moved
      .replace(`href="${reportTo()}#conduct"`, `href="${reportTo()}${id}/#conduct"`)
      .replace('<html lang="zh-CN">', `<html lang="${html}">`)
      .replace(/(rel="canonical" href="|og:url" content=")[^"]*/g, `$1${site}${id}/${p}`)
      .replace(`${site}share.jpg`, existsSync(path(`site/pictures/${id}/share.jpg`)) ? `${site}${id}/share.jpg` : `${site}share.jpg`)
      .replace(LANG_LINKS, () => languages(up, p, `${id}/`)));
  }
  if (missing.size) throw new Error(`site/${id}.mjs lacks:\n${[...missing].join('\n')}`);
  const idle = Object.keys(words).filter((k) => !used.has(k) && !/应用里的|没有外网，也能在同一个 Wi-Fi|Mac 版|源代码/.test(k));
  if (idle.length) throw new Error(`site/${id}.mjs has what no page says:\n${idle.join('\n')}`);
}
for (const p of PAGES) files.set(`${p}index.html`, zhPages[p].replace(LANG_LINKS, () => languages('../'.repeat(p.split('/').length - 1) || './', p, '')));

const set = [...files.values()].flatMap((html) => [...html.matchAll(/<(h[1-3])\b[^>]*>(.*?)<\/\1>|<(\w+)[^>]*class="(?:[^"]* )?d"[^>]*>(.*?)<\/\3>/gs)].map((m) => (m[2] ?? m[4]).replace(/<[^>]*>/g, ''))).join('');
if (letters) {
  process.stdout.write(set);
  process.exit();
}
const have = new Set(read('site/fonts/letters.txt'));
const missing = [...new Set(set)].filter((c) => c > '\u00a0' && !have.has(c));
if (missing.length) throw new Error(`Run npm run fonts, the headings have new characters: ${missing.join('')}`);

const out = path('site/dist/');
if (!quick && !(existsSync(path('dist/index.html')) && existsSync(path('dist/掼蛋.html')))) throw new Error('dist/ does not hold the whole game. `npm run site` builds it first.');
rmSync(out, { recursive: true, force: true });
for (const [name, html] of files) {
  mkdirSync(new URL('.', new URL(name, new URL('site/dist/', root))), { recursive: true });
  writeFileSync(out + name, html);
}
cpSync(path('site/site.css'), out + 'site.css');
cpSync(path('public/favicon.svg'), out + 'favicon.svg');
cpSync(path('site/fonts/display.woff2'), out + 'display.woff2');
cpSync(path('src/assets/fonts/index.woff2'), out + 'index.woff2');
cpSync(path('licenses'), out + 'notices', { recursive: true });
cpSync(path('site/pictures'), out, { recursive: true });
cpSync(path('src/assets/eggs'), out + 'eggs', { recursive: true, filter: (f) => !f.includes('cracked') });
if (!quick) {
  cpSync(path('dist'), out + 'play', { recursive: true, filter: (f) => !f.endsWith('掼蛋.html') });
  // This copy follows the website. The release has its own checksum even for the same source.
  const single = readFileSync(path('dist/掼蛋.html'));
  writeFileSync(out + 'guandan.html', single);
  writeFileSync(out + 'guandan.html.sha256', createHash('sha256').update(single).digest('hex') + '  guandan.html\n');
}
console.log(`site/dist: ${files.size} pages${quick ? '' : ', the game and the single file'}`);
