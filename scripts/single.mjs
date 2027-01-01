// The whole game as one HTML file that runs by double click: dist/掼蛋.html.
//
// A page opened from a disk may not fetch files or load modules from files, so everything travels inside the page:
// the program and the style as they are, the engine and the network as text that src/packed.ts reads.
import { existsSync, readFileSync } from 'node:fs';

const APART = ['src/engine/rules.wasm', 'src/engine/brain.wasm', 'src/nets/brain.bin'];
const at = (path) => new URL('../' + path, import.meta.url);

/** Thirteen bits in two characters, where base64 has twelve. Leaves out &, < and >, which mean something in HTML. */
export function toText(bytes) {
  const mark = (v) => [38, 60, 62].reduce((c, taken) => c + (c >= taken), v + 33);
  const out = Buffer.alloc(Math.ceil((bytes.length * 8) / 13) * 2);
  let [hold, bits, i] = [0, 0, 0];
  const put = () => {
    const v = hold & 8191;
    out[i++] = mark(Math.floor(v / 91));
    out[i++] = mark(v % 91);
    hold >>>= 13;
    bits -= 13;
  };
  for (const b of bytes) {
    hold |= b << bits;
    bits += 8;
    if (bits >= 13) put();
  }
  if (bits > 0) put();
  return out.toString('latin1');
}

/** @returns {import('vite').Plugin} */
export const single = () => ({
  name: 'single',
  apply: 'build',
  enforce: 'post',
  config: () => ({
    build: {
      emptyOutDir: false,
      copyPublicDir: false,
      modulePreload: false,
      cssCodeSplit: false,
      reportCompressedSize: false,
      assetsInlineLimit: (file) => !/\.(wasm|bin)$/.test(file),
      rolldownOptions: { output: { codeSplitting: false } },
    },
  }),
  // Last of all: until then Vite has not finished what it writes around `import()`.
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      let [page, script, style] = ['', '', ''];
      for (const [id, x] of Object.entries(bundle)) {
        if (id.endsWith('.html')) page = String(x.source);
        else if (x.type === 'chunk') script += x.code;
        else if (id.endsWith('.css')) style += x.source;
        else if (!/\.(wasm|bin)$/.test(id)) throw new Error(`${id} would be missing in the single file`);
        delete bundle[id];
      }
      // Inside a string, "<\/" is "</".
      script = script.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
      const data = APART.map((path) => {
        const bytes = readFileSync(at(path));
        return `<script type="text/plain" data-file="${path.replace(/.*\//, '')}" data-size="${bytes.length}">${toText(bytes)}</script>\n`;
      });
      const icon = at('public/favicon.svg');
      const link = existsSync(icon) ? `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(readFileSync(icon, 'utf8').trim())}" />\n    ` : '';
      page = page
        .replace(/\s*<(script type="module"|link )[^>]*>(<\/script>)?/g, '')
        .replace('<style>', () => `${link}<style>`)
        .replace('</head>', () => `  <style>${style}</style>\n  </head>`)
        .replace('</body>', () => `<script type="module">${script}</script>\n${data.join('')}</body>`);
      this.emitFile({ type: 'asset', fileName: '掼蛋.html', source: page });
    },
  },
});
