// What the web edition needs beyond the game itself: hints of what to fetch early, and the service worker of
// src/sw.ts, which has to know every file.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { transformWithOxc } from 'vite';

/** The files of public/ that an open page asks for. The larger icons are only fetched when installing. */
const SMALL = ['manifest.webmanifest', 'favicon.svg'];
const at = (path) => new URL('../' + path, import.meta.url);

/** @returns {import('vite').Plugin} */
export const web = () => ({
  name: 'web',
  apply: 'build',
  enforce: 'post',
  transformIndexHtml: {
    order: 'post',
    handler(html, { bundle }) {
      // Not the engine: WebKit would fetch it twice.
      const hint = (pattern, kind) => Object.keys(bundle).filter((id) => pattern.test(id)).map((id) => `<link rel="preload" as="${kind}" crossorigin href="./${id}">\n    `).join('');
      // Neither style nor program may hold up the loading screen, so they go to the end of the page. The program still waits for the style.
      const late = [];
      html = html.replace(/\s*<(script type="module"|link rel="stylesheet")[^>]*>(<\/script>)?/g, (tag) => (tag.includes('<script') ? late.push(tag) : late.unshift(tag), ''));
      html = html.replace(/\s*<\/body>/, () => `${late.join('')}\n  </body>`);
      const early = late.map((tag) => `<link ${tag.includes('<script') ? 'rel="modulepreload"' : 'rel="preload" as="style"'} crossorigin href="${/(?:src|href)="([^"]+)"/.exec(tag)[1]}">\n    `).join('');
      return html.replace('<style>', () => early + hint(/\.woff2$/, 'font') + '<style>');
    },
  },
  async generateBundle(_, bundle) {
    const small = SMALL.filter((f) => existsSync(at('public/' + f)));
    // The page comes last: if the files it needs have gone from the server, it is not kept without them.
    const files = [...small, ...Object.keys(bundle).filter((id) => id.startsWith('assets/')).sort(), './'];
    const { code } = await transformWithOxc(readFileSync(at('src/sw.ts'), 'utf8'), 'sw.ts', { target: 'es2020' });
    const hash = createHash('sha256').update(bundle['index.html'].source).update(files.join()).update(code);
    for (const f of small) hash.update(readFileSync(at('public/' + f)));
    const version = hash.digest('hex').slice(0, 10);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const VERSION=${JSON.stringify(version)},FILES=${JSON.stringify(files)};\n${code.replace(/export\s*\{\s*\};?/, '')}` });
  },
});
