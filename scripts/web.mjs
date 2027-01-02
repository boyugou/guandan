// What the web edition needs beyond the game itself: hints of what to fetch early, and the service worker of
// src/sw.ts, which has to know every file.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { transformWithOxc } from 'vite';
import { needed } from './parts.mjs';

/** The files of public/ that an open page asks for. The larger icons are only fetched when installing. */
const SMALL = [...readdirSync(new URL('../public', import.meta.url)).filter((f) => f.endsWith('.webmanifest')), 'favicon.svg'];
const at = (path) => new URL('../' + path, import.meta.url);

/** What the first match does without. It is fetched when somebody wants it, or when everything else is there. */
const worn = needed();
// The menu shows the little pictures in places/ even before another place has been fetched.
const later = (x) => x.type === 'asset' && x.originalFileNames.some((f) => /voices\/|looks\/|(world|air)\/(?!yard|faces|leaves)/.test(f) || (/parts\//.test(f) && !worn.has(/([\w-]+)\.\w+$/.exec(f)[1])));

/** The first place and the faces there are in two sizes, and a device keeps one of them: src/scene/sized.ts. */
const phone = (x) => x.type === 'asset' && x.originalFileNames.some((f) => /assets\/phone\//.test(f));
const large = (x) => x.type === 'asset' && x.originalFileNames.some((f) => /assets\/world\/(yard\.glb|faces\.webp)$/.test(f));

/** The language whose words a file holds: each is fetched and kept by those who read it. */
const words = (x) => (x.type === 'chunk' && /\/src\/lang\/(?!index)([\w-]+)\.ts$/.exec(x.facadeModuleId ?? '')?.[1]) || null;

/** Five megabytes each: a place is fetched when it is chosen. */
const asked = (x) => later(x) && x.originalFileNames.some((f) => /(world|air)\/(?!words)/.test(f));

/** The egg of the loading screen is in the page itself, so that it is there at once. @returns {import('vite').Plugin} */
export const veil = () => ({
  name: 'veil',
  apply: 'build',
  transformIndexHtml: { order: 'pre', handler: (html) => html
    // lines that only explain something to whoever reads the source
    .replace(/^\s*(\/\/.*|\/\*\*.*\*\/|<!--.*-->)\n/gm, '').replace(/src="\/(src\/assets\/eggs\/\w+\.webp)"/g, (_, f) => `src="data:image/webp;base64,${readFileSync(at(f), 'base64')}"`) },
});

/** @returns {import('vite').Plugin} */
export const web = () => ({
  name: 'web',
  apply: 'build',
  enforce: 'post',
  // The style of the page stands at the end of its body: see below. Vite puts a style that comes later into the head, and so
  // before it, where it loses against every rule that is as strong. The order has to be the one of the program, whatever
  // comes when: first what is there from the beginning, then what comes later. tests/browser/styles.mjs compares the two.
  transform: {
    filter: { id: /^\0vite\/preload-helper\.js$/ },
    handler(code) {
      if (!code.includes('document.head.appendChild(link)')) this.error('Vite loads styles in another way now: what comes later has to stand after the style of the page');
      return { code: code.replace('document.head.appendChild(link)', '(isCss ? document.body : document.head).appendChild(link)'), map: null };
    },
  },
  transformIndexHtml: {
    order: 'post',
    handler(html, { bundle }) {
      // Not the engine: WebKit would fetch it twice.
      const hint = (pattern, kind) => Object.keys(bundle).filter((id) => pattern.test(id)).map((id) => `<link rel="preload" as="${kind}" crossorigin href="./${id}">\n    `).join('');
      // Neither style nor program may hold up the loading screen, so they go to the end of the page. The program still waits for the style.
      const late = [];
      html = html.replace(/\s*<(script type="module"|link rel="stylesheet")[^>]*>(<\/script>)?/g, (tag) => (tag.includes('<script') ? late.push(tag) : late.unshift(tag), ''));
      html = html.replace(/\s*<\/body>/, () => `${late.join('')}\n  </body>`);
      // The program asks for the three dimensions only once it runs.
      const stage = Object.values(bundle).find((x) => x.type === 'chunk' && x.facadeModuleId?.endsWith('/scene/stage.ts'));
      const scene = [stage?.fileName, ...(stage?.imports ?? [])].filter((id) => id && !html.includes(id));
      // not where the plain table is played: the class is set by the script before this one
      const ahead = scene.length ? `<script>if (!document.documentElement.classList.contains('flat')) for (const id of ${JSON.stringify(scene)}) { const l = document.createElement('link'); l.rel = 'modulepreload'; l.crossOrigin = ''; l.href = './' + id; document.head.append(l); }</script>\n    ` : '';
      // the words of whoever reads another language than Chinese, chosen as src/ui/state.ts does it
      const spoken = Object.fromEntries(Object.entries(bundle).filter(([, x]) => words(x)).map(([id, x]) => [words(x), id]));
      const reads = Object.keys(spoken).length ? `<script>(() => { const all = ${JSON.stringify(spoken)}; let l; try { l = JSON.parse(localStorage.getItem('guandan.prefs')).lang; } catch { /* the first time */ } l ??= [new URLSearchParams(location.search).get('lang'), ...navigator.languages].map((x) => (x ?? '').toLowerCase().split('-')[0]).find((x) => x === 'zh' || all[x]) ?? 'en'; if (l === 'zh') return; const a = document.createElement('link'); a.rel = 'modulepreload'; a.crossOrigin = ''; a.href = './' + (all[l] ?? all.en); document.head.append(a); })();</script>\n    ` : '';
      const early = late.map((tag) => `<link ${tag.includes('<script') ? 'rel="modulepreload"' : 'rel="preload" as="style"'} crossorigin href="${/(?:src|href)="([^"]+)"/.exec(tag)[1]}">\n    `).join('');
      return html.replace('<style>', () => early + reads + ahead + hint(/\/(display-(?!more-)|index-)[\w-]+\.woff2$/, 'font') + '<style>');
    },
  },
  async generateBundle(_, bundle) {
    // two of them would stand in the order in which they happen to come
    const styles = Object.keys(bundle).filter((id) => id.endsWith('.css') && !bundle['index.html'].source.includes(id));
    if (styles.length > 1) throw new Error(`only one style may come later than the page, or their order is left to chance: ${styles.join(', ')}`);
    const small = SMALL.filter((f) => existsSync(at('public/' + f)));
    // The page comes last: if the files it needs have gone from the server, it is not kept without them.
    const built = Object.keys(bundle).filter((id) => id.startsWith('assets/')).sort();
    const sizes = { phone: built.filter((id) => phone(bundle[id])), large: built.filter((id) => large(bundle[id])) };
    if (!sizes.phone.length || sizes.phone.length !== sizes.large.length) throw new Error('phones and other screens need the same files, in two sizes');
    const sized = [...sizes.phone, ...sizes.large];
    const spoken = {};
    for (const id of built) if (words(bundle[id])) (spoken[words(bundle[id])] = [id]);
    for (const l in spoken) spoken[l].push(...small.filter((f) => f === `manifest.${l}.webmanifest`));
    const wordy = Object.values(spoken).flat();
    const files = [...small.filter((f) => !wordy.includes(f)), ...built.filter((id) => !later(bundle[id]) && !wordy.includes(id) && !sized.includes(id)), './'];
    const rest = built.filter((id) => later(bundle[id]));
    const places = rest.filter((id) => asked(bundle[id]));
    const { code } = await transformWithOxc(readFileSync(at('src/sw.ts'), 'utf8'), 'sw.ts', { target: 'es2020' });
    const hash = createHash('sha256').update(bundle['index.html'].source).update(files.join()).update(rest.join()).update(places.join()).update(sized.join()).update(JSON.stringify(spoken)).update(code);
    for (const f of small) hash.update(readFileSync(at('public/' + f)));
    const version = hash.digest('hex').slice(0, 10);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const VERSION=${JSON.stringify(version)},FILES=${JSON.stringify(files)},LATER=${JSON.stringify(rest)},ASKED=${JSON.stringify(places)},SIZES=${JSON.stringify(sizes)},WORDS=${JSON.stringify(spoken)};\n${code.replace(/export\s*\{\s*\};?/, '')}` });
  },
});
